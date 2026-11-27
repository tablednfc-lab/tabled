import { and, count, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { menuCategories, menuItems } from "@/lib/db/schema";
import { apiError, requireApiRestaurant, requireApiUser } from "@/lib/api";

const createSchema = z.object({
  categoryId: z.string().min(1, "Choose a category."),
  name: z.string().trim().min(1, "Give the dish a name.").max(80),
  description: z.string().trim().max(300).optional().nullable(),
  price: z.number().int().min(0).max(100_000_000),
  imageUrl: z.string().trim().max(500).optional().nullable(),
  imagePublicId: z.string().trim().max(300).optional().nullable(),
  isVeg: z.boolean().optional(),
  isSpicy: z.boolean().optional(),
  isAvailable: z.boolean().optional(),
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
    return apiError("Send the dish as JSON.");
  }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Check the dish details.");
  }
  const data = parsed.data;

  try {
    const category = await db.query.menuCategories.findFirst({
      where: and(
        eq(menuCategories.id, data.categoryId),
        eq(menuCategories.restaurantId, restaurant.id),
      ),
    });
    if (!category) return apiError("Category not found.", 404);

    const [{ value: total }] = await db
      .select({ value: count() })
      .from(menuItems)
      .where(eq(menuItems.categoryId, data.categoryId));

    const [created] = await db
      .insert(menuItems)
      .values({
        restaurantId: restaurant.id,
        categoryId: data.categoryId,
        name: data.name,
        description: data.description || null,
        price: data.price,
        imageUrl: data.imageUrl || null,
        imagePublicId: data.imagePublicId || null,
        isVeg: data.isVeg ?? true,
        isSpicy: data.isSpicy ?? false,
        isAvailable: data.isAvailable ?? true,
        sortOrder: Number(total),
      })
      .returning();

    return Response.json({ item: created }, { status: 201 });
  } catch (error) {
    console.error("Failed to create menu item", error);
    return apiError("We could not add the dish. Please try again.", 500);
  }
}
