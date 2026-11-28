"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Loader2, RefreshCw, UtensilsCrossed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";
import { STATUS_META, type OrderStatus } from "@/lib/order-status";
import { cn } from "@/lib/utils";

export type TrackedOrder = {
  id: string;
  status: OrderStatus;
  tableLabel: string;
  customerName: string | null;
  note: string | null;
  subtotal: number;
  tax: number;
  total: number;
  createdAt: string;
  items: { id: string; name: string; price: number; quantity: number }[];
  restaurant: { name: string; slug: string; currency: string };
};

const STEPS: { status: OrderStatus; label: string }[] = [
  { status: "pending", label: "Placed" },
  { status: "preparing", label: "Preparing" },
  { status: "served", label: "Served" },
  { status: "completed", label: "Completed" },
];

export function OrderTracker({
  initialOrder,
  tableCode,
}: {
  initialOrder: TrackedOrder;
  tableCode: string | null;
}) {
  const [order, setOrder] = useState(initialOrder);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/public/orders/${initialOrder.id}?slug=${encodeURIComponent(initialOrder.restaurant.slug)}`,
        { cache: "no-store" },
      );
      const data = (await response.json()) as {
        order?: TrackedOrder;
        error?: string;
      };
      if (!response.ok || !data.order) {
        setError(data.error ?? "We could not refresh your order.");
      } else if (mounted.current) {
        setOrder(data.order);
      }
    } catch {
      setError("We could not reach the restaurant. Pull to refresh or try again.");
    } finally {
      if (mounted.current) setRefreshing(false);
    }
  }, [initialOrder.id, initialOrder.restaurant.slug]);

  useEffect(() => {
    if (order.status === "completed" || order.status === "cancelled") return;
    const interval = window.setInterval(refresh, 8000);
    return () => window.clearInterval(interval);
  }, [order.status, refresh]);

  const meta = STATUS_META[order.status];
  const menuHref = tableCode
    ? `/r/${order.restaurant.slug}/table/${tableCode}`
    : `/r/${order.restaurant.slug}`;
  const addable = order.status === "pending";
  const addMoreHref = `${menuHref}${menuHref.includes("?") ? "&" : "?"}orderId=${order.id}`;
  const currentIndex = STEPS.findIndex((step) => step.status === order.status);
  const isCancelled = order.status === "cancelled";
  const currency = order.restaurant.currency;

  return (
    <div className="min-h-svh bg-muted/30">
      <div className="mx-auto w-full max-w-lg px-4 py-6 sm:py-10">
        <div className="mb-6 flex items-center justify-between">
          <Link
            href={addable ? addMoreHref : menuHref}
            className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden /> Back to menu
          </Link>
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
            </span>
            Live
          </span>
        </div>

        <div className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
          <div className="flex items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand text-brand-foreground">
              <UtensilsCrossed className="size-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-sm text-muted-foreground">{order.restaurant.name}</p>
              <h1 className="font-display text-2xl leading-tight">
                {order.tableLabel} · Order #{order.id.slice(0, 6).toUpperCase()}
              </h1>
            </div>
          </div>

          <div
            className={cn(
              "mt-5 rounded-xl border px-4 py-3",
              isCancelled
                ? "border-rose-200 bg-rose-50 text-rose-900"
                : "border-brand/20 bg-brand-muted",
            )}
          >
            <p className="font-medium">{meta.label}</p>
            <p className="mt-0.5 text-sm opacity-80">{meta.description}</p>
          </div>

          {!isCancelled && (
            <ol className="mt-6 flex items-center">
              {STEPS.map((step, index) => {
                const done = currentIndex >= index;
                return (
                  <li key={step.status} className="flex flex-1 items-center last:flex-none">
                    <div className="flex flex-col items-center gap-1.5">
                      <span
                        className={cn(
                          "flex size-7 items-center justify-center rounded-full border text-xs font-medium transition-colors",
                          done
                            ? "border-brand bg-brand text-brand-foreground"
                            : "border-border text-muted-foreground",
                        )}
                      >
                        {done ? <Check className="size-3.5" aria-hidden /> : index + 1}
                      </span>
                      <span
                        className={cn(
                          "text-[11px]",
                          done ? "font-medium text-foreground" : "text-muted-foreground",
                        )}
                      >
                        {step.label}
                      </span>
                    </div>
                    {index < STEPS.length - 1 && (
                      <span
                        aria-hidden
                        className={cn(
                          "mx-1 -mt-5 h-px flex-1",
                          currentIndex > index ? "bg-brand" : "bg-border",
                        )}
                      />
                    )}
                  </li>
                );
              })}
            </ol>
          )}

          <div className="mt-7">
            <h2 className="text-sm font-medium">Your dishes</h2>
            <ul className="mt-3 divide-y">
              {order.items.map((item) => (
                <li key={item.id} className="flex items-center gap-3 py-2.5 text-sm">
                  <span className="w-6 text-muted-foreground tabular-nums">
                    {item.quantity}×
                  </span>
                  <span className="min-w-0 flex-1 truncate">{item.name}</span>
                  <span className="tabular-nums">
                    {formatMoney(item.price * item.quantity, currency)}
                  </span>
                </li>
              ))}
            </ul>

            <div className="mt-3 space-y-1.5 border-t pt-3 text-sm">
              <div className="flex justify-between text-muted-foreground">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatMoney(order.subtotal, currency)}</span>
              </div>
              {order.tax > 0 && (
                <div className="flex justify-between text-muted-foreground">
                  <span>Tax</span>
                  <span className="tabular-nums">{formatMoney(order.tax, currency)}</span>
                </div>
              )}
              <div className="flex justify-between font-semibold">
                <span>Total</span>
                <span className="tabular-nums">{formatMoney(order.total, currency)}</span>
              </div>
            </div>

            {order.note && (
              <div className="mt-4 rounded-lg border bg-muted/50 px-3 py-2 text-sm">
                <span className="text-muted-foreground">Note: </span>
                {order.note}
              </div>
            )}
          </div>

          {error && (
            <p role="alert" className="mt-4 text-sm text-destructive">
              {error}
            </p>
          )}

          <div className="mt-6 flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              onClick={refresh}
              disabled={refreshing}
              className="h-11 flex-1"
            >
              {refreshing ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <RefreshCw className="size-4" aria-hidden />
              )}
              {refreshing ? "Refreshing…" : "Refresh status"}
            </Button>
            <Button asChild className="h-11 flex-1 bg-brand text-brand-foreground hover:bg-brand/90">
              <Link href={addable ? addMoreHref : menuHref}>
                {addable ? "Add more items" : "Start a new order"}
              </Link>
            </Button>
          </div>

          {!addable && !isCancelled && (
            <p className="mt-3 rounded-lg border bg-muted/50 px-3 py-2 text-center text-xs text-muted-foreground">
              This order is already being prepared, so new items can&apos;t be added to
              it. You can still start a separate order if you need more.
            </p>
          )}
          <p className="mt-3 text-center text-xs text-muted-foreground">
            Pay at the table when you are done.
          </p>
        </div>
      </div>
    </div>
  );
}
