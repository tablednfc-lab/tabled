import Link from "next/link";
import { count, desc, eq, ne, sql } from "drizzle-orm";
import { ArrowUpRight, UtensilsCrossed } from "lucide-react";
import { db } from "@/lib/db";
import { orders, restaurants, subscriptions } from "@/lib/db/schema";
import { user } from "@/lib/db/auth-schema";
import { formatMoney } from "@/lib/money";
import { getTheme } from "@/lib/themes";
import { SubscriptionActions } from "@/components/admin/subscription-actions";

export type AdminRestaurantRow = {
  id: string;
  name: string;
  slug: string;
  theme: string;
  isActive: boolean;
  createdAt: Date;
  ownerEmail: string;
  ownerName: string;
  orderCount: number;
  revenue: number;
  subscriptionId: string | null;
  subscriptionStatus: string;
  plan: string;
  price: number;
  currency: string;
  currentPeriodEnd: Date | null;
  trialEndsAt: Date | null;
};

const STATUS_STYLES: Record<string, string> = {
  active: "border-emerald-800 bg-emerald-950 text-emerald-300",
  trialing: "border-amber-800 bg-amber-950 text-amber-300",
  past_due: "border-orange-800 bg-orange-950 text-orange-300",
  cancelled: "border-zinc-700 bg-zinc-900 text-zinc-400",
};

const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

export async function loadAdminRestaurants(): Promise<AdminRestaurantRow[]> {
  const orderStats = db
    .select({
      restaurantId: orders.restaurantId,
      orderCount: count().as("order_count"),
      revenue: sql<number>`coalesce(sum(${orders.total}), 0)`.as("revenue"),
    })
    .from(orders)
    .where(ne(orders.status, "cancelled"))
    .groupBy(orders.restaurantId)
    .as("order_stats");

  const rows = await db
    .select({
      id: restaurants.id,
      name: restaurants.name,
      slug: restaurants.slug,
      theme: restaurants.theme,
      isActive: restaurants.isActive,
      createdAt: restaurants.createdAt,
      ownerEmail: user.email,
      ownerName: user.name,
      orderCount: orderStats.orderCount,
      revenue: orderStats.revenue,
      subscriptionId: subscriptions.id,
      subscriptionStatus: subscriptions.status,
      plan: subscriptions.plan,
      price: subscriptions.price,
      currency: subscriptions.currency,
      currentPeriodEnd: subscriptions.currentPeriodEnd,
      trialEndsAt: subscriptions.trialEndsAt,
    })
    .from(restaurants)
    .innerJoin(user, eq(user.id, restaurants.ownerId))
    .leftJoin(subscriptions, eq(subscriptions.restaurantId, restaurants.id))
    .leftJoin(orderStats, eq(orderStats.restaurantId, restaurants.id))
    .orderBy(desc(restaurants.createdAt));

  return rows.map((row) => ({
    ...row,
    orderCount: Number(row.orderCount ?? 0),
    revenue: Number(row.revenue ?? 0),
    subscriptionStatus: row.subscriptionStatus ?? "none",
    plan: row.plan ?? "tabled-monthly",
    price: row.price ?? 49900,
    currency: row.currency ?? "INR",
  }));
}

export function RestaurantsTable({ rows }: { rows: AdminRestaurantRow[] }) {
  if (rows.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 px-6 py-16 text-center">
        <UtensilsCrossed
          className="mx-auto size-6 text-zinc-500"
          aria-hidden
        />
        <p className="mt-3 font-medium">No restaurants yet</p>
        <p className="mt-1 text-sm text-zinc-400">
          When someone signs up and sets up a restaurant it appears here.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-zinc-800">
      <table className="w-full text-sm">
        <thead className="border-b border-zinc-800 bg-zinc-900/60 text-left text-xs uppercase tracking-wider text-zinc-500">
          <tr>
            <th className="px-4 py-3 font-medium">Restaurant</th>
            <th className="hidden px-4 py-3 font-medium lg:table-cell">Owner</th>
            <th className="hidden px-4 py-3 font-medium md:table-cell">Orders</th>
            <th className="px-4 py-3 font-medium">Subscription</th>
            <th className="hidden px-4 py-3 font-medium sm:table-cell">Renews</th>
            <th className="px-4 py-3 text-right font-medium">Manage</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-800">
          {rows.map((row) => {
            const theme = getTheme(row.theme);
            return (
              <tr key={row.id} className="align-middle">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-semibold"
                      style={{
                        backgroundColor: theme.brandMuted,
                        color: theme.brand,
                      }}
                      aria-hidden
                    >
                      {row.name.slice(0, 2).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <Link
                        href={`/r/${row.slug}`}
                        target="_blank"
                        className="flex items-center gap-1 font-medium hover:underline"
                      >
                        <span className="truncate">{row.name}</span>
                        <ArrowUpRight className="size-3 shrink-0 text-zinc-500" aria-hidden />
                      </Link>
                      <p className="text-xs text-zinc-500">
                        /r/{row.slug} · {theme.name} theme
                        {!row.isActive && " · paused"}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="hidden px-4 py-3 lg:table-cell">
                  <p className="truncate text-zinc-300">{row.ownerName}</p>
                  <p className="truncate text-xs text-zinc-500">{row.ownerEmail}</p>
                </td>
                <td className="hidden px-4 py-3 md:table-cell">
                  <p className="tabular-nums text-zinc-300">{row.orderCount}</p>
                  <p className="text-xs tabular-nums text-zinc-500">
                    {formatMoney(row.revenue, row.currency)}
                  </p>
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium capitalize ${
                      STATUS_STYLES[row.subscriptionStatus] ?? STATUS_STYLES.cancelled
                    }`}
                  >
                    {row.subscriptionStatus.replace("_", " ")}
                  </span>
                  <p className="mt-1 text-xs tabular-nums text-zinc-500">
                    {formatMoney(row.price, row.currency)}/mo
                  </p>
                </td>
                <td className="hidden px-4 py-3 text-zinc-400 sm:table-cell">
                  {row.currentPeriodEnd
                    ? dateFormatter.format(row.currentPeriodEnd)
                    : row.trialEndsAt
                      ? `Trial ends ${dateFormatter.format(row.trialEndsAt)}`
                      : "—"}
                </td>
                <td className="px-4 py-3 text-right">
                  {row.subscriptionId ? (
                    <SubscriptionActions
                      subscriptionId={row.subscriptionId}
                      restaurantName={row.name}
                      status={row.subscriptionStatus}
                    />
                  ) : (
                    <span className="text-xs text-zinc-500">No plan</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export async function AdminStats() {
  const [restaurantCount] = await db.select({ value: count() }).from(restaurants);
  const [orderStats] = await db
    .select({
      total: count(),
      revenue: sql<number>`coalesce(sum(${orders.total}), 0)::int`,
    })
    .from(orders)
    .where(sql`${orders.status} <> 'cancelled'`);

  const subs = await db
    .select({ status: subscriptions.status, n: count() })
    .from(subscriptions)
    .groupBy(subscriptions.status);

  const byStatus = new Map(subs.map((row) => [row.status, Number(row.n)]));
  const active = byStatus.get("active") ?? 0;
  const trialing = byStatus.get("trialing") ?? 0;
  const pastDue = byStatus.get("past_due") ?? 0;

  return {
    restaurants: Number(restaurantCount?.value ?? 0),
    orders: Number(orderStats?.total ?? 0),
    revenue: Number(orderStats?.revenue ?? 0),
    active,
    trialing,
    pastDue,
    mrr: active * 499,
  };
}
