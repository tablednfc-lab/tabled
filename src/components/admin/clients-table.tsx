"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Ban,
  CalendarClock,
  CheckCircle2,
  Loader2,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Search,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import type { AdminClientRow, AdminClientFilter } from "@/lib/admin-clients";

const STATUS_STYLES: Record<string, string> = {
  active: "border-emerald-800 bg-emerald-950 text-emerald-300",
  trialing: "border-amber-800 bg-amber-950 text-amber-300",
  expired: "border-red-900 bg-red-950 text-red-300",
  suspended: "border-orange-900 bg-orange-950 text-orange-300",
  cancelled: "border-zinc-700 bg-zinc-900 text-zinc-400",
  none: "border-zinc-700 bg-zinc-900 text-zinc-400",
};

const STATUS_LABELS: Record<string, string> = {
  active: "Active",
  trialing: "Trial",
  expired: "Expired",
  suspended: "Suspended",
  cancelled: "Cancelled",
  none: "No plan",
};

const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

const money = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

const PLAN_OPTIONS = [
  { months: 1, label: "1 month" },
  { months: 3, label: "3 months" },
  { months: 6, label: "6 months" },
  { months: 12, label: "12 months" },
];

const FILTERS: { value: AdminClientFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "expired", label: "Expired" },
  { value: "suspended", label: "Suspended" },
  { value: "trialing", label: "On trial" },
  { value: "cancelled", label: "Cancelled" },
];

type PaymentMode = "activate" | "renew" | "extend";

const PAYMENT_COPY: Record<
  PaymentMode,
  { title: string; description: string; submit: string }
> = {
  activate: {
    title: "Activate subscription",
    description:
      "Record the cash payment you received. Access starts today and runs for the selected duration.",
    submit: "Activate subscription",
  },
  renew: {
    title: "Renew subscription",
    description:
      "Record the cash payment and add the selected duration on top of any remaining paid time.",
    submit: "Record payment & renew",
  },
  extend: {
    title: "Extend subscription",
    description:
      "Add extra time to this client's subscription without changing the payment record.",
    submit: "Extend subscription",
  },
};

function todayISO() {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

export function ClientsTable({
  rows,
  query,
  filter,
}: {
  rows: AdminClientRow[];
  query: string;
  filter: AdminClientFilter;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState(query);
  const [dialog, setDialog] = useState<{
    mode: PaymentMode;
    row: AdminClientRow;
  } | null>(null);
  const [months, setMonths] = useState("1");
  const [amount, setAmount] = useState("");
  const [paidAt, setPaidAt] = useState(todayISO());
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const expectedAmount = useMemo(() => {
    if (!dialog) return 0;
    return Number(months) * dialog.row.price;
  }, [dialog, months]);

  function navigate(nextQuery: string, nextFilter: AdminClientFilter) {
    const params = new URLSearchParams();
    if (nextQuery.trim()) params.set("q", nextQuery.trim());
    if (nextFilter !== "all") params.set("status", nextFilter);
    const suffix = params.toString();
    startTransition(() => {
      router.push(`/admin/clients${suffix ? `?${suffix}` : ""}`);
    });
  }

  function openDialog(mode: PaymentMode, row: AdminClientRow) {
    setDialog({ mode, row });
    setMonths(mode === "extend" && row.lastPaymentMonths ? String(row.lastPaymentMonths) : "1");
    setAmount(mode === "extend" ? "0" : String(row.price));
    setPaidAt(todayISO());
    setNote("");
  }

  async function submitPayment() {
    if (!dialog) return;
    const monthsValue = Number(months);
    const amountValue = Math.round(Number(amount || 0) * 100);
    setBusy(dialog.mode);
    try {
      const response = await fetch(
        `/api/admin/subscriptions/${dialog.row.subscriptionId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: dialog.mode,
            months: monthsValue,
            amount: amountValue,
            paidAt,
            note: note.trim() ? note.trim() : null,
          }),
        },
      );
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "We could not update the subscription.");
        return;
      }
      toast.success(
        `${dialog.row.restaurantName}: ${PAYMENT_COPY[dialog.mode].title.toLowerCase()} saved.`,
      );
      setDialog(null);
      router.refresh();
    } catch {
      toast.error("We could not reach the server. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function runAction(
    row: AdminClientRow,
    action: "suspend" | "resume" | "cancel",
  ) {
    setBusy(`${action}-${row.subscriptionId}`);
    try {
      const response = await fetch(
        `/api/admin/subscriptions/${row.subscriptionId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        },
      );
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "We could not update the subscription.");
        return;
      }
      toast.success(`${row.restaurantName}: ${action} saved.`);
      router.refresh();
    } catch {
      toast.error("We could not reach the server. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          navigate(search, filter);
        }}
        className="flex flex-col gap-3 sm:flex-row sm:items-center"
      >
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-500"
            aria-hidden
          />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by client name or email…"
            aria-label="Search clients by name or email"
            className="h-10 border-zinc-700 bg-zinc-900 pl-9 text-zinc-100 placeholder:text-zinc-500"
          />
        </div>
        <div className="flex gap-2">
          <Button
            type="submit"
            className="h-10 bg-white text-zinc-900 hover:bg-zinc-200"
          >
            Search
          </Button>
          {query && (
            <Button
              type="button"
              variant="outline"
              className="h-10 border-zinc-700 bg-transparent text-zinc-300 hover:bg-zinc-900 hover:text-white"
              onClick={() => {
                setSearch("");
                navigate("", filter);
              }}
            >
              Clear
            </Button>
          )}
        </div>
      </form>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((entry) => {
          const active = entry.value === filter;
          return (
            <button
              key={entry.value}
              type="button"
              onClick={() => navigate(search, entry.value)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                active
                  ? "border-white bg-white text-zinc-900"
                  : "border-zinc-700 bg-transparent text-zinc-400 hover:border-zinc-500 hover:text-zinc-200"
              }`}
            >
              {entry.label}
            </button>
          );
        })}
        {isPending && (
          <span className="inline-flex items-center gap-1 text-xs text-zinc-500">
            <Loader2 className="size-3 animate-spin" aria-hidden />
            Updating
          </span>
        )}
      </div>

      {rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 px-6 py-16 text-center">
          <UserRound className="mx-auto size-6 text-zinc-500" aria-hidden />
          <p className="mt-3 font-medium">No clients match this view</p>
          <p className="mt-1 text-sm text-zinc-400">
            {query
              ? `Nothing matched “${query}”. Try another name or email.`
              : "Clients appear here once they register and set up a restaurant."}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-zinc-800">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="border-b border-zinc-800 bg-zinc-900/60 text-left text-xs uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-3 font-medium">Client</th>
                <th className="px-4 py-3 font-medium">Registered</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Expires</th>
                <th className="px-4 py-3 font-medium">Last payment</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800">
              {rows.map((row) => {
                const suspended = row.status === "suspended";
                const cancelled = row.status === "cancelled";
                const isBusy = busy !== null && busy.endsWith(row.subscriptionId);
                return (
                  <tr key={row.subscriptionId} className="align-top">
                    <td className="px-4 py-3">
                      <p className="font-medium text-zinc-100">{row.ownerName}</p>
                      <p className="text-xs text-zinc-400">{row.ownerEmail}</p>
                      <p className="mt-0.5 text-xs text-zinc-500">
                        {row.restaurantName} · /r/{row.slug}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-zinc-300">
                      {dateFormatter.format(row.registeredAt)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${
                          STATUS_STYLES[row.status] ?? STATUS_STYLES.none
                        }`}
                      >
                        {STATUS_LABELS[row.status] ?? row.status}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-zinc-300">
                      {row.expiry ? dateFormatter.format(row.expiry) : "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-zinc-300">
                      {row.lastPaymentAt
                        ? `${money.format((row.lastPaymentAmount ?? 0) / 100)} · ${dateFormatter.format(row.lastPaymentAt)}`
                        : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-2">
                        {!suspended && !cancelled && (
                          <Button
                            size="sm"
                            className="h-8 bg-emerald-600 text-white hover:bg-emerald-500"
                            onClick={() => openDialog("activate", row)}
                            disabled={isBusy}
                          >
                            <CheckCircle2 className="size-3.5" aria-hidden />
                            Activate
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 border-zinc-700 bg-transparent text-zinc-200 hover:bg-zinc-800 hover:text-white"
                          onClick={() => openDialog("renew", row)}
                          disabled={isBusy}
                        >
                          <RefreshCw className="size-3.5" aria-hidden />
                          Renew
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 border-zinc-700 bg-transparent text-zinc-200 hover:bg-zinc-800 hover:text-white"
                          onClick={() => openDialog("extend", row)}
                          disabled={isBusy}
                        >
                          <CalendarClock className="size-3.5" aria-hidden />
                          Extend
                        </Button>
                        {suspended ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 border-zinc-700 bg-transparent text-zinc-200 hover:bg-zinc-800 hover:text-white"
                            onClick={() => runAction(row, "resume")}
                            disabled={isBusy}
                          >
                            <PlayCircle className="size-3.5" aria-hidden />
                            Resume
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 border-zinc-700 bg-transparent text-zinc-200 hover:bg-zinc-800 hover:text-white"
                            onClick={() => runAction(row, "suspend")}
                            disabled={isBusy}
                          >
                            <PauseCircle className="size-3.5" aria-hidden />
                            Suspend
                          </Button>
                        )}
                        {!cancelled && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 border-red-900 bg-transparent text-red-300 hover:bg-red-950 hover:text-red-200"
                            onClick={() => runAction(row, "cancel")}
                            disabled={isBusy}
                          >
                            <Ban className="size-3.5" aria-hidden />
                            Cancel
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={dialog !== null} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent className="border-zinc-800 bg-zinc-950 text-zinc-100 sm:max-w-md">
          {dialog && (
            <>
              <DialogHeader>
                <DialogTitle className="text-zinc-100">
                  {PAYMENT_COPY[dialog.mode].title}
                </DialogTitle>
                <DialogDescription className="text-zinc-400">
                  {dialog.row.ownerName} · {dialog.row.restaurantName}
                  <br />
                  {PAYMENT_COPY[dialog.mode].description}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-2">
                <div className="space-y-1.5">
                  <Label htmlFor="plan-months" className="text-zinc-300">
                    Plan duration
                  </Label>
                  <Select value={months} onValueChange={setMonths}>
                    <SelectTrigger
                      id="plan-months"
                      className="border-zinc-700 bg-zinc-900 text-zinc-100"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="border-zinc-800 bg-zinc-900 text-zinc-100">
                      {PLAN_OPTIONS.map((option) => (
                        <SelectItem key={option.months} value={String(option.months)}>
                          {option.label} ·{" "}
                          {money.format((option.months * dialog.row.price) / 100)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="payment-amount" className="text-zinc-300">
                      Cash amount (₹)
                    </Label>
                    <Input
                      id="payment-amount"
                      type="number"
                      min={0}
                      step="1"
                      value={amount}
                      onChange={(event) => setAmount(event.target.value)}
                      className="border-zinc-700 bg-zinc-900 text-zinc-100"
                    />
                    <p className="text-xs text-zinc-500">
                      Expected {money.format(expectedAmount / 100)}
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="payment-date" className="text-zinc-300">
                      Payment date
                    </Label>
                    <Input
                      id="payment-date"
                      type="date"
                      max={todayISO()}
                      value={paidAt}
                      onChange={(event) => setPaidAt(event.target.value)}
                      className="border-zinc-700 bg-zinc-900 text-zinc-100"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="payment-note" className="text-zinc-300">
                    Note (optional)
                  </Label>
                  <Input
                    id="payment-note"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="Cash received at the counter"
                    className="border-zinc-700 bg-zinc-900 text-zinc-100 placeholder:text-zinc-500"
                  />
                </div>
              </div>

              <DialogFooter>
                <Button
                  variant="outline"
                  className="border-zinc-700 bg-transparent text-zinc-200 hover:bg-zinc-900 hover:text-white"
                  onClick={() => setDialog(null)}
                  disabled={busy !== null}
                >
                  Cancel
                </Button>
                <Button
                  className="bg-emerald-600 text-white hover:bg-emerald-500"
                  onClick={submitPayment}
                  disabled={busy !== null}
                >
                  {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
                  {PAYMENT_COPY[dialog.mode].submit}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
