import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { restaurants } from "@/lib/db/schema";
import { apiError } from "@/lib/api";
import { getOrderForRestaurant } from "@/lib/menu-data";
import { isOrderStatus } from "@/lib/order-status";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const slug = new URL(request.url).searchParams.get("slug");
  if (!slug) return apiError("Missing restaurant.", 400);

  try {
    const restaurant = await db.query.restaurants.findFirst({
      where: eq(restaurants.slug, slug),
    });
    if (!restaurant) return apiError("Restaurant not found.", 404);

    const order = await getOrderForRestaurant(restaurant.id, id);
    if (!order) return apiError("Order not found.", 404);

    return Response.json({
      order: {
        id: order.id,
        status: isOrderStatus(order.status) ? order.status : "pending",
        tableLabel: order.tableLabel,
        customerName: order.customerName,
        note: order.note,
        subtotal: order.subtotal,
        tax: order.tax,
        total: order.total,
        createdAt: order.createdAt.toISOString(),
        items: order.items.map((item) => ({
          id: item.id,
          name: item.name,
          price: item.price,
          quantity: item.quantity,
        })),
        restaurant: {
          name: restaurant.name,
          slug: restaurant.slug,
          currency: restaurant.currency,
        },
      },
    });
  } catch (error) {
    console.error("Failed to load order", error);
    return apiError("We could not load this order. Please try again.", 500);
  }
}
