import { describe, expect, test } from "bun:test";
import {
  folioLineAmount,
  isFolioSettled,
  summarizeFolio,
} from "./hotel-folio";

describe("folio line amounts", () => {
  test("multiplies unit price by quantity in minor units", () => {
    expect(folioLineAmount(5000, 3)).toBe(15000);
    expect(folioLineAmount(0, 5)).toBe(0);
  });

  test("guards against bad inputs", () => {
    expect(folioLineAmount(-100, 2)).toBe(0);
    expect(folioLineAmount(Number.NaN, 2)).toBe(0);
    expect(folioLineAmount(2500, 0)).toBe(2500);
    expect(folioLineAmount(2500, 2.9)).toBe(5000);
  });
});

describe("folio summary", () => {
  test("totals food and service charges separately", () => {
    const summary = summarizeFolio([
      { kind: "food", amount: 20000, isPaid: false },
      { kind: "food", amount: 15000, isPaid: false },
      { kind: "service", amount: 5000, isPaid: true },
    ]);
    expect(summary.total).toBe(40000);
    expect(summary.paid).toBe(5000);
    expect(summary.balance).toBe(35000);
    expect(summary.foodTotal).toBe(35000);
    expect(summary.serviceTotal).toBe(5000);
    expect(summary.chargeCount).toBe(3);
  });

  test("an empty folio has zero balance and is settled", () => {
    const summary = summarizeFolio([]);
    expect(summary).toEqual({
      total: 0,
      paid: 0,
      balance: 0,
      foodTotal: 0,
      serviceTotal: 0,
      roomTotal: 0,
      adjustmentTotal: 0,
      chargeCount: 0,
    });
    expect(isFolioSettled([])).toBe(true);
  });

  test("a folio with only paid charges is settled", () => {
    const charges = [
      { kind: "food", amount: 12000, isPaid: true },
      { kind: "service", amount: 3000, isPaid: true },
    ];
    expect(isFolioSettled(charges)).toBe(true);
    expect(summarizeFolio(charges).balance).toBe(0);
  });

  test("any unpaid charge keeps the folio open", () => {
    const charges = [
      { kind: "food", amount: 12000, isPaid: true },
      { kind: "service", amount: 3000, isPaid: false },
    ];
    expect(isFolioSettled(charges)).toBe(false);
    expect(summarizeFolio(charges).balance).toBe(3000);
  });

  test("separates room rent from food and services", () => {
    const summary = summarizeFolio([
      { kind: "room", amount: 300000, isPaid: false },
      { kind: "food", amount: 20000, isPaid: true },
      { kind: "service", amount: 5000, isPaid: false },
    ]);
    expect(summary.total).toBe(325000);
    expect(summary.paid).toBe(20000);
    expect(summary.balance).toBe(305000);
    expect(summary.roomTotal).toBe(300000);
    expect(summary.foodTotal).toBe(20000);
    expect(summary.serviceTotal).toBe(5000);
  });

  test("a waiver adjustment reduces the balance without counting as paid", () => {
    const summary = summarizeFolio([
      { kind: "room", amount: 100000, isPaid: false },
      { kind: "food", amount: 20000, isPaid: false },
      { kind: "adjustment", amount: -15000, isPaid: false },
    ]);
    expect(summary.total).toBe(105000);
    expect(summary.paid).toBe(0);
    expect(summary.balance).toBe(105000);
    expect(summary.adjustmentTotal).toBe(-15000);
    expect(
      isFolioSettled([
        { kind: "room", amount: 5000, isPaid: false },
        { kind: "adjustment", amount: -5000, isPaid: false },
      ]),
    ).toBe(true);
  });

  test("ignores non-finite amounts defensively", () => {
    const summary = summarizeFolio([
      { kind: "food", amount: Number.NaN, isPaid: false },
      { kind: "food", amount: 1000, isPaid: false },
    ]);
    expect(summary.total).toBe(1000);
    expect(summary.balance).toBe(1000);
  });
});
