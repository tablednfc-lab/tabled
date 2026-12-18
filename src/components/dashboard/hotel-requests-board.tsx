"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  BedDouble,
  Check,
  Loader2,
  RefreshCw,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/lib/money";
import {
  REQUEST_STATUS_META,
  isRequestStatus,
  type HotelRequestRow,
  type RequestStatus,
} from "@/lib/hotel";
import { useOrderAlerts } from "@/components/dashboard/order-alerts";

export type RequestRow = HotelRequestRow;

const COLUMNS: { status: RequestStatus; title: string; hint: string }[] = [
  { status: "pending", title: "Pending", hint: "New requests" },
  { status: "accepted", title: "Accepted", hint: "Acknowledged" },
  { status: "in_progress", title: "In progress", hint: "Being handled" },
];

function timeAgo(iso: string, now: number) {
  const minutes = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return "just now";
  if (minutes === 1) return "1 min ago";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours} h ago`;
}

export function HotelRequestsBoard({ currency }: { currency: string }) {
  const { requests, refreshRequests, soundOn, toggleSound, testSound } =
    useOrderAlerts();
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  async function refresh() {
    setRefreshing(true);
    try {
      await refreshRequests();
    } finally {
      setRefreshing(false);
    }
  }

  async function updateStatus(request: RequestRow, status: RequestStatus) {
    setBusyId(request.id);
    try {
      const response = await fetch(`/api/hotel/requests/${request.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "We could not update the request.");
        return;
      }
      await refreshRequests();
      toast.success(
        status === "rejected"
          ? "Request rejected."
          : status === "completed"
            ? "Request completed."
            : "Request updated.",
      );
    } catch {
      toast.error("We could not reach the server. Try again.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl tracking-tight sm:text-3xl">
            Guest requests
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Live service requests from rooms. Sound alerts play for new requests.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={toggleSound}
            aria-label={soundOn ? "Mute request alerts" : "Unmute request alerts"}
          >
            {soundOn ? (
              <Volume2 className="size-4" aria-hidden />
            ) : (
              <VolumeX className="size-4" aria-hidden />
            )}
            {soundOn ? "Sound on" : "Sound off"}
          </Button>
          <Button variant="outline" size="sm" onClick={testSound}>
            Test sound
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
            Refresh
          </Button>
        </div>
      </div>

      {requests.length === 0 ? (
        <div className="rounded-2xl border border-dashed bg-card px-6 py-16 text-center">
          <BedDouble className="mx-auto size-6 text-muted-foreground" aria-hidden />
          <p className="mt-3 font-medium">No open requests</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            New guest requests will appear here the moment they are sent.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {COLUMNS.map((column) => {
            const rows = requests.filter((request) => request.status === column.status);
            return (
              <section key={column.status} className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <h2 className="font-display text-base">{column.title}</h2>
                  <span className="text-xs text-muted-foreground">
                    {rows.length}
                  </span>
                </div>
                {rows.length === 0 ? (
                  <p className="rounded-xl border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">
                    {column.hint}
                  </p>
                ) : (
                  rows.map((request) => (
                    <RequestCard
                      key={request.id}
                      request={request}
                      currency={currency}
                      now={now}
                      busy={busyId === request.id}
                      onUpdate={updateStatus}
                    />
                  ))
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function RequestCard({
  request,
  currency,
  now,
  busy,
  onUpdate,
}: {
  request: RequestRow;
  currency: string;
  now: number;
  busy: boolean;
  onUpdate: (request: RequestRow, status: RequestStatus) => void;
}) {
  const status = isRequestStatus(request.status) ? request.status : "pending";
  const meta = REQUEST_STATUS_META[status];

  return (
    <article className="rounded-xl border bg-card p-3 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">Room {request.roomLabel}</p>
          <p className="truncate text-sm">{request.serviceName}</p>
        </div>
        <Badge variant="outline" className={meta.className}>
          {meta.label}
        </Badge>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span>Qty {request.quantity}</span>
        <span>{timeAgo(request.createdAt, now)}</span>
        {request.isPaid ? (
          <span>
            {formatMoney(request.amount * request.quantity, currency)} · paid
          </span>
        ) : (
          <span>Free</span>
        )}
      </div>
      {request.note && (
        <p className="mt-2 rounded-md bg-muted/40 px-2 py-1 text-xs text-foreground/80">
          “{request.note}”
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {status === "pending" && (
          <Button
            size="sm"
            className="h-8 bg-brand text-brand-foreground hover:bg-brand/90"
            onClick={() => onUpdate(request, "accepted")}
            disabled={busy}
          >
            <Check className="size-3.5" aria-hidden /> Accept
          </Button>
        )}
        {(status === "accepted" || status === "pending") && (
          <Button
            size="sm"
            variant="outline"
            className="h-8"
            onClick={() => onUpdate(request, "in_progress")}
            disabled={busy}
          >
            Start
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          className="h-8"
          onClick={() => onUpdate(request, "completed")}
          disabled={busy}
        >
          <Check className="size-3.5" aria-hidden /> Complete
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="h-8 text-destructive hover:text-destructive"
          onClick={() => onUpdate(request, "rejected")}
          disabled={busy}
        >
          <X className="size-3.5" aria-hidden /> Reject
        </Button>
        {request.stayId && (
          <Button
            asChild
            size="sm"
            variant="ghost"
            className="h-8"
          >
            <Link href={`/dashboard/hotel/folio?stay=${request.stayId}`}>
              Bill
            </Link>
          </Button>
        )}
      </div>
    </article>
  );
}
