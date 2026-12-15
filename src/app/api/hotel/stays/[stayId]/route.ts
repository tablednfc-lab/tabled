import { and, asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { hotelFolioCharges, hotelStays } from "@/lib/db/schema";
import { apiError, requireApiHotelRestaurant, requireApiUser } from "@/lib/api";
import { summarizeFolio } from "@/lib/hotel-folio";

export const dynamic = "force-dynamic";

export async function GET(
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
    const stay = await db.query.hotelStays.findFirst({
      where: and(
        eq(hotelStays.id, stayId),
        eq(hotelStays.restaurantId, restaurant.id),
      ),
    });
    if (!stay) return apiError("Room bill not found.", 404);

    const charges = await db.query.hotelFolioCharges.findMany({
      where: eq(hotelFolioCharges.stayId, stay.id),
      orderBy: [asc(hotelFolioCharges.createdAt)],
    });

    return Response.json({
      stay: {
        id: stay.id,
        roomId: stay.roomId,
        roomLabel: stay.roomLabel,
        guestName: stay.guestName,
        guestPhone: stay.guestPhone,
        status: stay.status,
        openedAt: stay.openedAt.toISOString(),
        closedAt: stay.closedAt ? stay.closedAt.toISOString() : null,
      },
      charges: charges.map((charge) => ({
        id: charge.id,
        kind: charge.kind,
        description: charge.description,
        quantity: charge.quantity,
        amount: charge.amount,
        isPaid: charge.isPaid,
        paidAt: charge.paidAt ? charge.paidAt.toISOString() : null,
        paymentMethod: charge.paymentMethod,
        createdAt: charge.createdAt.toISOString(),
      })),
      summary: summarizeFolio(charges),
    });
  } catch (error) {
    console.error("Failed to load folio", error);
    return apiError("We could not load the room bill. Please try again.", 500);
  }
}
