import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Armchair, UtensilsCrossed } from "lucide-react";
import { requireRestaurant } from "@/lib/session";
import { getOrderForRestaurant } from "@/lib/menu-data";
import { formatMoney } from "@/lib/money";
import { isOrderStatus } from "@/lib/order-status";
import { isPaymentMethod, PAYMENT_META } from "@/lib/payment";
import { BillPrintButton } from "@/components/dashboard/bill-print-button";
import { OrderStatusBadge } from "@/components/order-status-badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Bill" };

const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export default async function OrderBillPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { restaurant } = await requireRestaurant();
  const { id } = await params;

  const order = await getOrderForRestaurant(restaurant.id, id);
  if (!order) notFound();

  const status = isOrderStatus(order.status) ? order.status : "pending";
  const payment = isPaymentMethod(order.paymentMethod)
    ? PAYMENT_META[order.paymentMethod]
    : null;
  const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between print:hidden">
        <div>
          <Button asChild variant="ghost" size="sm" className="-ml-2 mb-1 h-7 px-2">
            <Link href="/dashboard/orders">
              <ArrowLeft className="size-3.5" aria-hidden />
              Live orders
            </Link>
          </Button>
          <h1 className="font-display text-2xl tracking-tight sm:text-3xl">
            Bill
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {order.tableLabel} · #{order.id.slice(0, 5).toUpperCase()}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <OrderStatusBadge status={status} />
          <BillPrintButton orderId={order.id} />
        </div>
      </div>

      <div className="mx-auto w-full max-w-md rounded-2xl border bg-card p-6 shadow-sm print:max-w-none print:border-0 print:shadow-none">
        <div className="flex items-center gap-3 border-b pb-4">
          <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-brand-muted text-brand">
            {restaurant.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={restaurant.logoUrl}
                alt=""
                className="size-full object-cover"
              />
            ) : (
              <UtensilsCrossed className="size-5" aria-hidden />
            )}
          </span>
          <div className="min-w-0">
            <p className="font-display text-lg leading-tight">{restaurant.name}</p>
            {restaurant.address && (
              <p className="truncate text-xs text-muted-foreground">
                {restaurant.address}
              </p>
            )}
            {restaurant.phone && (
              <p className="text-xs text-muted-foreground">{restaurant.phone}</p>
            )}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-y-1.5 text-sm">
          <span className="text-muted-foreground">Bill no.</span>
          <span className="text-right font-mono">
            #{order.id.slice(0, 8).toUpperCase()}
          </span>
          <span className="text-muted-foreground">Table</span>
          <span className="inline-flex items-center justify-end gap-1 text-right">
            <Armchair className="size-3.5 text-muted-foreground" aria-hidden />
            {order.tableLabel}
          </span>
          <span className="text-muted-foreground">Date</span>
          <span className="text-right">
            {dateFormatter.format(order.createdAt)}
          </span>
          {order.customerName && (
            <>
              <span className="text-muted-foreground">Guest</span>
              <span className="text-right">{order.customerName}</span>
            </>
          )}
        </div>

        <table className="mt-4 w-full text-sm">
          <thead>
            <tr className="border-y text-left text-xs text-muted-foreground">
              <th className="py-2 font-medium">Item</th>
              <th className="py-2 text-center font-medium">Qty</th>
              <th className="py-2 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            {order.items.map((item) => (
              <tr key={item.id} className="border-b last:border-0">
                <td className="py-2 pr-2">
                  <span className="block">{item.name}</span>
                  <span className="block text-xs text-muted-foreground tabular-nums">
                    {formatMoney(item.price, restaurant.currency)} each
                  </span>
                </td>
                <td className="py-2 text-center tabular-nums">{item.quantity}</td>
                <td className="py-2 text-right tabular-nums">
                  {formatMoney(item.price * item.quantity, restaurant.currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-4 space-y-1.5 text-sm">
          <div className="flex justify-between text-muted-foreground">
            <span>
              Subtotal · {itemCount} {itemCount === 1 ? "item" : "items"}
            </span>
            <span className="tabular-nums">
              {formatMoney(order.subtotal, restaurant.currency)}
            </span>
          </div>
          {restaurant.taxPercent > 0 && (
            <div className="flex justify-between text-muted-foreground">
              <span>Tax ({restaurant.taxPercent}%)</span>
              <span className="tabular-nums">
                {formatMoney(order.tax, restaurant.currency)}
              </span>
            </div>
          )}
          <div className="flex justify-between border-t pt-2 text-base font-semibold">
            <span>Total</span>
            <span className="tabular-nums">
              {formatMoney(order.total, restaurant.currency)}
            </span>
          </div>
        </div>

        {order.note && (
          <p className="mt-4 rounded-md bg-muted/60 px-2.5 py-1.5 text-xs text-muted-foreground">
            <span className="font-medium">Note:</span> {order.note}
          </p>
        )}

        <div className="mt-4 flex items-center justify-between rounded-lg border px-3 py-2 text-sm">
          <span className="text-muted-foreground">Payment</span>
          {payment ? (
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium",
                payment.className,
              )}
            >
              {payment.label} · paid
            </span>
          ) : (
            <span className="text-xs font-medium text-amber-700">
              Not marked paid
            </span>
          )}
        </div>
        {order.paidAt && (
          <p className="mt-1.5 text-right text-xs text-muted-foreground">
            Paid {dateFormatter.format(order.paidAt)}
          </p>
        )}

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Thank you for dining with {restaurant.name}.
        </p>
      </div>
    </div>
  );
}
