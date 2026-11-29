import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "./db";
import { diningSessions, orders } from "./db/schema";

/**
 * A dining session is one seating at one table. While it is open, every order
 * the customer places at that table is appended to a single bill. Staff toggle
 * ordering on when a customer sits down and off when they leave.
 */
export async function createSessionForTable({
  restaurantId,
  tableId,
  tableLabel,
}: {
  restaurantId: string;
  tableId: string;
  tableLabel: string;
}) {
  const [created] = await db
    .insert(diningSessions)
    .values({
      restaurantId,
      tableId,
      tableLabel,
      status: "open",
    })
    .returning();
  return created;
}

export async function findOpenSessionForTable(
  restaurantId: string,
  tableId: string,
) {
  return db.query.diningSessions.findFirst({
    where: and(
      eq(diningSessions.restaurantId, restaurantId),
      eq(diningSessions.tableId, tableId),
      eq(diningSessions.status, "open"),
    ),
    orderBy: (sessions, { desc }) => [desc(sessions.createdAt)],
  });
}

export async function findOpenSessionById(
  restaurantId: string,
  sessionId: string,
) {
  return db.query.diningSessions.findFirst({
    where: and(
      eq(diningSessions.restaurantId, restaurantId),
      eq(diningSessions.id, sessionId),
      eq(diningSessions.status, "open"),
    ),
  });
}

export async function closeSession(sessionId: string) {
  await db
    .update(diningSessions)
    .set({ status: "closed", closedAt: new Date() })
    .where(eq(diningSessions.id, sessionId));
}

/** The single bill (order) attached to a dining session, if one was started. */
export async function findOrderForSession(sessionId: string) {
  return db.query.orders.findFirst({
    where: eq(orders.sessionId, sessionId),
    with: { items: true },
  });
}

/**
 * Turn ordering on for a table. Returns the existing open session if there is
 * one, otherwise creates a fresh one. Callers should guard against duplicates
 * with a transaction.
 */
export async function openSessionForTable({
  restaurantId,
  tableId,
  tableLabel,
}: {
  restaurantId: string;
  tableId: string;
  tableLabel: string;
}) {
  const existing = await findOpenSessionForTable(restaurantId, tableId);
  if (existing) return existing;
  return createSessionForTable({ restaurantId, tableId, tableLabel });
}

/** Turn ordering off for a table by closing any open session. */
export async function closeOpenSessionsForTable(
  restaurantId: string,
  tableId: string,
) {
  await db
    .update(diningSessions)
    .set({ status: "closed", closedAt: new Date() })
    .where(
      and(
        eq(diningSessions.restaurantId, restaurantId),
        eq(diningSessions.tableId, tableId),
        eq(diningSessions.status, "open"),
      ),
    );
}
