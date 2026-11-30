import { notFound } from "next/navigation";
import { MenuClient } from "@/components/customer/menu-client";
import { getRestaurantBySlug, getTableByCode } from "@/lib/menu-data";
import { findOpenSessionForTable, findOrderForSession } from "@/lib/dining";

export async function MenuScreen({
  slug,
  tableCode,
}: {
  slug: string;
  tableCode?: string;
}) {
  const restaurant = await getRestaurantBySlug(slug);
  if (!restaurant) notFound();

  const table = tableCode
    ? await getTableByCode(restaurant.id, tableCode)
    : undefined;
  if (tableCode && !table) notFound();

  let orderingOpen = false;
  let existingBill: {
    orderId: string;
    items: { id: string; name: string; price: number; quantity: number }[];
    subtotal: number;
    tax: number;
    total: number;
  } | null = null;

  if (table) {
    const session = await findOpenSessionForTable(restaurant.id, table.id);
    orderingOpen = Boolean(session);
    if (session) {
      const order = await findOrderForSession(session.id);
      if (order) {
        existingBill = {
          orderId: order.id,
          items: order.items.map((item) => ({
            id: item.id,
            name: item.name,
            price: item.price,
            quantity: item.quantity,
          })),
          subtotal: order.subtotal,
          tax: order.tax,
          total: order.total,
        };
      }
    }
  }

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
      acceptTakeaway={restaurant.acceptTakeaway}
      acceptDelivery={restaurant.acceptDelivery}
      table={table ? { id: table.id, label: table.label, code: table.code } : null}
      orderingOpen={orderingOpen}
      existingBill={existingBill}
    />
  );
}
