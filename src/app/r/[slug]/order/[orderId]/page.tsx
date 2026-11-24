import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OrderTracker, type TrackedOrder } from "@/components/customer/order-tracker";
import { getOrderForRestaurant, getRestaurantBySlug } from "@/lib/menu-data";
import { isOrderStatus } from "@/lib/order-status";

export const metadata: Metadata = { title: "Your order" };

export default async function OrderStatusPage({
  params,
}: {
  params: Promise<{ slug: string; orderId: string }>;
}) {
  const { slug, orderId } = await params;
  const restaurant = await getRestaurantBySlug(slug);
  if (!restaurant) notFound();

  const order = await getOrderForRestaurant(restaurant.id, orderId);
  if (!order) notFound();

  const initialOrder: TrackedOrder = {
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
  };

  return (
    <OrderTracker initialOrder={initialOrder} tableCode={order.table?.code ?? null} />
  );
}

export const dynamic = "force-dynamic";
