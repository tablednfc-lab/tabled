import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db } from "./db";
import {
  menuCategories,
  menuItems,
  orders,
  restaurantTables,
  restaurants,
} from "./db/schema";

export async function getRestaurantBySlug(slug: string) {
  return db.query.restaurants.findFirst({
    where: eq(restaurants.slug, slug),
    with: {
      categories: {
        orderBy: [asc(menuCategories.sortOrder), asc(menuCategories.createdAt)],
        with: {
          items: {
            orderBy: [asc(menuItems.sortOrder), asc(menuItems.createdAt)],
          },
        },
      },
    },
  });
}

export async function getTableByCode(restaurantId: string, code: string) {
  return db.query.restaurantTables.findFirst({
    where: and(
      eq(restaurantTables.restaurantId, restaurantId),
      eq(restaurantTables.code, code),
    ),
  });
}

export async function getOrderForRestaurant(
  restaurantId: string,
  orderId: string,
) {
  return db.query.orders.findFirst({
    where: and(eq(orders.id, orderId), eq(orders.restaurantId, restaurantId)),
    with: { items: true, table: true },
  });
}
