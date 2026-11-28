"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Flame,
  KeyRound,
  Loader2,
  Minus,
  Plus,
  ShoppingBag,
  UtensilsCrossed,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

export type CustomerRestaurant = {
  id: string;
  name: string;
  slug: string;
  tagline: string | null;
  description: string | null;
  coverUrl: string | null;
  logoUrl: string | null;
  address: string | null;
  phone: string | null;
  currency: string;
  taxPercent: number;
  theme: string;
};

export type CustomerItem = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  imageUrl: string | null;
  isAvailable: boolean;
  isVeg: boolean;
  isSpicy: boolean;
};

export type CustomerCategory = {
  id: string;
  name: string;
  items: CustomerItem[];
};

type Cart = Record<string, number>;

type BillLine = { id: string; name: string; price: number; quantity: number };

type Bill = {
  code: string;
  tableLabel: string;
  orderId: string | null;
  items: BillLine[];
  subtotal: number;
  tax: number;
  total: number;
};

type UnlockResponse = {
  session?: { id: string; code: string; tableLabel: string; status: string };
  order?: {
    id: string;
    items: BillLine[];
    subtotal: number;
    tax: number;
    total: number;
  } | null;
  error?: string;
};

function toBill(data: UnlockResponse): Bill | null {
  if (!data.session) return null;
  return {
    code: data.session.code,
    tableLabel: data.session.tableLabel,
    orderId: data.order?.id ?? null,
    items: data.order?.items ?? [],
    subtotal: data.order?.subtotal ?? 0,
    tax: data.order?.tax ?? 0,
    total: data.order?.total ?? 0,
  };
}

export function MenuClient({
  restaurant,
  categories,
  table,
  acceptingOrders,
}: {
  restaurant: CustomerRestaurant;
  categories: CustomerCategory[];
  table: { id: string; label: string; code: string } | null;
  acceptingOrders: boolean;
}) {
  const router = useRouter();
  const storageKey = `tabled:cart:${restaurant.slug}`;
  const sessionKey = `tabled:session:${restaurant.slug}`;

  const [cart, setCart] = useState<Cart>({});
  const [hydrated, setHydrated] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState(categories[0]?.id ?? "");

  const [bill, setBill] = useState<Bill | null>(null);
  const [codeInput, setCodeInput] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);

  const submitKeyRef = useRef<string | null>(null);

  const unlockWith = useCallback(
    async (code: string, opts?: { silent?: boolean }) => {
      if (!opts?.silent) {
        setUnlocking(true);
        setCodeError(null);
      }
      try {
        const response = await fetch("/api/public/sessions/unlock", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug: restaurant.slug, code }),
        });
        const data = (await response.json()) as UnlockResponse;
        if (!response.ok || !data.session) {
          window.localStorage.removeItem(sessionKey);
          if (!opts?.silent) {
            setCodeError(data.error ?? "That code did not work. Check it and try again.");
          }
          return false;
        }
        window.localStorage.setItem(sessionKey, data.session.code);
        setBill(toBill(data));
        setCodeInput("");
        return true;
      } catch {
        if (!opts?.silent) {
          setCodeError("We could not reach the restaurant. Check your connection.");
        }
        return false;
      } finally {
        if (!opts?.silent) setUnlocking(false);
      }
    },
    [restaurant.slug, sessionKey],
  );

  // Restore an already-unlocked bill after a refresh or returning to the menu.
  useEffect(() => {
    const stored = window.localStorage.getItem(sessionKey);
    if (stored) void unlockWith(stored, { silent: true });
  }, [sessionKey, unlockWith]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Cart;
        if (parsed && typeof parsed === "object") setCart(parsed);
      }
    } catch {
      // Ignore unreadable carts.
    }
    setHydrated(true);
  }, [storageKey]);

  useEffect(() => {
    if (!hydrated) return;
    window.localStorage.setItem(storageKey, JSON.stringify(cart));
  }, [cart, hydrated, storageKey]);

  useEffect(() => {
    submitKeyRef.current = null;
  }, [cart]);

  const itemMap = useMemo(() => {
    const map = new Map<string, CustomerItem>();
    for (const category of categories) {
      for (const item of category.items) map.set(item.id, item);
    }
    return map;
  }, [categories]);

  const lines = useMemo(
    () =>
      Object.entries(cart)
        .map(([id, quantity]) => ({ item: itemMap.get(id), quantity }))
        .filter(
          (line): line is { item: CustomerItem; quantity: number } =>
            Boolean(line.item) && line.quantity > 0,
        ),
    [cart, itemMap],
  );

  const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0);
  const subtotal = lines.reduce(
    (sum, line) => sum + line.item.price * line.quantity,
    0,
  );
  const tax = Math.round((subtotal * restaurant.taxPercent) / 100);
  const total = subtotal + tax;

  const billSubtotal = bill?.subtotal ?? 0;
  const combinedSubtotal = billSubtotal + subtotal;
  const combinedTax = Math.round(
    (combinedSubtotal * restaurant.taxPercent) / 100,
  );
  const combinedTotal = combinedSubtotal + combinedTax;
  const billItemCount = bill?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
  const tableLabel = bill?.tableLabel ?? table?.label ?? null;

  function addItem(id: string) {
    setCart((current) => ({ ...current, [id]: (current[id] ?? 0) + 1 }));
  }

  function removeItem(id: string) {
    setCart((current) => {
      const next = { ...current };
      const quantity = (next[id] ?? 0) - 1;
      if (quantity <= 0) delete next[id];
      else next[id] = quantity;
      return next;
    });
  }

  async function placeOrder() {
    if (!acceptingOrders) {
      setError("This restaurant is not taking orders right now.");
      return;
    }
    if (!bill) {
      setError("Enter your ordering code to place this order.");
      setSheetOpen(true);
      return;
    }
    if (lines.length === 0) {
      setError("Add at least one dish to your order.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      if (!submitKeyRef.current) {
        submitKeyRef.current =
          typeof crypto !== "undefined" && "randomUUID" in crypto
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      }

      const response = await fetch("/api/public/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: restaurant.slug,
          sessionCode: bill.code,
          customerName: customerName.trim() || null,
          note: note.trim() || null,
          idempotencyKey: submitKeyRef.current,
          items: lines.map((line) => ({
            menuItemId: line.item.id,
            quantity: line.quantity,
          })),
        }),
      });
      const data = (await response.json()) as {
        orderId?: string;
        error?: string;
      };
      if (!response.ok || !data.orderId) {
        setError(data.error ?? "We could not place your order. Please try again.");
        setSubmitting(false);
        return;
      }
      submitKeyRef.current = null;
      window.localStorage.removeItem(storageKey);
      setCart({});
      router.push(`/r/${restaurant.slug}/order/${data.orderId}`);
    } catch {
      setError("We could not reach the restaurant. Check your connection and try again.");
      setSubmitting(false);
    }
  }

  function openSheet() {
    setSheetOpen(true);
    if (bill) void unlockWith(bill.code, { silent: true });
  }

  const hasItems = itemCount > 0;

  return (
    <div data-theme={restaurant.theme} className="min-h-svh bg-background pb-28">
      <header className="relative">
        <div className="relative h-44 w-full overflow-hidden bg-zinc-900 sm:h-60">
          {restaurant.coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={restaurant.coverUrl} alt="" className="size-full object-cover" />
          ) : (
            <div
              className="size-full"
              style={{
                background:
                  "radial-gradient(circle at 30% 20%, color-mix(in oklab, var(--brand) 70%, transparent), transparent 55%), radial-gradient(circle at 80% 80%, color-mix(in oklab, var(--brand) 30%, black), transparent 60%)",
              }}
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 mx-auto w-full max-w-3xl px-4 pb-5">
            <div className="flex items-end gap-3">
              <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/20 bg-background text-brand shadow-sm">
                {restaurant.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={restaurant.logoUrl} alt="" className="size-full object-cover" />
                ) : (
                  <UtensilsCrossed className="size-5" aria-hidden />
                )}
              </span>
              <div className="min-w-0 text-white">
                <h1 className="font-display text-3xl leading-tight text-balance">
                  {restaurant.name}
                </h1>
                {restaurant.tagline && (
                  <p className="mt-1 line-clamp-2 text-sm text-white/80">
                    {restaurant.tagline}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-3xl px-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b py-3 text-sm text-muted-foreground">
          {tableLabel ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <span className="size-2 rounded-full bg-emerald-500" aria-hidden />
              {tableLabel} · Dine in
            </span>
          ) : (
            <span>Browsing the menu</span>
          )}
          {restaurant.address && <span className="truncate">{restaurant.address}</span>}
          {restaurant.phone && (
            <a href={`tel:${restaurant.phone}`} className="hover:text-foreground">
              {restaurant.phone}
            </a>
          )}
        </div>

        {restaurant.description && (
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
            {restaurant.description}
          </p>
        )}

        {/* Ordering code gate: a staff-provided code unlocks ordering and ties
            every order to a single bill. */}
        {acceptingOrders && (
          <div className="mt-4 rounded-xl border bg-card px-4 py-3 text-sm">
            {bill ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="inline-flex items-center gap-1.5 font-medium">
                    <KeyRound className="size-4 text-brand" aria-hidden />
                    Ordering unlocked · code {bill.code}
                  </p>
                  <p className="mt-0.5 text-muted-foreground">
                    {billItemCount > 0
                      ? `${billItemCount} ${billItemCount === 1 ? "item" : "items"} on your bill · ${formatMoney(bill.total, restaurant.currency)} so far`
                      : "Nothing on your bill yet. Add dishes below."}
                  </p>
                </div>
                {bill.orderId && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      router.push(`/r/${restaurant.slug}/order/${bill.orderId}`)
                    }
                  >
                    View bill
                  </Button>
                )}
              </div>
            ) : (
              <div>
                <p className="inline-flex items-center gap-1.5 font-medium">
                  <KeyRound className="size-4 text-brand" aria-hidden />
                  Enter your ordering code
                </p>
                <p className="mt-0.5 text-muted-foreground">
                  A member of staff will give you a code. Enter it to start your bill.
                </p>
                <div className="mt-2 flex gap-2">
                  <Input
                    value={codeInput}
                    onChange={(event) => setCodeInput(event.target.value.toUpperCase())}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") void unlockWith(codeInput.trim());
                    }}
                    placeholder="e.g. K7F2QD"
                    className="h-11 flex-1 font-mono text-base tracking-widest"
                    aria-label="Ordering code"
                  />
                  <Button
                    type="button"
                    onClick={() => void unlockWith(codeInput.trim())}
                    disabled={unlocking || codeInput.trim().length < 3}
                    className="h-11 bg-brand text-brand-foreground hover:bg-brand/90"
                  >
                    {unlocking && <Loader2 className="size-4 animate-spin" aria-hidden />}
                    Unlock
                  </Button>
                </div>
                {codeError && (
                  <p role="alert" className="mt-2 text-sm text-destructive">
                    {codeError}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {!acceptingOrders && (
          <div className="mt-4 rounded-xl border bg-muted px-4 py-3 text-sm">
            <p className="font-medium">Not taking orders right now</p>
            <p className="mt-0.5 text-muted-foreground">
              You can browse the menu. Please ask a member of staff when you are ready
              to order.
            </p>
          </div>
        )}

        {categories.length === 0 ? (
          <div className="py-20 text-center">
            <p className="font-medium">This menu is being prepared.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Please ask a member of staff for today&apos;s dishes.
            </p>
          </div>
        ) : (
          <>
            <nav
              aria-label="Menu categories"
              className="sticky top-0 z-20 -mx-4 mt-2 border-b bg-background/95 px-4 backdrop-blur"
            >
              <div className="no-scrollbar flex gap-2 overflow-x-auto py-3">
                {categories.map((category) => (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => {
                      setActiveCategory(category.id);
                      document
                        .getElementById(`category-${category.id}`)
                        ?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                    className={cn(
                      "shrink-0 rounded-full border px-4 py-1.5 text-sm transition-colors",
                      activeCategory === category.id
                        ? "border-brand bg-brand text-brand-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {category.name}
                  </button>
                ))}
              </div>
            </nav>

            <div className="space-y-10 py-8">
              {categories.map((category) => (
                <section
                  key={category.id}
                  id={`category-${category.id}`}
                  className="scroll-mt-20"
                >
                  <div className="flex items-baseline justify-between">
                    <h2 className="font-display text-2xl tracking-tight">
                      {category.name}
                    </h2>
                    <span className="text-xs text-muted-foreground">
                      {category.items.length}{" "}
                      {category.items.length === 1 ? "dish" : "dishes"}
                    </span>
                  </div>
                  {category.items.length === 0 ? (
                    <p className="mt-4 text-sm text-muted-foreground">Nothing here yet.</p>
                  ) : (
                    <ul className="mt-4 divide-y">
                      {category.items.map((item) => {
                        const quantity = cart[item.id] ?? 0;
                        return (
                          <li key={item.id} className="flex gap-4 pt-4 pb-6">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start gap-2">
                                <span
                                  className={cn(
                                    "mt-1 flex size-3.5 shrink-0 items-center justify-center rounded-[3px] border",
                                    item.isVeg ? "border-emerald-600" : "border-rose-600",
                                  )}
                                  aria-label={item.isVeg ? "Vegetarian" : "Non-vegetarian"}
                                >
                                  <span
                                    className={cn(
                                      "size-1.5 rounded-full",
                                      item.isVeg ? "bg-emerald-600" : "bg-rose-600",
                                    )}
                                  />
                                </span>
                                <div className="min-w-0">
                                  <h3 className="font-medium leading-snug">
                                    {item.name}
                                    {item.isSpicy && (
                                      <Flame
                                        className="ml-1.5 inline size-3.5 text-brand"
                                        aria-label="Spicy"
                                      />
                                    )}
                                  </h3>
                                  {item.description && (
                                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                                      {item.description}
                                    </p>
                                  )}
                                  <p className="mt-2 text-sm font-medium tabular-nums">
                                    {formatMoney(item.price, restaurant.currency)}
                                  </p>
                                  {!item.isAvailable && (
                                    <Badge variant="secondary" className="mt-2 text-xs">
                                      Sold out
                                    </Badge>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="relative size-20 shrink-0 sm:size-24">
                              <div className="size-full overflow-hidden rounded-xl bg-muted">
                                {item.imageUrl ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={item.imageUrl}
                                    alt=""
                                    loading="lazy"
                                    className={cn(
                                      "size-full object-cover",
                                      !item.isAvailable && "opacity-50 grayscale",
                                    )}
                                  />
                                ) : (
                                  <div className="flex size-full items-center justify-center bg-brand-muted font-display text-2xl text-brand">
                                    {item.name.charAt(0)}
                                  </div>
                                )}
                              </div>
                              {item.isAvailable && acceptingOrders && (
                                <div className="absolute -bottom-3 left-1/2 z-10 -translate-x-1/2">
                                  {quantity > 0 ? (
                                    <div className="flex items-center gap-1 rounded-full border bg-background px-1 py-0.5 shadow-sm">
                                      <button
                                        type="button"
                                        onClick={() => removeItem(item.id)}
                                        aria-label={`Remove one ${item.name}`}
                                        className="flex size-7 items-center justify-center rounded-full hover:bg-muted"
                                      >
                                        <Minus className="size-3.5" aria-hidden />
                                      </button>
                                      <span className="min-w-4 text-center text-sm font-medium tabular-nums">
                                        {quantity}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => addItem(item.id)}
                                        aria-label={`Add one more ${item.name}`}
                                        className="flex size-7 items-center justify-center rounded-full hover:bg-muted"
                                      >
                                        <Plus className="size-3.5" aria-hidden />
                                      </button>
                                    </div>
                                  ) : (
                                    <Button
                                      type="button"
                                      size="sm"
                                      onClick={() => addItem(item.id)}
                                      className="h-8 rounded-full bg-brand px-4 text-brand-foreground shadow-sm hover:bg-brand/90"
                                    >
                                      Add
                                    </Button>
                                  )}
                                </div>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              ))}
            </div>
          </>
        )}
      </div>

      {hasItems && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 backdrop-blur">
          <div className="mx-auto w-full max-w-3xl px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
            <Button
              type="button"
              onClick={openSheet}
              className="h-12 w-full justify-between bg-brand px-5 text-brand-foreground hover:bg-brand/90"
            >
              <span className="inline-flex items-center gap-2">
                <ShoppingBag className="size-4" aria-hidden />
                {bill?.orderId ? "Add to bill" : "View order"} · {itemCount}{" "}
                {itemCount === 1 ? "item" : "items"}
              </span>
              <span className="tabular-nums">
                {formatMoney(combinedTotal, restaurant.currency)}
              </span>
            </Button>
          </div>
        </div>
      )}

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent side="bottom" className="max-h-[90svh] gap-0 p-0">
          <SheetHeader className="border-b px-5 py-4">
            <SheetTitle className="font-display text-xl">
              {bill?.orderId ? "Your bill" : "Your order"}
            </SheetTitle>
            <SheetDescription>
              {bill
                ? `${bill.tableLabel} · code ${bill.code}. New dishes are added to the same bill.`
                : "Enter your ordering code to send this to the kitchen."}
            </SheetDescription>
          </SheetHeader>

          <div className="flex-1 overflow-y-auto px-5 py-4">
            {!bill && (
              <div className="mb-5 rounded-xl border bg-muted/40 p-3">
                <p className="inline-flex items-center gap-1.5 text-sm font-medium">
                  <KeyRound className="size-4 text-brand" aria-hidden />
                  Enter your ordering code
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  A member of staff will give you the code for your table.
                </p>
                <div className="mt-2 flex gap-2">
                  <Input
                    value={codeInput}
                    onChange={(event) => setCodeInput(event.target.value.toUpperCase())}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") void unlockWith(codeInput.trim());
                    }}
                    placeholder="e.g. K7F2QD"
                    className="h-11 flex-1 font-mono text-base tracking-widest"
                    aria-label="Ordering code"
                  />
                  <Button
                    type="button"
                    onClick={() => void unlockWith(codeInput.trim())}
                    disabled={unlocking || codeInput.trim().length < 3}
                    className="h-11 bg-brand text-brand-foreground hover:bg-brand/90"
                  >
                    {unlocking && <Loader2 className="size-4 animate-spin" aria-hidden />}
                    Unlock
                  </Button>
                </div>
                {codeError && (
                  <p role="alert" className="mt-2 text-sm text-destructive">
                    {codeError}
                  </p>
                )}
              </div>
            )}

            {bill && bill.items.length > 0 && (
              <div className="mb-5 rounded-xl border bg-muted/40 p-3">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  On your bill
                </p>
                <ul className="mt-2 divide-y">
                  {bill.items.map((item) => (
                    <li key={item.id} className="flex items-center gap-3 py-2 text-sm">
                      <span className="w-6 text-muted-foreground tabular-nums">
                        {item.quantity}×
                      </span>
                      <span className="min-w-0 flex-1 truncate">{item.name}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {formatMoney(item.price * item.quantity, restaurant.currency)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {bill && (
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                New items
              </p>
            )}

            {lines.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {bill
                  ? "Nothing new yet. Add a dish from the menu to this bill."
                  : "Add a dish from the menu to start your order."}
              </p>
            ) : (
              <ul className="divide-y">
                {lines.map(({ item, quantity }) => (
                  <li key={item.id} className="flex items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{item.name}</p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {formatMoney(item.price, restaurant.currency)} each
                      </p>
                    </div>
                    <div className="flex items-center gap-1 rounded-full border px-1 py-0.5">
                      <button
                        type="button"
                        onClick={() => removeItem(item.id)}
                        aria-label={`Remove one ${item.name}`}
                        className="flex size-7 items-center justify-center rounded-full hover:bg-muted"
                      >
                        <Minus className="size-3.5" aria-hidden />
                      </button>
                      <span className="min-w-4 text-center text-sm font-medium tabular-nums">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => addItem(item.id)}
                        aria-label={`Add one more ${item.name}`}
                        className="flex size-7 items-center justify-center rounded-full hover:bg-muted"
                      >
                        <Plus className="size-3.5" aria-hidden />
                      </button>
                    </div>
                    <span className="w-16 text-right text-sm font-medium tabular-nums">
                      {formatMoney(item.price * quantity, restaurant.currency)}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {lines.length > 0 && (
              <div className="mt-6 space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="customer-name">Your name (optional)</Label>
                  <Input
                    id="customer-name"
                    autoComplete="name"
                    value={customerName}
                    onChange={(event) => setCustomerName(event.target.value)}
                    placeholder="So staff can find you"
                    className="h-11 text-base"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="order-note">Anything else?</Label>
                  <Textarea
                    id="order-note"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="Allergies, less spice, no onion…"
                    rows={2}
                    className="text-base"
                  />
                </div>
              </div>
            )}
          </div>

          <SheetFooter className="border-t bg-background px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
            <div className="w-full space-y-3">
              <div className="space-y-1.5 text-sm">
                {bill && bill.items.length > 0 && (
                  <>
                    <div className="flex justify-between text-muted-foreground">
                      <span>On your bill</span>
                      <span className="tabular-nums">
                        {formatMoney(billSubtotal, restaurant.currency)}
                      </span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>New items</span>
                      <span className="tabular-nums">
                        {formatMoney(subtotal, restaurant.currency)}
                      </span>
                    </div>
                  </>
                )}
                <div className="flex justify-between text-muted-foreground">
                  <span>Subtotal</span>
                  <span className="tabular-nums">
                    {formatMoney(combinedSubtotal, restaurant.currency)}
                  </span>
                </div>
                {restaurant.taxPercent > 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>Tax ({restaurant.taxPercent}%)</span>
                    <span className="tabular-nums">
                      {formatMoney(combinedTax, restaurant.currency)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t pt-2 text-base font-semibold">
                  <span>Total</span>
                  <span className="tabular-nums">
                    {formatMoney(combinedTotal, restaurant.currency)}
                  </span>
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

              <Button
                type="button"
                onClick={placeOrder}
                disabled={submitting || lines.length === 0 || !acceptingOrders || !bill}
                className="h-12 w-full bg-brand text-brand-foreground hover:bg-brand/90"
              >
                {submitting && <Loader2 className="size-4 animate-spin" aria-hidden />}
                {submitting
                  ? "Sending to the kitchen…"
                  : !acceptingOrders
                    ? "Ordering paused"
                    : !bill
                      ? "Enter code to order"
                      : bill.orderId
                        ? `Add to bill · ${formatMoney(combinedTotal, restaurant.currency)}`
                        : `Place order · ${formatMoney(combinedTotal, restaurant.currency)}`}
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                Pay at the table after your meal. Everything you order stays on one bill.
              </p>
            </div>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}
