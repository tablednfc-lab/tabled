import "server-only";
import { and, eq, ne } from "drizzle-orm";
import { db } from "./db";
import { diningSessions, orders } from "./db/schema";

// Short, unambiguous characters (no 0/O/1/I/L) so staff can read a code aloud.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function randomCode(length = 6) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const byte of bytes) out += CODE_ALPHABET[byte % CODE_ALPHABET.length];
  return out;
}

export async function uniqueSessionCode(restaurantId: string) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = randomCode();
    const existing = await db.query.diningSessions.findFirst({
      where: and(
        eq(diningSessions.restaurantId, restaurantId),
        eq(diningSessions.code, candidate),
        eq(diningSessions.status, "open"),
      ),
      columns: { id: true },
    });
    if (!existing) return candidate;
  }
  // Extremely unlikely fallback: longer random code.
  return randomCode(9);
}

export async function createDiningSession({
  restaurantId,
  tableId,
  tableLabel,
  customerName,
}: {
  restaurantId: string;
  tableId: string | null;
  tableLabel: string;
  customerName?: string | null;
}) {
  const code = await uniqueSessionCode(restaurantId);
  const [created] = await db
    .insert(diningSessions)
    .values({
      restaurantId,
      tableId,
      tableLabel,
      code,
      status: "open",
      customerName: customerName || null,
    })
    .returning();
  return created;
}

export async function findOpenSessionByCode(
  restaurantId: string,
  code: string,
) {
  return db.query.diningSessions.findFirst({
    where: and(
      eq(diningSessions.restaurantId, restaurantId),
      eq(diningSessions.code, code.trim().toUpperCase()),
      eq(diningSessions.status, "open"),
    ),
  });
}

export async function findSessionById(restaurantId: string, sessionId: string) {
  return db.query.diningSessions.findFirst({
    where: and(
      eq(diningSessions.restaurantId, restaurantId),
      eq(diningSessions.id, sessionId),
    ),
  });
}

export async function closeDiningSession(sessionId: string) {
  await db
    .update(diningSessions)
    .set({ status: "closed", closedAt: new Date() })
    .where(eq(diningSessions.id, sessionId));
}

/**
 * The single bill (order) attached to a dining session, if one has been started.
 * A session has at most one order — that is what keeps one code on one bill.
 */
export async function findOrderForSession(sessionId: string) {
  return db.query.orders.findFirst({
    where: eq(orders.sessionId, sessionId),
    with: { items: true },
  });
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
      ne(diningSessions.code, ""),
    ),
    orderBy: (sessions, { desc }) => [desc(sessions.createdAt)],
  });
}
