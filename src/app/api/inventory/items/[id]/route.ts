import { and, count, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { inventoryItems, stockMovements } from "@/lib/db/schema";
import { apiError, requireApiRestaurant, requireApiUser } from "@/lib/api";
import {
  InventoryNotFoundError,
  getInventoryItem,
  isUniqueViolation,
  toItemDto,
} from "@/lib/inventory";
import {
  InventoryValidationError,
  formatQuantity,
  isInventoryUnit,
  parseQuantity,
} from "@/lib/inventory-units";

const updateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  sku: z.string().trim().max(64).optional().nullable(),
  category: z.string().trim().min(1).max(80).optional(),
  unit: z
    .string()
    .refine(isInventoryUnit, "Choose a valid unit.")
    .optional(),
  reorderLevel: z.union([z.string(), z.number()]).optional().nullable(),
  unitCost: z.number().int().min(0).max(2_000_000_000).optional().nullable(),
});

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } =
    await requireApiRestaurant(user.id);
  if (!restaurant) return restaurantError;

  const { id } = await params;
  try {
    const item = await getInventoryItem(restaurant.id, id);
    return Response.json({ item });
  } catch (error) {
    if (error instanceof InventoryNotFoundError) {
      return apiError(error.message, 404);
    }
    console.error("Failed to load inventory item", error);
    return apiError("We could not load the item.", 500);
  }
}

export async function PATCH(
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
    return apiError("Send the changes as JSON.");
  }
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Check the item details.");
  }
  const data = parsed.data;

  try {
    const [existing] = await db
      .select()
      .from(inventoryItems)
      .where(
        and(
          eq(inventoryItems.id, id),
          eq(inventoryItems.restaurantId, restaurant.id),
        ),
      )
      .limit(1);
    if (!existing) return apiError("Inventory item not found.", 404);

    if (data.unit && data.unit !== existing.unit) {
      const [{ value: movements }] = await db
        .select({ value: count() })
        .from(stockMovements)
        .where(eq(stockMovements.inventoryItemId, existing.id));
      if (Number(movements) > 0) {
        return apiError(
          "The unit cannot be changed after stock history exists. Create a new item instead.",
          409,
        );
      }
    }

    const updates: Partial<typeof inventoryItems.$inferInsert> = {};
    if (data.name !== undefined) updates.name = data.name;
    if (data.sku !== undefined) updates.sku = data.sku?.trim() || null;
    if (data.category !== undefined) updates.category = data.category;
    if (data.unit !== undefined) updates.unit = data.unit;
    if (data.unitCost !== undefined) updates.unitCost = data.unitCost;
    if (data.reorderLevel !== undefined) {
      if (data.reorderLevel === null) {
        updates.reorderLevel = "0.000";
      } else {
        const scaled = parseQuantity(data.reorderLevel, "Reorder level");
        if (scaled < 0n) {
          return apiError("Reorder level cannot be negative.");
        }
        updates.reorderLevel = formatQuantity(scaled);
      }
    }
    updates.updatedAt = new Date();

    const [updated] = await db
      .update(inventoryItems)
      .set(updates)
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
    if (isUniqueViolation(error)) {
      return apiError("An item with this SKU already exists.", 409);
    }
    if (error instanceof InventoryValidationError) {
      return apiError(error.message, error.status);
    }
    console.error("Failed to update inventory item", error);
    return apiError("We could not update the item. Please try again.", 500);
  }
}
