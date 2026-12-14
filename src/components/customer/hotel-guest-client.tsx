"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BedDouble,
  CheckCircle2,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Utensils,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/lib/money";
import {
  REQUEST_STATUS_META,
  isRequestStatus,
  type RequestStatus,
} from "@/lib/hotel";

type GuestService = {
  id: string;
  name: string;
  isPaid: boolean;
  price: number;
};

type GuestItem = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  isVeg: boolean;
  isSpicy: boolean;
};

type GuestCategory = { id: string; name: string; items: GuestItem[] };

type GuestOrder = {
  id: string;
  status: string;
  total: number;
  note: string | null;
  createdAt: string;
  items: { name: string; quantity: number; price: number }[];
};

type GuestRequest = {
  id: string;
  serviceName: string;
  quantity: number;
  note: string | null;
  status: string;
  isPaid: boolean;
  amount: number;
  createdAt: string;
};

type Tab = "services" | "food" | "status";

const ORDER_STATUS_LABEL: Record<string, string> = {
  pending: "Received",
  preparing: "Preparing",
  served: "On its way",
  completed: "Delivered",
  cancelled: "Cancelled",
};

export function HotelGuestClient({
  token,
  room,
  restaurant,
  services,
  categories,
  hasOpenStay,
}: {
  token: string;
  room: { label: string; floor: string | null; roomType: string | null };
  restaurant: { name: string; currency: string; taxPercent: number };
  services: GuestService[];
  categories: GuestCategory[];
  hasOpenStay: boolean;
}) {
  const [tab, setTab] = useState<Tab>("services");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [note, setNote] = useState("");
  const [placing, setPlacing] = useState(false);
  const [statusLoading, setStatusLoading] = useState(false);
  const [orders, setOrders] = useState<GuestOrder[]>([]);
  const [requests, setRequests] = useState<GuestRequest[]>([]);
  const [activeStay, setActiveStay] = useState(hasOpenStay);

  const menuById = useMemo(() => {
    const map = new Map<string, GuestItem>();
    for (const category of categories) {
      for (const item of category.items) map.set(item.id, item);
    }
    return map;
  }, [categories]);

  const cartLines = useMemo(
    () =>
      Object.entries(cart)
        .map(([id, quantity]) => {
          const item = menuById.get(id);
          return item ? { item, quantity } : null;
        })
        .filter((line): line is { item: GuestItem; quantity: number } => Boolean(line)),
    [cart, menuById],
  );

  const subtotal = cartLines.reduce(
    (sum, line) => sum + line.item.price * line.quantity,
    0,
  );
  const tax = Math.round((subtotal * restaurant.taxPercent) / 100);
  const total = subtotal + tax;
  const cartCount = cartLines.reduce((sum, line) => sum + line.quantity, 0);

  const loadStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const response = await fetch(`/api/public/hotel/${token}/status`, {
        cache: "no-store",
      });
      if (!response.ok) return;
      const data = (await response.json()) as {
        orders?: GuestOrder[];
        requests?: GuestRequest[];
      };
      setOrders(data.orders ?? []);
      setRequests(data.requests ?? []);
      if ((data.orders?.length ?? 0) > 0 || (data.requests?.length ?? 0) > 0) {
        setActiveStay(true);
      }
    } catch {
      // ignore
    } finally {
      setStatusLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (tab === "status") void loadStatus();
  }, [tab, loadStatus]);

  function changeQty(id: string, delta: number) {
    setCart((current) => {
      const next = { ...current };
      const value = (next[id] ?? 0) + delta;
      if (value <= 0) delete next[id];
      else next[id] = Math.min(value, 20);
      return next;
    });
  }

  async function submitFoodOrder() {
    if (cartLines.length === 0) return;
    setPlacing(true);
    try {
      const response = await fetch(`/api/public/hotel/${token}/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cartLines.map((line) => ({
            menuItemId: line.item.id,
            quantity: line.quantity,
          })),
          note: note.trim() || null,
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "We could not send your order.");
        return;
      }
      toast.success("Order sent to the kitchen.");
      setCart({});
      setNote("");
      setActiveStay(true);
      setTab("status");
      void loadStatus();
    } catch {
      toast.error("We could not reach the server. Try again.");
    } finally {
      setPlacing(false);
    }
  }

  return (
    <main className="min-h-svh bg-background pb-28">
      <header className="border-b bg-card">
        <div className="mx-auto max-w-2xl px-4 py-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-display text-lg leading-tight">
                {restaurant.name}
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground">
                <BedDouble className="size-4" aria-hidden />
                Room {room.label}
                {room.roomType ? ` · ${room.roomType}` : ""}
                {room.floor ? ` · Floor ${room.floor}` : ""}
              </p>
            </div>
          </div>
        </div>
        <nav className="mx-auto flex max-w-2xl gap-1 px-2 pb-2">
          <TabButton
            active={tab === "services"}
            onClick={() => setTab("services")}
            icon={<Sparkles className="size-4" aria-hidden />}
            label="Services"
          />
          <TabButton
            active={tab === "food"}
            onClick={() => setTab("food")}
            icon={<Utensils className="size-4" aria-hidden />}
            label="Food"
          />
          <TabButton
            active={tab === "status"}
            onClick={() => setTab("status")}
            icon={<ShoppingBag className="size-4" aria-hidden />}
            label="My requests"
          />
        </nav>
      </header>

      <div className="mx-auto max-w-2xl px-4 py-5">
        {tab === "services" && (
          <ServicesPanel
            token={token}
            services={services}
            currency={restaurant.currency}
            onSent={() => {
              setActiveStay(true);
              setTab("status");
              void loadStatus();
            }}
          />
        )}

        {tab === "food" && (
          <div className="space-y-6">
            {categories.length === 0 ? (
              <EmptyState
                title="No dishes yet"
                body="This hotel has not added any food items. Please ask the front desk."
              />
            ) : (
              categories.map((category) => (
                <section key={category.id} className="space-y-3">
                  <h2 className="font-display text-lg tracking-tight">
                    {category.name}
                  </h2>
                  <div className="space-y-2">
                    {category.items.map((item) => {
                      const qty = cart[item.id] ?? 0;
                      return (
                        <article
                          key={item.id}
                          className="flex items-center gap-3 rounded-xl border bg-card p-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span
                                className={`inline-block size-3 rounded-sm border ${item.isVeg ? "border-emerald-600" : "border-rose-600"}`}
                                aria-hidden
                              >
                                <span
                                  className={`mx-auto mt-0.5 block size-1.5 rounded-full ${item.isVeg ? "bg-emerald-600" : "bg-rose-600"}`}
                                />
                              </span>
                              <p className="truncate font-medium">{item.name}</p>
                              {item.isSpicy && (
                                <span className="text-xs text-rose-600">spicy</span>
                              )}
                            </div>
                            {item.description && (
                              <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                                {item.description}
                              </p>
                            )}
                            <p className="mt-1 text-sm font-medium">
                              {formatMoney(item.price, restaurant.currency)}
                            </p>
                          </div>
                          <QtyStepper
                            qty={qty}
                            onDec={() => changeQty(item.id, -1)}
                            onInc={() => changeQty(item.id, 1)}
                          />
                        </article>
                      );
                    })}
                  </div>
                </section>
              ))
            )}
          </div>
        )}

        {tab === "status" && (
          <StatusPanel
            orders={orders}
            requests={requests}
            currency={restaurant.currency}
            loading={statusLoading}
            onRefresh={loadStatus}
            activeStay={activeStay}
          />
        )}
      </div>

      {tab === "food" && cartCount > 0 && (
        <div className="fixed inset-x-0 bottom-0 border-t bg-card/95 backdrop-blur">
          <div className="mx-auto max-w-2xl px-4 py-3">
            <div className="mb-2 space-y-1">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">
                  {cartCount} item{cartCount === 1 ? "" : "s"}
                </span>
                <span className="font-medium">
                  {formatMoney(total, restaurant.currency)}
                </span>
              </div>
              <Textarea
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Special instructions (optional)"
                rows={1}
                maxLength={300}
                className="min-h-9 resize-none text-sm"
              />
            </div>
            <Button
              onClick={submitFoodOrder}
              disabled={placing}
              className="h-11 w-full bg-brand text-brand-foreground hover:bg-brand/90"
            >
              {placing ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <Utensils className="size-4" aria-hidden />
              )}
              {placing
                ? "Sending…"
                : `Place room order · ${formatMoney(total, restaurant.currency)}`}
            </Button>
          </div>
        </div>
      )}
    </main>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
        active
          ? "bg-brand-muted text-brand"
          : "text-muted-foreground hover:bg-muted"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function ServicesPanel({
  token,
  services,
  currency,
  onSent,
}: {
  token: string;
  services: GuestService[];
  currency: string;
  onSent: () => void;
}) {
  const [active, setActive] = useState<GuestService | null>(null);
  const [custom, setCustom] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);

  async function send(payload: {
    serviceId?: string | null;
    customLabel?: string | null;
  }) {
    setSending(true);
    try {
      const response = await fetch(`/api/public/hotel/${token}/requests`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          quantity,
          note: note.trim() || null,
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "We could not send your request.");
        return;
      }
      toast.success("Request sent. Staff will be with you shortly.");
      setActive(null);
      setCustom("");
      setQuantity(1);
      setNote("");
      onSent();
    } catch {
      toast.error("We could not reach the server. Try again.");
    } finally {
      setSending(false);
    }
  }

  if (active) {
    return (
      <div className="rounded-xl border bg-card p-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg">{active.name}</h2>
          <Button variant="ghost" size="sm" onClick={() => setActive(null)}>
            Back
          </Button>
        </div>
        {active.isPaid && (
          <p className="mt-1 text-sm text-muted-foreground">
            {formatMoney(active.price, currency)} each · added to your room bill
          </p>
        )}
        <div className="mt-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Quantity</span>
            <QtyStepper
              qty={quantity}
              onDec={() => setQuantity((q) => Math.max(1, q - 1))}
              onInc={() => setQuantity((q) => Math.min(50, q + 1))}
            />
          </div>
          <Textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Anything we should know? (optional)"
            rows={2}
            maxLength={300}
            className="text-sm"
          />
          <Button
            onClick={() => send({ serviceId: active.id })}
            disabled={sending}
            className="h-11 w-full bg-brand text-brand-foreground hover:bg-brand/90"
          >
            {sending && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {sending ? "Sending…" : "Send request"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {services.map((service) => (
          <button
            key={service.id}
            type="button"
            onClick={() => {
              setActive(service);
              setQuantity(1);
            }}
            className="flex flex-col items-start gap-1 rounded-xl border bg-card p-3 text-left transition-colors hover:border-brand/50 hover:bg-brand-muted/40"
          >
            <Sparkles className="size-4 text-brand" aria-hidden />
            <span className="text-sm font-medium leading-tight">
              {service.name}
            </span>
            <span className="text-xs text-muted-foreground">
              {service.isPaid
                ? formatMoney(service.price, currency)
                : "Free"}
            </span>
          </button>
        ))}
      </div>

      <div className="rounded-xl border bg-card p-4">
        <h2 className="font-display text-base">Something else?</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Tell us what you need and we&apos;ll bring it up.
        </p>
        <div className="mt-3 space-y-3">
          <Input
            value={custom}
            onChange={(event) => setCustom(event.target.value)}
            placeholder="e.g. Extra blanket"
            maxLength={80}
            className="h-11 text-base"
          />
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Quantity</span>
            <QtyStepper
              qty={quantity}
              onDec={() => setQuantity((q) => Math.max(1, q - 1))}
              onInc={() => setQuantity((q) => Math.min(50, q + 1))}
            />
          </div>
          <Textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Add a note (optional)"
            rows={2}
            maxLength={300}
            className="text-sm"
          />
          <Button
            onClick={() => send({ customLabel: custom.trim() })}
            disabled={sending || custom.trim().length === 0}
            className="h-11 w-full bg-brand text-brand-foreground hover:bg-brand/90"
          >
            {sending && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {sending ? "Sending…" : "Send request"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function StatusPanel({
  orders,
  requests,
  currency,
  loading,
  onRefresh,
  activeStay,
}: {
  orders: GuestOrder[];
  requests: GuestRequest[];
  currency: string;
  loading: boolean;
  onRefresh: () => void;
  activeStay: boolean;
}) {
  const empty = orders.length === 0 && requests.length === 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg tracking-tight">Your requests</h2>
        <Button
          variant="outline"
          size="sm"
          onClick={onRefresh}
          disabled={loading}
        >
          {loading ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
          ) : (
            <RefreshCw className="size-3.5" aria-hidden />
          )}
          Refresh
        </Button>
      </div>

      {empty ? (
        <EmptyState
          title={activeStay ? "Nothing yet" : "No active stay"}
          body={
            activeStay
              ? "Your requests and room orders will appear here."
              : "Order food or a service and it will show up here."
          }
        />
      ) : (
        <div className="space-y-4">
          {requests.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-sm font-medium text-muted-foreground">
                Service requests
              </h3>
              {requests.map((request) => (
                <article key={request.id} className="rounded-xl border bg-card p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{request.serviceName}</p>
                      <p className="text-xs text-muted-foreground">
                        Qty {request.quantity}
                        {request.isPaid
                          ? ` · ${formatMoney(request.amount * request.quantity, currency)}`
                          : " · Free"}
                      </p>
                      {request.note && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          “{request.note}”
                        </p>
                      )}
                    </div>
                    <StatusBadge status={request.status} kind="request" />
                  </div>
                </article>
              ))}
            </section>
          )}

          {orders.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-sm font-medium text-muted-foreground">
                Food orders
              </h3>
              {orders.map((order) => (
                <article key={order.id} className="rounded-xl border bg-card p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">
                        {order.items
                          .map((item) => `${item.quantity}× ${item.name}`)
                          .join(", ")}
                      </p>
                      {order.note && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          “{order.note}”
                        </p>
                      )}
                      <p className="mt-1 text-xs text-muted-foreground">
                        {formatMoney(order.total, currency)}
                      </p>
                    </div>
                    <StatusBadge status={order.status} kind="order" />
                  </div>
                </article>
              ))}
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function StatusBadge({
  status,
  kind,
}: {
  status: string;
  kind: "request" | "order";
}) {
  if (kind === "request") {
    const meta =
      REQUEST_STATUS_META[(isRequestStatus(status) ? status : "pending") as RequestStatus];
    return (
      <Badge variant="outline" className={`shrink-0 ${meta.className}`}>
        {meta.label}
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="shrink-0">
      {ORDER_STATUS_LABEL[status] ?? "Received"}
    </Badge>
  );
}

function QtyStepper({
  qty,
  onDec,
  onInc,
}: {
  qty: number;
  onDec: () => void;
  onInc: () => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-8"
        onClick={onDec}
        disabled={qty === 0}
        aria-label="Decrease quantity"
      >
        <Minus className="size-3.5" aria-hidden />
      </Button>
      <span className="w-6 text-center text-sm font-medium tabular-nums">
        {qty}
      </span>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-8"
        onClick={onInc}
        aria-label="Increase quantity"
      >
        <Plus className="size-3.5" aria-hidden />
      </Button>
    </div>
  );
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-2xl border border-dashed bg-card px-6 py-12 text-center">
      <CheckCircle2
        className="mx-auto size-6 text-muted-foreground"
        aria-hidden
      />
      <p className="mt-3 font-medium">{title}</p>
      <p className="mx-auto mt-1 max-w-xs text-sm text-muted-foreground">
        {body}
      </p>
    </div>
  );
}
