import { describe, expect, test } from "bun:test";
import { formatBillDateTime } from "./bill-datetime";
import { buildEscPos } from "./escpos";
import type { BillSnapshot } from "./kot-types";

const bunTest = (await import("bun:test")) as unknown as {
  mock: { module: (specifier: string, factory: () => unknown) => void };
};
bunTest.mock.module("server-only", () => ({}));
const { buildBillSnapshot } = await import("./printing");

/** Decode ESC/POS bytes into printable text lines for assertions. */
function renderLines(bytes: Uint8Array): string[] {
  const lines: string[] = [];
  let current = "";
  let i = 0;
  while (i < bytes.length) {
    const byte = bytes[i];
    if (byte === 0x1b) {
      i += 2;
      continue;
    }
    if (byte === 0x1d) {
      i += 3;
      continue;
    }
    if (byte === 0x0a) {
      lines.push(current);
      current = "";
      i += 1;
      continue;
    }
    if (byte >= 32 && byte <= 126) current += String.fromCharCode(byte);
    i += 1;
  }
  if (current) lines.push(current);
  return lines;
}

function bill(overrides: Partial<BillSnapshot> = {}): BillSnapshot {
  return {
    kind: "bill",
    kotType: "bill",
    restaurantName: "Tabled Cafe",
    restaurantAddress: "12 Lake Road",
    restaurantPhone: "+91 90000 00000",
    orderId: "abcdef123456",
    orderShort: "ABCDEF",
    tableLabel: "T4",
    orderType: "Dine-in",
    customerName: null,
    note: null,
    createdAt: "2026-12-20T12:34:00.000Z",
    paidAt: "2026-12-20T12:36:00.000Z",
    paymentLabel: "Cash",
    items: [
      { name: "Paneer Tikka", quantity: 2, unitPrice: 20000, amount: 40000 },
      { name: "Masala Chai", quantity: 1, unitPrice: 5000, amount: 5000 },
    ],
    itemCount: 3,
    subtotal: 45000,
    taxPercent: 5,
    tax: 2250,
    total: 70000,
    currency: "INR",
    paperWidth: "58",
    ...overrides,
  };
}

describe("bill date and time", () => {
  test("formats the stored timestamp in the business timezone", () => {
    // 12:34 UTC is 18:04 IST.
    expect(formatBillDateTime("2026-12-20T12:34:00.000Z")).toBe(
      "20 Dec, 06:04 PM",
    );
    // Midnight IST rolls to the next calendar day.
    expect(formatBillDateTime("2026-12-20T18:30:00.000Z")).toBe(
      "21 Dec, 12:00 AM",
    );
    // Noon IST stays PM.
    expect(formatBillDateTime("2026-12-20T06:30:00.000Z")).toBe(
      "20 Dec, 12:00 PM",
    );
    expect(formatBillDateTime(null)).toBe("");
    expect(formatBillDateTime("not-a-date")).toBe("");
  });

  test("two bills show their own creation and payment times", () => {
    const first = renderLines(
      buildEscPos(
        bill({
          createdAt: "2026-12-20T12:34:00.000Z",
          paidAt: "2026-12-20T12:36:00.000Z",
        }),
      ),
    ).join("\n");
    const second = renderLines(
      buildEscPos(
        bill({
          createdAt: "2026-12-20T14:05:00.000Z",
          paidAt: "2026-12-20T14:10:00.000Z",
        }),
      ),
    ).join("\n");

    expect(first.includes("20 Dec, 06:04 PM")).toBe(true);
    expect(first.includes("Paid 20 Dec, 06:06 PM")).toBe(true);
    expect(second.includes("20 Dec, 07:35 PM")).toBe(true);
    expect(second.includes("Paid 20 Dec, 07:40 PM")).toBe(true);
    expect(first === second).toBe(false);
  });

  test("reprinting an old bill keeps its original timestamps", () => {
    const snapshot = buildBillSnapshot({
      restaurant: {
        name: "Tabled Cafe",
        address: null,
        phone: null,
        taxPercent: 0,
        currency: "INR",
      },
      order: {
        id: "old-order-id-123",
        tableLabel: "T1",
        orderType: "dine-in",
        customerName: null,
        note: null,
        createdAt: new Date("2026-12-18T05:15:00.000Z"),
        paidAt: new Date("2026-12-18T05:20:00.000Z"),
        paymentMethod: "cash",
        subtotal: 15000,
        tax: 0,
        total: 15000,
      },
      items: [{ name: "Tea", quantity: 1, price: 15000 }],
      paymentLabel: "Cash",
      paperWidth: "58",
    }) as BillSnapshot;

    const firstReprint = renderLines(buildEscPos(snapshot)).join("\n");
    const secondReprint = renderLines(buildEscPos(snapshot)).join("\n");
    expect(firstReprint.includes("18 Dec, 10:45 AM")).toBe(true);
    expect(firstReprint.includes("Paid 18 Dec, 10:50 AM")).toBe(true);
    expect(firstReprint === secondReprint).toBe(true);
  });
});

describe("58mm TOTAL row", () => {
  function totalLine(snapshot: BillSnapshot) {
    const lines = renderLines(buildEscPos(snapshot));
    return lines.find((line) => line.startsWith("TOTAL"));
  }

  test("keeps label and amount on one line within 32 columns", () => {
    const line = totalLine(bill({ total: 70000 }));
    expect(line).toBe("TOTAL" + " ".repeat(17) + "Rs. 700.00");
    expect(line?.length).toBe(32);
  });

  test("fits long amounts on the same line without wrapping", () => {
    const line = totalLine(bill({ total: 123456789 }));
    expect(line).toBe("TOTAL" + " ".repeat(13) + "Rs. 1234567.89");
    expect(line?.length).toBe(32);
    expect(line?.endsWith("Rs. 1234567.89")).toBe(true);
  });

  test("still prints the rest of the bill fields", () => {
    const text = renderLines(buildEscPos(bill())).join("\n");
    for (const expected of [
      "Tabled Cafe",
      "CUSTOMER BILL",
      "#ABCDEF",
      "T4",
      "Dine-in",
      "Paneer Tikka",
      "Subtotal (3 items)",
      "Tax (5%)",
      "Payment",
      "Cash",
      "Thank you for dining with Tabled Cafe.",
    ]) {
      expect(text.includes(expected)).toBe(true);
    }
  });
});
