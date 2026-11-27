import "server-only";
import { and, desc, eq, ilike, or } from "drizzle-orm";
import { db } from "./db";
import { restaurants, subscriptionPayments, subscriptions } from "./db/schema";
import { user } from "./db/auth-schema";
import {
  effectiveStatus,
  subscriptionExpiry,
  syncExpiredSubscriptions,
  type SubscriptionStatusView,
} from "./subscriptions";

export type AdminClientRow = {
  subscriptionId: string;
  restaurantId: string;
  restaurantName: string;
  slug: string;
  ownerName: string;
  ownerEmail: string;
  registeredAt: Date;
  status: SubscriptionStatusView;
  rawStatus: string;
  expiry: Date | null;
  plan: string;
  price: number;
  currency: string;
  lastPaymentAmount: number | null;
  lastPaymentMonths: number | null;
  lastPaymentAt: Date | null;
};

export type AdminClientFilter =
  | "all"
  | "active"
  | "expired"
  | "suspended"
  | "trialing"
  | "cancelled";

export const ADMIN_CLIENT_FILTERS: {
  value: AdminClientFilter;
  label: string;
}[] = [
  { value: "all", label: "All clients" },
  { value: "active", label: "Active" },
  { value: "expired", label: "Expired" },
  { value: "suspended", label: "Suspended" },
  { value: "trialing", label: "On trial" },
  { value: "cancelled", label: "Cancelled" },
];

export function parseClientFilter(value: string | undefined): AdminClientFilter {
  return ADMIN_CLIENT_FILTERS.some((entry) => entry.value === value)
    ? (value as AdminClientFilter)
    : "all";
}

export async function loadAdminClients({
  q = "",
  status = "all",
}: {
  q?: string;
  status?: AdminClientFilter;
} = {}): Promise<AdminClientRow[]> {
  await syncExpiredSubscriptions();

  const search = q.trim();
  const pattern = `%${search.replace(/[%_]/g, (match) => `\\${match}`)}%`;

  const rows = await db
    .select({
      subscriptionId: subscriptions.id,
      restaurantId: restaurants.id,
      restaurantName: restaurants.name,
      slug: restaurants.slug,
      ownerName: user.name,
      ownerEmail: user.email,
      registeredAt: user.createdAt,
      rawStatus: subscriptions.status,
      plan: subscriptions.plan,
      price: subscriptions.price,
      currency: subscriptions.currency,
      currentPeriodEnd: subscriptions.currentPeriodEnd,
      trialEndsAt: subscriptions.trialEndsAt,
      lastPaymentAmount: subscriptions.lastPaymentAmount,
      lastPaymentMonths: subscriptions.lastPaymentMonths,
      lastPaymentAt: subscriptions.lastPaymentAt,
    })
    .from(restaurants)
    .innerJoin(user, eq(user.id, restaurants.ownerId))
    .innerJoin(subscriptions, eq(subscriptions.restaurantId, restaurants.id))
    .where(
      search
        ? or(
            ilike(user.name, pattern),
            ilike(user.email, pattern),
            ilike(restaurants.name, pattern),
          )
        : undefined,
    )
    .orderBy(desc(user.createdAt));

  const now = new Date();

  return rows
    .map((row) => {
      const like = {
        status: row.rawStatus,
        currentPeriodEnd: row.currentPeriodEnd,
        trialEndsAt: row.trialEndsAt,
      };
      return {
        ...row,
        status: effectiveStatus(like, now),
        expiry: subscriptionExpiry(like),
      };
    })
    .filter((row) => (status === "all" ? true : row.status === status));
}

export async function loadClientCounts() {
  const rows = await loadAdminClients();
  const counts: Record<AdminClientFilter, number> = {
    all: rows.length,
    active: 0,
    expired: 0,
    suspended: 0,
    trialing: 0,
    cancelled: 0,
  };
  for (const row of rows) {
    if (row.status !== "none") counts[row.status] += 1;
  }
  return counts;
}

export async function loadRecentPayments(limit = 8) {
  const rows = await db
    .select({
      id: subscriptionPayments.id,
      amount: subscriptionPayments.amount,
      currency: subscriptionPayments.currency,
      months: subscriptionPayments.months,
      paidAt: subscriptionPayments.paidAt,
      note: subscriptionPayments.note,
      restaurantName: restaurants.name,
      ownerEmail: user.email,
    })
    .from(subscriptionPayments)
    .innerJoin(
      subscriptions,
      eq(subscriptions.id, subscriptionPayments.subscriptionId),
    )
    .innerJoin(restaurants, eq(restaurants.id, subscriptions.restaurantId))
    .innerJoin(user, eq(user.id, restaurants.ownerId))
    .orderBy(desc(subscriptionPayments.paidAt))
    .limit(limit);

  return rows;
}
