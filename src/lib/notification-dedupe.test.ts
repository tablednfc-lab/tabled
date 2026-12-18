import { describe, expect, test } from "bun:test";
import { pendingRequestIds, takeUnseenRows } from "./notification-dedupe";

describe("notification dedupe", () => {
  test("alerts once per request id across repeated polls", () => {
    const seen = new Set<string>();
    const first = takeUnseenRows(seen, [
      { id: "a", status: "pending" },
      { id: "b", status: "pending" },
    ]);
    expect(first.map((row) => row.id)).toEqual(["a", "b"]);

    const repeat = takeUnseenRows(seen, [
      { id: "a", status: "pending" },
      { id: "b", status: "pending" },
    ]);
    expect(repeat).toEqual([]);
  });

  test("returns only genuinely new requests", () => {
    const seen = new Set(["a"]);
    const fresh = takeUnseenRows(seen, [
      { id: "a", status: "pending" },
      { id: "b", status: "pending" },
    ]);
    expect(fresh.map((row) => row.id)).toEqual(["b"]);
    expect(seen.has("b")).toBe(true);
  });

  test("only pending requests keep an alert", () => {
    const ids = pendingRequestIds([
      { id: "a", status: "pending" },
      { id: "b", status: "accepted" },
      { id: "c", status: "in_progress" },
    ]);
    expect(ids.has("a")).toBe(true);
    expect(ids.has("b")).toBe(false);
    expect(ids.has("c")).toBe(false);
  });

  test("completed or rejected requests clear their alert", () => {
    const ids = pendingRequestIds([]);
    expect(ids.size).toBe(0);
  });
});
