import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { hotelFolioCharges, hotelRooms, hotelStays } from "@/lib/db/schema";
import { apiError, requireApiHotelRestaurant, requireApiUser } from "@/lib/api";
import { summarizeFolio } from "@/lib/hotel-folio";

/**
 * Complete checkout for a stay. Only allowed once the folio is fully paid, so
 * the room is never freed with money outstanding. This is the ONLY place a room
 * returns to `available` automatically — never on payment alone.
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ stayId: string }> },
) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } = await requireApiHotelRestaurant(
    user.id,
  );
  if (!restaurant) return restaurantError;

  const { stayId } = await params;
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

      const charges = await tx
        .select()
        .from(hotelFolioCharges)
        .where(eq(hotelFolioCharges.stayId, stay.id));
      const summary = summarizeFolio(charges);
      if (summary.balance > 0) throw new Error("UNPAID");

      const now = new Date();
      await tx
        .update(hotelStays)
        .set({ status: "closed", closedAt: now })
        .where(eq(hotelStays.id, stay.id));

      if (stay.roomId) {
        await tx
          .update(hotelRooms)
          .set({ status: "available" })
          .where(
            and(
              eq(hotelRooms.id, stay.roomId),
              eq(hotelRooms.restaurantId, restaurant.id),
            ),
          );
      }

      return summary;
    });

    return Response.json({ ok: true, summary: result });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "NOT_FOUND") return apiError("Room bill not found.", 404);
      if (error.message === "ALREADY_CLOSED") {
        return apiError("This stay is already checked out.", 409);
      }
      if (error.message === "UNPAID") {
        return apiError("Settle the outstanding balance before checkout.", 409);
      }
    }
    console.error("Failed to check out", error);
    return apiError("We could not complete checkout. Please try again.", 500);
  }
}
