import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, count, desc, eq, gte } from "drizzle-orm";
import {
  ArrowRight,
  AlertTriangle,
  ClipboardList,
  IndianRupee,
  QrCode,
  UtensilsCrossed,
} from "lucide-react";
import { db } from "@/lib/db";
import { menuItems, orders, restaurantTables, subscriptions } from "@/lib/db/schema";
import { getOwnerRestaurant, requireUser } from "@/lib/session";
import { effectiveStatus } from "@/lib/subscriptions";
import { formatMoney } from "@/lib/money";
import { MONTHLY_PRICE_LABEL } from "@/lib/plan";
import { getInventorySummary } from "@/lib/inventory";
import { isOrderStatus, type OrderStatus } from "@/lib/order-status";
import { OrderStatusBadge } from "@/components/order-status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Overview" };

export default async function DashboardPage() {
  const user = await requireUser();
  const restaurant = await getOwnerRestaurant(user.id);
  if (!restaurant) redirect("/dashboard/setup");

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const [todayOrders, itemCount, tableCount, subscription] = await Promise.all([
    db.query.orders.findMany({
      where: and(
        eq(orders.restaurantId, restaurant.id),
        gte(orders.createdAt, startOfDay),
      ),
      orderBy: [desc(orders.createdAt)],
      with: { items: true },
    }),
    db
      .select({ value: count() })
      .from(menuItems)
      .where(eq(menuItems.restaurantId, restaurant.id)),
    db
      .select({ value: count() })
      .from(restaurantTables)
      .where(eq(restaurantTables.restaurantId, restaurant.id)),
    db.query.subscriptions.findFirst({
      where: eq(subscriptions.restaurantId, restaurant.id),
    }),
  ]);

  // Inventory tables may not exist until the migration is applied, so never let
  // the overview page fail because of it.
  const inventoryAlert = await getInventorySummary(restaurant.id)
    .then((summary) => ({
      low: summary.lowStockCount,
      out: summary.outOfStockCount,
    }))
    .catch(() => null);

  const activeOrders = todayOrders.filter(
    (order) => order.status !== "cancelled" && order.status !== "completed",
  );  const revenue = todayOrders
    .filter((order) => order.status !== "cancelled")
    .reduce((sum, order) => sum + order.total, 0);
  const totalItems = Number(itemCount[0]?.value ?? 0);
  const totalTables = Number(tableCount[0]?.value ?? 0);

  const stats = [
    {
      label: "Orders today",
      value: String(todayOrders.length),
      icon: ClipboardList,
    },
    {
      label: "Revenue today",
      value: formatMoney(revenue, restaurant.currency),
      icon: IndianRupee,
    },
    {
      label: "Open orders",
      value: String(activeOrders.length),
      icon: UtensilsCrossed,
    },
    {
      label: "Tables",
      value: String(totalTables),
      icon: QrCode,
    },
  ];

  const recent = todayOrders.slice(0, 6);

  const openByTable = Array.from(
    activeOrders.reduce((map, order) => {
      const entry = map.get(order.tableLabel) ?? {
        label: order.tableLabel,
        count: 0,
        total: 0,
      };
      entry.count += 1;
      entry.total += order.total;
      map.set(order.tableLabel, entry);
      return map;
    }, new Map<string, { label: string; count: number; total: number }>()),
  )
    .map(([, value]) => value)
    .sort((a, b) => b.count - a.count);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl tracking-tight sm:text-3xl">
            Good to see you, {user.name.split(" ")[0]}.
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {new Intl.DateTimeFormat("en-IN", {
              weekday: "long",
              day: "numeric",
              month: "long",
            }).format(new Date())}
          </p>
        </div>
        <Button asChild className="bg-brand text-brand-foreground hover:bg-brand/90">
          <Link href="/dashboard/orders">
            Open live board <ArrowRight className="size-4" aria-hidden />
          </Link>
        </Button>
      </div>

      {(() => {
        const status = effectiveStatus(subscription);
        if (status === "active") return null;
        const copy: Record<string, { message: string; action: string }> = {
          trialing: {
            message: `You are on a free trial of the ${MONTHLY_PRICE_LABEL}/month plan.`,
            action: "View plan",
          },
          expired: {
            message:
              "Your subscription has expired. Menu editing and new orders are paused until Tabled renews it.",
            action: "View billing",
          },
          suspended: {
            message:
              "Your subscription is suspended. Contact Tabled to restore access.",
            action: "View billing",
          },
          cancelled: {
            message: "Your subscription is cancelled.",
            action: "View billing",
          },
          none: {
            message: "No subscription is attached to this restaurant yet.",
            action: "View billing",
          },
        };
        const entry = copy[status] ?? copy.none;
        return (
          <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between">
            <p>{entry.message}</p>
            <Link
              href="/dashboard/billing"
              className="shrink-0 font-medium underline underline-offset-4"
            >
              {entry.action}
            </Link>
          </div>
        );
      })()}

      {inventoryAlert && (inventoryAlert.low > 0 || inventoryAlert.out > 0) && (
        <Link
          href="/dashboard/inventory"
          className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 transition-colors hover:bg-amber-100 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="flex items-center gap-2">
            <AlertTriangle className="size-4 shrink-0" aria-hidden />
            <span>
              {inventoryAlert.out > 0 && (
                <>
                  {inventoryAlert.out} item
                  {inventoryAlert.out === 1 ? "" : "s"} out of stock
                  {inventoryAlert.low > 0 ? " · " : ""}
                </>
              )}
              {inventoryAlert.low > 0 && (
                <>
                  {inventoryAlert.low} low on stock
                </>
              )}
            </span>
          </p>
          <span className="shrink-0 font-medium underline underline-offset-4">
            Open inventory
          </span>
        </Link>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => (
          <Card key={stat.label} className="gap-0 py-4">
            <CardContent className="px-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">{stat.label}</p>
                <stat.icon className="size-4 text-muted-foreground" aria-hidden />
              </div>
              <p className="mt-2 text-2xl font-semibold tabular-nums">{stat.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card className="gap-0 py-0">
          <CardHeader className="flex flex-row items-center justify-between border-b px-5 py-4">
            <CardTitle className="text-base">Today&apos;s orders</CardTitle>
            <Button asChild variant="ghost" size="sm">
              <Link href="/dashboard/orders">View all</Link>
            </Button>
          </CardHeader>
          <CardContent className="px-0 py-0">
            {recent.length === 0 ? (
              <div className="px-5 py-12 text-center">
                <p className="font-medium">No orders yet today.</p>
                <p className="mx-auto mt-1 max-w-xs text-sm text-muted-foreground">
                  Share your menu link or print a table QR code so guests can start
                  ordering.
                </p>
                <Button asChild variant="outline" size="sm" className="mt-4">
                  <Link href="/dashboard/tables">Get table QR codes</Link>
                </Button>
              </div>
            ) : (
              <ul className="divide-y">
                {recent.map((order) => {
                  const status: OrderStatus = isOrderStatus(order.status)
                    ? order.status
                    : "pending";
                  return (
                    <li
                      key={order.id}
                      className="flex items-center gap-3 px-5 py-3.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">
                          {order.tableLabel}
                          <span className="ml-2 font-normal text-muted-foreground">
                            #{order.id.slice(0, 5).toUpperCase()}
                          </span>
                        </p>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {order.items
                            .map((item) => `${item.quantity}× ${item.name}`)
                            .join(", ")}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-medium tabular-nums">
                          {formatMoney(order.total, restaurant.currency)}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                          {new Intl.DateTimeFormat("en-IN", {
                            hour: "2-digit",
                            minute: "2-digit",
                          }).format(order.createdAt)}
                        </p>
                      </div>
                      <OrderStatusBadge status={status} />
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="gap-0 py-0">
          <CardHeader className="border-b px-5 py-4">
            <CardTitle className="text-base">Set up</CardTitle>
          </CardHeader>
          <CardContent className="px-5 py-4">
            <ul className="space-y-3 text-sm">
              <li className="flex items-start gap-3">
                <span
                  className={
                    totalItems > 0
                      ? "mt-1 size-2 rounded-full bg-emerald-500"
                      : "mt-1 size-2 rounded-full border border-muted-foreground"
                  }
                />
                <div className="flex-1">
                  <p className="font-medium">Add your dishes</p>
                  <p className="text-muted-foreground">
                    {totalItems > 0
                      ? `${totalItems} ${totalItems === 1 ? "dish" : "dishes"} on the menu.`
                      : "Your menu is empty right now."}
                  </p>
                  <Link
                    href="/dashboard/menu"
                    className="mt-1 inline-block text-sm font-medium text-brand underline-offset-4 hover:underline"
                  >
                    {totalItems > 0 ? "Edit menu" : "Add a dish"}
                  </Link>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span
                  className={
                    totalTables > 0
                      ? "mt-1 size-2 rounded-full bg-emerald-500"
                      : "mt-1 size-2 rounded-full border border-muted-foreground"
                  }
                />
                <div className="flex-1">
                  <p className="font-medium">Print table QR codes</p>
                  <p className="text-muted-foreground">
                    {totalTables > 0
                      ? `${totalTables} ${totalTables === 1 ? "table" : "tables"} ready.`
                      : "No tables added yet."}
                  </p>
                  <Link
                    href="/dashboard/tables"
                    className="mt-1 inline-block text-sm font-medium text-brand underline-offset-4 hover:underline"
                  >
                    Manage tables
                  </Link>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span className="mt-1 size-2 rounded-full bg-emerald-500" />
                <div className="flex-1">
                  <p className="font-medium">Your menu link</p>
                  <p className="break-all text-muted-foreground">
                    /r/{restaurant.slug}
                  </p>
                  <Link
                    href={`/r/${restaurant.slug}`}
                    target="_blank"
                    className="mt-1 inline-block text-sm font-medium text-brand underline-offset-4 hover:underline"
                  >
                    Open public menu
                  </Link>
                </div>
              </li>
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card className="gap-0 py-0">
        <CardHeader className="flex flex-row items-center justify-between border-b px-5 py-4">
          <CardTitle className="text-base">Open orders by table</CardTitle>
          <Button asChild variant="ghost" size="sm">
            <Link href="/dashboard/orders">Open board</Link>
          </Button>
        </CardHeader>
        <CardContent className="px-5 py-4">
          {openByTable.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No table is waiting on an order right now.
            </p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {openByTable.map((table) => (
                <div
                  key={table.label}
                  className="flex items-center justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{table.label}</p>
                    <p className="text-xs text-muted-foreground">
                      {table.count} open {table.count === 1 ? "order" : "orders"}
                    </p>
                  </div>
                  <p className="shrink-0 text-sm font-semibold tabular-nums">
                    {formatMoney(table.total, restaurant.currency)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
