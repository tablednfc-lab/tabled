import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { restaurantTables } from "@/lib/db/schema";
import { apiError, requireApiRestaurant, requireApiUser } from "@/lib/api";
import { slugify } from "@/lib/slug";

const updateSchema = z.object({
  label: z.string().trim().min(1).max(40).optional(),
  code: z.string().trim().optional(),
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
    return apiError(parsed.error.issues[0]?.message ?? "Check the table details.");
  }
  if (Object.keys(parsed.data).length === 0) {
    return apiError("Nothing to update.");
  }

  try {
    const changes: { label?: string; code?: string } = {};
    if (parsed.data.label !== undefined) changes.label = parsed.data.label;
    if (parsed.data.code !== undefined) {
      const code = slugify(parsed.data.code);
      if (code.length < 1) return apiError("Use letters or numbers for the code.");
      const taken = await db.query.restaurantTables.findFirst({
        where: and(
          eq(restaurantTables.restaurantId, restaurant.id),
          eq(restaurantTables.code, code),
          ne(restaurantTables.id, id),
        ),
      });
      if (taken) return apiError("Another table already uses that code.");
      changes.code = code;
    }

    const [updated] = await db
      .update(restaurantTables)
      .set(changes)
      .where(
        and(
          eq(restaurantTables.id, id),
          eq(restaurantTables.restaurantId, restaurant.id),
        ),
      )
      .returning();
    if (!updated) return apiError("Table not found.", 404);
    return Response.json({ table: updated });
  } catch (error) {
    console.error("Failed to update table", error);
    return apiError("We could not save the table. Please try again.", 500);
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
      .delete(restaurantTables)
      .where(
        and(
          eq(restaurantTables.id, id),
          eq(restaurantTables.restaurantId, restaurant.id),
        ),
      )
      .returning({ id: restaurantTables.id });
    if (!deleted) return apiError("Table not found.", 404);
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Failed to delete table", error);
    return apiError("We could not delete the table. Please try again.", 500);
  }
}
