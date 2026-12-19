"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarPlus,
  CheckCircle2,
  Eye,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { formatMoney, parseMoneyToMinor } from "@/lib/money";
import {
  FOLIO_PAYMENT_METHODS,
  FOLIO_PAYMENT_META,
  type FolioPaymentMethod,
} from "@/lib/hotel";
import type { FolioSummary } from "@/lib/hotel-folio";
import type { HotelStayJson } from "@/lib/hotel-stay-serialize";
import {
  additionalNightsForExtension,
  fromDateTimeLocal,
  isRoomFreeForWindow,
  nightsBetween,
  roomRentTotal,
  toDateTimeLocal,
} from "@/lib/hotel-stay";

export type CheckInRoom = {
  id: string;
  label: string;
  floor: string | null;
  roomType: string | null;
  status: string;
  qrEnabled: boolean;
};

export type CheckInStay = HotelStayJson & FolioSummary;

export type StayWindowRow = {
  roomId: string | null;
  status: string;
  checkInAt: string;
  expectedCheckOutAt: string | null;
  closedAt: string | null;
};

type Stats = {
  totalRooms: number;
  available: number;
  occupied: number;
  cleaning: number;
  activeGuests: number;
  expectedToday: number;
  outstanding: number;
};

const ID_PROOF_TYPES = [
  "Aadhaar",
  "Passport",
  "Driving licence",
  "Voter ID",
  "PAN",
  "Other",
] as const;

const emptyForm = () => ({
  guestName: "",
  guestPhone: "",
  guestEmail: "",
  guestAddress: "",
  idProofType: "Aadhaar",
  idProofNumber: "",
  adults: "1",
  children: "0",
  roomId: "",
  checkInAt: "",
  expectedCheckOutAt: "",
  rate: "",
  advance: "0",
  advanceMethod: "cash" as FolioPaymentMethod,
  notes: "",
});

function defaultCheckout(base = new Date()) {
  const date = new Date(base);
  date.setDate(date.getDate() + 1);
  date.setHours(11, 0, 0, 0);
  return date;
}

function formatWhen(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function roomLabel(room: CheckInRoom) {
  const extras = [room.floor ? `Floor ${room.floor}` : "", room.roomType ?? ""]
    .filter(Boolean)
    .join(" · ");
  return extras ? `${room.label} · ${extras}` : room.label;
}

export function HotelCheckIn({
  rooms,
  stays,
  windows,
  stats,
  currency,
}: {
  rooms: CheckInRoom[];
  stays: CheckInStay[];
  windows: StayWindowRow[];
  stats: Stats;
  currency: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [details, setDetails] = useState<CheckInStay | null>(null);
  const [extension, setExtension] = useState<CheckInStay | null>(null);
  const [extendAt, setExtendAt] = useState("");
  const [extending, setExtending] = useState(false);
  const [checkout, setCheckout] = useState<CheckInStay | null>(null);
  const [waiverAmount, setWaiverAmount] = useState("");
  const [waiverReason, setWaiverReason] = useState("");
  const [checkingOut, setCheckingOut] = useState(false);
  const [busyRoom, setBusyRoom] = useState<string | null>(null);
  const [readyRoom, setReadyRoom] = useState<CheckInRoom | null>(null);

  useEffect(() => {
    setForm((current) =>
      current.checkInAt
        ? current
        : {
            ...current,
            checkInAt: toDateTimeLocal(new Date()),
            expectedCheckOutAt: toDateTimeLocal(defaultCheckout()),
          },
    );
  }, []);

  const checkInDate = fromDateTimeLocal(form.checkInAt);
  const checkOutDate = fromDateTimeLocal(form.expectedCheckOutAt);
  const nights =
    checkInDate && checkOutDate ? nightsBetween(checkInDate, checkOutDate) : 0;
  const rateMinor = parseMoneyToMinor(form.rate || "0") ?? 0;
  const rentTotal = roomRentTotal(rateMinor, nights);
  const advanceMinor = parseMoneyToMinor(form.advance || "0") ?? 0;
  const advanceTooHigh = advanceMinor > rentTotal;

  const availableRooms = useMemo(() => {
    if (!checkInDate || !checkOutDate || nights < 1) {
      return rooms.filter((room) => room.status === "available");
    }
    return rooms.filter((room) => {
      if (room.status !== "available") return false;
      const roomWindows = windows.filter((window) => window.roomId === room.id);
      return isRoomFreeForWindow(roomWindows, checkInDate, checkOutDate);
    });
  }, [rooms, windows, checkInDate, checkOutDate, nights]);

  useEffect(() => {
    if (form.roomId && !availableRooms.some((room) => room.id === form.roomId)) {
      setForm((current) => ({ ...current, roomId: "" }));
    }
  }, [availableRooms, form.roomId]);

  const cleaningRooms = rooms.filter((room) => room.status === "cleaning");

  const extendDate = fromDateTimeLocal(extendAt);
  const extraNights =
    extension?.expectedCheckOutAt && extendDate
      ? additionalNightsForExtension(extension.expectedCheckOutAt, extendDate)
      : 0;
  const extraRent = extension
    ? roomRentTotal(extension.ratePerNight, extraNights)
    : 0;
  const waiverMinor = parseMoneyToMinor(waiverAmount || "0") ?? 0;

  function openCheckIn(roomId?: string) {
    setForm({
      ...emptyForm(),
      roomId: roomId ?? "",
      checkInAt: toDateTimeLocal(new Date()),
      expectedCheckOutAt: toDateTimeLocal(defaultCheckout()),
    });
    setFormError(null);
    setOpen(true);
  }

  function update<K extends keyof ReturnType<typeof emptyForm>>(
    key: K,
    value: ReturnType<typeof emptyForm>[K],
  ) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submitCheckIn() {
    setFormError(null);
    if (!form.guestName.trim()) return setFormError("Enter the guest's full name.");
    if (!form.guestPhone.trim()) return setFormError("Enter the mobile number.");
    if (!form.guestAddress.trim()) return setFormError("Enter the guest's address.");
    if (!form.idProofType.trim()) return setFormError("Choose an ID proof type.");
    if (!form.idProofNumber.trim()) return setFormError("Enter the ID proof number.");
    if (!form.roomId) return setFormError("Choose an available room.");
    if (!checkInDate || !checkOutDate) {
      return setFormError("Choose the check-in and expected checkout times.");
    }
    if (nights < 1) {
      return setFormError("Expected checkout must be later than check-in.");
    }
    if (rateMinor <= 0) return setFormError("Enter the room rent per night.");
    if (advanceTooHigh) {
      return setFormError("Advance cannot be more than the total room rent.");
    }

    setSaving(true);
    try {
      const response = await fetch("/api/hotel/stays", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: form.roomId,
          guestName: form.guestName.trim(),
          guestPhone: form.guestPhone.trim(),
          guestEmail: form.guestEmail.trim() || undefined,
          guestAddress: form.guestAddress.trim(),
          idProofType: form.idProofType.trim(),
          idProofNumber: form.idProofNumber.trim(),
          checkInAt: checkInDate.toISOString(),
          expectedCheckOutAt: checkOutDate.toISOString(),
          adults: Number(form.adults || "1"),
          children: Number(form.children || "0"),
          ratePerNight: rateMinor,
          advanceAmount: advanceMinor,
          advancePaymentMethod:
            advanceMinor > 0 ? form.advanceMethod : undefined,
          notes: form.notes.trim() || undefined,
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setFormError(data.error ?? "We could not check the guest in.");
        return;
      }
      toast.success("Guest checked in. Room QR ordering is now on.");
      setOpen(false);
      router.refresh();
    } catch {
      setFormError("We could not reach the server. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function submitExtension() {
    if (!extension || !extendDate) return;
    if (extraNights < 1) {
      toast.error("Choose a checkout later than the current one.");
      return;
    }
    setExtending(true);
    try {
      const response = await fetch(
        `/api/hotel/stays/${extension.id}/extend`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            expectedCheckOutAt: extendDate.toISOString(),
          }),
        },
      );
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "We could not extend the stay.");
        return;
      }
      toast.success(
        `Stay extended by ${extraNights} ${extraNights === 1 ? "night" : "nights"}.`,
      );
      setExtension(null);
      router.refresh();
    } catch {
      toast.error("We could not reach the server. Try again.");
    } finally {
      setExtending(false);
    }
  }

  async function submitCheckout() {
    if (!checkout) return;
    if (waiverMinor > checkout.balance) {
      toast.error("The waiver cannot be more than the balance.");
      return;
    }
    if (waiverMinor > 0 && waiverReason.trim().length < 3) {
      toast.error("Add a reason for the waiver.");
      return;
    }
    setCheckingOut(true);
    try {
      const response = await fetch(
        `/api/hotel/stays/${checkout.id}/checkout`,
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
        "Checked out. Room QR ordering is off and the room is marked for cleaning.",
      );
      setCheckout(null);
      setWaiverAmount("");
      setWaiverReason("");
      router.refresh();
    } catch {
      toast.error("We could not reach the server. Try again.");
    } finally {
      setCheckingOut(false);
    }
  }

  async function markAvailable(room: CheckInRoom) {
    setBusyRoom(room.id);
    try {
      const response = await fetch(`/api/hotel/rooms/${room.id}/ready`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: true }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "We could not update the room.");
        return;
      }
      toast.success(`Room ${room.label} is clean and available.`);
      setReadyRoom(null);
      router.refresh();
    } catch {
      toast.error("We could not reach the server. Try again.");
    } finally {
      setBusyRoom(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl tracking-tight sm:text-3xl">
            Guest Check-in
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Register guests, allot rooms and manage active stays. Room rent,
            food and services share the existing room bill.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => router.refresh()}
            disabled={saving}
          >
            <RefreshCw className="size-4" aria-hidden /> Refresh
          </Button>
          <Button
            onClick={() => openCheckIn()}
            className="bg-brand text-brand-foreground hover:bg-brand/90"
          >
            <Plus className="size-4" aria-hidden /> New Guest Check-in
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Available rooms" value={String(stats.available)} />
        <StatCard
          label="Occupied"
          value={`${stats.occupied} / ${stats.totalRooms}`}
        />
        <StatCard label="Active guests" value={String(stats.activeGuests)} />
        <StatCard
          label="Outstanding"
          value={formatMoney(stats.outstanding, currency)}
          highlight={stats.outstanding > 0}
        />
        <StatCard
          label="Expected checkouts today"
          value={String(stats.expectedToday)}
        />
        <StatCard label="Cleaning" value={String(stats.cleaning)} />
      </div>

      {cleaningRooms.length > 0 && (
        <div className="rounded-xl border bg-card p-4">
          <p className="text-sm font-medium">Rooms waiting to be released</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Checkout marks rooms for cleaning. Mark one available when it is
            ready for the next guest.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {cleaningRooms.map((room) => (
              <div
                key={room.id}
                className="flex items-center gap-2 rounded-lg border bg-muted/20 px-3 py-2"
              >
                <span className="text-sm font-medium">Room {room.label}</span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setReadyRoom(room)}
                  disabled={busyRoom === room.id}
                >
                  {busyRoom === room.id ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden />
                  ) : null}
                  Mark as clean
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg">Currently checked in</h2>
          <Badge variant="outline">{stays.length} active</Badge>
        </div>
        {stays.length === 0 ? (
          <div className="rounded-xl border border-dashed bg-card px-6 py-12 text-center">
            <Wallet className="mx-auto size-6 text-muted-foreground" aria-hidden />
            <p className="mt-3 font-medium">No guests checked in</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
              Use &ldquo;New Guest Check-in&rdquo; to allot a room and open its
              bill.
            </p>
            <Button
              variant="outline"
              size="sm"
              className="mt-4"
              onClick={() => openCheckIn()}
            >
              <Plus className="size-3.5" aria-hidden /> Check in a guest
            </Button>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border bg-card">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[52rem] text-sm">
                <thead className="bg-muted/40 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2.5 text-left font-medium">Room</th>
                    <th className="px-3 py-2.5 text-left font-medium">Guest</th>
                    <th className="px-3 py-2.5 text-left font-medium">
                      Checked in
                    </th>
                    <th className="px-3 py-2.5 text-left font-medium">
                      Expected checkout
                    </th>
                    <th className="px-3 py-2.5 text-right font-medium">Bill</th>
                    <th className="px-3 py-2.5 text-right font-medium">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {stays.map((stay) => (
                    <tr key={stay.id}>
                      <td className="px-3 py-2.5 font-medium">
                        {stay.roomLabel}
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="font-medium">{stay.guestName ?? "Guest"}</p>
                        <p className="text-xs text-muted-foreground">
                          {stay.guestPhone ?? "No mobile"} · {stay.adults} adult
                          {stay.adults === 1 ? "" : "s"}
                          {stay.children > 0 ? `, ${stay.children} child` : ""}
                        </p>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-muted-foreground">
                        {formatWhen(stay.checkInAt)}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-muted-foreground">
                        {formatWhen(stay.expectedCheckOutAt)}
                        <p className="text-muted-foreground">
                          {stay.nights} night{stay.nights === 1 ? "" : "s"}
                        </p>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <p className="font-semibold tabular-nums">
                          {formatMoney(stay.balance, currency)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatMoney(stay.total, currency)} total
                        </p>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setDetails(stay)}
                          >
                            <Eye className="size-3.5" aria-hidden /> View
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              const base = stay.expectedCheckOutAt
                                ? new Date(stay.expectedCheckOutAt)
                                : new Date();
                              setExtension(stay);
                              setExtendAt(toDateTimeLocal(defaultCheckout(base)));
                            }}
                          >
                            <CalendarPlus className="size-3.5" aria-hidden />{" "}
                            Extend
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setCheckout(stay);
                              setWaiverAmount("");
                              setWaiverReason("");
                            }}
                          >
                            <LogOut className="size-3.5" aria-hidden /> Check out
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!saving) setOpen(next);
        }}
      >
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>New guest check-in</DialogTitle>
            <DialogDescription>
              The guest is allotted an available room and room rent is added to
              their bill. The existing room QR keeps working.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Guest full name" htmlFor="ci-name">
              <Input
                id="ci-name"
                value={form.guestName}
                onChange={(event) => update("guestName", event.target.value)}
                placeholder="As per ID proof"
                autoComplete="name"
              />
            </Field>
            <Field label="Mobile number" htmlFor="ci-phone">
              <Input
                id="ci-phone"
                value={form.guestPhone}
                onChange={(event) => update("guestPhone", event.target.value)}
                inputMode="tel"
                autoComplete="tel"
                placeholder="+91 98765 43210"
              />
            </Field>
            <Field label="Email (optional)" htmlFor="ci-email">
              <Input
                id="ci-email"
                type="email"
                value={form.guestEmail}
                onChange={(event) => update("guestEmail", event.target.value)}
                autoComplete="email"
                placeholder="guest@example.com"
              />
            </Field>
            <Field label="Full address" htmlFor="ci-address">
              <Input
                id="ci-address"
                value={form.guestAddress}
                onChange={(event) => update("guestAddress", event.target.value)}
                autoComplete="street-address"
                placeholder="House / street / city"
              />
            </Field>
            <Field label="ID proof type" htmlFor="ci-id-type">
              <Select
                value={form.idProofType}
                onValueChange={(value) => update("idProofType", value)}
              >
                <SelectTrigger id="ci-id-type" className="h-9 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ID_PROOF_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>
                      {type}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="ID proof number" htmlFor="ci-id-number">
              <Input
                id="ci-id-number"
                value={form.idProofNumber}
                onChange={(event) => update("idProofNumber", event.target.value)}
                placeholder="Document number"
              />
            </Field>
            <Field label="Adults" htmlFor="ci-adults">
              <Input
                id="ci-adults"
                type="number"
                min={1}
                max={30}
                value={form.adults}
                onChange={(event) => update("adults", event.target.value)}
              />
            </Field>
            <Field label="Children" htmlFor="ci-children">
              <Input
                id="ci-children"
                type="number"
                min={0}
                max={30}
                value={form.children}
                onChange={(event) => update("children", event.target.value)}
              />
            </Field>
            <Field label="Room" htmlFor="ci-room" className="sm:col-span-2">
              <Select
                value={form.roomId}
                onValueChange={(value) => update("roomId", value)}
                disabled={availableRooms.length === 0}
              >
                <SelectTrigger id="ci-room" className="h-9 w-full">
                  <SelectValue placeholder="Choose an available room" />
                </SelectTrigger>
                <SelectContent>
                  {availableRooms.map((room) => (
                    <SelectItem key={room.id} value={room.id}>
                      {roomLabel(room)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {availableRooms.length === 0
                  ? "No rooms are free for these dates. Mark a cleaned room available or change the dates."
                  : `${availableRooms.length} room${
                      availableRooms.length === 1 ? "" : "s"
                    } free for these dates.`}
              </p>
            </Field>
            <Field label="Check-in date and time" htmlFor="ci-in">
              <Input
                id="ci-in"
                type="datetime-local"
                value={form.checkInAt}
                onChange={(event) => update("checkInAt", event.target.value)}
              />
            </Field>
            <Field label="Expected checkout" htmlFor="ci-out">
              <Input
                id="ci-out"
                type="datetime-local"
                value={form.expectedCheckOutAt}
                onChange={(event) =>
                  update("expectedCheckOutAt", event.target.value)
                }
              />
            </Field>
            <Field label="Room rent per night (₹)" htmlFor="ci-rate">
              <Input
                id="ci-rate"
                inputMode="decimal"
                value={form.rate}
                onChange={(event) => update("rate", event.target.value)}
                placeholder="1500"
              />
            </Field>
            <Field label="Advance payment (₹)" htmlFor="ci-advance">
              <Input
                id="ci-advance"
                inputMode="decimal"
                value={form.advance}
                onChange={(event) => update("advance", event.target.value)}
                placeholder="0"
              />
            </Field>
            <Field label="Advance paid by" htmlFor="ci-advance-method">
              <Select
                value={form.advanceMethod}
                onValueChange={(value) =>
                  update("advanceMethod", value as FolioPaymentMethod)
                }
              >
                <SelectTrigger id="ci-advance-method" className="h-9 w-full">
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
            </Field>
            <div className="rounded-lg border bg-muted/20 p-3 text-sm sm:col-span-1">
              <p className="text-xs text-muted-foreground">Rent preview</p>
              <p className="mt-0.5 font-semibold tabular-nums">
                {nights > 0
                  ? `${nights} night${nights === 1 ? "" : "s"} · ${formatMoney(
                      rentTotal,
                      currency,
                    )}`
                  : "Choose valid dates"}
              </p>
              <p className="text-xs text-muted-foreground">
                Due after advance:{" "}
                {formatMoney(Math.max(0, rentTotal - advanceMinor), currency)}
              </p>
            </div>
            <Field
              label="Notes (optional)"
              htmlFor="ci-notes"
              className="sm:col-span-2"
            >
              <Textarea
                id="ci-notes"
                value={form.notes}
                onChange={(event) => update("notes", event.target.value)}
                rows={2}
                placeholder="Preferences, arrival details, special requests"
              />
            </Field>
          </div>

          {formError && (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
              {formError}
            </p>
          )}

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button
              onClick={submitCheckIn}
              disabled={saving || availableRooms.length === 0}
              className="bg-brand text-brand-foreground hover:bg-brand/90"
            >
              {saving && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {saving ? "Checking in…" : "Check in guest"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(details)} onOpenChange={(next) => !next && setDetails(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Room {details?.roomLabel} · {details?.guestName ?? "Guest"}
            </DialogTitle>
            <DialogDescription>
              Stay and guest details for this active room.
            </DialogDescription>
          </DialogHeader>
          {details && (
            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                <Detail label="Mobile" value={details.guestPhone ?? "—"} />
                <Detail label="Email" value={details.guestEmail ?? "—"} />
                <Detail label="Address" value={details.guestAddress ?? "—"} />
                <Detail
                  label="ID proof"
                  value={
                    details.idProofType
                      ? `${details.idProofType} · ${details.idProofNumber ?? ""}`
                      : "—"
                  }
                />
                <Detail label="Guests" value={`${details.adults} adults, ${details.children} children`} />
                <Detail label="Nights" value={String(details.nights)} />
                <Detail label="Checked in" value={formatWhen(details.checkInAt)} />
                <Detail
                  label="Expected checkout"
                  value={formatWhen(details.expectedCheckOutAt)}
                />
                <Detail
                  label="Rent / night"
                  value={formatMoney(details.ratePerNight, currency)}
                />
                <Detail
                  label="Advance paid"
                  value={formatMoney(details.advanceAmount, currency)}
                />
              </div>
              {details.notes && (
                <div>
                  <p className="text-xs text-muted-foreground">Notes</p>
                  <p>{details.notes}</p>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2 rounded-lg border bg-muted/20 p-3">
                <Detail
                  label="Room rent"
                  value={formatMoney(details.roomTotal, currency)}
                />
                <Detail
                  label="Food"
                  value={formatMoney(details.foodTotal, currency)}
                />
                <Detail
                  label="Services"
                  value={formatMoney(details.serviceTotal, currency)}
                />
                <Detail
                  label="Credits"
                  value={formatMoney(Math.abs(details.adjustmentTotal), currency)}
                />
                <Detail
                  label="Total"
                  value={formatMoney(details.total, currency)}
                />
                <Detail
                  label="Balance"
                  value={formatMoney(details.balance, currency)}
                  strong
                />
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <Button asChild variant="outline" size="sm">
                  <Link
                    href={`/hotel-invoice/${details.id}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Print invoice
                  </Link>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link href={`/dashboard/hotel/folio?stay=${details.id}`}>
                    Open room bill
                  </Link>
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(extension)}
        onOpenChange={(next) => !next && setExtension(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Extend stay</DialogTitle>
            <DialogDescription>
              Room {extension?.roomLabel} · {extension?.guestName ?? "Guest"}.
              Extra room rent is added to the same bill.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Field label="New expected checkout" htmlFor="extend-out">
              <Input
                id="extend-out"
                type="datetime-local"
                value={extendAt}
                onChange={(event) => setExtendAt(event.target.value)}
              />
            </Field>
            <div className="rounded-lg border bg-muted/20 p-3 text-sm">
              <p className="text-xs text-muted-foreground">Extension preview</p>
              <p className="mt-0.5 font-semibold">
                {extraNights > 0
                  ? `${extraNights} extra night${
                      extraNights === 1 ? "" : "s"
                    } · ${formatMoney(extraRent, currency)}`
                  : "Choose a later checkout"}
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setExtension(null)}
              disabled={extending}
            >
              Cancel
            </Button>
            <Button
              onClick={submitExtension}
              disabled={extending || extraNights < 1}
              className="bg-brand text-brand-foreground hover:bg-brand/90"
            >
              {extending && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {extending ? "Extending…" : "Extend stay"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(checkout)}
        onOpenChange={(next) => !next && setCheckout(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Check out guest</DialogTitle>
            <DialogDescription>
              Room {checkout?.roomLabel} · {checkout?.guestName ?? "Guest"}.
              Checkout disables room QR ordering and marks the room for
              cleaning.
            </DialogDescription>
          </DialogHeader>
          {checkout && (
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between rounded-lg border bg-muted/20 p-3">
                <span className="text-muted-foreground">Outstanding balance</span>
                <span className="font-semibold tabular-nums">
                  {formatMoney(checkout.balance, currency)}
                </span>
              </div>
              {checkout.balance > 0 ? (
                <>
                  <p className="text-xs text-muted-foreground">
                    Settle the bill in Room bills, or record a waiver/credit
                    below to close it.
                  </p>
                  <Field label="Waiver amount (₹)" htmlFor="checkout-waiver">
                    <Input
                      id="checkout-waiver"
                      inputMode="decimal"
                      value={waiverAmount}
                      onChange={(event) => setWaiverAmount(event.target.value)}
                      placeholder="0"
                    />
                  </Field>
                  <Field label="Waiver reason" htmlFor="checkout-reason">
                    <Input
                      id="checkout-reason"
                      value={waiverReason}
                      onChange={(event) => setWaiverReason(event.target.value)}
                      placeholder="Approved by owner, goodwill credit…"
                    />
                  </Field>
                  <p className="text-xs text-muted-foreground">
                    Remaining after waiver:{" "}
                    <span className="font-medium">
                      {formatMoney(
                        Math.max(0, checkout.balance - waiverMinor),
                        currency,
                      )}
                    </span>
                  </p>
                </>
              ) : (
                <p className="text-xs text-muted-foreground">
                  The bill is fully settled. You can complete checkout.
                </p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setCheckout(null)}
              disabled={checkingOut}
            >
              Cancel
            </Button>
            <Button
              onClick={submitCheckout}
              disabled={
                checkingOut ||
                (checkout ? checkout.balance > waiverMinor : true) ||
                (waiverMinor > 0 && waiverReason.trim().length < 3)
              }
              className="bg-brand text-brand-foreground hover:bg-brand/90"
            >
              {checkingOut ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <CheckCircle2 className="size-4" aria-hidden />
              )}
              {checkingOut ? "Checking out…" : "Complete checkout"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(readyRoom)}
        onOpenChange={(next) => !next && setReadyRoom(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Release room {readyRoom?.label}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Has this room been cleaned and is it ready for the next guest? It
              will appear in the room selection list. The existing QR code stays
              the same.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busyRoom !== null}>
              Not yet
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                if (readyRoom) markAvailable(readyRoom);
              }}
              disabled={busyRoom !== null}
              className="bg-brand text-brand-foreground hover:bg-brand/90"
            >
              {busyRoom !== null && (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              )}
              {busyRoom !== null ? "Releasing…" : "Yes, make available"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function StatCard({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        className={`mt-1 text-xl font-semibold tabular-nums ${
          highlight ? "text-brand" : ""
        }`}
      >
        {value}
      </p>
    </div>
  );
}

function Field({
  label,
  htmlFor,
  className,
  children,
}: {
  label: string;
  htmlFor: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`space-y-1.5 ${className ?? ""}`}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

function Detail({
  label,
  value,
  strong,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={strong ? "font-semibold" : ""}>{value}</p>
    </div>
  );
}
