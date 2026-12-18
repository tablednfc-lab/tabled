import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { hotelFolioCharges, hotelStays } from "@/lib/db/schema";
import { apiError, requireApiHotelRestaurant, requireApiUser } from "@/lib/api";
import { FOLIO_PAYMENT_METHODS } from "@/lib/hotel";
import { summarizeFolio } from "@/lib/hotel-folio";

const payloadSchema = z.object({
  paymentMethod: z.enum(FOLIO_PAYMENT_METHODS),
});

/**
 * Mark every outstanding charge on a stay as paid with a manual payment method
 * (cash / UPI / card). No payment gateway is involved — this records what the
 * owner collected at the desk.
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
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Choose how the guest paid.");
  }
  const parsed = payloadSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("Choose how the guest paid (cash, UPI or card).");
  }
  const { paymentMethod } = parsed.data;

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

      const now = new Date();
      await tx
        .update(hotelFolioCharges)
        .set({ isPaid: true, paidAt: now, paymentMethod })
        .where(
          and(
            eq(hotelFolioCharges.stayId, stay.id),
            eq(hotelFolioCharges.isPaid, false),
            // Waivers/credits already reduced the bill — never mark them paid.
            ne(hotelFolioCharges.kind, "adjustment"),
          ),
        );

      const charges = await tx
        .select()
        .from(hotelFolioCharges)
        .where(eq(hotelFolioCharges.stayId, stay.id));

      return summarizeFolio(charges);
    });

    return Response.json({ summary: result });
  } catch (error) {
    if (error instanceof Error && error.message === "NOT_FOUND") {
      return apiError("Room bill not found.", 404);
    }
    console.error("Failed to settle folio", error);
    return apiError("We could not record the payment. Please try again.", 500);
  }
}
