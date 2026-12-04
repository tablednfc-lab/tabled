"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bluetooth,
  Check,
  ClipboardCopy,
  Loader2,
  Printer,
  RefreshCw,
  RotateCcw,
  Send,
  Wifi,
  WifiOff,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { BrowserPrintStation } from "@/components/dashboard/browser-print-station";
import { BluetoothPrintStation } from "@/components/dashboard/bluetooth-print-station";
import { cn } from "@/lib/utils";

export type PrinterInfo = {
  id: string;
  enabled: boolean;
  paperWidth: "58" | "80";
  connectionType: "browser" | "network" | "usb" | "bluetooth";
  printerName: string | null;
  model: string | null;
  host: string | null;
  port: number | null;
  bluetoothAddress: string | null;
  bluetoothName: string | null;
  status: string;
  tokenHint: string | null;
  hasToken: boolean;
  lastSeenAt: string | null;
  lastError: string | null;
};

export type PrintJobRow = {
  id: string;
  orderId: string | null;
  kotType: string;
  kind: string;
  status: string;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  printedAt: string | null;
  orderShort: string | null;
  tableLabel: string | null;
  orderType: string | null;
  itemCount: number;
};

const STATUS_STYLE: Record<string, string> = {
  printed: "bg-emerald-100 text-emerald-900 border-emerald-200",
  pending: "bg-amber-100 text-amber-900 border-amber-200",
  printing: "bg-blue-100 text-blue-900 border-blue-200",
  failed: "bg-rose-100 text-rose-900 border-rose-200",
};

const KOT_LABEL: Record<string, string> = {
  new: "New order",
  additional: "Additional items",
  reprint: "Reprint",
  test: "Test print",
};

export function PrinterSetup({
  initialPrinter,
  initialJobs,
}: {
  initialPrinter: PrinterInfo;
  initialJobs: PrintJobRow[];
}) {
  const [printer, setPrinter] = useState(initialPrinter);
  const [jobs, setJobs] = useState(initialJobs);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [newToken, setNewToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState("");
  const [reprintingId, setReprintingId] = useState<string | null>(null);

  const [form, setForm] = useState({
    connectionType: initialPrinter.connectionType,
    paperWidth: initialPrinter.paperWidth,
    printerName: initialPrinter.printerName ?? "",
    model: initialPrinter.model ?? "",
    host: initialPrinter.host ?? "",
    port: initialPrinter.port ? String(initialPrinter.port) : "9100",
    bluetoothAddress: initialPrinter.bluetoothAddress ?? "",
    bluetoothName: initialPrinter.bluetoothName ?? "",
  });

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const refreshJobs = useCallback(async () => {
    setRefreshing(true);
    try {
      const response = await fetch("/api/printer/jobs", { cache: "no-store" });
      const data = (await response.json()) as { jobs?: PrintJobRow[] };
      if (data.jobs) setJobs(data.jobs);
    } catch {
      toast.error("Could not refresh print history.");
    } finally {
      setRefreshing(false);
    }
  }, []);

  async function saveSettings(extra?: Partial<PrinterInfo>) {
    setSaving(true);
    try {
      const response = await fetch("/api/printer", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          connectionType: form.connectionType,
          paperWidth: form.paperWidth,
          printerName: form.printerName.trim() || null,
          model: form.model.trim() || null,
          host: form.host.trim() || null,
          port: form.port ? Number(form.port) : null,
          bluetoothAddress: form.bluetoothAddress.trim() || null,
          bluetoothName: form.bluetoothName.trim() || null,
          ...extra,
        }),
      });
      const data = (await response.json()) as {
        printer?: PrinterInfo;
        error?: string;
      };
      if (!response.ok || !data.printer) {
        toast.error(data.error ?? "Could not save printer settings.");
        return;
      }
      setPrinter(data.printer);
      toast.success("Printer settings saved.");
    } catch {
      toast.error("Could not reach the server.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleAuto(next: boolean) {
    setPrinter((current) => ({ ...current, enabled: next }));
    await saveSettings({ enabled: next });
  }

  async function generateToken() {
    try {
      const response = await fetch("/api/printer/token", { method: "POST" });
      const data = (await response.json()) as {
        token?: string;
        hint?: string;
        error?: string;
      };
      if (!response.ok || !data.token) {
        toast.error(data.error ?? "Could not create a bridge token.");
        return;
      }
      setNewToken(data.token);
      setPrinter((current) => ({
        ...current,
        hasToken: true,
        tokenHint: data.hint ?? current.tokenHint,
      }));
      toast.success("Bridge token created. Copy it now — it is shown once.");
    } catch {
      toast.error("Could not reach the server.");
    }
  }

  async function testPrint() {
    setTesting(true);
    try {
      const response = await fetch("/api/printer/test", { method: "POST" });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "Could not queue a test print.");
        return;
      }
      toast.success("Test print queued.", {
        description:
          printer.connectionType === "browser"
            ? "Start the browser print station below to print it."
            : printer.connectionType === "bluetooth"
              ? "The Tabled Android app prints it over Bluetooth."
              : "Your bridge will pick it up within a few seconds.",
      });
      await refreshJobs();
    } catch {
      toast.error("Could not reach the server.");
    } finally {
      setTesting(false);
    }
  }

  async function reprint(job: PrintJobRow) {
    const ok = window.confirm(
      "Reprint this KOT? This creates another print job — make sure it was not already printed to avoid duplicates in the kitchen.",
    );
    if (!ok) return;
    setReprintingId(job.id);
    try {
      const response = await fetch(`/api/printer/jobs/${job.id}/reprint`, {
        method: "POST",
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "Could not queue the reprint.");
        return;
      }
      toast.success("Reprint queued.");
      await refreshJobs();
    } catch {
      toast.error("Could not reach the server.");
    } finally {
      setReprintingId(null);
    }
  }

  async function copyToken() {
    if (!newToken) return;
    try {
      await navigator.clipboard.writeText(newToken);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Copy failed. Select the token and copy it manually.");
    }
  }

  const bridgeSeen = Boolean(printer.lastSeenAt);
  const bridgeRecent = useMemo(() => {
    if (!printer.lastSeenAt) return false;
    return Date.now() - new Date(printer.lastSeenAt).getTime() < 60_000;
  }, [printer.lastSeenAt]);

  const isBrowser = printer.connectionType === "browser";
  const isBluetooth = printer.connectionType === "bluetooth";

  const steps = [
    {
      title: "Connect printer",
      done: isBrowser
        ? true
        : isBluetooth
          ? Boolean(form.bluetoothAddress)
          : Boolean(form.host || form.printerName),
    },
    {
      title: isBluetooth ? "Open Android app" : "Install print bridge",
      done: isBrowser ? true : isBluetooth ? bridgeRecent : bridgeSeen,
    },
    { title: "Test print", done: jobs.some((job) => job.kind === "test" && job.status === "printed") },
    { title: "Enable auto printing", done: printer.enabled },
  ];

  const statusLabel =
    printer.status === "connected"
      ? "Connected"
      : printer.status === "ready"
        ? "Ready"
        : printer.status === "disabled"
          ? "Disabled"
          : "Not set up";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl tracking-tight sm:text-3xl">
            Printer &amp; KOT
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Print kitchen order tickets automatically whenever a guest orders or
            adds more items.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
              isBrowser || bridgeRecent
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-amber-200 bg-amber-50 text-amber-800",
            )}
          >
            {isBrowser || bridgeRecent ? (
              <Wifi className="size-3.5" aria-hidden />
            ) : (
              <WifiOff className="size-3.5" aria-hidden />
            )}
            {statusLabel}
          </span>
          <Button variant="outline" size="sm" onClick={refreshJobs} disabled={refreshing}>
            {refreshing ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <RefreshCw className="size-4" aria-hidden />
            )}
            Refresh
          </Button>
        </div>
      </div>

      <section className="rounded-xl border bg-card p-4 sm:p-5">
        <div className="grid gap-2 sm:grid-cols-4">
          {steps.map((step, index) => (
            <div
              key={step.title}
              className={cn(
                "flex items-center gap-2 rounded-lg border px-3 py-2 text-sm",
                step.done
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : "bg-muted/40 text-muted-foreground",
              )}
            >
              <span
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                  step.done
                    ? "bg-emerald-500 text-white"
                    : "bg-muted-foreground/20 text-foreground",
                )}
              >
                {step.done ? <Check className="size-3.5" aria-hidden /> : index + 1}
              </span>
              <span className="font-medium">{step.title}</span>
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between gap-4 rounded-lg border p-3">
          <div>
            <p className="text-sm font-medium">Automatic printing</p>
            <p className="text-xs text-muted-foreground">
              Queue a KOT for every new order and every add-more. Jobs wait safely
              if the printer is offline.
            </p>
          </div>
          <Switch
            checked={printer.enabled}
            onCheckedChange={toggleAuto}
            aria-label="Enable automatic KOT printing"
          />
        </div>
      </section>

      <section className="rounded-xl border bg-card p-4 sm:p-5">
        <h2 className="font-medium">Printer connection</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Choose how the ticket reaches your printer. Most thermal receipt
          printers use <strong>Network</strong> (LAN) or <strong>USB</strong> via
          the Windows print bridge, or <strong>Bluetooth</strong> from the Tabled
          Android app.
        </p>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Connection type</Label>
            <Select
              value={form.connectionType}
              onValueChange={(value) =>
                setForm((current) => ({
                  ...current,
                  connectionType: value as PrinterForm["connectionType"],
                }))
              }
            >
              <SelectTrigger className="h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="browser">Browser (default printer)</SelectItem>
                <SelectItem value="network">Network (LAN / Wi-Fi)</SelectItem>
                <SelectItem value="usb">USB (Windows driver)</SelectItem>
                <SelectItem value="bluetooth">Bluetooth (Android)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Paper width</Label>
            <Select
              value={form.paperWidth}
              onValueChange={(value) =>
                setForm((current) => ({
                  ...current,
                  paperWidth: value as "58" | "80",
                }))
              }
            >
              <SelectTrigger className="h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="58">58mm (small)</SelectItem>
                <SelectItem value="80">80mm (standard)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="printer-name">Printer name</Label>
            <Input
              id="printer-name"
              value={form.printerName}
              onChange={(event) =>
                setForm((current) => ({ ...current, printerName: event.target.value }))
              }
              placeholder="e.g. Kitchen Printer"
              className="h-11"
            />
            <p className="text-xs text-muted-foreground">
              USB: the exact Windows printer name. Network: a friendly label.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="printer-model">Model</Label>
            <Input
              id="printer-model"
              value={form.model}
              onChange={(event) =>
                setForm((current) => ({ ...current, model: event.target.value }))
              }
              placeholder="e.g. Epson TM-T82, Xprinter XP-80C"
              className="h-11"
            />
          </div>

          {form.connectionType === "network" && (
            <>
              <div className="space-y-2">
                <Label htmlFor="printer-host">Printer IP address</Label>
                <Input
                  id="printer-host"
                  value={form.host}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, host: event.target.value }))
                  }
                  placeholder="192.168.1.50"
                  className="h-11"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="printer-port">Port</Label>
                <Input
                  id="printer-port"
                  inputMode="numeric"
                  value={form.port}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, port: event.target.value }))
                  }
                  placeholder="9100"
                  className="h-11"
                />
              </div>
            </>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button onClick={() => saveSettings()} disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" aria-hidden />}
            Save printer
          </Button>
          <Button variant="outline" onClick={testPrint} disabled={testing}>
            {testing ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <Send className="size-4" aria-hidden />
            )}
            Test print
          </Button>
          <span className="text-xs text-muted-foreground">
            Supported: ESC/POS thermal printers (Epson, Xprinter, TVS, Star,
            Bixolon) and any printer installed on Windows.
          </span>
        </div>
      </section>

      {printer.connectionType !== "browser" && printer.connectionType !== "bluetooth" && (
        <section className="rounded-xl border bg-card p-4 sm:p-5">
          <h2 className="font-medium">Print bridge &amp; token</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            The bridge runs on the restaurant&apos;s Windows PC and polls Tabled
            securely. It never opens a port to the internet.
          </p>

          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" onClick={generateToken}>
                {printer.hasToken ? "Rotate bridge token" : "Create bridge token"}
              </Button>
              {printer.tokenHint && (
                <span className="text-xs text-muted-foreground">
                  Current token ends in <code>…{printer.tokenHint}</code>
                </span>
              )}
              {bridgeSeen && (
                <span className="text-xs text-muted-foreground">
                  Bridge last seen {new Date(printer.lastSeenAt!).toLocaleString("en-IN")}
                </span>
              )}
            </div>

            {newToken && (
              <div className="rounded-lg border border-brand/30 bg-brand-muted p-3">
                <p className="text-xs font-medium text-brand">
                  Copy this token into the bridge config. It is shown only once.
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <code className="min-w-0 flex-1 overflow-x-auto rounded bg-background px-2 py-1.5 text-xs">
                    {newToken}
                  </code>
                  <Button size="sm" variant="outline" onClick={copyToken}>
                    {copied ? (
                      <Check className="size-4" aria-hidden />
                    ) : (
                      <ClipboardCopy className="size-4" aria-hidden />
                    )}
                    {copied ? "Copied" : "Copy"}
                  </Button>
                </div>
              </div>
            )}

            <ol className="space-y-2 text-sm text-muted-foreground">
              <li>
                1. On the restaurant&apos;s Windows PC, install Node.js 18 or newer.
              </li>
              <li>
                2. Copy the <code>print-bridge</code> folder and run{" "}
                <code className="rounded bg-muted px-1">npm install</code>.
              </li>
              <li>
                3. Copy <code>config.example.json</code> to{" "}
                <code className="rounded bg-muted px-1">config.json</code> and set the
                token, server URL and printer details.
              </li>
              <li>
                4. Run <code className="rounded bg-muted px-1">npm start</code>. It
                prints queued tickets automatically.
              </li>
            </ol>

            <pre className="overflow-x-auto rounded-lg bg-zinc-900 p-3 text-xs text-zinc-100">
{`{
  "apiBaseUrl": "${origin || "https://your-app-url"}",
  "token": "YOUR_BRIDGE_TOKEN",
  "connectionType": "${form.connectionType}",
  "host": "${form.host || "192.168.1.50"}",
  "port": ${form.port || 9100},
  "printerName": "${form.printerName || "Kitchen Printer"}",
  "paperWidth": "${form.paperWidth}",
  "pollMs": 4000
}`}
            </pre>
          </div>
        </section>
      )}

      {form.connectionType === "bluetooth" ? (
        <section className="rounded-xl border bg-card p-4 sm:p-5">
          <div className="flex items-start gap-2">
            <Bluetooth className="mt-0.5 size-4 text-brand" aria-hidden />
            <div>
              <h2 className="font-medium">Bluetooth print station</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Pair the thermal printer in Android settings first, then scan and
                connect it here. Automatic KOT printing keeps running in the
                background, even when you leave this page.
              </p>
            </div>
          </div>
          <div className="mt-4">
            <BluetoothPrintStation
              enabled={printer.enabled}
              paperWidth={form.paperWidth}
              savedAddress={form.bluetoothAddress || null}
              savedName={form.bluetoothName || null}
              onEnabledChange={toggleAuto}
              onSelect={(address, name) => {
                setForm((current) => ({
                  ...current,
                  connectionType: "bluetooth",
                  bluetoothAddress: address,
                  bluetoothName: name,
                }));
                setPrinter((current) => ({
                  ...current,
                  connectionType: "bluetooth",
                  bluetoothAddress: address,
                  bluetoothName: name,
                  status: "connected",
                  lastSeenAt: new Date().toISOString(),
                }));
              }}
            />
          </div>
        </section>
      ) : (
        <section className="rounded-xl border bg-card p-4 sm:p-5">
          <h2 className="font-medium">Browser print station</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            No bridge? Keep this dashboard open on a computer connected to a printer
            and it will print each KOT automatically.
          </p>
          <div className="mt-4">
            <BrowserPrintStation enabled={printer.enabled} />
          </div>
        </section>
      )}

      <section className="rounded-xl border bg-card p-4 sm:p-5">
        <h2 className="font-medium">Troubleshooting</h2>
        <ul className="mt-2 space-y-1.5 text-sm text-muted-foreground">
          <li>• Printer not printing? Run <strong>Test print</strong> first.</li>
          <li>• Network printer: confirm the IP address and that port 9100 is reachable from the bridge PC.</li>
          <li>• USB printer: install the Windows driver and use the exact printer name.</li>
          <li>• Bridge shows offline: check the token and that <code>npm start</code> is still running.</li>
          <li>• Paper blank or garbled: switch paper width between 58mm and 80mm.</li>
          <li>• Bluetooth: pair the printer in Android settings first, then use Scan Bluetooth Printers in the Tabled app.</li>
          <li>• Bluetooth printing supports ESC/POS over Bluetooth Classic (SPP). BLE-only printers are not supported.</li>
          <li>• Jobs retry automatically up to 5 times; failed jobs stay in history for a manual reprint.</li>
        </ul>
      </section>

      <section className="rounded-xl border bg-card">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div>
            <h2 className="font-medium">Print history</h2>
            <p className="text-xs text-muted-foreground">
              Every KOT with its order, table, time and status.
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={refreshJobs} disabled={refreshing}>
            <RefreshCw className="size-4" aria-hidden />
            Refresh
          </Button>
        </div>

        {jobs.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <Printer className="mx-auto size-6 text-muted-foreground" aria-hidden />
            <p className="mt-2 text-sm font-medium">No print jobs yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              New orders will appear here once automatic printing is on.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Order</th>
                  <th className="px-4 py-2.5 font-medium">Type</th>
                  <th className="hidden px-4 py-2.5 font-medium sm:table-cell">Table</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="hidden px-4 py-2.5 font-medium md:table-cell">Time</th>
                  <th className="px-4 py-2.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((job) => (
                  <tr key={job.id} className="border-b last:border-0">
                    <td className="px-4 py-3">
                      <span className="font-mono text-xs">#{job.orderShort ?? "—"}</span>
                      <span className="ml-2 text-xs text-muted-foreground">
                        {job.itemCount} {job.itemCount === 1 ? "item" : "items"}
                      </span>
                    </td>
                    <td className="px-4 py-3">{KOT_LABEL[job.kotType] ?? job.kotType}</td>
                    <td className="hidden px-4 py-3 text-muted-foreground sm:table-cell">
                      {job.tableLabel ?? "—"}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium capitalize",
                          STATUS_STYLE[job.status] ?? "bg-muted text-muted-foreground",
                        )}
                      >
                        {job.status}
                      </span>
                      {job.lastError && job.status !== "printed" && (
                        <p className="mt-1 max-w-[16rem] truncate text-[10px] text-rose-600">
                          {job.lastError}
                        </p>
                      )}
                    </td>
                    <td className="hidden px-4 py-3 text-xs text-muted-foreground md:table-cell">
                      {new Date(job.createdAt).toLocaleString("en-IN")}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => reprint(job)}
                        disabled={reprintingId === job.id}
                      >
                        {reprintingId === job.id ? (
                          <Loader2 className="size-3.5 animate-spin" aria-hidden />
                        ) : (
                          <RotateCcw className="size-3.5" aria-hidden />
                        )}
                        Reprint
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

type PrinterForm = {
  connectionType: "browser" | "network" | "usb" | "bluetooth";
  paperWidth: "58" | "80";
};
