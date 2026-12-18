"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { Bell, Check, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";
import type { BoardOrder } from "@/components/dashboard/orders-board";
import type { HotelRequestRow } from "@/lib/hotel";
import { pendingRequestIds, takeUnseenRows } from "@/lib/notification-dedupe";

/**
 * Global, persistent notification listener for the whole dashboard.
 *
 * Mounted once by [DashboardShell], so it keeps polling and alerting no matter
 * which dashboard page is open. It covers both restaurant orders and hotel
 * service requests with one system:
 *  - polls open orders and open hotel requests every 7s,
 *  - detects genuinely new orders, add-more (item changes) and room requests,
 *  - plays the configured chime and repeats it until acknowledged,
 *  - raises in-page popups with the order/room and request details,
 *  - fires a native Android notification inside the Tabled app,
 *  - exposes live orders/requests + unread counts for the nav badges.
 */

export type OrderAlert = {
  id: string;
  orderId: string;
  kind: "new" | "update";
  tableLabel: string;
  orderShort: string;
  total: number;
  itemCount: number;
  at: number;
};

export type RequestAlert = {
  id: string;
  requestId: string;
  roomLabel: string;
  serviceName: string;
  quantity: number;
  note: string | null;
  at: number;
};

type OrderAlertsContextValue = {
  orders: BoardOrder[];
  setOrders: React.Dispatch<React.SetStateAction<BoardOrder[]>>;
  refreshing: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  soundOn: boolean;
  toggleSound: () => void;
  testSound: () => void;
  alerts: OrderAlert[];
  acknowledge: (id: string) => void;
  acknowledgeAll: () => void;
  unreadCount: number;
  currency: string;
  requests: HotelRequestRow[];
  refreshRequests: () => Promise<void>;
  requestAlerts: RequestAlert[];
  acknowledgeRequest: (id: string) => void;
  requestUnread: number;
};

const OrderAlertsContext = createContext<OrderAlertsContextValue | null>(null);

/** Changes whenever the guest adds or removes dishes (not when staff change status). */
function orderSignature(order: BoardOrder) {
  const items = order.items
    .map((item) => `${item.id}:${item.quantity}`)
    .sort()
    .join(",");
  return `${order.total}|${items}`;
}

function shortId(id: string) {
  return `#${id.slice(0, 5).toUpperCase()}`;
}

export function useOrderAlerts(): OrderAlertsContextValue {
  const value = useContext(OrderAlertsContext);
  if (!value) {
    throw new Error("useOrderAlerts must be used inside OrderAlertsProvider");
  }
  return value;
}

export function OrderAlertsProvider({
  currency,
  hotelEnabled = false,
  initialRequests = [],
  children,
}: {
  currency: string;
  hotelEnabled?: boolean;
  initialRequests?: HotelRequestRow[];
  children: React.ReactNode;
}) {
  const [orders, setOrders] = useState<BoardOrder[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [soundOn, setSoundOn] = useState(true);
  const [alerts, setAlerts] = useState<OrderAlert[]>([]);
  const [requests, setRequests] = useState<HotelRequestRow[]>(initialRequests);
  const [requestAlerts, setRequestAlerts] = useState<RequestAlert[]>([]);

  const audioRef = useRef<AudioContext | null>(null);
  const signatures = useRef(new Map<string, string>());
  const firstLoad = useRef(true);
  const notified = useRef(new Set<string>());
  const seenRequests = useRef(new Set(initialRequests.map((row) => row.id)));

  useEffect(() => {
    const stored = window.localStorage.getItem("tabled:sound");
    if (stored === "off") setSoundOn(false);
  }, []);

  // Browsers block audio until the user interacts; unlock on first gesture.
  useEffect(() => {
    const unlock = () => {
      const context = audioRef.current;
      if (context && context.state === "suspended") void context.resume();
    };
    window.addEventListener("pointerdown", unlock);
    return () => window.removeEventListener("pointerdown", unlock);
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
      // Audio is a nice-to-have; alerts still show without it.
    }
  }, []);

  const notifyNative = useCallback((title: string, body: string) => {
    try {
      const bridge = (
        window as unknown as {
          TabledNative?: { notifyOrder?: (t: string, b: string) => void };
        }
      ).TabledNative;
      bridge?.notifyOrder?.(title, body);
    } catch {
      // Not inside the app; the in-page popup still shows.
    }
  }, []);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const response = await fetch("/api/orders?filter=open", { cache: "no-store" });
      const data = (await response.json()) as {
        orders?: BoardOrder[];
        error?: string;
      };
      if (!response.ok || !data.orders) {
        setError(data.error ?? "We could not refresh orders.");
        return;
      }
      const incoming = data.orders;
      const events: OrderAlert[] = [];

      for (const order of incoming) {
        const signature = orderSignature(order);
        const previous = signatures.current.get(order.id);
        const dedupeKey = `${order.id}:${signature}`;
        const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);

        if (!previous && !firstLoad.current) {
          if (notified.current.has(dedupeKey)) continue;
          notified.current.add(dedupeKey);
          events.push({
            id: `${order.id}-${Date.now()}-new`,
            orderId: order.id,
            kind: "new",
            tableLabel: order.tableLabel,
            orderShort: shortId(order.id),
            total: order.total,
            itemCount,
            at: Date.now(),
          });
        } else if (previous && previous !== signature) {
          if (notified.current.has(dedupeKey)) continue;
          notified.current.add(dedupeKey);
          events.push({
            id: `${order.id}-${Date.now()}-update`,
            orderId: order.id,
            kind: "update",
            tableLabel: order.tableLabel,
            orderShort: shortId(order.id),
            total: order.total,
            itemCount,
            at: Date.now(),
          });
        }
      }

      incoming.forEach((order) =>
        signatures.current.set(order.id, orderSignature(order)),
      );
      firstLoad.current = false;
      setOrders(incoming);

      if (events.length > 0) {
        setAlerts((current) => [...events, ...current]);
        const first = events[0];
        notifyNative(
          events.length === 1
            ? first.kind === "new"
              ? `New order · ${first.tableLabel}`
              : `More items · ${first.tableLabel}`
            : `${events.length} order updates`,
          events.length === 1
            ? `${first.orderShort} · ${first.itemCount} ${first.itemCount === 1 ? "item" : "items"} · ${formatMoney(first.total, currency)}`
            : "New orders and add-more arrived.",
        );
      }
    } catch {
      setError("We could not reach the server. Check your connection.");
    } finally {
      setRefreshing(false);
    }
  }, [currency, notifyNative]);

  const refreshRequests = useCallback(async () => {
    try {
      const response = await fetch("/api/hotel/requests?filter=open", {
        cache: "no-store",
      });
      const data = (await response.json()) as {
        requests?: HotelRequestRow[];
        error?: string;
      };
      if (!response.ok || !data.requests) return;

      const incoming = data.requests;
      const fresh = takeUnseenRows(seenRequests.current, incoming);

      // Only requests still waiting for action keep a popup; accepting,
      // completing or rejecting clears the alert, and completed/rejected rows
      // drop out of the open list entirely.
      const pending = pendingRequestIds(incoming);
      setRequestAlerts((current) =>
        current.filter((alert) => pending.has(alert.requestId)),
      );

      if (fresh.length > 0) {
        const now = Date.now();
        const events: RequestAlert[] = fresh
          .filter((row) => row.status === "pending")
          .map((row) => ({
            id: `request-${row.id}-${now}`,
            requestId: row.id,
            roomLabel: row.roomLabel,
            serviceName: row.serviceName,
            quantity: row.quantity,
            note: row.note,
            at: now,
          }));
        if (events.length > 0) {
          setRequestAlerts((current) => [...events, ...current]);
          const first = events[0];
          notifyNative(
            events.length === 1
              ? `New Service Request · Room ${first.roomLabel}`
              : `${events.length} new service requests`,
            events.length === 1
              ? `${first.serviceName} · Qty ${first.quantity}${first.note ? ` · ${first.note}` : ""}`
              : "New guest service requests arrived.",
          );
        }
      }

      setRequests(incoming);
    } catch {
      // Keep the last known list on network error.
    }
  }, [notifyNative]);

  // Poll orders for as long as the dashboard is open, on every page.
  useEffect(() => {
    void refresh();
    const interval = window.setInterval(() => void refresh(), 7000);
    return () => window.clearInterval(interval);
  }, [refresh]);

  // Poll hotel requests globally too, so alerts work on any dashboard page.
  useEffect(() => {
    if (!hotelEnabled) return;
    void refreshRequests();
    const interval = window.setInterval(() => void refreshRequests(), 7000);
    return () => window.clearInterval(interval);
  }, [hotelEnabled, refreshRequests]);

  // Play the chime immediately when alerts appear, then repeat until the
  // owner acknowledges every alert — respecting the sound setting.
  const pendingAlertCount = alerts.length + requestAlerts.length;
  useEffect(() => {
    if (pendingAlertCount === 0 || !soundOn) return;
    playChime();
    const interval = window.setInterval(() => playChime(), 8000);
    return () => window.clearInterval(interval);
  }, [pendingAlertCount, soundOn, playChime]);

  const acknowledge = useCallback((id: string) => {
    setAlerts((current) => current.filter((alert) => alert.id !== id));
  }, []);

  const acknowledgeRequest = useCallback((id: string) => {
    setRequestAlerts((current) => current.filter((alert) => alert.id !== id));
  }, []);

  const acknowledgeAll = useCallback(() => {
    setAlerts([]);
    setRequestAlerts([]);
  }, []);

  const toggleSound = useCallback(() => {
    setSoundOn((current) => {
      const next = !current;
      window.localStorage.setItem("tabled:sound", next ? "on" : "off");
      return next;
    });
  }, []);

  const testSound = useCallback(() => playChime(), [playChime]);

  // Reflect unread alerts in the tab title so it is visible on other tabs.
  const unreadCount = alerts.length + requestAlerts.length;
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\)\s*/, "");
    document.title = unreadCount > 0 ? `(${unreadCount}) ${base}` : base;
    return () => {
      document.title = base;
    };
  }, [unreadCount]);

  const value = useMemo<OrderAlertsContextValue>(
    () => ({
      orders,
      setOrders,
      refreshing,
      error,
      refresh,
      soundOn,
      toggleSound,
      testSound,
      alerts,
      acknowledge,
      acknowledgeAll,
      unreadCount,
      currency,
      requests,
      refreshRequests,
      requestAlerts,
      acknowledgeRequest,
      requestUnread: requestAlerts.length,
    }),
    [
      orders,
      refreshing,
      error,
      refresh,
      soundOn,
      toggleSound,
      testSound,
      alerts,
      acknowledge,
      acknowledgeAll,
      unreadCount,
      currency,
      requests,
      refreshRequests,
      requestAlerts,
      acknowledgeRequest,
    ],
  );

  return (
    <OrderAlertsContext.Provider value={value}>
      {children}
      <GlobalAlertPopup />
    </OrderAlertsContext.Provider>
  );
}

/** Fixed popup shown on every dashboard page until acknowledged. */
function GlobalAlertPopup() {
  const {
    alerts,
    requestAlerts,
    acknowledge,
    acknowledgeRequest,
    acknowledgeAll,
    soundOn,
    toggleSound,
    currency,
  } = useOrderAlerts();
  const total = alerts.length + requestAlerts.length;
  if (total === 0) return null;

  return (
    <div
      className="pointer-events-none fixed inset-x-3 bottom-3 z-[60] flex flex-col items-end gap-2 sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-[22rem] print:hidden"
      role="region"
      aria-live="assertive"
      aria-label="New order and service request alerts"
    >
      {alerts.slice(0, 4).map((alert) => (
        <div
          key={alert.id}
          className="pointer-events-auto w-full rounded-xl border-2 border-amber-400 bg-white p-4 shadow-2xl"
        >
          <div className="flex items-start gap-3">
            <span className="relative mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-amber-500 text-white">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-amber-400 opacity-60" />
              <Bell className="relative size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-amber-950">
                {alert.kind === "new" ? "New Order Received" : "More Items Added"}
              </p>
              <p className="mt-0.5 text-sm text-zinc-700">
                {alert.orderShort} · {alert.tableLabel}
              </p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums text-zinc-900">
                {formatMoney(alert.total, currency)} · {alert.itemCount}{" "}
                {alert.itemCount === 1 ? "item" : "items"}
              </p>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <Button
              size="sm"
              onClick={() => acknowledge(alert.id)}
              className="h-9 flex-1 bg-brand text-brand-foreground hover:bg-brand/90"
            >
              <Check className="size-4" aria-hidden />
              Acknowledge
            </Button>
            <Button asChild size="sm" variant="outline" className="h-9">
              <Link href="/dashboard/orders" onClick={() => acknowledge(alert.id)}>
                View
              </Link>
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              onClick={toggleSound}
              aria-label={soundOn ? "Mute alerts" : "Unmute alerts"}
            >
              {soundOn ? (
                <Volume2 className="size-4" aria-hidden />
              ) : (
                <VolumeX className="size-4" aria-hidden />
              )}
            </Button>
          </div>
        </div>
      ))}

      {requestAlerts.slice(0, 4).map((alert) => (
        <div
          key={alert.id}
          className="pointer-events-auto w-full rounded-xl border-2 border-sky-400 bg-white p-4 shadow-2xl"
        >
          <div className="flex items-start gap-3">
            <span className="relative mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-sky-600 text-white">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-sky-400 opacity-60" />
              <Bell className="relative size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-sky-950">New Service Request</p>
              <p className="mt-0.5 text-sm text-zinc-700">
                Room {alert.roomLabel} · {alert.serviceName}
              </p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums text-zinc-900">
                Quantity {alert.quantity}
              </p>
              {alert.note && (
                <p className="mt-1 text-sm text-zinc-600">“{alert.note}”</p>
              )}
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <Button
              size="sm"
              onClick={() => acknowledgeRequest(alert.id)}
              className="h-9 flex-1 bg-brand text-brand-foreground hover:bg-brand/90"
            >
              <Check className="size-4" aria-hidden />
              Acknowledge
            </Button>
            <Button asChild size="sm" variant="outline" className="h-9">
              <Link
                href="/dashboard/hotel/requests"
                onClick={() => acknowledgeRequest(alert.id)}
              >
                View
              </Link>
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              onClick={toggleSound}
              aria-label={soundOn ? "Mute alerts" : "Unmute alerts"}
            >
              {soundOn ? (
                <Volume2 className="size-4" aria-hidden />
              ) : (
                <VolumeX className="size-4" aria-hidden />
              )}
            </Button>
          </div>
        </div>
      ))}

      {total > 1 && (
        <Button
          size="sm"
          variant="outline"
          className="pointer-events-auto bg-white"
          onClick={acknowledgeAll}
        >
          Acknowledge all ({total})
        </Button>
      )}
    </div>
  );
}
