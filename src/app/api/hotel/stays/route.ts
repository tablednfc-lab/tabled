import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { hotelFolioCharges, hotelStays } from "@/lib/db/schema";
import { apiError, requireApiHotelRestaurant, requireApiUser } from "@/lib/api";
import { summarizeFolio } from "@/lib/hotel-folio";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } = await requireApiHotelRestaurant(
    user.id,
  );
  if (!restaurant) return restaurantError;

  const filter = new URL(request.url).searchParams.get("filter") ?? "open";

  try {
    const stays = await db.query.hotelStays.findMany({
      where:
        filter === "all"
          ? eq(hotelStays.restaurantId, restaurant.id)
          : and(
              eq(hotelStays.restaurantId, restaurant.id),
              eq(hotelStays.status, "open"),
            ),
      orderBy: [desc(hotelStays.openedAt)],
      limit: 100,
      with: { charges: true },
    });

    return Response.json({
      stays: stays.map((stay) => {
        const summary = summarizeFolio(stay.charges);
        return {
          id: stay.id,
          roomId: stay.roomId,
          roomLabel: stay.roomLabel,
          guestName: stay.guestName,
          guestPhone: stay.guestPhone,
          status: stay.status,
          openedAt: stay.openedAt.toISOString(),
          closedAt: stay.closedAt ? stay.closedAt.toISOString() : null,
          ...summary,
        };
      }),
    });
  } catch (error) {
    console.error("Failed to load stays", error);
    return apiError("We could not load room bills. Please try again.", 500);
  }
}
