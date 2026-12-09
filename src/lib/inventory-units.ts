/**
 * Pure inventory helpers — no database or server imports so they can be unit
 * tested directly. Quantity math uses BigInt scaled to 3 decimal places
 * (thousandths) and never JavaScript floating point.
 */

export const INVENTORY_UNITS = [
  "kg",
  "g",
  "litre",
  "ml",
  "piece",
  "packet",
  "bottle",
  "box",
  "dozen",
] as const;

export type InventoryUnit = (typeof INVENTORY_UNITS)[number];

export function isInventoryUnit(value: unknown): value is InventoryUnit {
  return (
    typeof value === "string" &&
    (INVENTORY_UNITS as readonly string[]).includes(value)
  );
}

export const STOCK_MOVEMENT_TYPES = ["in", "out", "adjust", "waste"] as const;
export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];

export function isStockMovementType(value: unknown): value is StockMovementType {
  return (
    typeof value === "string" &&
    (STOCK_MOVEMENT_TYPES as readonly string[]).includes(value)
  );
}

/** Reasons accepted for a manual "stock out" movement. */
export const STOCK_OUT_REASONS = [
  "Kitchen Use",
  "Wastage",
  "Damaged",
  "Expired",
  "Other",
] as const;
export type StockOutReason = (typeof STOCK_OUT_REASONS)[number];

export function isStockOutReason(value: unknown): value is StockOutReason {
  return (
    typeof value === "string" &&
    (STOCK_OUT_REASONS as readonly string[]).includes(value)
  );
}

export class InventoryValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "InventoryValidationError";
    this.status = status;
  }
}

/** Scale used for fixed-point quantity math: 3 decimal places. */
export const QUANTITY_SCALE = 1000n;

// numeric(14, 3) max magnitude: 99,999,999,999.999  => 99_999_999_999_999 milli.
const MAX_QUANTITY_SCALED = 99_999_999_999_999n;

const UNIT_KIND: Record<InventoryUnit, "mass" | "volume" | "count"> = {
  kg: "mass",
  g: "mass",
  litre: "volume",
  ml: "volume",
  piece: "count",
  packet: "count",
  bottle: "count",
  box: "count",
  dozen: "count",
};

const BASE_FACTOR: Partial<Record<InventoryUnit, bigint>> = {
  kg: 1000n,
  g: 1n,
  litre: 1000n,
  ml: 1n,
};

/**
 * Parse a quantity string/number into an integer scaled by 1000. Rejects more
 * than 3 decimal places, non-numeric input and out-of-range values.
 */
export function parseQuantity(
  raw: string | number,
  label = "Quantity",
): bigint {
  const value = typeof raw === "number" ? String(raw) : raw.trim();
  const match = /^(-?)(\d+)(?:\.(\d{1,3}))?$/.exec(value);
  if (!match) {
    throw new InventoryValidationError(
      `${label} must be a number with at most 3 decimal places.`,
    );
  }
  const sign = match[1] === "-" ? -1n : 1n;
  const whole = BigInt(match[2]);
  const fraction = BigInt((match[3] ?? "").padEnd(3, "0"));
  const scaled = sign * (whole * QUANTITY_SCALE + fraction);
  if (scaled > MAX_QUANTITY_SCALED || scaled < -MAX_QUANTITY_SCALED) {
    throw new InventoryValidationError(`${label} is too large.`);
  }
  return scaled;
}

/** Format a scaled (thousandths) integer as a 3-decimal string. */
export function formatQuantity(scaled: bigint): string {
  const negative = scaled < 0n;
  const abs = negative ? -scaled : scaled;
  const whole = abs / QUANTITY_SCALE;
  const fraction = (abs % QUANTITY_SCALE).toString().padStart(3, "0");
  return `${negative ? "-" : ""}${whole.toString()}.${fraction}`;
}

/** True only for units that share a conversion family (mass or volume). */
export function isCompatibleUnit(a: InventoryUnit, b: InventoryUnit): boolean {
  return a === b || (UNIT_KIND[a] === UNIT_KIND[b] && UNIT_KIND[a] !== "count");
}

/**
 * Convert a scaled quantity from one unit to another. Only mass (kg/g) and
 * volume (litre/ml) convert, and only when the result is exactly representable
 * at 3 decimal places. Count units never convert.
 */
export function convertQuantity(
  scaled: bigint,
  from: InventoryUnit,
  to: InventoryUnit,
): bigint {
  if (from === to) return scaled;
  if (!isCompatibleUnit(from, to)) {
    throw new InventoryValidationError(
      `Cannot convert ${from} to ${to}. Choose compatible units.`,
    );
  }
  const fromFactor = BASE_FACTOR[from];
  const toFactor = BASE_FACTOR[to];
  if (fromFactor === undefined || toFactor === undefined) {
    throw new InventoryValidationError(`Cannot convert ${from} to ${to}.`);
  }
  const numerator = scaled * fromFactor;
  if (numerator % toFactor !== 0n) {
    throw new InventoryValidationError(
      `Quantity is too precise to convert from ${from} to ${to}.`,
    );
  }
  return numerator / toFactor;
}

/**
 * Parse a quantity expressed in `fromUnit` and normalize it into the item's
 * base unit, returning both the scaled value and the canonical DB string.
 */
export function normalizeQuantity(
  raw: string | number,
  fromUnit: InventoryUnit,
  baseUnit: InventoryUnit,
  label = "Quantity",
): { scaled: bigint; quantity: string } {
  const parsed = parseQuantity(raw, label);
  const inBase = convertQuantity(parsed, fromUnit, baseUnit);
  return { scaled: inBase, quantity: formatQuantity(inBase) };
}

/**
 * Compute the signed stock delta and the quantity value stored on the movement.
 * - in  : quantity must be > 0, adds stock
 * - out : quantity must be > 0, removes stock
 * - waste: quantity must be > 0, removes stock
 * - adjust: signed quantity (positive adds, negative removes), must be non-zero
 */
export function computeStockChange(
  type: StockMovementType,
  baseScaled: bigint,
): { delta: bigint; stored: bigint } {
  if (type === "adjust") {
    if (baseScaled === 0n) {
      throw new InventoryValidationError(
        "Adjustment quantity cannot be zero.",
      );
    }
    return { delta: baseScaled, stored: baseScaled };
  }
  if (baseScaled <= 0n) {
    throw new InventoryValidationError("Quantity must be greater than zero.");
  }
  const delta = type === "in" ? baseScaled : -baseScaled;
  return { delta, stored: baseScaled };
}

/** Low-stock / out-of-stock classification from scaled quantities. */
export function stockStatus(
  currentScaled: bigint,
  reorderScaled: bigint,
): { lowStock: boolean; outOfStock: boolean } {
  const outOfStock = currentScaled === 0n;
  const lowStock = reorderScaled > 0n && currentScaled <= reorderScaled;
  return { lowStock, outOfStock };
}

/**
 * Value of a stock line in paise: quantity(3dp) × unit cost (paise), rounded to
 * the nearest paise using integer math.
 */
export function valuationPaise(
  currentScaled: bigint,
  unitCostPaise: bigint,
): bigint {
  if (currentScaled === 0n || unitCostPaise === 0n) return 0n;
  const product = currentScaled * unitCostPaise;
  const rounding = product >= 0n ? 500n : -500n;
  return (product + rounding) / QUANTITY_SCALE;
}

export type ValuationLine = {
  unitCost: number | null;
  valuePaise: number | null;
};

export type ValuationResult = {
  totalPaise: number;
  itemsWithCost: number;
  itemsMissingCost: number;
  incomplete: boolean;
};

/**
 * Aggregate stock valuation. Lines without a unit cost are excluded from the
 * total and reported separately so callers can flag the valuation as
 * incomplete instead of treating missing costs as zero.
 */
export function aggregateValuation(
  lines: ValuationLine[],
): ValuationResult {
  let totalPaise = 0;
  let itemsWithCost = 0;
  let itemsMissingCost = 0;
  for (const line of lines) {
    if (line.unitCost === null || line.valuePaise === null) {
      itemsMissingCost += 1;
    } else {
      itemsWithCost += 1;
      totalPaise += line.valuePaise;
    }
  }
  return {
    totalPaise,
    itemsWithCost,
    itemsMissingCost,
    incomplete: itemsMissingCost > 0,
  };
}

/**
 * India is a fixed +05:30 offset (no DST). Used for "today" reports and
 * date-only filters until a per-restaurant timezone column exists.
 */
export const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function istDayBounds(now = new Date()): {
  startUtc: Date;
  endUtc: Date;
} {
  const shifted = new Date(now.getTime() + IST_OFFSET_MS);
  const startUtc = new Date(
    Date.UTC(
      shifted.getUTCFullYear(),
      shifted.getUTCMonth(),
      shifted.getUTCDate(),
    ) - IST_OFFSET_MS,
  );
  const endUtc = new Date(startUtc.getTime() + 24 * 60 * 60 * 1000);
  return { startUtc, endUtc };
}

/** Parse a YYYY-MM-DD date as an IST calendar day (returns the UTC instant). */
export function parseIstDateOnly(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) {
    throw new InventoryValidationError(
      "Date must be in YYYY-MM-DD format.",
    );
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcMidnight = Date.UTC(year, month - 1, day);
  const check = new Date(utcMidnight);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new InventoryValidationError("Date is not a valid date.");
  }
  return new Date(utcMidnight - IST_OFFSET_MS);
}

/**
 * Parse a `from`/`to` history filter. A bare YYYY-MM-DD is interpreted as an
 * IST calendar day (end-of-day when `endOfDay` is true); anything else must be
 * a valid ISO date/time string.
 */
export function parseIstDateParam(value: string, endOfDay = false): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    const start = parseIstDateOnly(value);
    return endOfDay
      ? new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1)
      : start;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new InventoryValidationError("Enter a valid date.");
  }
  return parsed;
}
