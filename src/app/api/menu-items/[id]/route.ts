import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { menuCategories, menuItems } from "@/lib/db/schema";
import { apiError, requireApiRestaurant, requireApiUser } from "@/lib/api";

const updateSchema = z.object({
  categoryId: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(300).optional().nullable(),
  price: z.number().int().min(0).max(100_000_000).optional(),
  imageUrl: z.string().trim().max(500).optional().nullable(),
  imagePublicId: z.string().trim().max(300).optional().nullable(),
  isVeg: z.boolean().optional(),
  isSpicy: z.boolean().optional(),
  isAvailable: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } = await requireApiRestaurant(user.id);
  if (!restaurant) return restaurantError;

  const { id } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Send the changes as JSON.");
  }
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Check the dish details.");
  }
  if (Object.keys(parsed.data).length === 0) {
    return apiError("Nothing to update.");
  }

  try {
    if (parsed.data.categoryId) {
      const category = await db.query.menuCategories.findFirst({
        where: and(
          eq(menuCategories.id, parsed.data.categoryId),
          eq(menuCategories.restaurantId, restaurant.id),
        ),
      });
      if (!category) return apiError("Category not found.", 404);
    }

    const [updated] = await db
      .update(menuItems)
      .set(parsed.data)
      .where(
        and(eq(menuItems.id, id), eq(menuItems.restaurantId, restaurant.id)),
      )
      .returning();
    if (!updated) return apiError("Dish not found.", 404);
    return Response.json({ item: updated });
  } catch (error) {
    console.error("Failed to update menu item", error);
    return apiError("We could not save the dish. Please try again.", 500);
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } = await requireApiRestaurant(user.id);
  if (!restaurant) return restaurantError;

  const { id } = await params;
  try {
    const [deleted] = await db
      .delete(menuItems)
      .where(
        and(eq(menuItems.id, id), eq(menuItems.restaurantId, restaurant.id)),
      )
      .returning({ id: menuItems.id });
    if (!deleted) return apiError("Dish not found.", 404);
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Failed to delete menu item", error);
    return apiError("We could not delete the dish. Please try again.", 500);
  }
}
