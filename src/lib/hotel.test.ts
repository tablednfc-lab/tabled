import { describe, expect, test } from "bun:test";
import {
  BUSINESS_TYPES,
  FOLIO_PAYMENT_METHODS,
  REQUEST_STATUSES,
  ROOM_STATUSES,
  businessHasHotel,
  businessHasRestaurant,
  canTransitionRequest,
  generateRoomToken,
  isBusinessType,
  isFolioPaymentMethod,
  isRequestStatus,
  isRoomStatus,
  isRoomToken,
  requestStatusLabel,
  roomStatusLabel,
} from "./hotel";

describe("business type", () => {
  test("recognises the three supported types", () => {
    expect(BUSINESS_TYPES).toEqual(["restaurant", "hotel", "both"]);
    expect(isBusinessType("restaurant")).toBe(true);
    expect(isBusinessType("hotel")).toBe(true);
    expect(isBusinessType("both")).toBe(true);
    expect(isBusinessType("spa")).toBe(false);
    expect(isBusinessType(null)).toBe(false);
  });

  test("hotel flag is only on hotel and both", () => {
    expect(businessHasHotel("restaurant")).toBe(false);
    expect(businessHasHotel("hotel")).toBe(true);
    expect(businessHasHotel("both")).toBe(true);
    expect(businessHasHotel(null)).toBe(false);
  });

  test("restaurant flag is only on restaurant and both", () => {
    expect(businessHasRestaurant("restaurant")).toBe(true);
    expect(businessHasRestaurant("hotel")).toBe(false);
    expect(businessHasRestaurant("both")).toBe(true);
  });
});

describe("room status", () => {
  test("recognises all four statuses and labels them", () => {
    expect(ROOM_STATUSES).toEqual([
      "available",
      "occupied",
      "cleaning",
      "maintenance",
    ]);
    for (const status of ROOM_STATUSES) expect(isRoomStatus(status)).toBe(true);
    expect(roomStatusLabel("occupied")).toBe("Occupied");
    expect(roomStatusLabel("maintenance")).toBe("Maintenance");
    expect(roomStatusLabel("nonsense")).toBe("Available");
  });
});

describe("request status", () => {
  test("recognises all five statuses", () => {
    expect(REQUEST_STATUSES).toEqual([
      "pending",
      "accepted",
      "in_progress",
      "completed",
      "rejected",
    ]);
    for (const status of REQUEST_STATUSES) expect(isRequestStatus(status)).toBe(true);
    expect(requestStatusLabel("in_progress")).toBe("In progress");
  });

  test("allows only forward transitions", () => {
    expect(canTransitionRequest("pending", "accepted")).toBe(true);
    expect(canTransitionRequest("pending", "in_progress")).toBe(true);
    expect(canTransitionRequest("pending", "rejected")).toBe(true);
    expect(canTransitionRequest("accepted", "in_progress")).toBe(true);
    expect(canTransitionRequest("accepted", "completed")).toBe(true);
    expect(canTransitionRequest("in_progress", "completed")).toBe(true);
    // No going backwards or leaving a terminal state.
    expect(canTransitionRequest("accepted", "pending")).toBe(false);
    expect(canTransitionRequest("completed", "in_progress")).toBe(false);
    expect(canTransitionRequest("rejected", "accepted")).toBe(false);
    expect(canTransitionRequest("pending", "completed")).toBe(false);
  });

  test("rejects unknown source status", () => {
    expect(canTransitionRequest("weird", "accepted")).toBe(false);
    expect(canTransitionRequest(null, "accepted")).toBe(false);
  });
});

describe("folio payment methods", () => {
  test("supports manual cash, UPI and card only", () => {
    expect(FOLIO_PAYMENT_METHODS).toEqual(["cash", "upi", "card"]);
    expect(isFolioPaymentMethod("cash")).toBe(true);
    expect(isFolioPaymentMethod("upi")).toBe(true);
    expect(isFolioPaymentMethod("card")).toBe(true);
    expect(isFolioPaymentMethod("online")).toBe(false);
    expect(isFolioPaymentMethod(null)).toBe(false);
  });
});

describe("room QR tokens", () => {
  test("tokens are 32 chars, alphanumeric and unguessable", () => {
    const tokens = new Set<string>();
    for (let i = 0; i < 500; i += 1) {
      const token = generateRoomToken();
      expect(token).toHaveLength(32);
      expect(isRoomToken(token)).toBe(true);
      tokens.add(token);
    }
    // 500 draws from a 62^32 space must all be unique.
    expect(tokens.size).toBe(500);
  });

  test("token alphabet avoids ambiguous separators and URL-unsafe chars", () => {
    for (let i = 0; i < 50; i += 1) {
      expect(/^[0-9A-Za-z]{32}$/.test(generateRoomToken())).toBe(true);
    }
  });

  test("rejects short or malformed tokens", () => {
    expect(isRoomToken("")).toBe(false);
    expect(isRoomToken("short")).toBe(false);
    expect(isRoomToken("has space in the token value")).toBe(false);
    expect(isRoomToken("../etc/passwd")).toBe(false);
    expect(isRoomToken(null)).toBe(false);
  });
});
