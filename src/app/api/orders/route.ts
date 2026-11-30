import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { orders } from "@/lib/db/schema";
import { apiError, requireApiRestaurant, requireApiUser } from "@/lib/api";
import { isOrderStatus } from "@/lib/order-status";

export const dynamic = "force-dynamic";

const OPEN_STATUSES = ["pending", "preparing", "served"];

export async function GET(request: Request) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } = await requireApiRestaurant(user.id);
  if (!restaurant) return restaurantError;

  const filter = new URL(request.url).searchParams.get("filter") ?? "open";

  try {
    const rows = await db.query.orders.findMany({
      where:
        filter === "all"
          ? eq(orders.restaurantId, restaurant.id)
          : and(
              eq(orders.restaurantId, restaurant.id),
              inArray(orders.status, OPEN_STATUSES),
            ),
      orderBy: [desc(orders.createdAt)],
      limit: 100,
      with: { items: true },
    });

    return Response.json({
      orders: rows.map((order) => ({
        id: order.id,
        status: isOrderStatus(order.status) ? order.status : "pending",
        tableLabel: order.tableLabel,
        orderType: order.orderType,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        deliveryAddress: order.deliveryAddress,
        note: order.note,
        subtotal: order.subtotal,
        tax: order.tax,
        total: order.total,
        paymentMethod: order.paymentMethod,
        createdAt: order.createdAt.toISOString(),
        updatedAt: order.updatedAt.toISOString(),
        items: order.items.map((item) => ({
          id: item.id,
          name: item.name,
          price: item.price,
          quantity: item.quantity,
        })),
      })),
    });
  } catch (error) {
    console.error("Failed to load orders", error);
    return apiError("We could not load orders. Please try again.", 500);
  }
}
