import type { Metadata } from "next";
import { asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { menuCategories, menuItems } from "@/lib/db/schema";
import { requireRestaurant } from "@/lib/session";
import { MenuManager } from "@/components/dashboard/menu-manager";

export const metadata: Metadata = { title: "Menu" };

export default async function MenuPage() {
  const { restaurant } = await requireRestaurant();

  const categories = await db.query.menuCategories.findMany({
    where: eq(menuCategories.restaurantId, restaurant.id),
    orderBy: [asc(menuCategories.sortOrder), asc(menuCategories.createdAt)],
    with: {
      items: {
        orderBy: [asc(menuItems.sortOrder), asc(menuItems.createdAt)],
      },
    },
  });

  return (
    <MenuManager
      currency={restaurant.currency}
      initialCategories={categories.map((category) => ({
        id: category.id,
        name: category.name,
        items: category.items.map((item) => ({
          id: item.id,
          categoryId: item.categoryId,
          name: item.name,
          description: item.description,
          price: item.price,
          imageUrl: item.imageUrl,
          imagePublicId: item.imagePublicId,
          isVeg: item.isVeg,
          isSpicy: item.isSpicy,
          isAvailable: item.isAvailable,
        })),
      }))}
    />
  );
}
