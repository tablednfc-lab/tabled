"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
  type RequestStatus,
} from "@/lib/hotel";

export type RequestRow = {
  id: string;
  roomId: string | null;
  roomLabel: string;
  stayId: string | null;
  serviceName: string;
  isPaid: boolean;
  amount: number;
  quantity: number;
  note: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
};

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

export function HotelRequestsBoard({
  initialRequests,
  currency,
}: {
  initialRequests: RequestRow[];
  currency: string;
}) {
  const [requests, setRequests] = useState<RequestRow[]>(initialRequests);
  const [refreshing, setRefreshing] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const knownIds = useRef<Set<string>>(
    new Set(initialRequests.map((request) => request.id)),
  );
  const firstLoad = useRef(true);
  const audioRef = useRef<AudioContext | null>(null);
  const soundRef = useRef(true);

  useEffect(() => {
    soundRef.current = soundOn;
  }, [soundOn]);

  useEffect(() => {
    const stored = window.localStorage.getItem("tabled:sound");
    if (stored === "off") setSoundOn(false);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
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
      for (const note of [
        { at: 0, frequency: 880 },
        { at: 0.18, frequency: 1174 },
      ]) {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = "triangle";
        oscillator.frequency.value = note.frequency;
        const begin = start + note.at;
        gain.gain.setValueAtTime(0.0001, begin);
        gain.gain.exponentialRampToValueAtTime(0.6, begin + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, begin + 0.16);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(begin);
        oscillator.stop(begin + 0.18);
      }
    } catch {
      // Sound is optional.
    }
  }, []);

  const notifyNative = useCallback((title: string, body: string) => {
    try {
      (
        window as unknown as {
          TabledNative?: { notifyOrder?: (t: string, b: string) => void };
        }
      ).TabledNative?.notifyOrder?.(title, body);
    } catch {
      // ignore
    }
  }, []);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const response = await fetch("/api/hotel/requests?filter=open", {
        cache: "no-store",
      });
      const data = (await response.json()) as {
        requests?: RequestRow[];
        error?: string;
      };
      if (!response.ok || !data.requests) return;

      const incoming = data.requests;
      const fresh = incoming.filter((request) => !knownIds.current.has(request.id));
      incoming.forEach((request) => knownIds.current.add(request.id));

      if (fresh.length > 0 && !firstLoad.current) {
        if (soundRef.current) playChime();
        const first = fresh[0];
        notifyNative(
          fresh.length === 1
            ? `Room ${first.roomLabel} request`
            : `${fresh.length} room requests`,
          fresh.length === 1
            ? `${first.serviceName} · Qty ${first.quantity}`
            : "New guest requests arrived.",
        );
      }
      firstLoad.current = false;
      setRequests(incoming);
    } catch {
      // Keep last known list on network error.
    } finally {
      setRefreshing(false);
    }
  }, [playChime, notifyNative]);

  useEffect(() => {
    void refresh();
    const interval = window.setInterval(() => void refresh(), 7000);
    return () => window.clearInterval(interval);
  }, [refresh]);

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
      setRequests((current) =>
        status === "completed" || status === "rejected"
          ? current.filter((row) => row.id !== request.id)
          : current.map((row) =>
              row.id === request.id ? { ...row, status } : row,
            ),
      );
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

  function toggleSound() {
    setSoundOn((current) => {
      const next = !current;
      window.localStorage.setItem("tabled:sound", next ? "on" : "off");
      return next;
    });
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
