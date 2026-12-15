import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { hotelRequests } from "@/lib/db/schema";
import { apiError, requireApiHotelRestaurant, requireApiUser } from "@/lib/api";
import { isRequestStatus } from "@/lib/hotel";

export const dynamic = "force-dynamic";

const OPEN_STATUSES = ["pending", "accepted", "in_progress"];

export async function GET(request: Request) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } = await requireApiHotelRestaurant(
    user.id,
  );
  if (!restaurant) return restaurantError;

  const filter = new URL(request.url).searchParams.get("filter") ?? "open";

  try {
    const rows = await db.query.hotelRequests.findMany({
      where:
        filter === "all"
          ? eq(hotelRequests.restaurantId, restaurant.id)
          : and(
              eq(hotelRequests.restaurantId, restaurant.id),
              inArray(hotelRequests.status, OPEN_STATUSES),
            ),
      orderBy: [desc(hotelRequests.createdAt)],
      limit: 100,
    });

    return Response.json({
      requests: rows.map((row) => ({
        id: row.id,
        roomId: row.roomId,
        roomLabel: row.roomLabel,
        stayId: row.stayId,
        serviceName: row.serviceName,
        isPaid: row.isPaid,
        amount: row.amount,
        quantity: row.quantity,
        note: row.note,
        status: isRequestStatus(row.status) ? row.status : "pending",
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("Failed to load hotel requests", error);
    return apiError("We could not load requests. Please try again.", 500);
  }
}
