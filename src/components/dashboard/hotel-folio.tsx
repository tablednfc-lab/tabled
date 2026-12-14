"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BedDouble,
  CheckCircle2,
  Loader2,
  Receipt,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { formatMoney } from "@/lib/money";
import {
  FOLIO_PAYMENT_METHODS,
  FOLIO_PAYMENT_META,
  type FolioPaymentMethod,
} from "@/lib/hotel";

export type StaySummaryRow = {
  id: string;
  roomId: string | null;
  roomLabel: string;
  guestName: string | null;
  guestPhone: string | null;
  status: string;
  openedAt: string;
  closedAt: string | null;
  total: number;
  paid: number;
  balance: number;
  foodTotal: number;
  serviceTotal: number;
  chargeCount: number;
};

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

export function HotelFolio({
  stays,
  initialStayId,
  currency,
}: {
  stays: StaySummaryRow[];
  initialStayId?: string;
  currency: string;
}) {
  const router = useRouter();
  const [activeId, setActiveId] = useState<string | null>(
    initialStayId ?? stays[0]?.id ?? null,
  );
  const [detail, setDetail] = useState<{
    charges: Charge[];
    summary: { total: number; paid: number; balance: number };
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [settleOpen, setSettleOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] =
    useState<FolioPaymentMethod>("cash");

  const active = stays.find((stay) => stay.id === activeId) ?? null;

  const loadDetail = useCallback(async (stayId: string) => {
    setLoading(true);
    try {
      const response = await fetch(`/api/hotel/stays/${stayId}`, {
        cache: "no-store",
      });
      const data = (await response.json()) as {
        charges?: Charge[];
        summary?: { total: number; paid: number; balance: number };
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
    if (!active) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/hotel/stays/${active.id}/checkout`, {
        method: "POST",
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "We could not complete checkout.");
        return;
      }
      toast.success("Checked out. Room is now available.");
      setActiveId(null);
      setDetail(null);
      router.refresh();
    } catch {
      toast.error("We could not reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (stays.length === 0) {
    return (
      <div className="space-y-6">
        <Header />
        <div className="rounded-2xl border border-dashed bg-card px-6 py-16 text-center">
          <BedDouble className="mx-auto size-6 text-muted-foreground" aria-hidden />
          <p className="mt-3 font-medium">No open room bills</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            Bills appear here once guests order food or request paid services.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Header />

      <div className="grid gap-4 lg:grid-cols-[20rem_1fr]">
        <div className="space-y-2">
          {stays.map((stay) => (
            <button
              key={stay.id}
              type="button"
              onClick={() => setActiveId(stay.id)}
              className={`w-full rounded-xl border p-3 text-left transition-colors ${
                stay.id === activeId
                  ? "border-brand bg-brand-muted/50"
                  : "bg-card hover:bg-muted/40"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="font-medium">Room {stay.roomLabel}</p>
                <span className="text-sm font-semibold tabular-nums">
                  {formatMoney(stay.balance, currency)}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {stay.guestName ? `${stay.guestName} · ` : ""}
                {stay.chargeCount} charge{stay.chargeCount === 1 ? "" : "s"}
                {stay.balance === 0 ? " · settled" : ""}
              </p>
            </button>
          ))}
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
                  <h2 className="font-display text-lg">Room {active.roomLabel}</h2>
                  <p className="text-xs text-muted-foreground">
                    {active.guestName ? `${active.guestName} · ` : ""}
                    Opened {new Date(active.openedAt).toLocaleString()}
                  </p>
                </div>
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

              <div className="grid grid-cols-3 gap-2">
                <Stat label="Food" value={formatMoney(active.foodTotal, currency)} />
                <Stat
                  label="Services"
                  value={formatMoney(active.serviceTotal, currency)}
                />
                <Stat
                  label="Balance"
                  value={formatMoney(active.balance, currency)}
                  highlight={active.balance > 0}
                />
              </div>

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
                              {charge.kind === "food" ? "Food" : "Service"} ·{" "}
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
                            {charge.isPaid ? (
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
                        <td className="px-3 pb-2 text-xs text-muted-foreground" colSpan={2}>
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

              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={() => setSettleOpen(true)}
                  disabled={busy || active.balance <= 0}
                >
                  <Receipt className="size-4" aria-hidden /> Record payment
                </Button>
                <Button
                  onClick={checkout}
                  disabled={busy || active.balance > 0}
                  className="bg-brand text-brand-foreground hover:bg-brand/90"
                >
                  {busy ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <CheckCircle2 className="size-4" aria-hidden />
                  )}
                  Check out
                </Button>
              </div>
              {active.balance > 0 && (
                <p className="text-right text-xs text-muted-foreground">
                  Settle the balance before checkout.
                </p>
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
                  {formatMoney(active.balance, currency)}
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
    </div>
  );
}

function Header() {
  return (
    <div>
      <h1 className="font-display text-2xl tracking-tight sm:text-3xl">
        Room bills
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Food orders and paid services add up to each room&apos;s bill. Record
        payment, then check the guest out to free the room.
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