import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { inventoryItems } from "@/lib/db/schema";
import { apiError, requireApiRestaurant, requireApiUser } from "@/lib/api";
import { toItemDto } from "@/lib/inventory";

const bodySchema = z.object({ active: z.boolean() });

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } =
    await requireApiRestaurant(user.id);
  if (!restaurant) return restaurantError;

  const { id } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Send whether the item should be active.");
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return apiError("Send whether the item should be active.");
  }

  try {
    const [updated] = await db
      .update(inventoryItems)
      .set({ isActive: parsed.data.active, updatedAt: new Date() })
      .where(
        and(
          eq(inventoryItems.id, id),
          eq(inventoryItems.restaurantId, restaurant.id),
        ),
      )
      .returning();
    if (!updated) return apiError("Inventory item not found.", 404);
    return Response.json({ item: toItemDto(updated) });
  } catch (error) {
    console.error("Failed to change inventory item status", error);
    return apiError("We could not update the item. Please try again.", 500);
  }
}
