"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bluetooth,
  BluetoothOff,
  Check,
  Loader2,
  Play,
  RefreshCw,
  Send,
  Square,
  Unplug,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { escPosBase64 } from "@/lib/escpos";
import type { KotSnapshot } from "@/lib/kot-types";

type PairedPrinter = { name: string; address: string };

type BridgeResult = { ok?: boolean; error?: string };

type NativeBridge = {
  platform?: () => string;
  bluetoothSupported?: () => boolean;
  bluetoothScan?: () => string;
  bluetoothConnect?: (address: string) => string;
  bluetoothDisconnect?: () => string;
  bluetoothPrint?: (base64: string) => string;
  bluetoothStatus?: () => string;
  kotServiceSupported?: () => boolean;
  kotServiceStart?: (address: string, name: string) => string;
  kotServiceStop?: () => string;
  kotServiceSavePrinter?: (address: string, name: string) => string;
  kotServiceStatus?: () => string;
};

declare global {
  interface Window {
    TabledNative?: NativeBridge;
  }
}

type ClaimedJob = {
  id: string;
  kotType: string;
  snapshot: KotSnapshot;
};

function parse<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function bridge(): NativeBridge | undefined {
  if (typeof window === "undefined") return undefined;
  return window.TabledNative;
}

export function BluetoothPrintStation({
  enabled,
  paperWidth,
  savedAddress,
  savedName,
  onEnabledChange,
  onSelect,
}: {
  enabled: boolean;
  paperWidth: "58" | "80";
  savedAddress: string | null;
  savedName: string | null;
  onEnabledChange: (next: boolean) => void;
  onSelect: (address: string, name: string) => void;
}) {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [printers, setPrinters] = useState<PairedPrinter[]>([]);
  const [selected, setSelected] = useState<PairedPrinter | null>(
    savedAddress ? { address: savedAddress, name: savedName ?? savedAddress } : null,
  );
  const [connected, setConnected] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [running, setRunning] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [serviceMode, setServiceMode] = useState(false);

  const runningRef = useRef(false);
  const connectedRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const autoConnectedRef = useRef(false);
  const serviceModeRef = useRef(false);
  const selectedRef = useRef<PairedPrinter | null>(
    savedAddress ? { address: savedAddress, name: savedName ?? savedAddress } : null,
  );

  const addLog = useCallback((line: string) => {
    const stamp = new Date().toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    setLog((current) => [`${stamp} · ${line}`, ...current].slice(0, 20));
  }, []);

  const persist = useCallback(
    async (address: string, name: string, isConnected: boolean) => {
      try {
        await fetch("/api/printer/bluetooth", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ address, name, connected: isConnected }),
        });
      } catch {
        // The printer still works locally; saving is best effort.
      }
    },
    [],
  );

  const pollOnce = useCallback(async () => {
    // In the Android app the background service owns the printer and the job
    // listener, so the page must not claim jobs too.
    if (serviceModeRef.current) return;
    if (!connectedRef.current) return;
    const native = bridge();
    if (!native?.bluetoothPrint) return;

    try {
      const response = await fetch("/api/print/jobs/next", { cache: "no-store" });
      if (response.status === 401) {
        addLog("Session expired. Sign in again to keep printing.");
        runningRef.current = false;
        setRunning(false);
        return;
      }
      const data = (await response.json()) as { job?: ClaimedJob | null };
      const job = data.job;
      if (!job) return;

      setBusy(true);
      addLog(`Printing ${job.kotType} KOT for ${job.snapshot.tableLabel}…`);
      const result = parse<BridgeResult>(native.bluetoothPrint(escPosBase64(job.snapshot)), {
        ok: false,
        error: "No response from the Bluetooth printer.",
      });

      await fetch(`/api/print/jobs/${job.id}/result`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ok: Boolean(result.ok),
          error: result.ok ? null : (result.error ?? "Bluetooth print failed."),
        }),
      });

      if (result.ok) {
        addLog(`Printed #${job.snapshot.orderShort}.`);
      } else {
        addLog(`Print failed: ${result.error ?? "unknown error"}.`);
      }
      setBusy(false);
    } catch {
      addLog("Could not reach the server. Retrying…");
    }
  }, [addLog]);

  const loop = useCallback(async () => {
    if (!runningRef.current) return;
    await pollOnce();
    if (runningRef.current) {
      timerRef.current = window.setTimeout(() => void loop(), 4000);
    }
  }, [pollOnce]);

  const start = useCallback(() => {
    if (serviceModeRef.current) {
      const native = bridge();
      const target = selectedRef.current;
      if (!target) {
        toast.error("Choose a Bluetooth printer first.");
        return;
      }
      try {
        native?.kotServiceStart?.(target.address, target.name);
      } catch {
        // The service restart is best effort; status polling will retry.
      }
      onEnabledChange(true);
      runningRef.current = true;
      setRunning(true);
      addLog("Automatic KOT printing is on. It keeps running in the background.");
      return;
    }
    if (!connectedRef.current) {
      toast.error("Connect a Bluetooth printer first.");
      return;
    }
    runningRef.current = true;
    setRunning(true);
    addLog("Automatic KOT printing started. Waiting for orders…");
    void loop();
  }, [addLog, loop, onEnabledChange]);

  const stop = useCallback(() => {
    runningRef.current = false;
    setRunning(false);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    if (serviceModeRef.current) {
      try {
        bridge()?.kotServiceStop?.();
      } catch {
        // Ignore.
      }
      onEnabledChange(false);
      addLog("Automatic KOT printing stopped.");
      return;
    }
    addLog("Automatic KOT printing stopped.");
  }, [addLog, onEnabledChange]);

  const scan = useCallback(async () => {
    const native = bridge();
    if (!native?.bluetoothScan) {
      toast.error("Bluetooth scanning is only available in the Tabled Android app.");
      return;
    }
    setScanning(true);
    try {
      const raw = native.bluetoothScan();
      const result = parse<{
        ok?: boolean;
        error?: string;
        printers?: PairedPrinter[];
      }>(raw, { ok: false, error: "Could not read paired devices." });
      if (!result.ok) {
        toast.error(result.error ?? "Could not read paired devices.");
        addLog(result.error ?? "Scan failed.");
        return;
      }
      const found = result.printers ?? [];
      setPrinters(found);
      addLog(
        found.length === 0
          ? "No paired devices found. Pair the printer in Android settings first."
          : `Found ${found.length} paired device${found.length === 1 ? "" : "s"}.`,
      );
    } catch {
      toast.error("Bluetooth scanning failed.");
    } finally {
      setScanning(false);
    }
  }, [addLog]);

  const connect = useCallback(
    async (printer: PairedPrinter) => {
      const native = bridge();
      if (!native) return;
      setConnecting(true);
      setSelected(printer);
      selectedRef.current = printer;
      addLog(`Connecting to ${printer.name}…`);
      // Let the spinner paint before the synchronous native call blocks JS.
      await new Promise((resolve) => window.setTimeout(resolve, 60));

      if (serviceModeRef.current) {
        try {
          native.kotServiceStart?.(printer.address, printer.name);
          connectedRef.current = true;
          setConnected(true);
          onSelect(printer.address, printer.name);
          void persist(printer.address, printer.name, true);
          addLog(`Printer selected. The background service will keep it connected.`);
          toast.success(`Printer selected: ${printer.name}.`);
        } catch {
          toast.error("Could not start background printing.");
        } finally {
          setConnecting(false);
        }
        return;
      }

      try {
        const result = parse<BridgeResult>(native.bluetoothConnect?.(printer.address), {
          ok: false,
          error: "No response from the Android Bluetooth bridge.",
        });
        if (!result.ok) {
          toast.error(result.error ?? "Could not connect to the printer.");
          addLog(`Connect failed: ${result.error ?? "unknown error"}.`);
          return;
        }
        connectedRef.current = true;
        setConnected(true);
        onSelect(printer.address, printer.name);
        void persist(printer.address, printer.name, true);
        addLog(`Connected to ${printer.name}.`);
        toast.success(`Connected to ${printer.name}.`);
      } catch {
        toast.error("Could not connect to the printer.");
      } finally {
        setConnecting(false);
      }
    },
    [addLog, onSelect, persist],
  );

  const disconnect = useCallback(() => {
    const native = bridge();
    stop();
    if (serviceModeRef.current) {
      try {
        native?.kotServiceStop?.();
      } catch {
        // Ignore — the service may already be stopped.
      }
    } else {
      try {
        native?.bluetoothDisconnect?.();
      } catch {
        // Ignore — the socket may already be gone.
      }
    }
    connectedRef.current = false;
    setConnected(false);
    if (selected) void persist(selected.address, selected.name, false);
    addLog("Disconnected.");
  }, [addLog, persist, selected, stop]);

  const testPrint = useCallback(async () => {
    if (!connectedRef.current) {
      toast.error("Connect a Bluetooth printer first.");
      return;
    }
    try {
      const response = await fetch("/api/printer/test", { method: "POST" });
      if (!response.ok) {
        const data = (await response.json()) as { error?: string };
        toast.error(data.error ?? "Could not queue a test print.");
        return;
      }
      addLog("Test print queued.");
      await pollOnce();
    } catch {
      toast.error("Could not reach the server.");
    }
  }, [addLog, pollOnce]);

  // Detect the native bridge (it is injected after the page finishes loading).
  useEffect(() => {
    let cancelled = false;
    let attempts = 0;
    const check = () => {
      if (cancelled) return;
      const native = bridge();
      if (native?.bluetoothScan) {
        let isSupported = false;
        try {
          isSupported = Boolean(native.bluetoothSupported?.());
        } catch {
          isSupported = false;
        }
        let svc = false;
        try {
          svc = Boolean(native.kotServiceSupported?.());
        } catch {
          svc = false;
        }
        serviceModeRef.current = svc;
        setServiceMode(svc);
        setSupported(isSupported);
        return;
      }
      if (attempts++ < 30) {
        window.setTimeout(check, 200);
      } else {
        setSupported(false);
      }
    };
    check();
    return () => {
      cancelled = true;
    };
  }, []);

  // Reconnect to the saved printer automatically when the app opens. In
  // service mode the native service owns the connection, so just mark it.
  useEffect(() => {
    if (!supported || autoConnectedRef.current || !savedAddress) return;
    autoConnectedRef.current = true;
    if (serviceMode) return;
    const printer = { address: savedAddress, name: savedName ?? savedAddress };
    void connect(printer);
  }, [supported, serviceMode, savedAddress, savedName, connect]);

  // Native service mode: mirror the background service state into the UI and
  // make sure it is running whenever automatic printing is enabled.
  useEffect(() => {
    if (!serviceMode) return;
    let cancelled = false;
    let handle: number | null = null;

    const tick = () => {
      if (cancelled) return;
      try {
        const status = parse<{
          ok?: boolean;
          enabled?: boolean;
          connected?: boolean;
          name?: string | null;
          address?: string | null;
        }>(bridge()?.kotServiceStatus?.(), { ok: false, enabled: false, connected: false });
        setConnected(Boolean(status.connected));
        connectedRef.current = Boolean(status.connected);
        setRunning(Boolean(status.enabled));
        runningRef.current = Boolean(status.enabled);
        if (status.address) {
          const printer = {
            address: status.address,
            name: status.name ?? status.address,
          };
          selectedRef.current = printer;
          setSelected((current) =>
            current?.address === printer.address ? current : printer,
          );
        }
      } catch {
        // Bridge not ready yet.
      }
      if (!cancelled) handle = window.setTimeout(tick, 3000);
    };

    tick();
    return () => {
      cancelled = true;
      if (handle) window.clearTimeout(handle);
    };
  }, [serviceMode]);

  // The server-persisted "auto KOT" switch is the source of truth for the
  // background service: on starts it, off stops it.
  useEffect(() => {
    if (!serviceMode) return;
    try {
      if (enabled && savedAddress) {
        bridge()?.kotServiceStart?.(savedAddress, savedName ?? savedAddress);
      } else if (!enabled) {
        bridge()?.kotServiceStop?.();
      }
    } catch {
      // Best effort; the status loop will reconcile.
    }
  }, [serviceMode, enabled, savedAddress, savedName]);

  // Fallback mode (browser or older APK): keep the in-page loop synced.
  useEffect(() => {
    if (serviceMode) return;
    if (enabled && connected && !runningRef.current) start();
    if (!enabled && runningRef.current) stop();
  }, [serviceMode, enabled, connected, start, stop]);

  // Navigation away must NOT disconnect the printer or stop the listener. In
  // the Android app the foreground service owns both. Only clear this page's
  // local timer (the fallback polling loop for older builds).
  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  if (supported === false) {
    return (
      <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-3 text-sm text-amber-900">
        <p className="font-medium">Bluetooth printing needs the Tabled Android app</p>
        <p className="mt-1 text-xs">
          Open this dashboard inside the Tabled Android app on the phone that is
          paired with the printer. Browser, Network and USB printing keep working
          as before. Only Bluetooth Classic ESC/POS printers are supported.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={scan} disabled={scanning || supported === null}>
          {scanning ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <RefreshCw className="size-4" aria-hidden />
          )}
          Scan Bluetooth Printers
        </Button>

        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
            connected
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-amber-200 bg-amber-50 text-amber-800",
          )}
        >
          {connected ? (
            <Bluetooth className="size-3.5" aria-hidden />
          ) : (
            <BluetoothOff className="size-3.5" aria-hidden />
          )}
          {connected ? `Connected${selected ? `: ${selected.name}` : ""}` : "Not connected"}
        </span>

        {connected && (
          <Button variant="ghost" size="sm" onClick={disconnect}>
            <Unplug className="size-4" aria-hidden />
            Disconnect
          </Button>
        )}
      </div>

      {printers.length > 0 && (
        <div className="divide-y rounded-lg border">
          {printers.map((printer) => {
            const isSelected = selected?.address === printer.address;
            return (
              <div
                key={printer.address}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{printer.name}</p>
                  <p className="font-mono text-xs text-muted-foreground">
                    {printer.address}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant={isSelected && connected ? "outline" : "default"}
                  className={cn(
                    isSelected && connected
                      ? ""
                      : "bg-brand text-brand-foreground hover:bg-brand/90",
                  )}
                  onClick={() => connect(printer)}
                  disabled={connecting || (isSelected && connected)}
                >
                  {connecting && isSelected ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : isSelected && connected ? (
                    <Check className="size-4" aria-hidden />
                  ) : (
                    <Bluetooth className="size-4" aria-hidden />
                  )}
                  {isSelected && connected ? "Selected" : "Connect"}
                </Button>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={testPrint} disabled={!connected || busy}>
          {busy ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <Send className="size-4" aria-hidden />
          )}
          Test print
        </Button>
        {running ? (
          <Button variant="outline" onClick={stop}>
            <Square className="size-4" aria-hidden />
            Stop automatic printing
          </Button>
        ) : (
          <Button
            onClick={start}
            disabled={!connected}
            className="bg-brand text-brand-foreground hover:bg-brand/90"
          >
            <Play className="size-4" aria-hidden />
            Start automatic printing
          </Button>
        )}
        <label className="flex items-center gap-2 text-sm">
          <Switch
            checked={enabled}
            onCheckedChange={onEnabledChange}
            aria-label="Enable automatic KOT printing"
          />
          Auto KOT printing
        </label>
        <span className="text-xs text-muted-foreground">
          {paperWidth}mm · ESC/POS over Bluetooth Classic
        </span>
      </div>

      {enabled && !connected && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Automatic printing is on but no printer is connected. Connect the paired
          printer to start printing new and additional orders.
        </p>
      )}

      <div className="max-h-40 overflow-y-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs">
        {log.length === 0 ? (
          <p className="text-muted-foreground">
            No activity yet. Scan, then connect your paired thermal printer.
          </p>
        ) : (
          log.map((line, index) => (
            <p key={index} className="py-0.5">
              {line}
            </p>
          ))
        )}
      </div>
    </div>
  );
}
