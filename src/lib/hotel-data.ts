import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db } from "./db";
import {
  hotelRequests,
  hotelRooms,
  hotelServices,
  hotelStays,
  menuCategories,
  menuItems,
  restaurants,
} from "./db/schema";

/**
 * Resolve a room + restaurant from a QR token. Returns null when the token is
 * unknown, revoked, the room is deactivated, or the business is inactive. No
 * internal ids are ever derived from the token — it is a pure opaque lookup.
 */
export async function getRoomByToken(token: string) {
  const row = await db
    .select({
      room: hotelRooms,
      restaurant: restaurants,
    })
    .from(hotelRooms)
    .innerJoin(restaurants, eq(restaurants.id, hotelRooms.restaurantId))
    .where(and(eq(hotelRooms.qrToken, token), eq(hotelRooms.isActive, true)))
    .limit(1);

  const found = row[0];
  if (!found) return null;
  if (found.room.qrRevokedAt) return null;
  if (!found.restaurant.isActive) return null;
  return found;
}

/** The current open stay for a room, if any. */
export async function getOpenStayForRoom(roomId: string) {
  return db.query.hotelStays.findFirst({
    where: and(eq(hotelStays.roomId, roomId), eq(hotelStays.status, "open")),
    orderBy: [asc(hotelStays.openedAt)],
  });
}

/**
 * Ensure there is an open stay for a room. Opens one (and marks the room
 * occupied) if none exists. Safe to call on every guest action.
 */
export async function ensureOpenStay({
  restaurantId,
  roomId,
  roomLabel,
  guestName,
  guestPhone,
}: {
  restaurantId: string;
  roomId: string;
  roomLabel: string;
  guestName?: string | null;
  guestPhone?: string | null;
}) {
  const existing = await getOpenStayForRoom(roomId);
  if (existing) return existing;

  const [created] = await db
    .insert(hotelStays)
    .values({
      restaurantId,
      roomId,
      roomLabel,
      guestName: guestName || null,
      guestPhone: guestPhone || null,
      status: "open",
    })
    .returning();

  await db
    .update(hotelRooms)
    .set({ status: "occupied" })
    .where(
      and(eq(hotelRooms.id, roomId), eq(hotelRooms.restaurantId, restaurantId)),
    );

  return created;
}

/** Active services offered to guests, in display order. */
export async function getActiveHotelServices(restaurantId: string) {
  return db.query.hotelServices.findMany({
    where: and(
      eq(hotelServices.restaurantId, restaurantId),
      eq(hotelServices.isActive, true),
    ),
    orderBy: [asc(hotelServices.sortOrder), asc(hotelServices.createdAt)],
  });
}

/** Menu grouped by category for in-room ordering. */
export async function getHotelMenu(restaurantId: string) {
  return db.query.menuCategories.findMany({
    where: eq(menuCategories.restaurantId, restaurantId),
    orderBy: [asc(menuCategories.sortOrder), asc(menuCategories.createdAt)],
    with: {
      items: {
        orderBy: [asc(menuItems.sortOrder), asc(menuItems.createdAt)],
      },
    },
  });
}

/** Requests belonging to a stay, newest first (guest status view). */
export async function getRequestsForStay(stayId: string) {
  return db.query.hotelRequests.findMany({
    where: eq(hotelRequests.stayId, stayId),
    orderBy: [asc(hotelRequests.createdAt)],
  });
}
