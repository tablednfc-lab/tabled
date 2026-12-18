/**
 * Small pure helpers behind the dashboard notification listener. Kept separate
 * so the "never alert twice" and "clear resolved requests" rules can be tested
 * without a DOM.
 */

/**
 * Returns rows whose id has not been seen yet, and records every incoming id as
 * seen. Callers alert only for the returned rows, so polling the same payload
 * again can never raise a duplicate notification.
 */
export function takeUnseenRows<T extends { id: string }>(
  seen: Set<string>,
  incoming: T[],
): T[] {
  const fresh = incoming.filter((row) => !seen.has(row.id));
  for (const row of incoming) seen.add(row.id);
  return fresh;
}

/**
 * Request ids that should still show a popup: the request must still be in the
 * open list and still be waiting for the owner (`pending`). Accepting,
 * completing or rejecting a request removes its alert.
 */
export function pendingRequestIds(
  rows: { id: string; status: string }[],
): Set<string> {
  return new Set(
    rows.filter((row) => row.status === "pending").map((row) => row.id),
  );
}
