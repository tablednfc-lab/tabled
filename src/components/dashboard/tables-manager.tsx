"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  Copy,
  Download,
  Loader2,
  Pencil,
  Plus,
  Printer,
  QrCode,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

export type TableWithQr = {
  id: string;
  label: string;
  code: string;
  link: string;
  qrDataUrl: string;
  openSession: {
    id: string;
    customerName: string | null;
    createdAt: string;
  } | null;
};

export function TablesManager({ tables }: { tables: TableWithQr[] }) {
  const router = useRouter();
  const [label, setLabel] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<TableWithQr | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TableWithQr | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);

  async function addTable(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (label.trim().length < 1) {
      setAddError("Name the table, for example Table 5.");
      return;
    }
    setAdding(true);
    setAddError(null);
    try {
      const response = await fetch("/api/tables", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: label.trim() }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setAddError(data.error ?? "We could not add the table.");
        setAdding(false);
        return;
      }
      toast.success("Table added with its own QR code.");
      setLabel("");
      router.refresh();
    } catch {
      setAddError("We could not reach the server. Try again.");
    } finally {
      setAdding(false);
    }
  }

  async function copyLink(table: TableWithQr) {
    try {
      await navigator.clipboard.writeText(table.link);
      setCopiedId(table.id);
      window.setTimeout(() => setCopiedId(null), 1800);
      toast.success("Table link copied.");
    } catch {
      toast.error("Could not copy. Select the link and copy it manually.");
    }
  }

  function downloadQr(table: TableWithQr) {
    const link = document.createElement("a");
    link.href = table.qrDataUrl;
    link.download = `${table.code}-qr.png`;
    link.click();
  }

  async function deleteTable() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const response = await fetch(`/api/tables/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "We could not delete the table.");
        return;
      }
      toast.success("Table deleted. Its QR code stops working.");
      setDeleteTarget(null);
      router.refresh();
    } catch {
      toast.error("We could not reach the server. Try again.");
    } finally {
      setDeleting(false);
    }
  }

  async function setOrdering(table: TableWithQr, open: boolean) {
    setToggling(table.id);
    try {
      const response = await fetch(`/api/tables/${table.id}/ordering`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ open }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "We could not update ordering.");
        return;
      }
      toast.success(
        open
          ? `Ordering is on for ${table.label}.`
          : `Ordering is off for ${table.label}.`,
      );
      router.refresh();
    } catch {
      toast.error("We could not reach the server. Try again.");
    } finally {
      setToggling(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl tracking-tight sm:text-3xl">
            Tables &amp; QR codes
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Every table gets its own unique QR code, so orders arrive with the
            right table number.
          </p>
        </div>
        {tables.length > 0 && (
          <Button asChild variant="outline" className="shrink-0">
            <Link href="/dashboard/tables/print">
              <Printer className="size-4" aria-hidden />
              Print all QR codes
            </Link>
          </Button>
        )}
      </div>

      <form
        onSubmit={addTable}
        className="flex flex-col gap-2 rounded-xl border bg-card p-4 sm:flex-row sm:items-end"
      >
        <div className="flex-1 space-y-2">
          <Label htmlFor="table-label">Add a table</Label>
          <Input
            id="table-label"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            placeholder="Table 5"
            className="h-11 text-base"
            aria-invalid={Boolean(addError)}
          />
          {addError && <p className="text-sm text-destructive">{addError}</p>}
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
          {adding ? "Adding…" : "Add table"}
        </Button>
      </form>

      {tables.length === 0 ? (
        <div className="rounded-2xl border border-dashed bg-card px-6 py-16 text-center">
          <QrCode className="mx-auto size-6 text-muted-foreground" aria-hidden />
          <p className="mt-3 font-medium">No tables yet</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            Add a table above to get a QR code you can print and place on it.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {tables.map((table) => (
            <article
              key={table.id}
              className="flex flex-col rounded-xl border bg-card p-4"
            >
              <div className="flex items-start gap-3">
                <div className="shrink-0 rounded-lg border bg-white p-1.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={table.qrDataUrl}
                    alt={`QR code for ${table.label}`}
                    className="size-20"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{table.label}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Code: {table.code} · unique
                  </p>
                  <p className="mt-2 break-all text-xs text-muted-foreground">
                    {table.link.replace(/^https?:\/\//, "")}
                  </p>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => copyLink(table)}
                >
                  {copiedId === table.id ? (
                    <Check className="size-3.5" aria-hidden />
                  ) : (
                    <Copy className="size-3.5" aria-hidden />
                  )}
                  {copiedId === table.id ? "Copied" : "Copy link"}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => downloadQr(table)}
                >
                  <Download className="size-3.5" aria-hidden /> QR
                </Button>
              </div>
              <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border bg-muted/30 p-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">Ordering</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {table.openSession
                      ? "On — orders from this table go to one bill."
                      : "Off — guests can browse but not order."}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {toggling === table.id && (
                    <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden />
                  )}
                  <Switch
                    checked={Boolean(table.openSession)}
                    disabled={toggling === table.id}
                    onCheckedChange={(checked) => setOrdering(table, checked)}
                    aria-label={`Toggle ordering for ${table.label}`}
                  />
                </div>
              </div>

              <div className="mt-2 flex items-center justify-between border-t pt-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setEditing(table)}
                >
                  <Pencil className="size-3.5" aria-hidden /> Edit
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-destructive hover:text-destructive"
                  onClick={() => setDeleteTarget(table)}
                >
                  <Trash2 className="size-3.5" aria-hidden /> Delete
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}

      <EditTableDialog
        table={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          router.refresh();
        }}
      />

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleteTarget?.label}?</AlertDialogTitle>
            <AlertDialogDescription>
              Its QR code will stop working. Past orders stay in your history.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Keep table</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                deleteTable();
              }}
              disabled={deleting}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {deleting && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {deleting ? "Deleting…" : "Delete table"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function EditTableDialog({
  table,
  onClose,
  onSaved,
}: {
  table: TableWithQr | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [label, setLabel] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (table) {
      setLabel(table.label);
      setCode(table.code);
      setError(null);
    }
  }, [table]);

  async function save() {
    if (!table) return;
    if (label.trim().length < 1) {
      setError("Name the table.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/tables/${table.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: label.trim(), code: code.trim() }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? "We could not save the table.");
        setSaving(false);
        return;
      }
      toast.success("Table updated. QR codes regenerated.");
      onSaved();
    } catch {
      setError("We could not reach the server. Try again.");
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={Boolean(table)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit table</DialogTitle>
          <DialogDescription>
            Changing the code creates a new link and QR code for this table.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="edit-table-label">Table name</Label>
            <Input
              id="edit-table-label"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              className="h-11 text-base"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit-table-code">Table code</Label>
            <Input
              id="edit-table-code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              className="h-11 text-base"
            />
            <p className="text-xs text-muted-foreground">
              Letters, numbers and dashes. Keep it short, like t5.
            </p>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            onClick={save}
            disabled={saving}
            className="bg-brand text-brand-foreground hover:bg-brand/90"
          >
            {saving && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {saving ? "Saving…" : "Save table"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
