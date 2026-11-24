import { count, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { menuCategories } from "@/lib/db/schema";
import { apiError, requireApiRestaurant, requireApiUser } from "@/lib/api";

const createSchema = z.object({
  name: z.string().trim().min(1, "Give the category a name.").max(60),
});

export async function POST(request: Request) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } = await requireApiRestaurant(user.id);
  if (!restaurant) return restaurantError;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Send the category as JSON.");
  }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Check the category name.");
  }

  try {
    const [{ value: total }] = await db
      .select({ value: count() })
      .from(menuCategories)
      .where(eq(menuCategories.restaurantId, restaurant.id));

    const [created] = await db
      .insert(menuCategories)
      .values({
        restaurantId: restaurant.id,
        name: parsed.data.name,
        sortOrder: Number(total),
      })
      .returning();

    return Response.json({ category: created }, { status: 201 });
  } catch (error) {
    console.error("Failed to create category", error);
    return apiError("We could not add the category. Please try again.", 500);
  }
}


