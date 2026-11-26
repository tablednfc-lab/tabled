import "server-only";
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { db } from "./db";
import { subscriptions } from "./db/schema";

export const PLAN_MONTHS = [1, 3, 6, 12] as const;
export type PlanMonths = (typeof PLAN_MONTHS)[number];
export const MONTHLY_PRICE = 49900;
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
