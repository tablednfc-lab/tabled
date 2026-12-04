"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Armchair,
  Banknote,
  Bell,
  LayoutList,
  Loader2,
  Receipt,
  RefreshCw,
  Smartphone,
  Volume2,
  VolumeX,
  X,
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { PAYMENT_META, type PaymentMethod } from "@/lib/payment";
import { ORDER_TYPE_META, isOrderType, type OrderType } from "@/lib/order-type";
import { cn } from "@/lib/utils";

export type BoardOrder = {
  id: string;
  status: OrderStatus;
  tableLabel: string;
  orderType?: string | null;
  customerName: string | null;
  customerPhone?: string | null;
  deliveryAddress?: string | null;
  note: string | null;
  subtotal: number;
  tax: number;
  total: number;
  paymentMethod?: string | null;
  createdAt: string;
  updatedAt?: string;
  items: { id: string; name: string; price: number; quantity: number }[];
};

type BoardAlert = {
  id: string;
  orderId: string;
  kind: "new" | "update";
  tableLabel: string;
  total: number;
  itemCount: number;
  at: number;
};

/** Changes whenever the guest adds or removes dishes (not when staff change status). */
function orderSignature(order: BoardOrder) {
  const items = order.items
    .map((item) => `${item.id}:${item.quantity}`)
    .sort()
    .join(",");
  return `${order.total}|${items}`;
}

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
  const router = useRouter();
  const [orders, setOrders] = useState(initialOrders);
  const [view, setView] = useState<"board" | "table">("board");
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [soundOn, setSoundOn] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<BoardOrder | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [alerts, setAlerts] = useState<BoardAlert[]>([]);
  const [highlight, setHighlight] = useState<Record<string, number>>({});
  const [paymentTarget, setPaymentTarget] = useState<BoardOrder | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [completing, setCompleting] = useState(false);

  const audioRef = useRef<AudioContext | null>(null);
  const signatures = useRef(
    new Map(initialOrders.map((order) => [order.id, orderSignature(order)])),
  );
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

  // Browsers block audio until the user interacts. Resume the audio context on
  // the first click/tap anywhere so the alert chime can actually be heard.
  useEffect(() => {
    const unlock = () => {
      const context = audioRef.current;
      if (context && context.state === "suspended") void context.resume();
    };
    window.addEventListener("pointerdown", unlock);
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  const flashOrders = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    const until = Date.now() + 15000;
    setHighlight((prev) => {
      const next = { ...prev };
      for (const id of ids) next[id] = until;
      return next;
    });
    window.setTimeout(() => {
      setHighlight((prev) => {
        const next = { ...prev };
        const current = Date.now();
        for (const id of ids) {
          if ((next[id] ?? 0) <= current) delete next[id];
        }
        return next;
      });
    }, 15300);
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
      const start = context.currentTime;
      // Loud, insistent three-burst alarm so staff never miss a new order.
      const pattern = [
        { at: 0, frequency: 988 },
        { at: 0.16, frequency: 1319 },
        { at: 0.42, frequency: 988 },
        { at: 0.58, frequency: 1319 },
        { at: 0.84, frequency: 988 },
        { at: 1.0, frequency: 1319 },
      ];
      for (const note of pattern) {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = "triangle";
        oscillator.frequency.value = note.frequency;
        const begin = start + note.at;
        gain.gain.setValueAtTime(0.0001, begin);
        gain.gain.exponentialRampToValueAtTime(0.6, begin + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, begin + 0.15);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(begin);
        oscillator.stop(begin + 0.17);
      }
    } catch {
      // Audio is a nice-to-have; the board still works without it.
    }
  }, []);

  // Show a real Android notification when a new order arrives while the
  // dashboard is open in the Tabled app. (Background push needs FCM keys.)
  const notifyNative = useCallback((title: string, body: string) => {
    try {
      const bridge = (
        window as unknown as {
          TabledNative?: { notifyOrder?: (t: string, b: string) => void };
        }
      ).TabledNative;
      bridge?.notifyOrder?.(title, body);
    } catch {
      // Not running inside the app; the in-page alert still shows.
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
        const events: BoardAlert[] = [];
        for (const order of incoming) {
          const signature = orderSignature(order);
          const previous = signatures.current.get(order.id);
          const itemCount = order.items.reduce(
            (sum, item) => sum + item.quantity,
            0,
          );
          if (!previous) {
            events.push({
              id: `${order.id}-${Date.now()}-new`,
              orderId: order.id,
              kind: "new",
              tableLabel: order.tableLabel,
              total: order.total,
              itemCount,
              at: Date.now(),
            });
          } else if (previous !== signature) {
            events.push({
              id: `${order.id}-${Date.now()}-update`,
              orderId: order.id,
              kind: "update",
              tableLabel: order.tableLabel,
              total: order.total,
              itemCount,
              at: Date.now(),
            });
          }
        }

        if (events.length > 0) {
          if (soundRef.current) playChime();
          setAlerts(events);
          flashOrders(events.map((event) => event.orderId));

          const first = events[0];
          const moreItems = events.some((event) => event.kind === "update");
          notifyNative(
            events.length === 1
              ? first.kind === "new"
                ? `New order · ${first.tableLabel}`
                : `More items · ${first.tableLabel}`
              : `${events.length} order updates`,
            events.length === 1
              ? `${first.itemCount} ${first.itemCount === 1 ? "item" : "items"} · ${formatMoney(first.total, currency)}`
              : "New orders and add-more arrived.",
          );
          toast.success(
            events.length === 1
              ? first.kind === "new"
                ? `New order from ${first.tableLabel}`
                : `More items added · ${first.tableLabel}`
              : `${events.length} order updates arrived`,
            {
              description:
                events.length === 1
                  ? `${first.itemCount} ${first.itemCount === 1 ? "item" : "items"} · ${formatMoney(first.total, currency)}`
                  : moreItems
                    ? "Guests added dishes to their bills. Open the board to check."
                    : "Open the board to accept them.",
              duration: 12000,
            },
          );
        }
      }
      incoming.forEach((order) =>
        signatures.current.set(order.id, orderSignature(order)),
      );
      firstLoad.current = false;
      setOrders(incoming);
      setNow(Date.now());
    } catch {
      setError("We could not reach the server. Check your connection.");
    } finally {
      setRefreshing(false);
    }
  }, [currency, playChime, notifyNative]);

  useEffect(() => {
    const interval = window.setInterval(refresh, 7000);
    return () => window.clearInterval(interval);
  }, [refresh]);

  async function setStatus(
    order: BoardOrder,
    status: OrderStatus,
    options?: { paymentMethod?: PaymentMethod; silent?: boolean },
  ) {
    setBusyId(order.id);
    try {
      const response = await fetch(`/api/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          ...(options?.paymentMethod
            ? { paymentMethod: options.paymentMethod }
            : {}),
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "We could not update the order.");
        return false;
      }
      if (status === "completed" || status === "cancelled") {
        setOrders((current) => current.filter((entry) => entry.id !== order.id));
        setHighlight((prev) => {
          const next = { ...prev };
          delete next[order.id];
          return next;
        });
      } else {
        setOrders((current) =>
          current.map((entry) =>
            entry.id === order.id ? { ...entry, status } : entry,
          ),
        );
      }
      if (status === "cancelled") toast.success("Order cancelled.");
      if (status === "completed" && !options?.silent) {
        toast.success("Bill completed", {
          description: `${order.tableLabel} · ${formatMoney(order.total, currency)} · ${PAYMENT_META[options?.paymentMethod ?? "cash"].label}`,
          action: {
            label: "View bill",
            onClick: () => router.push(`/dashboard/orders/${order.id}/bill`),
          },
          duration: 15000,
        });
      }
      return true;
    } catch {
      toast.error("We could not reach the server. Try again.");
      return false;
    } finally {
      setBusyId(null);
    }
  }

  function handleAdvance(order: BoardOrder) {
    const next = NEXT_STATUS[order.status];
    if (!next) return;
    if (next === "completed") {
      setPaymentMethod("cash");
      setPaymentTarget(order);
      return;
    }
    void setStatus(order, next);
  }

  async function confirmComplete() {
    if (!paymentTarget) return;
    setCompleting(true);
    const ok = await setStatus(paymentTarget, "completed", {
      paymentMethod,
    });
    setCompleting(false);
    if (ok) setPaymentTarget(null);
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
    const isHighlighted = Boolean(highlight[order.id]);
    const alert = alerts.find((entry) => entry.orderId === order.id);
    return (
      <article
        key={order.id}
        className={cn(
          "rounded-xl border bg-card p-4 shadow-sm transition-all",
          order.status === "pending" && "border-brand/40",
          isHighlighted &&
            "animate-pulse border-2 border-amber-400 bg-amber-50 shadow-lg ring-4 ring-amber-200",
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-medium">{order.tableLabel}</p>
              {isOrderType(order.orderType ?? null) && (
                <span
                  className={cn(
                    "inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                    ORDER_TYPE_META[order.orderType as OrderType].className,
                  )}
                >
                  {ORDER_TYPE_META[order.orderType as OrderType].label}
                </span>
              )}
            </div>
            <p
              className="text-xs text-muted-foreground"
              suppressHydrationWarning
            >
              #{order.id.slice(0, 5).toUpperCase()} ·{" "}
              {timeAgo(order.createdAt, now)}
              {order.customerName ? ` · ${order.customerName}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {alert && (
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white",
                  alert.kind === "new" ? "bg-amber-500" : "bg-rose-500",
                )}
              >
                <Bell className="size-3" aria-hidden />
                {alert.kind === "new" ? "New" : "More items"}
              </span>
            )}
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
            onClick={() => handleAdvance(order)}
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

      {alerts.length > 0 && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-xl border-2 border-amber-400 bg-amber-50 p-4 shadow-lg"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="relative mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-amber-500 text-white">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-amber-400 opacity-60" />
                <Bell className="relative size-5" aria-hidden />
              </span>
              <div>
                <p className="font-semibold text-amber-950">
                  {alerts.length === 1
                    ? alerts[0].kind === "new"
                      ? `New order · ${alerts[0].tableLabel}`
                      : `More items added · ${alerts[0].tableLabel}`
                    : `${alerts.length} new updates`}
                </p>
                <p className="text-sm text-amber-800">
                  {alerts.length === 1
                    ? `${alerts[0].itemCount} ${alerts[0].itemCount === 1 ? "item" : "items"} · ${formatMoney(alerts[0].total, currency)} · just now`
                    : alerts
                        .slice(0, 4)
                        .map(
                          (entry) =>
                            `${entry.tableLabel} ${entry.kind === "new" ? "ordered" : "added items"}`,
                        )
                        .join(" · ")}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Button
                size="sm"
                variant="outline"
                className="h-8 border-amber-300 bg-white/70"
                onClick={() => {
                  const target = alerts[0];
                  if (target) {
                    setHighlight((prev) => {
                      const next = { ...prev };
                      delete next[target.orderId];
                      return next;
                    });
                  }
                  setAlerts((current) => current.slice(1));
                }}
              >
                Dismiss
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Dismiss all alerts"
                onClick={() => {
                  setAlerts([]);
                  setHighlight({});
                }}
              >
                <X className="size-4" aria-hidden />
              </Button>
            </div>
          </div>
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

      <Dialog
        open={Boolean(paymentTarget)}
        onOpenChange={(open) => {
          if (!open && !completing) setPaymentTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Complete bill · {paymentTarget?.tableLabel}</DialogTitle>
            <DialogDescription>
              How did the guest pay? This is saved on the bill you can print
              afterwards.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            {(["cash", "online"] as const).map((method) => {
              const meta = PAYMENT_META[method];
              const selected = paymentMethod === method;
              return (
                <button
                  key={method}
                  type="button"
                  onClick={() => setPaymentMethod(method)}
                  aria-pressed={selected}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors",
                    selected
                      ? "border-brand bg-brand-muted ring-2 ring-brand/40"
                      : "hover:bg-muted/50",
                  )}
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-background text-brand shadow-sm">
                    {method === "cash" ? (
                      <Banknote className="size-5" aria-hidden />
                    ) : (
                      <Smartphone className="size-5" aria-hidden />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{meta.label}</span>
                    <span className="block text-xs text-muted-foreground">
                      {meta.description}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "size-4 rounded-full border-2",
                      selected
                        ? "border-brand bg-brand"
                        : "border-muted-foreground/40",
                    )}
                    aria-hidden
                  />
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2 text-sm">
            <span className="text-muted-foreground">Bill total</span>
            <span className="font-semibold tabular-nums">
              {paymentTarget
                ? formatMoney(paymentTarget.total, currency)
                : formatMoney(0, currency)}
            </span>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setPaymentTarget(null)}
              disabled={completing}
            >
              Cancel
            </Button>
            <Button
              onClick={confirmComplete}
              disabled={completing}
              className="bg-brand text-brand-foreground hover:bg-brand/90"
            >
              {completing && (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              )}
              {completing
                ? "Completing…"
                : `Mark paid · ${PAYMENT_META[paymentMethod].label}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
