import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { hotelRequests, orders } from "@/lib/db/schema";
import { apiError } from "@/lib/api";
import { getOpenStayForRoom, getRoomByToken } from "@/lib/hotel-data";
import { isOrderStatus } from "@/lib/order-status";
import { isRequestStatus } from "@/lib/hotel";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  try {
    const found = await getRoomByToken(token);
    if (!found) return apiError("This QR code is no longer active.", 404);
    const { room, restaurant } = found;

    const stay = await getOpenStayForRoom(room.id);
    if (!stay) {
      return Response.json({ orders: [], requests: [] });
    }

    const [orderRows, requestRows] = await Promise.all([
      db.query.orders.findMany({
        where: and(
          eq(orders.restaurantId, restaurant.id),
          eq(orders.roomId, room.id),
          eq(orders.orderType, "room-service"),
          eq(orders.stayId, stay.id),
        ),
        orderBy: [desc(orders.createdAt)],
        limit: 30,
        with: { items: true },
      }),
      db.query.hotelRequests.findMany({
        where: eq(hotelRequests.stayId, stay.id),
        orderBy: [desc(hotelRequests.createdAt)],
        limit: 30,
      }),
    ]);

    return Response.json({
      orders: orderRows.map((order) => ({
        id: order.id,
        status: isOrderStatus(order.status) ? order.status : "pending",
        total: order.total,
        note: order.note,
        createdAt: order.createdAt.toISOString(),
        items: order.items.map((item) => ({
          name: item.name,
          quantity: item.quantity,
          price: item.price,
        })),
      })),
      requests: requestRows.map((row) => ({
        id: row.id,
        serviceName: row.serviceName,
        quantity: row.quantity,
        note: row.note,
        status: isRequestStatus(row.status) ? row.status : "pending",
        isPaid: row.isPaid,
        amount: row.amount,
        createdAt: row.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("Failed to load guest status", error);
    return apiError("We could not load your orders. Please try again.", 500);
  }
}
