"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BedDouble,
  CheckCircle2,
  Loader2,
  Printer,
  Receipt,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatMoney, parseMoneyToMinor } from "@/lib/money";
import {
  FOLIO_PAYMENT_METHODS,
  FOLIO_PAYMENT_META,
  type FolioPaymentMethod,
} from "@/lib/hotel";
import type { FolioSummary } from "@/lib/hotel-folio";
import type { HotelStayJson } from "@/lib/hotel-stay-serialize";

export type StaySummaryRow = HotelStayJson & FolioSummary;

type Charge = {
  id: string;
  kind: string;
  description: string;
  quantity: number;
  amount: number;
  isPaid: boolean;
  paidAt: string | null;
  paymentMethod: string | null;
  createdAt: string;
};

const KIND_LABEL: Record<string, string> = {
  food: "Food",
  service: "Service",
  room: "Room rent",
  adjustment: "Waiver / credit",
};

function formatWhen(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function HotelFolio({
  stays,
  pastStays = [],
  initialStayId,
  currency,
}: {
  stays: StaySummaryRow[];
  pastStays?: StaySummaryRow[];
  initialStayId?: string;
  currency: string;
}) {
  const router = useRouter();
  const allStays = [...stays, ...pastStays];
  const [activeId, setActiveId] = useState<string | null>(
    initialStayId ?? stays[0]?.id ?? pastStays[0]?.id ?? null,
  );
  const [detail, setDetail] = useState<{
    charges: Charge[];
    summary: FolioSummary;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [settleOpen, setSettleOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] =
    useState<FolioPaymentMethod>("cash");
  const [checkoutStay, setCheckoutStay] = useState<StaySummaryRow | null>(null);
  const [waiverAmount, setWaiverAmount] = useState("");
  const [waiverReason, setWaiverReason] = useState("");

  const active = allStays.find((stay) => stay.id === activeId) ?? null;
  const isOpen = active?.status === "open";
  const detailBalance = detail?.summary.balance ?? active?.balance ?? 0;
  const waiverMinor = parseMoneyToMinor(waiverAmount || "0") ?? 0;

  const loadDetail = useCallback(async (stayId: string) => {
    setLoading(true);
    try {
      const response = await fetch(`/api/hotel/stays/${stayId}`, {
        cache: "no-store",
      });
      const data = (await response.json()) as {
        charges?: Charge[];
        summary?: FolioSummary;
        error?: string;
      };
      if (!response.ok || !data.charges || !data.summary) {
        toast.error(data.error ?? "We could not load this bill.");
        return;
      }
      setDetail({ charges: data.charges, summary: data.summary });
    } catch {
      toast.error("We could not reach the server. Try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeId) void loadDetail(activeId);
    else setDetail(null);
  }, [activeId, loadDetail]);

  async function settle() {
    if (!active) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/hotel/stays/${active.id}/settle`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentMethod }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "We could not record the payment.");
        return;
      }
      toast.success("Payment recorded. Balance settled.");
      setSettleOpen(false);
      await loadDetail(active.id);
      router.refresh();
    } catch {
      toast.error("We could not reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function checkout() {
    if (!checkoutStay) return;
    if (waiverMinor > checkoutStay.balance) {
      toast.error("The waiver cannot be more than the balance.");
      return;
    }
    if (waiverMinor > 0 && waiverReason.trim().length < 3) {
      toast.error("Add a reason for the waiver.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(
        `/api/hotel/stays/${checkoutStay.id}/checkout`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            waiverMinor > 0
              ? {
                  waiverAmount: waiverMinor,
                  waiverReason: waiverReason.trim(),
                }
              : {},
          ),
        },
      );
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "We could not complete checkout.");
        return;
      }
      toast.success(
        "Checked out. QR ordering is off and the room is marked for cleaning.",
      );
      setCheckoutStay(null);
      setWaiverAmount("");
      setWaiverReason("");
      setActiveId(null);
      setDetail(null);
      router.refresh();
    } catch {
      toast.error("We could not reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (allStays.length === 0) {
    return (
      <div className="space-y-6">
        <Header />
        <div className="rounded-2xl border border-dashed bg-card px-6 py-16 text-center">
          <BedDouble className="mx-auto size-6 text-muted-foreground" aria-hidden />
          <p className="mt-3 font-medium">No room bills yet</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            Check a guest in to open their bill. Room rent, food orders and paid
            services appear here.
          </p>
          <Button asChild variant="outline" className="mt-4">
            <Link href="/dashboard/hotel/check-in">Go to Guest Check-in</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Header />

      <div className="grid gap-4 lg:grid-cols-[20rem_1fr]">
        <div className="space-y-3">
          <div className="space-y-2">
            {stays.map((stay) => (
              <StayButton
                key={stay.id}
                stay={stay}
                active={stay.id === activeId}
                currency={currency}
                onClick={() => setActiveId(stay.id)}
              />
            ))}
          </div>

          {pastStays.length > 0 && (
            <div className="space-y-2">
              <p className="px-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Checked out today
              </p>
              {pastStays.map((stay) => (
                <StayButton
                  key={stay.id}
                  stay={stay}
                  active={stay.id === activeId}
                  currency={currency}
                  onClick={() => setActiveId(stay.id)}
                />
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border bg-card p-4">
          {!active ? (
            <p className="py-12 text-center text-sm text-muted-foreground">
              Select a room to view its bill.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-lg">
                      Room {active.roomLabel}
                    </h2>
                    <Badge variant="outline">
                      {isOpen ? "Checked in" : "Checked out"}
                    </Badge>
                    <Badge variant="outline">
                      {active.nights} night{active.nights === 1 ? "" : "s"} ·{" "}
                      {active.adults} adult{active.adults === 1 ? "" : "s"}
                      {active.children > 0 ? `, ${active.children} child` : ""}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {active.guestName ?? "Guest"}
                    {active.guestPhone ? ` · ${active.guestPhone}` : ""}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Checked in {formatWhen(active.checkInAt)} · Expected{" "}
                    {formatWhen(active.expectedCheckOutAt)}
                    {active.closedAt
                      ? ` · Checked out ${formatWhen(active.closedAt)}`
                      : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button asChild variant="outline" size="sm">
                    <Link
                      href={`/hotel-invoice/${active.id}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <Printer className="size-3.5" aria-hidden /> Invoice
                    </Link>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => loadDetail(active.id)}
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
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Stat
                  label="Room rent"
                  value={formatMoney(active.roomTotal, currency)}
                />
                <Stat label="Food" value={formatMoney(active.foodTotal, currency)} />
                <Stat
                  label="Services"
                  value={formatMoney(active.serviceTotal, currency)}
                />
                <Stat
                  label="Balance"
                  value={formatMoney(detailBalance, currency)}
                  highlight={detailBalance > 0}
                />
              </div>
              {active.adjustmentTotal !== 0 && (
                <p className="text-right text-xs text-muted-foreground">
                  Credits applied:{" "}
                  {formatMoney(Math.abs(active.adjustmentTotal), currency)}
                </p>
              )}

              <div className="overflow-hidden rounded-lg border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/40 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 text-left font-medium">Item</th>
                      <th className="px-3 py-2 text-right font-medium">Qty</th>
                      <th className="px-3 py-2 text-right font-medium">Amount</th>
                      <th className="px-3 py-2 text-right font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {(detail?.charges ?? []).length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="px-3 py-8 text-center text-xs text-muted-foreground"
                        >
                          {loading ? "Loading…" : "No charges yet."}
                        </td>
                      </tr>
                    ) : (
                      detail?.charges.map((charge) => (
                        <tr key={charge.id}>
                          <td className="px-3 py-2">
                            <p className="font-medium">{charge.description}</p>
                            <p className="text-xs text-muted-foreground">
                              {KIND_LABEL[charge.kind] ?? charge.kind} ·{" "}
                              {new Date(charge.createdAt).toLocaleTimeString()}
                            </p>
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {charge.quantity}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {formatMoney(charge.amount, currency)}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {charge.kind === "adjustment" ? (
                              <Badge
                                variant="outline"
                                className="border-sky-200 bg-sky-100 text-sky-900"
                              >
                                Credit
                              </Badge>
                            ) : charge.isPaid ? (
                              <Badge
                                variant="outline"
                                className="border-emerald-200 bg-emerald-100 text-emerald-900"
                              >
                                Paid
                              </Badge>
                            ) : (
                              <Badge
                                variant="outline"
                                className="border-amber-200 bg-amber-100 text-amber-900"
                              >
                                Due
                              </Badge>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {detail && detail.charges.length > 0 && (
                    <tfoot className="border-t bg-muted/20">
                      <tr>
                        <td className="px-3 py-2 font-medium" colSpan={2}>
                          Total
                        </td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums">
                          {formatMoney(detail.summary.total, currency)}
                        </td>
                        <td />
                      </tr>
                      <tr>
                        <td
                          className="px-3 pb-2 text-xs text-muted-foreground"
                          colSpan={2}
                        >
                          Paid
                        </td>
                        <td className="px-3 pb-2 text-right text-xs tabular-nums">
                          {formatMoney(detail.summary.paid, currency)}
                        </td>
                        <td />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>

              {active.notes && (
                <p className="text-xs text-muted-foreground">
                  Notes: {active.notes}
                </p>
              )}

              {isOpen && (
                <>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <Button
                      variant="outline"
                      onClick={() => setSettleOpen(true)}
                      disabled={busy || detailBalance <= 0}
                    >
                      <Receipt className="size-4" aria-hidden /> Record payment
                    </Button>
                    <Button
                      onClick={() => {
                        setCheckoutStay({ ...active, balance: detailBalance });
                        setWaiverAmount("");
                        setWaiverReason("");
                      }}
                      disabled={busy}
                      className="bg-brand text-brand-foreground hover:bg-brand/90"
                    >
                      <CheckCircle2 className="size-4" aria-hidden /> Check out
                    </Button>
                  </div>
                  {detailBalance > 0 && (
                    <p className="text-right text-xs text-muted-foreground">
                      Settle the bill or record a waiver at checkout.
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <Dialog open={settleOpen} onOpenChange={setSettleOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Record payment</DialogTitle>
            <DialogDescription>
              Mark the outstanding balance as paid. No card or UPI is charged —
              this only records what you collected.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <label className="text-sm font-medium">Payment method</label>
            <Select
              value={paymentMethod}
              onValueChange={(value) =>
                setPaymentMethod(value as FolioPaymentMethod)
              }
            >
              <SelectTrigger className="h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FOLIO_PAYMENT_METHODS.map((method) => (
                  <SelectItem key={method} value={method}>
                    {FOLIO_PAYMENT_META[method].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {active && (
              <p className="pt-1 text-sm">
                Amount due:{" "}
                <span className="font-semibold">
                  {formatMoney(detailBalance, currency)}
                </span>
              </p>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setSettleOpen(false)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button
              onClick={settle}
              disabled={busy}
              className="bg-brand text-brand-foreground hover:bg-brand/90"
            >
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {busy ? "Saving…" : "Mark paid"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(checkoutStay)}
        onOpenChange={(next) => !next && setCheckoutStay(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Check out room {checkoutStay?.roomLabel}</DialogTitle>
            <DialogDescription>
              Checkout closes the stay, turns this room&apos;s QR ordering off
              and marks the room for cleaning. The printed QR code keeps working
              for future guests.
            </DialogDescription>
          </DialogHeader>
          {checkoutStay && (
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between rounded-lg border bg-muted/20 p-3">
                <span className="text-muted-foreground">Outstanding balance</span>
                <span className="font-semibold tabular-nums">
                  {formatMoney(checkoutStay.balance, currency)}
                </span>
              </div>
              {checkoutStay.balance > 0 ? (
                <>
                  <p className="text-xs text-muted-foreground">
                    Record the payment first, or waive the balance with a reason.
                  </p>
                  <div className="space-y-1.5">
                    <Label htmlFor="folio-waiver">Waiver amount (₹)</Label>
                    <Input
                      id="folio-waiver"
                      inputMode="decimal"
                      value={waiverAmount}
                      onChange={(event) => setWaiverAmount(event.target.value)}
                      placeholder="0"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="folio-waiver-reason">Waiver reason</Label>
                    <Input
                      id="folio-waiver-reason"
                      value={waiverReason}
                      onChange={(event) => setWaiverReason(event.target.value)}
                      placeholder="Approved by owner, goodwill credit…"
                    />
                  </div>
                </>
              ) : (
                <p className="text-xs text-muted-foreground">
                  The bill is fully settled.
                </p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setCheckoutStay(null)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button
              onClick={checkout}
              disabled={
                busy ||
                (checkoutStay
                  ? checkoutStay.balance > waiverMinor
                  : true) ||
                (waiverMinor > 0 && waiverReason.trim().length < 3)
              }
              className="bg-brand text-brand-foreground hover:bg-brand/90"
            >
              {busy ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <CheckCircle2 className="size-4" aria-hidden />
              )}
              {busy ? "Checking out…" : "Complete checkout"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StayButton({
  stay,
  active,
  currency,
  onClick,
}: {
  stay: StaySummaryRow;
  active: boolean;
  currency: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full rounded-xl border p-3 text-left transition-colors ${
        active
          ? "border-brand bg-brand-muted/50"
          : "bg-card hover:bg-muted/40"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium">
          Room {stay.roomLabel}
          {stay.status === "closed" && (
            <span className="ml-2 text-xs font-normal text-muted-foreground">
              checked out
            </span>
          )}
        </p>
        <span className="text-sm font-semibold tabular-nums">
          {formatMoney(stay.balance, currency)}
        </span>
      </div>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {stay.guestName ? `${stay.guestName} · ` : ""}
        {stay.nights} night{stay.nights === 1 ? "" : "s"}
        {stay.status === "open" && stay.balance === 0 ? " · settled" : ""}
      </p>
    </button>
  );
}

function Header() {
  return (
    <div>
      <h1 className="font-display text-2xl tracking-tight sm:text-3xl">
        Room bills
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Room rent, food orders and paid services add up to each stay&apos;s
        bill. Record payments or waive with a reason, then check the guest out.
      </p>
    </div>
  );
}

function Stat({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div className="rounded-lg border bg-muted/20 p-2.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        className={`mt-0.5 text-sm font-semibold tabular-nums ${
          highlight ? "text-brand" : ""
        }`}
      >
        {value}
      </p>
    </div>
  );
}
