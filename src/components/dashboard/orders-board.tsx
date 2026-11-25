"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Armchair,
  LayoutList,
  Loader2,
  Receipt,
  RefreshCw,
  Volume2,
  VolumeX,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { OrderStatusBadge } from "@/components/order-status-badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatMoney } from "@/lib/money";
import {
  NEXT_STATUS,
  NEXT_STATUS_LABEL,
  type OrderStatus,
} from "@/lib/order-status";
import { cn } from "@/lib/utils";

export type BoardOrder = {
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
};

const COLUMNS: { status: OrderStatus; title: string; hint: string }[] = [
  { status: "pending", title: "New", hint: "Accept these first" },
  { status: "preparing", title: "Preparing", hint: "In the kitchen" },
  { status: "served", title: "Served", hint: "At the table" },
];

const STATUS_RANK: Record<OrderStatus, number> = {
  pending: 0,
  preparing: 1,
  served: 2,
  completed: 3,
  cancelled: 4,
};

function timeAgo(iso: string, now: number) {
  const minutes = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return "just now";
  if (minutes === 1) return "1 min ago";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours} h ago`;
}

export function OrdersBoard({
  currency,
  initialOrders,
}: {
  currency: string;
  initialOrders: BoardOrder[];
}) {
  const [orders, setOrders] = useState(initialOrders);
  const [view, setView] = useState<"board" | "table">("board");
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [soundOn, setSoundOn] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<BoardOrder | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const audioRef = useRef<AudioContext | null>(null);
  const knownIds = useRef(new Set(initialOrders.map((order) => order.id)));
  const firstLoad = useRef(true);
  const soundRef = useRef(true);

  useEffect(() => {
    soundRef.current = soundOn;
  }, [soundOn]);

  useEffect(() => {
    const stored = window.localStorage.getItem("tabled:sound");
    if (stored === "off") setSoundOn(false);
  }, []);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(interval);
  }, []);

  const playChime = useCallback(() => {
    try {
      const context =
        audioRef.current ??
        new (window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext)();
      audioRef.current = context;
      if (context.state === "suspended") void context.resume();
      const now = context.currentTime;
      [880, 1174].forEach((frequency, index) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = "sine";
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0.0001, now + index * 0.18);
        gain.gain.exponentialRampToValueAtTime(0.18, now + index * 0.18 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + index * 0.18 + 0.22);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(now + index * 0.18);
        oscillator.stop(now + index * 0.18 + 0.24);
      });
    } catch {
      // Audio is a nice-to-have; the board still works without it.
    }
  }, []);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const response = await fetch("/api/orders?filter=open", {
        cache: "no-store",
      });
      const data = (await response.json()) as {
        orders?: BoardOrder[];
        error?: string;
      };
      if (!response.ok || !data.orders) {
        setError(data.error ?? "We could not refresh orders.");
        return;
      }
      const incoming = data.orders;
      if (!firstLoad.current) {
        const fresh = incoming.filter((order) => !knownIds.current.has(order.id));
        if (fresh.length > 0) {
          if (soundRef.current) playChime();
          const first = fresh[0];
          toast.success(
            fresh.length === 1
              ? `New order from ${first.tableLabel}`
              : `${fresh.length} new orders arrived`,
            {
              description:
                fresh.length === 1
                  ? `${first.items.length} ${first.items.length === 1 ? "item" : "items"} · ${formatMoney(first.total, currency)}`
                  : "Open the board to accept them.",
            },
          );
        }
      }
      incoming.forEach((order) => knownIds.current.add(order.id));
      firstLoad.current = false;
      setOrders(incoming);
      setNow(Date.now());
    } catch {
      setError("We could not reach the server. Check your connection.");
    } finally {
      setRefreshing(false);
    }
  }, [currency, playChime]);

  useEffect(() => {
    const interval = window.setInterval(refresh, 7000);
    return () => window.clearInterval(interval);
  }, [refresh]);

  async function setStatus(order: BoardOrder, status: OrderStatus) {
    setBusyId(order.id);
    try {
      const response = await fetch(`/api/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "We could not update the order.");
        return;
      }
      if (status === "completed" || status === "cancelled") {
        setOrders((current) => current.filter((entry) => entry.id !== order.id));
      } else {
        setOrders((current) =>
          current.map((entry) =>
            entry.id === order.id ? { ...entry, status } : entry,
          ),
        );
      }
      if (status === "cancelled") toast.success("Order cancelled.");
    } catch {
      toast.error("We could not reach the server. Try again.");
    } finally {
      setBusyId(null);
    }
  }

  function toggleSound() {
    const next = !soundOn;
    setSoundOn(next);
    window.localStorage.setItem("tabled:sound", next ? "on" : "off");
    if (next) {
      playChime();
      toast.success("Order sound is on.");
    }
  }

  const openCount = orders.length;

  const tableGroups = Array.from(
    orders.reduce((map, order) => {
      const group = map.get(order.tableLabel) ?? [];
      group.push(order);
      map.set(order.tableLabel, group);
      return map;
    }, new Map<string, BoardOrder[]>()),
  )
    .map(([label, groupOrders]) => ({
      label,
      orders: [...groupOrders].sort(
        (a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status],
      ),
      total: groupOrders.reduce((sum, order) => sum + order.total, 0),
      oldest: groupOrders.reduce(
        (earliest, order) =>
          new Date(order.createdAt) < new Date(earliest)
            ? order.createdAt
            : earliest,
        groupOrders[0].createdAt,
      ),
    }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));

  function renderOrderCard(order: BoardOrder) {
    const next = NEXT_STATUS[order.status];
    return (
      <article
        key={order.id}
        className={cn(
          "rounded-xl border bg-card p-4 shadow-sm",
          order.status === "pending" && "border-brand/40",
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-medium">{order.tableLabel}</p>
            <p
              className="text-xs text-muted-foreground"
              suppressHydrationWarning
            >
              #{order.id.slice(0, 5).toUpperCase()} ·{" "}
              {timeAgo(order.createdAt, now)}
              {order.customerName ? ` · ${order.customerName}` : ""}
            </p>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Actions for order from ${order.tableLabel}`}
              >
                <span className="text-lg leading-none">⋯</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => setCancelTarget(order)}
              >
                Cancel order
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <ul className="mt-3 space-y-1 text-sm">
          {order.items.map((item) => (
            <li key={item.id} className="flex justify-between gap-3">
              <span className="min-w-0 truncate">
                <span className="text-muted-foreground tabular-nums">
                  {item.quantity}×
                </span>{" "}
                {item.name}
              </span>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {formatMoney(item.price * item.quantity, currency)}
              </span>
            </li>
          ))}
        </ul>

        {order.note && (
          <p className="mt-3 rounded-md bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
            <span className="font-medium">Note:</span> {order.note}
          </p>
        )}

        <div className="mt-3 flex items-center justify-between border-t pt-3">
          <OrderStatusBadge status={order.status} />
          <span className="text-sm font-semibold tabular-nums">
            {formatMoney(order.total, currency)}
          </span>
        </div>

        {next && (
          <Button
            onClick={() => setStatus(order, next)}
            disabled={busyId === order.id}
            className="mt-3 h-10 w-full bg-brand text-brand-foreground hover:bg-brand/90"
          >
            {busyId === order.id && (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            )}
            {NEXT_STATUS_LABEL[order.status]}
          </Button>
        )}
      </article>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-2xl tracking-tight sm:text-3xl">
              Live orders
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">
              <span className="relative flex size-1.5">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex size-1.5 rounded-full bg-emerald-500" />
              </span>
              Live
            </span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {openCount === 0
              ? "No open orders. New ones appear here automatically."
              : `${openCount} open ${openCount === 1 ? "order" : "orders"} across ${tableGroups.length} ${tableGroups.length === 1 ? "table" : "tables"} · updates every 7 seconds.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Order view"
            className="inline-flex rounded-lg border bg-card p-0.5"
          >
            <button
              type="button"
              onClick={() => setView("board")}
              aria-pressed={view === "board"}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
                view === "board"
                  ? "bg-brand text-brand-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <LayoutList className="size-3.5" aria-hidden />
              By status
            </button>
            <button
              type="button"
              onClick={() => setView("table")}
              aria-pressed={view === "table"}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
                view === "table"
                  ? "bg-brand text-brand-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Armchair className="size-3.5" aria-hidden />
              By table
            </button>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={toggleSound}
            aria-pressed={soundOn}
          >
            {soundOn ? (
              <Volume2 className="size-4" aria-hidden />
            ) : (
              <VolumeX className="size-4" aria-hidden />
            )}
            {soundOn ? "Sound on" : "Sound off"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={refresh}
            disabled={refreshing}
          >
            {refreshing ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <RefreshCw className="size-4" aria-hidden />
            )}
            {refreshing ? "Refreshing…" : "Refresh"}
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard/orders/history">
              <Receipt className="size-4" aria-hidden />
              History
            </Link>
          </Button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </div>
      )}

      {view === "board" ? (
        <div className="grid gap-5 lg:grid-cols-3">
          {COLUMNS.map((column) => {
            const columnOrders = orders.filter(
              (order) => order.status === column.status,
            );
            return (
              <section key={column.status} className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold">{column.title}</h2>
                    <p className="text-xs text-muted-foreground">{column.hint}</p>
                  </div>
                  <span className="rounded-full border bg-card px-2 py-0.5 text-xs font-medium tabular-nums">
                    {columnOrders.length}
                  </span>
                </div>

                {columnOrders.length === 0 ? (
                  <div className="rounded-xl border border-dashed bg-card/50 px-4 py-10 text-center text-sm text-muted-foreground">
                    Nothing here.
                  </div>
                ) : (
                  columnOrders.map(renderOrderCard)
                )}
              </section>
            );
          })}
        </div>
      ) : tableGroups.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card/50 px-4 py-16 text-center">
          <Armchair
            className="mx-auto size-6 text-muted-foreground"
            aria-hidden
          />
          <p className="mt-3 text-sm font-medium">No tables ordering right now</p>
          <p className="mt-1 text-sm text-muted-foreground">
            When a guest scans a table QR code and orders, that table shows up
            here with its orders grouped together.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2 xl:grid-cols-3">
          {tableGroups.map((group) => (
            <section
              key={group.label}
              aria-label={`Orders for ${group.label}`}
              className="flex flex-col rounded-2xl border bg-muted/30 p-3"
            >
              <div className="flex items-center justify-between gap-2 px-1 pb-3">
                <div className="flex items-center gap-2">
                  <span className="flex size-8 items-center justify-center rounded-lg bg-brand-muted text-brand">
                    <Armchair className="size-4" aria-hidden />
                  </span>
                  <div>
                    <h2 className="text-sm font-semibold leading-tight">
                      {group.label}
                    </h2>
                    <p
                      className="text-xs text-muted-foreground"
                      suppressHydrationWarning
                    >
                      {group.orders.length} open · oldest{" "}
                      {timeAgo(group.oldest, now)}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted-foreground">Running total</p>
                  <p className="text-sm font-semibold tabular-nums">
                    {formatMoney(group.total, currency)}
                  </p>
                </div>
              </div>
              <div className="flex flex-col gap-3">
                {group.orders.map(renderOrderCard)}
              </div>
            </section>
          ))}
        </div>
      )}

      <AlertDialog
        open={Boolean(cancelTarget)}
        onOpenChange={(open) => !open && setCancelTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Cancel the order from {cancelTarget?.tableLabel}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              The guest will see it as cancelled. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelling}>Keep order</AlertDialogCancel>
            <AlertDialogAction
              onClick={async (event) => {
                event.preventDefault();
                if (!cancelTarget) return;
                setCancelling(true);
                await setStatus(cancelTarget, "cancelled");
                setCancelling(false);
                setCancelTarget(null);
              }}
              disabled={cancelling}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {cancelling && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {cancelling ? "Cancelling…" : "Cancel order"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
