import "server-only";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  lt,
  lte,
} from "drizzle-orm";
import { sql } from "drizzle-orm";
import { db } from "./db";
import { inventoryItems, stockMovements } from "./db/schema";
import {
  InventoryValidationError,
  STOCK_OUT_REASONS,
  aggregateValuation,
  computeStockChange,
  formatQuantity,
  isInventoryUnit,
  isStockMovementType,
  isStockOutReason,
  istDayBounds,
  normalizeQuantity,
  parseIstDateOnly,
  parseQuantity,
  stockStatus,
  valuationPaise,
  type InventoryUnit,
  type StockMovementType,
} from "./inventory-units";

export class InventoryNotFoundError extends InventoryValidationError {
  constructor(message = "Inventory item not found.") {
    super(message, 404);
    this.name = "InventoryNotFoundError";
  }
}

export function isUniqueViolation(error: unknown): boolean {
  const codeOf = (value: unknown): string | undefined =>
    typeof value === "object" && value !== null && "code" in value
      ? (value as { code?: string }).code
      : undefined;
  if (codeOf(error) === "23505") return true;
  // Drizzle wraps driver errors, exposing the pg error as `cause`.
  return (
    typeof error === "object" &&
    error !== null &&
    "cause" in error &&
    codeOf((error as { cause?: unknown }).cause) === "23505"
  );
}

function asUnit(value: string): InventoryUnit {
  return isInventoryUnit(value) ? value : (value as InventoryUnit);
}

export type InventoryItemDto = {
  id: string;
  name: string;
  sku: string | null;
  category: string;
  unit: string;
  currentQuantity: string;
  reorderLevel: string;
  unitCost: number | null;
  isActive: boolean;
  lowStock: boolean;
  outOfStock: boolean;
  valuePaise: number | null;
  createdAt: string;
  updatedAt: string;
};

export function toItemDto(
  row: typeof inventoryItems.$inferSelect,
): InventoryItemDto {
  const currentScaled = parseQuantity(row.currentQuantity, "Current quantity");
  const reorderScaled = parseQuantity(row.reorderLevel, "Reorder level");
  const { lowStock, outOfStock } = stockStatus(currentScaled, reorderScaled);
  const valuePaise =
    row.unitCost === null
      ? null
      : Number(valuationPaise(currentScaled, BigInt(row.unitCost)));
  return {
    id: row.id,
    name: row.name,
    sku: row.sku,
    category: row.category,
    unit: row.unit,
    currentQuantity: formatQuantity(currentScaled),
    reorderLevel: formatQuantity(reorderScaled),
    unitCost: row.unitCost,
    isActive: row.isActive,
    lowStock,
    outOfStock,
    valuePaise,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export type MovementDto = {
  id: string;
  inventoryItemId: string;
  itemName: string;
  unit: string;
  type: StockMovementType;
  quantity: string;
  reason: string;
  note: string | null;
  reference: string | null;
  createdAt: string;
};

function toMovementDto(
  row: typeof stockMovements.$inferSelect,
  itemName: string,
  unit: string,
): MovementDto {
  return {
    id: row.id,
    inventoryItemId: row.inventoryItemId,
    itemName,
    unit,
    type: isStockMovementType(row.type) ? row.type : "adjust",
    quantity: formatQuantity(parseQuantity(row.quantity, "Movement quantity")),
    reason: row.reason,
    note: row.note,
    reference: row.reference,
    createdAt: row.createdAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------

export async function listInventoryItems(
  restaurantId: string,
  status: "active" | "inactive" | "all" = "active",
): Promise<InventoryItemDto[]> {
  const where =
    status === "all"
      ? eq(inventoryItems.restaurantId, restaurantId)
      : and(
          eq(inventoryItems.restaurantId, restaurantId),
          eq(inventoryItems.isActive, status === "active"),
        );
  const rows = await db
    .select()
    .from(inventoryItems)
    .where(where)
    .orderBy(asc(inventoryItems.name), asc(inventoryItems.createdAt));
  return rows.map(toItemDto);
}

export async function getInventoryItem(
  restaurantId: string,
  id: string,
): Promise<InventoryItemDto> {
  const [row] = await db
    .select()
    .from(inventoryItems)
    .where(
      and(
        eq(inventoryItems.id, id),
        eq(inventoryItems.restaurantId, restaurantId),
      ),
    )
    .limit(1);
  if (!row) throw new InventoryNotFoundError();
  return toItemDto(row);
}

// ---------------------------------------------------------------------------
// Stock movements
// ---------------------------------------------------------------------------

export type MovementFilters = {
  itemId?: string;
  type?: StockMovementType;
  types?: StockMovementType[];
  from?: Date;
  to?: Date;
  page?: number;
  pageSize?: number;
};

function buildMovementConditions(
  restaurantId: string,
  filters: MovementFilters,
) {
  const conditions = [eq(stockMovements.restaurantId, restaurantId)];
  if (filters.itemId) {
    conditions.push(eq(stockMovements.inventoryItemId, filters.itemId));
  }
  if (filters.type) {
    conditions.push(eq(stockMovements.type, filters.type));
  }
  if (filters.types && filters.types.length > 0) {
    conditions.push(inArray(stockMovements.type, filters.types));
  }
  if (filters.from) {
    conditions.push(gte(stockMovements.createdAt, filters.from));
  }
  if (filters.to) {
    conditions.push(lte(stockMovements.createdAt, filters.to));
  }
  return and(...conditions);
}

export async function listStockMovements(
  restaurantId: string,
  filters: MovementFilters = {},
): Promise<{
  movements: MovementDto[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}> {
  const page = Math.max(1, Math.floor(filters.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(filters.pageSize ?? 25)));
  const where = buildMovementConditions(restaurantId, filters);

  const [totalRow] = await db
    .select({ value: count() })
    .from(stockMovements)
    .where(where);
  const total = Number(totalRow?.value ?? 0);

  const rows = await db
    .select({
      movement: stockMovements,
      itemName: inventoryItems.name,
      unit: inventoryItems.unit,
    })
    .from(stockMovements)
    .innerJoin(
      inventoryItems,
      eq(stockMovements.inventoryItemId, inventoryItems.id),
    )
    .where(where)
    .orderBy(desc(stockMovements.createdAt), desc(stockMovements.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return {
    movements: rows.map((r) =>
      toMovementDto(r.movement, r.itemName, r.unit),
    ),
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

function resolveReason(
  type: StockMovementType,
  rawReason: string | null | undefined,
): string {
  const reason = rawReason?.trim();
  if (type === "in") return reason || "Purchase";
  if (type === "adjust") {
    if (!reason) {
      throw new InventoryValidationError("Enter a reason for the adjustment.");
    }
    return reason;
  }
  if (type === "waste") return reason || "Wastage";
  // stock out
  if (!reason) {
    throw new InventoryValidationError("Choose a reason for the stock out.");
  }
  if (!isStockOutReason(reason)) {
    throw new InventoryValidationError(
      `Reason must be one of: ${STOCK_OUT_REASONS.join(", ")}.`,
    );
  }
  return reason;
}

export type RecordStockMovementInput = {
  restaurantId: string;
  userId: string;
  inventoryItemId: string;
  type: StockMovementType;
  quantity: string | number;
  unit?: string | null;
  reason?: string | null;
  note?: string | null;
  reference?: string | null;
  idempotencyKey?: string | null;
  purchaseDate?: string | null;
};

export type RecordStockMovementResult = {
  duplicate: boolean;
  movement: MovementDto;
  itemName: string;
  currentQuantity: string;
};

/**
 * Atomically record a manual stock movement and update the cached on-hand
 * quantity. Uses a row lock (SELECT ... FOR UPDATE) to serialize concurrent
 * updates and an advisory lock + idempotency reference to dedupe repeated
 * submissions. All quantity math is decimal-safe (BigInt / SQL numeric).
 */
export async function recordStockMovement(
  input: RecordStockMovementInput,
): Promise<RecordStockMovementResult> {
  const idemKey = input.idempotencyKey?.trim();
  const idemRef = idemKey ? `idem:${idemKey}` : null;

  return db.transaction(async (tx) => {
    if (idemRef) {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`inv:${input.restaurantId}:${idemRef}`}))`,
      );
      const [existing] = await tx
        .select()
        .from(stockMovements)
        .where(
          and(
            eq(stockMovements.restaurantId, input.restaurantId),
            eq(stockMovements.reference, idemRef),
          ),
        )
        .limit(1);
      if (existing) {
        const [item] = await tx
          .select()
          .from(inventoryItems)
          .where(
            and(
              eq(inventoryItems.id, existing.inventoryItemId),
              eq(inventoryItems.restaurantId, input.restaurantId),
            ),
          )
          .limit(1);
        return {
          duplicate: true,
          movement: toMovementDto(
            existing,
            item?.name ?? "",
            item?.unit ?? "",
          ),
          itemName: item?.name ?? "",
          currentQuantity: item?.currentQuantity ?? "0.000",
        };
      }
    }

    const [item] = await tx
      .select()
      .from(inventoryItems)
      .where(
        and(
          eq(inventoryItems.id, input.inventoryItemId),
          eq(inventoryItems.restaurantId, input.restaurantId),
        ),
      )
      .for("update");
    if (!item) throw new InventoryNotFoundError();
    if (!item.isActive) {
      throw new InventoryValidationError(
        "This inventory item is inactive. Reactivate it before recording stock.",
      );
    }

    const baseUnit = asUnit(item.unit);
    const fromUnit = input.unit ? asUnit(input.unit) : baseUnit;
    if (!isInventoryUnit(fromUnit)) {
      throw new InventoryValidationError("Choose a valid unit.");
    }
    const { scaled } = normalizeQuantity(
      input.quantity,
      fromUnit,
      baseUnit,
    );
    const { delta, stored } = computeStockChange(input.type, scaled);
    const deltaStr = formatQuantity(delta);
    const storedStr = formatQuantity(stored);
    const reason = resolveReason(input.type, input.reason);

    const [updated] = await tx
      .update(inventoryItems)
      .set({
        currentQuantity: sql`${inventoryItems.currentQuantity} + ${deltaStr}::numeric`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(inventoryItems.id, item.id),
          eq(inventoryItems.restaurantId, input.restaurantId),
          sql`${inventoryItems.currentQuantity} + ${deltaStr}::numeric >= 0`,
        ),
      )
      .returning({ currentQuantity: inventoryItems.currentQuantity });

    if (!updated) {
      throw new InventoryValidationError(
        "This operation would make stock negative.",
      );
    }

    const createdAt =
      input.type === "in" && input.purchaseDate
        ? parseIstDateOnly(input.purchaseDate)
        : new Date();

    const [movement] = await tx
      .insert(stockMovements)
      .values({
        restaurantId: input.restaurantId,
        inventoryItemId: item.id,
        type: input.type,
        quantity: storedStr,
        reason,
        note: input.note?.trim() || null,
        reference: idemRef ?? (input.reference?.trim() || null),
        createdBy: input.userId,
        createdAt,
      })
      .returning();

    return {
      duplicate: false,
      movement: toMovementDto(movement, item.name, item.unit),
      itemName: item.name,
      currentQuantity: updated.currentQuantity,
    };
  });
}

// ---------------------------------------------------------------------------
// Reports & summary
// ---------------------------------------------------------------------------

export async function getActiveItemDtos(
  restaurantId: string,
): Promise<InventoryItemDto[]> {
  return listInventoryItems(restaurantId, "active");
}

export type Valuation = {
  totalPaise: number;
  itemsWithCost: number;
  itemsMissingCost: number;
  incomplete: boolean;
};

export function computeValuation(items: InventoryItemDto[]): Valuation {
  return aggregateValuation(items);
}

export type InventorySummary = {
  totalItems: number;
  totalStockValuePaise: number;
  valuationIncomplete: boolean;
  lowStockCount: number;
  outOfStockCount: number;
  todayStockInCount: number;
  todayStockOutCount: number;
};

export async function getInventorySummary(
  restaurantId: string,
): Promise<InventorySummary> {
  const items = await getActiveItemDtos(restaurantId);
  const valuation = computeValuation(items);
  const lowStockCount = items.filter((i) => i.lowStock).length;
  const outOfStockCount = items.filter((i) => i.outOfStock).length;

  const { startUtc, endUtc } = istDayBounds();
  const [inRow] = await db
    .select({ value: count() })
    .from(stockMovements)
    .where(
      and(
        eq(stockMovements.restaurantId, restaurantId),
        eq(stockMovements.type, "in"),
        gte(stockMovements.createdAt, startUtc),
        lt(stockMovements.createdAt, endUtc),
      ),
    );
  const [outRow] = await db
    .select({ value: count() })
    .from(stockMovements)
    .where(
      and(
        eq(stockMovements.restaurantId, restaurantId),
        inArray(stockMovements.type, ["out", "waste"]),
        gte(stockMovements.createdAt, startUtc),
        lt(stockMovements.createdAt, endUtc),
      ),
    );

  return {
    totalItems: items.length,
    totalStockValuePaise: valuation.totalPaise,
    valuationIncomplete: valuation.incomplete,
    lowStockCount,
    outOfStockCount,
    todayStockInCount: Number(inRow?.value ?? 0),
    todayStockOutCount: Number(outRow?.value ?? 0),
  };
}
