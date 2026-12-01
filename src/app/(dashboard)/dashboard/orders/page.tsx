import type { Metadata } from "next";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { orders } from "@/lib/db/schema";
import { requireRestaurant } from "@/lib/session";
import { isOrderStatus } from "@/lib/order-status";
import { OrdersBoard, type BoardOrder } from "@/components/dashboard/orders-board";

export const metadata: Metadata = { title: "Live orders" };

export default async function OrdersPage() {
  const { restaurant } = await requireRestaurant();

  const rows = await db.query.orders.findMany({
    where: and(
      eq(orders.restaurantId, restaurant.id),
      inArray(orders.status, ["pending", "preparing", "served"]),
    ),
    orderBy: [asc(orders.createdAt)],
    limit: 100,
    with: { items: true },
  });

  const initialOrders: BoardOrder[] = rows.map((order) => ({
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
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    items: order.items.map((item) => ({
      id: item.id,
      name: item.name,
      price: item.price,
      quantity: item.quantity,
    })),
  }));

  return <OrdersBoard currency={restaurant.currency} initialOrders={initialOrders} />;
}
