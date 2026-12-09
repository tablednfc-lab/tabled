import { z } from "zod";
import { apiError, requireApiRestaurant, requireApiUser } from "@/lib/api";
import {
  InventoryNotFoundError,
  recordStockMovement,
} from "@/lib/inventory";
import {
  InventoryValidationError,
  isInventoryUnit,
  type StockMovementType,
} from "@/lib/inventory-units";

const KIND_TO_TYPE: Record<string, StockMovementType> = {
  in: "in",
  out: "out",
  adjust: "adjust",
  wastage: "waste",
};

const bodySchema = z.object({
  inventoryItemId: z.string().min(1, "Choose an inventory item."),
  quantity: z.union([z.string(), z.number()]),
  unit: z
    .string()
    .refine(isInventoryUnit, "Choose a valid unit.")
    .optional()
    .nullable(),
  reason: z.string().trim().max(120).optional().nullable(),
  note: z.string().trim().max(500).optional().nullable(),
  reference: z.string().trim().max(200).optional().nullable(),
  purchaseDate: z.string().trim().max(40).optional().nullable(),
  idempotencyKey: z.string().trim().min(4).max(200).optional().nullable(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ kind: string }> },
) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } =
    await requireApiRestaurant(user.id);
  if (!restaurant) return restaurantError;

  const { kind } = await params;
  const type = KIND_TO_TYPE[kind];
  if (!type) {
    return apiError("Unknown stock operation.", 404);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Send the stock details as JSON.");
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Check the stock details.");
  }
  const data = parsed.data;

  const headerKey = request.headers.get("idempotency-key")?.trim();
  const idempotencyKey = headerKey || data.idempotencyKey?.trim() || null;

  try {
    const result = await recordStockMovement({
      restaurantId: restaurant.id,
      userId: user.id,
      inventoryItemId: data.inventoryItemId,
      type,
      quantity: data.quantity,
      unit: data.unit ?? null,
      reason: data.reason ?? null,
      note: data.note ?? null,
      reference: data.reference ?? null,
      idempotencyKey,
      purchaseDate: type === "in" ? data.purchaseDate ?? null : null,
    });

    return Response.json(
      {
        duplicate: result.duplicate,
        movement: result.movement,
        currentQuantity: result.currentQuantity,
      },
      { status: result.duplicate ? 200 : 201 },
    );
  } catch (error) {
    if (error instanceof InventoryNotFoundError) {
      return apiError(error.message, 404);
    }
    if (error instanceof InventoryValidationError) {
      return apiError(error.message, error.status);
    }
    console.error("Failed to record stock movement", error);
    return apiError("We could not record the stock change. Please try again.", 500);
  }
}
