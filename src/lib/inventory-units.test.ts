import { describe, expect, test } from "bun:test";
import {
  aggregateValuation,
  computeStockChange,
  convertQuantity,
  formatQuantity,
  isCompatibleUnit,
  istDayBounds,
  normalizeQuantity,
  parseIstDateOnly,
  parseIstDateParam,
  parseQuantity,
  stockStatus,
  valuationPaise,
} from "./inventory-units";

describe("quantity precision", () => {
  test("parses up to 3 decimals into scaled integers", () => {
    expect(parseQuantity("2.500")).toBe(2500n);
    expect(parseQuantity("1.25")).toBe(1250n);
    expect(parseQuantity("500")).toBe(500000n);
    expect(parseQuantity("-1.5")).toBe(-1500n);
    expect(parseQuantity(0.5)).toBe(500n);
  });

  test("rejects more than 3 decimals", () => {
    expect(() => parseQuantity("1.2345")).toThrow();
  });

  test("rejects non-numeric and empty input", () => {
    expect(() => parseQuantity("abc")).toThrow();
    expect(() => parseQuantity("")).toThrow();
    expect(() => parseQuantity("1,5")).toThrow();
  });

  test("formats scaled integers back to 3-decimal strings", () => {
    expect(formatQuantity(2500n)).toBe("2.500");
    expect(formatQuantity(500n)).toBe("0.500");
    expect(formatQuantity(-1500n)).toBe("-1.500");
    expect(formatQuantity(0n)).toBe("0.000");
  });

  test("round-trips through parse/format", () => {
    expect(formatQuantity(parseQuantity("123.456"))).toBe("123.456");
  });
});

describe("unit conversion", () => {
  test("kg -> g and litre -> ml multiply by 1000", () => {
    expect(formatQuantity(convertQuantity(parseQuantity("2.5"), "kg", "g"))).toBe(
      "2500.000",
    );
    expect(
      formatQuantity(convertQuantity(parseQuantity("1.25"), "litre", "ml")),
    ).toBe("1250.000");
  });

  test("g -> kg and ml -> litre divide by 1000 when exact", () => {
    expect(formatQuantity(convertQuantity(parseQuantity("2500"), "g", "kg"))).toBe(
      "2.500",
    );
    expect(
      formatQuantity(convertQuantity(parseQuantity("750"), "ml", "litre")),
    ).toBe("0.750");
  });

  test("incompatible units are rejected", () => {
    expect(() => convertQuantity(parseQuantity("1"), "kg", "piece")).toThrow();
    expect(() => convertQuantity(parseQuantity("1"), "litre", "g")).toThrow();
    expect(() => convertQuantity(parseQuantity("1"), "box", "dozen")).toThrow();
  });

  test("non-representable conversions are rejected", () => {
    // 0.5 g cannot be represented exactly in kg at 3 decimals.
    expect(() => convertQuantity(parseQuantity("0.5"), "g", "kg")).toThrow();
  });

  test("compatibility check distinguishes mass/volume/count", () => {
    expect(isCompatibleUnit("kg", "g")).toBe(true);
    expect(isCompatibleUnit("litre", "ml")).toBe(true);
    expect(isCompatibleUnit("kg", "litre")).toBe(false);
    expect(isCompatibleUnit("piece", "box")).toBe(false);
    expect(isCompatibleUnit("piece", "piece")).toBe(true);
  });

  test("normalizeQuantity converts into the item base unit", () => {
    const r = normalizeQuantity("500", "g", "kg");
    expect(r.quantity).toBe("0.500");
    expect(r.scaled).toBe(500n);
  });
});

describe("stock change computation", () => {
  test("stock in and out produce signed deltas", () => {
    expect(computeStockChange("in", 2000n)).toEqual({ delta: 2000n, stored: 2000n });
    expect(computeStockChange("out", 2000n)).toEqual({
      delta: -2000n,
      stored: 2000n,
    });
    expect(computeStockChange("waste", 500n)).toEqual({
      delta: -500n,
      stored: 500n,
    });
  });

  test("adjustments allow signed values but not zero", () => {
    expect(computeStockChange("adjust", -1500n)).toEqual({
      delta: -1500n,
      stored: -1500n,
    });
    expect(() => computeStockChange("adjust", 0n)).toThrow();
  });

  test("in/out/waste reject zero or negative quantities", () => {
    expect(() => computeStockChange("in", 0n)).toThrow();
    expect(() => computeStockChange("out", -1n)).toThrow();
    expect(() => computeStockChange("waste", 0n)).toThrow();
  });
});

describe("low/out of stock rules", () => {
  test("out of stock when current is zero", () => {
    expect(stockStatus(0n, 0n)).toEqual({ lowStock: false, outOfStock: true });
    expect(stockStatus(0n, 5000n)).toEqual({
      lowStock: true,
      outOfStock: true,
    });
  });

  test("low stock only when reorder level is above zero", () => {
    expect(stockStatus(5000n, 5000n)).toEqual({
      lowStock: true,
      outOfStock: false,
    });
    expect(stockStatus(4000n, 5000n).lowStock).toBe(true);
    expect(stockStatus(6000n, 5000n).lowStock).toBe(false);
    expect(stockStatus(1000n, 0n).lowStock).toBe(false);
  });
});

describe("valuation", () => {
  test("line valuation rounds to nearest paise", () => {
    // 2.500 × 10000 paise = 25000 paise
    expect(valuationPaise(2500n, 10000n)).toBe(25000n);
    // 0.333 × 10001 paise = 3330.333 -> 3330
    expect(valuationPaise(333n, 10001n)).toBe(3330n);
    expect(valuationPaise(0n, 10000n)).toBe(0n);
  });

  test("aggregation excludes missing costs and flags incomplete", () => {
    const result = aggregateValuation([
      { unitCost: 10000, valuePaise: 25000 },
      { unitCost: 5000, valuePaise: 5000 },
      { unitCost: null, valuePaise: null },
    ]);
    expect(result.totalPaise).toBe(30000);
    expect(result.itemsWithCost).toBe(2);
    expect(result.itemsMissingCost).toBe(1);
    expect(result.incomplete).toBe(true);
  });

  test("aggregation is complete when every item has a cost", () => {
    const result = aggregateValuation([{ unitCost: 100, valuePaise: 1000 }]);
    expect(result.incomplete).toBe(false);
  });
});

describe("date helpers (IST)", () => {
  test("date-only parses to IST start of day in UTC", () => {
    // 2026-12-08 00:00 IST == 2026-12-07 18:30 UTC
    expect(parseIstDateOnly("2026-12-08").toISOString()).toBe(
      "2026-12-07T18:30:00.000Z",
    );
  });

  test("date filter end-of-day is inclusive of the whole IST day", () => {
    const end = parseIstDateParam("2026-12-08", true);
    expect(end.toISOString()).toBe("2026-12-08T18:29:59.999Z");
  });

  test("today bounds span exactly 24 hours", () => {
    const { startUtc, endUtc } = istDayBounds(
      new Date("2026-12-08T10:00:00.000Z"),
    );
    expect(endUtc.getTime() - startUtc.getTime()).toBe(24 * 60 * 60 * 1000);
    expect(startUtc.toISOString()).toBe("2026-12-07T18:30:00.000Z");
  });

  test("invalid dates are rejected", () => {
    expect(() => parseIstDateOnly("2026-13-01")).toThrow();
    expect(() => parseIstDateOnly("08/12/2026")).toThrow();
  });
});
