import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { hotelFolioCharges, hotelRooms, hotelStays } from "@/lib/db/schema";
import { apiError, requireApiHotelRestaurant, requireApiUser } from "@/lib/api";
import { summarizeFolio } from "@/lib/hotel-folio";
import { serializeStay } from "@/lib/hotel-stay-serialize";

const checkoutSchema = z.object({
  waiverAmount: z.number().int().min(0).max(100_000_000).optional(),
  waiverReason: z.string().trim().max(200).optional(),
});

/**
 * Complete checkout for a stay. Outstanding money blocks checkout unless the
 * owner records an auditable waiver/credit (posted as a negative adjustment on
 * the same folio). On success the stay closes, the room's existing QR token is
 * kept but ordering is switched off, and the room is marked for cleaning.
 * Guest and billing history are never deleted.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ stayId: string }> },
) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } = await requireApiHotelRestaurant(
    user.id,
  );
  if (!restaurant) return restaurantError;

  const { stayId } = await params;

  let body: unknown = {};
  const raw = await request.text();
  if (raw.trim()) {
    try {
      body = JSON.parse(raw);
    } catch {
      return apiError("Send the checkout details as JSON.");
    }
  }
  const parsed = checkoutSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Check the checkout details.");
  }
  const waiverAmount = parsed.data.waiverAmount ?? 0;
  const waiverReason = parsed.data.waiverReason?.trim() ?? "";

  try {
    const result = await db.transaction(async (tx) => {
      const [stay] = await tx
        .select()
        .from(hotelStays)
        .where(
          and(
            eq(hotelStays.id, stayId),
            eq(hotelStays.restaurantId, restaurant.id),
          ),
        )
        .for("update")
        .limit(1);
      if (!stay) throw new Error("NOT_FOUND");
      if (stay.status === "closed") throw new Error("ALREADY_CLOSED");

      let charges = await tx
        .select()
        .from(hotelFolioCharges)
        .where(eq(hotelFolioCharges.stayId, stay.id));
      let summary = summarizeFolio(charges);

      if (waiverAmount > 0) {
        if (waiverReason.length < 3) throw new Error("WAIVER_REASON");
        if (waiverAmount > summary.balance) throw new Error("WAIVER_TOO_MUCH");

        await tx.insert(hotelFolioCharges).values({
          restaurantId: restaurant.id,
          stayId: stay.id,
          roomId: stay.roomId,
          roomLabel: stay.roomLabel,
          kind: "adjustment",
          description: `Waiver/credit · ${waiverReason}`,
          quantity: 1,
          amount: -waiverAmount,
          isPaid: false,
        });

        charges = await tx
          .select()
          .from(hotelFolioCharges)
          .where(eq(hotelFolioCharges.stayId, stay.id));
        summary = summarizeFolio(charges);
      }

      if (summary.balance > 0) throw new Error("UNPAID");

      const now = new Date();
      const [closed] = await tx
        .update(hotelStays)
        .set({ status: "closed", closedAt: now })
        .where(eq(hotelStays.id, stay.id))
        .returning();

      if (stay.roomId) {
        await tx
          .update(hotelRooms)
          // Switching QR ordering off keeps the printed token/URL intact; the
          // room is not freed until housekeeping marks it available.
          .set({ status: "cleaning", qrEnabled: false })
          .where(
            and(
              eq(hotelRooms.id, stay.roomId),
              eq(hotelRooms.restaurantId, restaurant.id),
            ),
          );
      }

      return { summary, stay: closed };
    });

    return Response.json({
      ok: true,
      summary: result.summary,
      stay: serializeStay(result.stay),
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "NOT_FOUND") return apiError("Room bill not found.", 404);
      if (error.message === "ALREADY_CLOSED") {
        return apiError("This stay is already checked out.", 409);
      }
      if (error.message === "WAIVER_REASON") {
        return apiError("Add a reason for the waiver so it stays auditable.");
      }
      if (error.message === "WAIVER_TOO_MUCH") {
        return apiError("The waiver cannot be more than the outstanding balance.");
      }
      if (error.message === "UNPAID") {
        return apiError(
          "Settle the outstanding balance or record a waiver before checkout.",
          409,
        );
      }
    }
    console.error("Failed to check out", error);
    return apiError("We could not complete checkout. Please try again.", 500);
  }
}
