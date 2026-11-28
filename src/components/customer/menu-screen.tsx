import { notFound } from "next/navigation";
import { MenuClient } from "@/components/customer/menu-client";
import {
  getOrderForRestaurant,
  getRestaurantBySlug,
  getTableByCode,
} from "@/lib/menu-data";
import { isOrderStatus } from "@/lib/order-status";

export async function MenuScreen({
  slug,
  tableCode,
  orderId,
}: {
  slug: string;
  tableCode?: string;
  orderId?: string;
}) {
  const restaurant = await getRestaurantBySlug(slug);
  if (!restaurant) notFound();

  const table = tableCode
    ? await getTableByCode(restaurant.id, tableCode)
    : undefined;
  if (tableCode && !table) notFound();

  const existingOrder = orderId
    ? await getOrderForRestaurant(restaurant.id, orderId)
    : undefined;

  const categories = restaurant.categories
    .filter((category) => category.items.length > 0)
    .map((category) => ({
    id: category.id,
    name: category.name,
      items: category.items.map((item) => ({
        id: item.id,
        name: item.name,
        description: item.description,
        price: item.price,
        imageUrl: item.imageUrl,
        isAvailable: item.isAvailable,
        isVeg: item.isVeg,
        isSpicy: item.isSpicy,
      })),
    }));

  return (
    <MenuClient
      restaurant={{
        id: restaurant.id,
        name: restaurant.name,
        slug: restaurant.slug,
        tagline: restaurant.tagline,
        description: restaurant.description,
        coverUrl: restaurant.coverUrl,
        logoUrl: restaurant.logoUrl,
        address: restaurant.address,
        phone: restaurant.phone,
        currency: restaurant.currency,
        taxPercent: restaurant.taxPercent,
        theme: restaurant.theme,
      }}
      categories={categories}
      acceptingOrders={restaurant.isActive}
      table={table ? { id: table.id, label: table.label, code: table.code } : null}
      existingOrder={
        existingOrder
          ? {
              id: existingOrder.id,
              status: isOrderStatus(existingOrder.status)
                ? existingOrder.status
                : "pending",
              tableLabel: existingOrder.tableLabel,
              customerName: existingOrder.customerName,
              note: existingOrder.note,
              subtotal: existingOrder.subtotal,
              tax: existingOrder.tax,
              total: existingOrder.total,
              items: existingOrder.items.map((item) => ({
                id: item.id,
                name: item.name,
                price: item.price,
                quantity: item.quantity,
              })),
            }
          : null
      }
      canAddToOrder={
        existingOrder ? existingOrder.status === "pending" : false
      }
    />
  );
}
