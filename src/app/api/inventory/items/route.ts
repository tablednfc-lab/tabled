import { z } from "zod";
import { db } from "@/lib/db";
import { inventoryItems } from "@/lib/db/schema";
import { apiError, requireApiRestaurant, requireApiUser } from "@/lib/api";
import {
  isUniqueViolation,
  listInventoryItems,
  toItemDto,
} from "@/lib/inventory";
import {
  InventoryValidationError,
  formatQuantity,
  isInventoryUnit,
  parseQuantity,
} from "@/lib/inventory-units";

const UNIT_MESSAGE =
  "Unit must be one of kg, g, litre, ml, piece, packet, bottle, box, dozen.";

const createSchema = z.object({
  name: z.string().trim().min(1, "Give the item a name.").max(120),
  sku: z.string().trim().max(64).optional().nullable(),
  category: z.string().trim().min(1, "Choose a category.").max(80),
  unit: z.string().refine(isInventoryUnit, UNIT_MESSAGE),
  reorderLevel: z.union([z.string(), z.number()]).optional().nullable(),
  unitCost: z.number().int().min(0).max(2_000_000_000).optional().nullable(),
});

export async function GET(request: Request) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } =
    await requireApiRestaurant(user.id);
  if (!restaurant) return restaurantError;

  const statusParam = new URL(request.url).searchParams.get("status");
  const status =
    statusParam === "inactive" || statusParam === "all"
      ? statusParam
      : "active";

  const items = await listInventoryItems(restaurant.id, status);
  return Response.json({ items });
}

export async function POST(request: Request) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } =
    await requireApiRestaurant(user.id);
  if (!restaurant) return restaurantError;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Send the item details as JSON.");
  }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Check the item details.");
  }
  const data = parsed.data;

  try {
    let reorderLevel = "0.000";
    if (data.reorderLevel !== undefined && data.reorderLevel !== null) {
      const scaled = parseQuantity(data.reorderLevel, "Reorder level");
      if (scaled < 0n) {
        return apiError("Reorder level cannot be negative.");
      }
      reorderLevel = formatQuantity(scaled);
    }

    const [created] = await db
      .insert(inventoryItems)
      .values({
        restaurantId: restaurant.id,
        name: data.name,
        sku: data.sku?.trim() || null,
        category: data.category,
        unit: data.unit,
        reorderLevel,
        unitCost: data.unitCost ?? null,
      })
      .returning();

    return Response.json({ item: toItemDto(created) }, { status: 201 });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return apiError("An item with this SKU already exists.", 409);
    }
    if (error instanceof InventoryValidationError) {
      return apiError(error.message, error.status);
    }
    console.error("Failed to create inventory item", error);
    return apiError("We could not add the item. Please try again.", 500);
  }
}
