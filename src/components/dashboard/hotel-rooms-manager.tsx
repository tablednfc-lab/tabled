"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BedDouble,
  Download,
  Loader2,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ROOM_STATUSES, ROOM_STATUS_META, isRoomStatus } from "@/lib/hotel";

export type HotelRoomRow = {
  id: string;
  label: string;
  floor: string | null;
  roomType: string | null;
  status: string;
  isActive: boolean;
  qrEnabled: boolean;
  qrToken: string;
  link: string;
  qrDataUrl: string;
};

export function HotelRoomsManager({ rooms }: { rooms: HotelRoomRow[] }) {
  const router = useRouter();
  const [label, setLabel] = useState("");
  const [floor, setFloor] = useState("");
  const [roomType, setRoomType] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [editing, setEditing] = useState<HotelRoomRow | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<HotelRoomRow | null>(
    null,
  );
  const [working, setWorking] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [togglingQrId, setTogglingQrId] = useState<string | null>(null);
  const [readyTarget, setReadyTarget] = useState<HotelRoomRow | null>(null);
  const [releasing, setReleasing] = useState(false);

  async function addRoom(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (label.trim().length < 1) {
      setAddError("Name the room, for example 101.");
      return;
    }
    setAdding(true);
    setAddError(null);
    try {
      const response = await fetch("/api/hotel/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: label.trim(),
          floor: floor.trim() || null,
          roomType: roomType.trim() || null,
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setAddError(data.error ?? "We could not add the room.");
        return;
      }
      toast.success("Room added with its own QR code.");
      setLabel("");
      setFloor("");
      setRoomType("");
      router.refresh();
    } catch {
      setAddError("We could not reach the server. Try again.");
    } finally {
      setAdding(false);
    }
  }

  function downloadQr(room: HotelRoomRow) {
    const link = document.createElement("a");
    link.href = room.qrDataUrl;
    link.download = `room-${room.label}-qr.png`;
    link.click();
  }

  async function regenerate(room: HotelRoomRow) {
    setBusyId(room.id);
    try {
      const response = await fetch(`/api/hotel/rooms/${room.id}/qr`, {
        method: "POST",
      });
      const data = (await response.json()) as {
        error?: string;
        qrDataUrl?: string;
      };
      if (!response.ok || !data.qrDataUrl) {
        toast.error(data.error ?? "We could not regenerate the code.");
        return;
      }
      const link = document.createElement("a");
      link.href = data.qrDataUrl;
      link.download = `room-${room.label}-qr.png`;
      link.click();
      toast.success("New QR generated. The old code no longer works.");
      router.refresh();
    } catch {
      toast.error("We could not reach the server. Try again.");
    } finally {
      setBusyId(null);
    }
  }

  async function toggleQr(room: HotelRoomRow, enabled: boolean) {
    setTogglingQrId(room.id);
    try {
      const response = await fetch(`/api/hotel/rooms/${room.id}/qr`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "We could not update the QR code.");
        return;
      }
      toast.success(
        enabled
          ? "Room QR is active. Guests can order again with the same code."
          : "Room QR disabled. New room orders and requests are blocked.",
      );
      router.refresh();
    } catch {
      toast.error("We could not reach the server. Try again.");
    } finally {
      setTogglingQrId(null);
    }
  }

  async function deactivate() {
    if (!deactivateTarget) return;
    setWorking(true);
    try {
      const response = await fetch(`/api/hotel/rooms/${deactivateTarget.id}`, {
        method: "DELETE",
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "We could not deactivate the room.");
        return;
      }
      toast.success("Room deactivated. Its QR code stops working.");
      setDeactivateTarget(null);
      router.refresh();
    } catch {
      toast.error("We could not reach the server. Try again.");
    } finally {
      setWorking(false);
    }
  }

  async function markReady() {
    if (!readyTarget) return;
    setReleasing(true);
    try {
      const response = await fetch(`/api/hotel/rooms/${readyTarget.id}/ready`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: true }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "We could not release the room.");
        return;
      }
      toast.success(
        `Room ${readyTarget.label} is clean and available for the next guest.`,
      );
      setReadyTarget(null);
      router.refresh();
    } catch {
      toast.error("We could not reach the server. Try again.");
    } finally {
      setReleasing(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl tracking-tight sm:text-3xl">
            Rooms &amp; QR codes
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Every room gets its own secure QR code. Guests scan it to request
            services or order food straight to their room.
          </p>
        </div>
        {rooms.length > 0 && (
          <Button asChild variant="outline" className="shrink-0">
            <Link href="/dashboard/hotel/rooms/print">
              <Printer className="size-4" aria-hidden />
              Print all QR codes
            </Link>
          </Button>
        )}
      </div>

      <form
        onSubmit={addRoom}
        className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end"
      >
        <div className="space-y-2">
          <Label htmlFor="room-label">Room number</Label>
          <Input
            id="room-label"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            placeholder="101"
            className="h-11 text-base"
            aria-invalid={Boolean(addError)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="room-floor">Floor</Label>
          <Input
            id="room-floor"
            value={floor}
            onChange={(event) => setFloor(event.target.value)}
            placeholder="1st floor"
            className="h-11 text-base"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="room-type">Room type</Label>
          <Input
            id="room-type"
            value={roomType}
            onChange={(event) => setRoomType(event.target.value)}
            placeholder="Deluxe"
            className="h-11 text-base"
          />
        </div>
        <Button
          type="submit"
          disabled={adding}
          className="h-11 bg-brand text-brand-foreground hover:bg-brand/90"
        >
          {adding ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <Plus className="size-4" aria-hidden />
          )}
          {adding ? "Adding…" : "Add room"}
        </Button>
        {addError && (
          <p className="text-sm text-destructive sm:col-span-full">{addError}</p>
        )}
      </form>

      {rooms.length === 0 ? (
        <div className="rounded-2xl border border-dashed bg-card px-6 py-16 text-center">
          <BedDouble className="mx-auto size-6 text-muted-foreground" aria-hidden />
          <p className="mt-3 font-medium">No rooms yet</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            Add a room above to get a QR code you can print and place inside it.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rooms.map((room) => {
            const meta = isRoomStatus(room.status)
              ? ROOM_STATUS_META[room.status]
              : ROOM_STATUS_META.available;
            return (
              <article
                key={room.id}
                className="flex flex-col rounded-xl border bg-card p-4"
              >
                <div className="flex items-start gap-3">
                  <div className="shrink-0 rounded-lg border bg-white p-1.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={room.qrDataUrl}
                      alt={`QR code for room ${room.label}`}
                      className="size-20"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate font-medium">Room {room.label}</p>
                      <Badge variant="outline" className={meta.className}>
                        {meta.label}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {[room.floor, room.roomType].filter(Boolean).join(" · ") ||
                        "No details"}
                    </p>
                    <p className="mt-2 break-all text-xs text-muted-foreground">
                      {room.link.replace(/^https?:\/\//, "")}
                    </p>
                  </div>
                </div>

                {room.status === "cleaning" && (
                  <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2.5">
                    <p className="text-sm font-medium text-amber-950">
                      Waiting for housekeeping
                    </p>
                    <p className="mt-0.5 text-xs text-amber-900/80">
                      Confirm the room is clean before it can be allotted to the
                      next guest.
                    </p>
                    <Button
                      size="sm"
                      className="mt-2 w-full bg-brand text-brand-foreground hover:bg-brand/90"
                      onClick={() => setReadyTarget(room)}
                    >
                      <Sparkles className="size-3.5" aria-hidden />
                      Mark as clean / Make available
                    </Button>
                  </div>
                )}

                <div className="mt-3 rounded-lg border p-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium">QR ordering</p>
                        <Badge
                          variant="outline"
                          className={
                            room.qrEnabled
                              ? "border-emerald-200 bg-emerald-100 text-emerald-900"
                              : "border-rose-200 bg-rose-100 text-rose-900"
                          }
                        >
                          {room.qrEnabled ? "Active" : "Disabled"}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {room.qrEnabled
                          ? "Guests can order food and request services."
                          : "New orders and requests are blocked."}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {togglingQrId === room.id && (
                        <Loader2
                          className="size-4 animate-spin text-muted-foreground"
                          aria-hidden
                        />
                      )}
                      <Switch
                        checked={room.qrEnabled}
                        disabled={togglingQrId === room.id}
                        onCheckedChange={(checked) => toggleQr(room, checked)}
                        aria-label={`Toggle room QR ordering for ${room.label}`}
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => downloadQr(room)}
                  >
                    <Download className="size-3.5" aria-hidden /> QR
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => regenerate(room)}
                    disabled={busyId === room.id}
                  >
                    {busyId === room.id ? (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden />
                    ) : (
                      <RefreshCw className="size-3.5" aria-hidden />
                    )}
                    New QR
                  </Button>
                </div>

                <div className="mt-2 flex items-center justify-between border-t pt-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditing(room)}
                  >
                    <Pencil className="size-3.5" aria-hidden /> Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:text-destructive"
                    onClick={() => setDeactivateTarget(room)}
                  >
                    <Trash2 className="size-3.5" aria-hidden /> Deactivate
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <EditRoomDialog
        room={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          router.refresh();
        }}
      />

      <AlertDialog
        open={Boolean(deactivateTarget)}
        onOpenChange={(open) => !open && setDeactivateTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Deactivate room {deactivateTarget?.label}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Its QR code will stop working. Past orders and bills stay in your
              history.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={working}>Keep room</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                deactivate();
              }}
              disabled={working}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {working && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {working ? "Deactivating…" : "Deactivate"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={Boolean(readyTarget)}
        onOpenChange={(open) => !open && setReadyTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Release room {readyTarget?.label}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Has this room been cleaned and is it ready for the next guest? It
              will appear in the Guest Check-in room list. The existing QR code
              stays the same.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={releasing}>Not yet</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                markReady();
              }}
              disabled={releasing}
              className="bg-brand text-brand-foreground hover:bg-brand/90"
            >
              {releasing && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {releasing ? "Releasing…" : "Yes, make available"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function EditRoomDialog({
  room,
  onClose,
  onSaved,
}: {
  room: HotelRoomRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [label, setLabel] = useState("");
  const [floor, setFloor] = useState("");
  const [roomType, setRoomType] = useState("");
  const [status, setStatus] = useState<string>("available");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const open = Boolean(room);

  useEffect(() => {
    if (room) {
      setLabel(room.label);
      setFloor(room.floor ?? "");
      setRoomType(room.roomType ?? "");
      setStatus(isRoomStatus(room.status) ? room.status : "available");
      setError(null);
    }
  }, [room]);

  async function save() {
    if (!room) return;
    if (label.trim().length < 1) {
      setError("Name the room.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/hotel/rooms/${room.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: label.trim(),
          floor: floor.trim() || null,
          roomType: roomType.trim() || null,
          status,
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? "We could not save the room.");
        return;
      }
      toast.success("Room updated.");
      onSaved();
    } catch {
      setError("We could not reach the server. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit room</DialogTitle>
          <DialogDescription>
            The QR code stays the same unless you generate a new one.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="edit-room-label">Room number</Label>
            <Input
              id="edit-room-label"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              className="h-11 text-base"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="edit-room-floor">Floor</Label>
              <Input
                id="edit-room-floor"
                value={floor}
                onChange={(event) => setFloor(event.target.value)}
                className="h-11 text-base"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-room-type">Room type</Label>
              <Input
                id="edit-room-type"
                value={roomType}
                onChange={(event) => setRoomType(event.target.value)}
                className="h-11 text-base"
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Status</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROOM_STATUSES.filter(
                  (value) =>
                    value !== "occupied" &&
                    !(room?.status === "cleaning" && value === "available"),
                ).map((value) => (
                  <SelectItem key={value} value={value}>
                    {ROOM_STATUS_META[value].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {room?.status === "cleaning"
                ? "Cleaning rooms are released with Mark as clean, not from here."
                : "A room becomes occupied automatically when a guest checks in."}
            </p>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button
            onClick={save}
            disabled={saving}
            className="bg-brand text-brand-foreground hover:bg-brand/90"
          >
            {saving && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {saving ? "Saving…" : "Save room"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
