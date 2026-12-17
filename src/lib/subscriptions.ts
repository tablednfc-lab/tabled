import "server-only";
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { db } from "./db";
import { subscriptions } from "./db/schema";
import { MONTHLY_PRICE } from "./plan";

export const PLAN_MONTHS = [1, 3, 6, 12] as const;
export type PlanMonths = (typeof PLAN_MONTHS)[number];
export { MONTHLY_PRICE };
export const TRIAL_DAYS = 14;

export type SubscriptionStatusView =
  | "active"
  | "trialing"
  | "expired"
  | "suspended"
  | "cancelled"
  | "none";

export type SubscriptionLike =
  | {
      status: string;
      currentPeriodEnd: Date | null;
      trialEndsAt: Date | null;
    }
  | null
  | undefined;

export function addMonths(from: Date, months: number) {
  const result = new Date(from.getTime());
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const daysInTargetMonth = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();
  result.setUTCDate(Math.min(day, daysInTargetMonth));
  return result;
}

export function subscriptionExpiry(sub: SubscriptionLike): Date | null {
  if (!sub) return null;
  return sub.currentPeriodEnd ?? sub.trialEndsAt ?? null;
}

export function effectiveStatus(
  sub: SubscriptionLike,
  now: Date = new Date(),
): SubscriptionStatusView {
  if (!sub) return "none";
  if (sub.status === "suspended") return "suspended";
  if (sub.status === "cancelled") return "cancelled";

  const end = subscriptionExpiry(sub);
  if (end && end.getTime() <= now.getTime()) return "expired";

  if (sub.status === "trialing") return "trialing";
  if (sub.status === "active") return "active";
  return "expired";
}

export function hasAccess(
  sub: SubscriptionLike,
  now: Date = new Date(),
): boolean {
  const status = effectiveStatus(sub, now);
  return status === "active" || status === "trialing";
}

/**
 * The status implied purely by the dates, used when lifting a suspension so a
 * resumed client gets back the access they already paid for (or none if their
 * period ran out while suspended).
 */
export function statusFromDates(
  sub: SubscriptionLike,
  now: Date = new Date(),
): "active" | "trialing" | "expired" {
  const end = subscriptionExpiry(sub);
  if (!end || end.getTime() <= now.getTime()) return "expired";
  return sub?.currentPeriodEnd ? "active" : "trialing";
}

export async function getSubscription(restaurantId: string) {
  return db.query.subscriptions.findFirst({
    where: eq(subscriptions.restaurantId, restaurantId),
  });
}

let lastSyncAt = 0;

export async function syncExpiredSubscriptions(force = false) {
  const now = Date.now();
  if (!force && now - lastSyncAt < 60_000) return;
  lastSyncAt = now;

  await db
    .update(subscriptions)
    .set({ status: "expired" })
    .where(
      and(
        inArray(subscriptions.status, ["active", "trialing", "past_due"]),
        lt(
          sql`coalesce(${subscriptions.currentPeriodEnd}, ${subscriptions.trialEndsAt})`,
          new Date(),
        ),
      ),
    );
}
