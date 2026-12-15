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
import { businessHasHotel } from "./hotel";

/**
 * Any Drizzle client that can run queries: either the pooled `db` or a
 * transaction handle passed to `db.transaction(async (tx) => ...)`. Helpers
 * that participate in a transaction MUST accept this and use the caller's
 * client so all writes commit or roll back together.
 */
export type HotelDbClient =
  | typeof db
  | Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Resolve a room + restaurant from a QR token. Returns null when the token is
 * unknown, revoked, the room is deactivated, the business is inactive, or the
 * business is not a hotel. No internal ids are ever derived from the token — it
 * is a pure opaque lookup.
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
  if (!businessHasHotel(found.restaurant.businessType)) return null;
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
 * Ensure there is an open stay for a room, using the caller's database client.
 * MUST be called inside the same transaction as the guest action it supports
 * (request, room order, ...) so stay creation and the action are atomic.
 *
 * Concurrency: a partial unique index (`hotel_stays_open_room_idx`) allows at
 * most one open stay per room. We attempt an insert with ON CONFLICT DO NOTHING
 * and fall back to reading the winning row, so racing callers all end up on
 * the same stay and never create a duplicate.
 */
export async function ensureOpenStay(
  client: HotelDbClient,
  {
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
  },
) {
  const [created] = await client
    .insert(hotelStays)
    .values({
      restaurantId,
      roomId,
      roomLabel,
      guestName: guestName || null,
      guestPhone: guestPhone || null,
      status: "open",
    })
    .onConflictDoNothing()
    .returning();

  if (created) {
    await client
      .update(hotelRooms)
      .set({ status: "occupied" })
      .where(
        and(
          eq(hotelRooms.id, roomId),
          eq(hotelRooms.restaurantId, restaurantId),
        ),
      );
    return created;
  }

  const [existing] = await client
    .select()
    .from(hotelStays)
    .where(
      and(
        eq(hotelStays.restaurantId, restaurantId),
        eq(hotelStays.roomId, roomId),
        eq(hotelStays.status, "open"),
      ),
    )
    .orderBy(asc(hotelStays.openedAt))
    .limit(1);
  if (!existing) {
    throw new Error("Could not open a stay for this room.");
  }
  return existing;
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
