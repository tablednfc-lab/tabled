import { describe, expect, test } from "bun:test";
import {
  additionalNightsForExtension,
  isRoomFreeForWindow,
  nightsBetween,
  roomRentLabel,
  roomRentTotal,
  splitAdvance,
  staysOverlap,
} from "./hotel-stay";

describe("stay night maths", () => {
  test("counts a same-day stay as one night", () => {
    expect(
      nightsBetween("2026-12-18T14:00:00.000Z", "2026-12-18T18:00:00.000Z"),
    ).toBe(1);
  });

  test("rounds partial days up to whole nights", () => {
    expect(
      nightsBetween("2026-12-18T14:00:00.000Z", "2026-12-19T15:00:00.000Z"),
    ).toBe(2);
    expect(
      nightsBetween("2026-12-18T14:00:00.000Z", "2026-12-20T11:00:00.000Z"),
    ).toBe(2);
    expect(
      nightsBetween("2026-12-18T14:00:00.000Z", "2026-12-21T11:00:00.000Z"),
    ).toBe(3);
  });

  test("rejects invalid or backwards ranges", () => {
    expect(nightsBetween("nope", "2026-12-19T11:00:00.000Z")).toBe(0);
    expect(
      nightsBetween("2026-12-19T11:00:00.000Z", "2026-12-18T11:00:00.000Z"),
    ).toBe(0);
  });

  test("extension adds only the extra nights", () => {
    expect(
      additionalNightsForExtension(
        "2026-12-20T11:00:00.000Z",
        "2026-12-21T11:00:00.000Z",
      ),
    ).toBe(1);
    expect(
      additionalNightsForExtension(
        "2026-12-20T11:00:00.000Z",
        "2026-12-22T15:00:00.000Z",
      ),
    ).toBe(3);
    expect(
      additionalNightsForExtension(
        "2026-12-20T11:00:00.000Z",
        "2026-12-20T11:00:00.000Z",
      ),
    ).toBe(0);
  });
});

describe("room rent maths", () => {
  test("multiplies nightly rate by nights", () => {
    expect(roomRentTotal(150000, 3)).toBe(450000);
    expect(roomRentTotal(0, 4)).toBe(0);
    expect(roomRentTotal(Number.NaN, 2)).toBe(0);
  });

  test("splits an advance without overpaying", () => {
    expect(splitAdvance(300000, 100000)).toEqual({ paid: 100000, due: 200000 });
    expect(splitAdvance(300000, 300000)).toEqual({ paid: 300000, due: 0 });
    expect(splitAdvance(300000, 0)).toEqual({ paid: 0, due: 300000 });
    expect(splitAdvance(300000, 500000)).toEqual({ paid: 300000, due: 0 });
  });

  test("renders a readable rent line", () => {
    expect(roomRentLabel(1, 150000)).toBe("Room rent · 1 night @ ₹1500");
    expect(roomRentLabel(2, 150050)).toBe("Room rent · 2 nights @ ₹1500.50");
  });
});

describe("room availability windows", () => {
  const stay = (
    start: string,
    end: string | null,
    closedAt: string | null = null,
  ) => ({ checkInAt: start, expectedCheckOutAt: end, closedAt });

  test("detects overlapping stay windows", () => {
    expect(
      staysOverlap(
        "2026-12-18T10:00:00.000Z",
        "2026-12-20T10:00:00.000Z",
        "2026-12-19T10:00:00.000Z",
        "2026-12-21T10:00:00.000Z",
      ),
    ).toBe(true);
    expect(
      staysOverlap(
        "2026-12-18T10:00:00.000Z",
        "2026-12-20T10:00:00.000Z",
        "2026-12-20T10:00:00.000Z",
        "2026-12-21T10:00:00.000Z",
      ),
    ).toBe(false);
  });

  test("a closed stay only blocks its actual dates", () => {
    const past = stay(
      "2026-12-10T10:00:00.000Z",
      "2026-12-15T10:00:00.000Z",
      "2026-12-14T09:00:00.000Z",
    );
    expect(
      isRoomFreeForWindow([past], "2026-12-18T14:00:00.000Z", "2026-12-20T11:00:00.000Z"),
    ).toBe(true);
    expect(
      isRoomFreeForWindow([past], "2026-12-13T14:00:00.000Z", "2026-12-14T11:00:00.000Z"),
    ).toBe(false);
  });

  test("a room released early is free from the actual checkout", () => {
    const left = stay(
      "2026-12-10T10:00:00.000Z",
      "2026-12-18T10:00:00.000Z",
      "2026-12-12T09:00:00.000Z",
    );
    expect(
      isRoomFreeForWindow([left], "2026-12-12T10:00:00.000Z", "2026-12-14T11:00:00.000Z"),
    ).toBe(true);
    expect(
      isRoomFreeForWindow([left], "2026-12-11T10:00:00.000Z", "2026-12-13T11:00:00.000Z"),
    ).toBe(false);
  });

  test("an open stay blocks any overlapping window", () => {
    const current = stay("2026-12-18T10:00:00.000Z", "2026-12-20T11:00:00.000Z");
    expect(
      isRoomFreeForWindow([current], "2026-12-19T12:00:00.000Z", "2026-12-22T11:00:00.000Z"),
    ).toBe(false);
    expect(
      isRoomFreeForWindow([current], "2026-12-20T12:00:00.000Z", "2026-12-22T11:00:00.000Z"),
    ).toBe(true);
  });

  test("a stay without expected checkout blocks the room", () => {
    const openEnded = stay("2026-12-18T10:00:00.000Z", null);
    expect(
      isRoomFreeForWindow(
        [openEnded],
        "2027-01-01T12:00:00.000Z",
        "2027-01-03T11:00:00.000Z",
      ),
    ).toBe(false);
  });

  test("invalid request windows are never available", () => {
    expect(
      isRoomFreeForWindow([], "2026-12-20T11:00:00.000Z", "2026-12-18T11:00:00.000Z"),
    ).toBe(false);
  });
});
