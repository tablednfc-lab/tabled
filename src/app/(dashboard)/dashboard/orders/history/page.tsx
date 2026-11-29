import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { ArrowLeft, Armchair, Banknote, Receipt, Smartphone } from "lucide-react";
import { db } from "@/lib/db";
import { orders } from "@/lib/db/schema";
import { requireRestaurant } from "@/lib/session";
import { isOrderStatus } from "@/lib/order-status";
import { formatMoney } from "@/lib/money";
import { isPaymentMethod, PAYMENT_META } from "@/lib/payment";
import { OrderStatusBadge } from "@/components/order-status-badge";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Order history" };

const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

export default async function OrderHistoryPage() {
  const { restaurant } = await requireRestaurant();

  const rows = await db.query.orders.findMany({
    where: eq(orders.restaurantId, restaurant.id),
    orderBy: [desc(orders.createdAt)],
    limit: 200,
    with: { items: true },
  });

  const byTable = Array.from(
    rows.reduce((map, order) => {
      const entry = map.get(order.tableLabel) ?? {
        label: order.tableLabel,
        orders: 0,
        revenue: 0,
      };
      entry.orders += 1;
      if (order.status !== "cancelled") entry.revenue += order.total;
      map.set(order.tableLabel, entry);
      return map;
    }, new Map<string, { label: string; orders: number; revenue: number }>()),
  )
    .map(([, value]) => value)
    .sort((a, b) => b.revenue - a.revenue);

  const totalRevenue = rows
    .filter((order) => order.status !== "cancelled")
    .reduce((sum, order) => sum + order.total, 0);

  const paidTotals = rows.reduce(
    (totals, order) => {
      if (order.status === "cancelled") return totals;
      if (order.paymentMethod === "cash") totals.cash += order.total;
      else if (order.paymentMethod === "online") totals.online += order.total;
      else totals.unpaid += order.total;
      return totals;
    },
    { cash: 0, online: 0, unpaid: 0 },
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Button asChild variant="ghost" size="sm" className="-ml-2 mb-1 h-7 px-2">
            <Link href="/dashboard/orders">
              <ArrowLeft className="size-3.5" aria-hidden />
              Live orders
            </Link>
          </Button>
          <h1 className="font-display text-2xl tracking-tight sm:text-3xl">
            Order history
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Every order guests have placed, with the table that placed it.
          </p>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card/50 px-4 py-16 text-center">
          <Receipt className="mx-auto size-6 text-muted-foreground" aria-hidden />
          <p className="mt-3 text-sm font-medium">No orders yet</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Once a guest orders from a table, it will appear here.
          </p>
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border bg-card p-4">
              <p className="text-xs text-muted-foreground">Orders recorded</p>
              <p className="mt-1 font-display text-2xl tabular-nums">
                {rows.length}
              </p>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <p className="text-xs text-muted-foreground">Revenue (excl. cancelled)</p>
              <p className="mt-1 font-display text-2xl tabular-nums">
                {formatMoney(totalRevenue, restaurant.currency)}
              </p>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <p className="text-xs text-muted-foreground">Tables served</p>
              <p className="mt-1 font-display text-2xl tabular-nums">
                {byTable.length}
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                <Banknote className="size-5" aria-hidden />
              </span>
              <div>
                <p className="text-xs font-medium text-emerald-800">
                  Paid in cash
                </p>
                <p className="font-display text-xl tabular-nums text-emerald-900">
                  {formatMoney(paidTotals.cash, restaurant.currency)}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
                <Smartphone className="size-5" aria-hidden />
              </span>
              <div>
                <p className="text-xs font-medium text-blue-800">Paid online</p>
                <p className="font-display text-xl tabular-nums text-blue-900">
                  {formatMoney(paidTotals.online, restaurant.currency)}
                </p>
              </div>
            </div>
          </div>

          <section aria-label="Totals by table">
            <h2 className="mb-3 text-sm font-semibold">By table</h2>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {byTable.map((table) => (
                <div
                  key={table.label}
                  className="flex items-center justify-between gap-3 rounded-xl border bg-card px-3 py-2.5"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="flex size-8 items-center justify-center rounded-lg bg-brand-muted text-brand">
                      <Armchair className="size-4" aria-hidden />
                    </span>
                    <div>
                      <p className="text-sm font-medium leading-tight">
                        {table.label}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {table.orders} {table.orders === 1 ? "order" : "orders"}
                      </p>
                    </div>
                  </div>
                  <p className="text-sm font-semibold tabular-nums">
                    {formatMoney(table.revenue, restaurant.currency)}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section aria-label="All orders" className="overflow-hidden rounded-xl border bg-card">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Table</th>
                  <th className="px-4 py-2.5 font-medium">Order</th>
                  <th className="hidden px-4 py-2.5 font-medium sm:table-cell">
                    Placed
                  </th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Payment</th>
                  <th className="px-4 py-2.5 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((order) => {
                  const payment = isPaymentMethod(order.paymentMethod)
                    ? PAYMENT_META[order.paymentMethod]
                    : null;
                  const status = isOrderStatus(order.status)
                    ? order.status
                    : "pending";
                  return (
                    <tr key={order.id} className="border-b last:border-0">
                      <td className="px-4 py-3 font-medium">{order.tableLabel}</td>
                      <td className="px-4 py-3">
                        <p className="font-mono text-xs text-muted-foreground">
                          #{order.id.slice(0, 5).toUpperCase()}
                        </p>
                        <p className="mt-0.5 max-w-[18rem] truncate text-xs text-muted-foreground">
                          {order.items
                            .map((item) => `${item.quantity}× ${item.name}`)
                            .join(", ")}
                        </p>
                        {status === "completed" && (
                          <Link
                            href={`/dashboard/orders/${order.id}/bill`}
                            className="mt-1 inline-block text-xs font-medium text-brand hover:underline"
                          >
                            View bill
                          </Link>
                        )}
                      </td>
                      <td className="hidden px-4 py-3 text-muted-foreground sm:table-cell">
                        {dateFormatter.format(order.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <OrderStatusBadge status={status} />
                      </td>
                      <td className="px-4 py-3">
                        {payment ? (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${payment.className}`}
                          >
                            {order.paymentMethod === "cash" ? (
                              <Banknote className="size-3.5" aria-hidden />
                            ) : (
                              <Smartphone className="size-3.5" aria-hidden />
                            )}
                            {payment.label}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">
                        {formatMoney(order.total, restaurant.currency)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
