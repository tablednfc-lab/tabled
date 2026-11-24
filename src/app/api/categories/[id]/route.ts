import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { menuCategories } from "@/lib/db/schema";
import { apiError, requireApiRestaurant, requireApiUser } from "@/lib/api";

const updateSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  sortOrder: z.number().int().min(0).max(1000).optional(),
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
    return apiError(parsed.error.issues[0]?.message ?? "Check the category.");
  }
  if (Object.keys(parsed.data).length === 0) {
    return apiError("Nothing to update.");
  }

  try {
    const [updated] = await db
      .update(menuCategories)
      .set(parsed.data)
      .where(
        and(
          eq(menuCategories.id, id),
          eq(menuCategories.restaurantId, restaurant.id),
        ),
      )
      .returning();
    if (!updated) return apiError("Category not found.", 404);
    return Response.json({ category: updated });
  } catch (error) {
    console.error("Failed to update category", error);
    return apiError("We could not save the category. Please try again.", 500);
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
      .delete(menuCategories)
      .where(
        and(
          eq(menuCategories.id, id),
          eq(menuCategories.restaurantId, restaurant.id),
        ),
      )
      .returning({ id: menuCategories.id });
    if (!deleted) return apiError("Category not found.", 404);
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Failed to delete category", error);
    return apiError("We could not delete the category. Please try again.", 500);
  }
}
