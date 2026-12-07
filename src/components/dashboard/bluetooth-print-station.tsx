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
  bridgeVersion?: () => number;
  bluetoothSupported?: () => boolean;
  bluetoothPermission?: () => string;
  bluetoothState?: () => string;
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

type NativeStatus = {
  ok?: boolean;
  state?: string;
  connected?: boolean;
  enabled?: boolean;
  name?: string | null;
  address?: string | null;
  error?: string | null;
};

const STATE_LABEL: Record<string, string> = {
  not_paired: "Not paired",
  paired: "Paired",
  scanning: "Scanning",
  connecting: "Connecting",
  connected: "Connected",
  disconnected: "Disconnected",
  reconnecting: "Reconnecting",
  printing: "Printing",
  print_failed: "Print failed",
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
  const unavailable = supported === false;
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
  const [nativeState, setNativeState] = useState<string>("disconnected");
  const [bridgeReady, setBridgeReady] = useState(false);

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
      toast.error(
        unavailable
          ? "Bluetooth scanning is only available in the Tabled Android app."
          : "The Android bridge is still starting. Try again in a moment.",
      );
      return;
    }
    setScanning(true);
    setNativeState("scanning");
    try {
      const raw = native.bluetoothScan();
      const result = parse<{
        ok?: boolean;
        error?: string;
        code?: string;
        printers?: PairedPrinter[];
      }>(raw, { ok: false, error: "Could not read paired devices." });
      if (!result.ok) {
        const message =
          result.code === "permission_denied"
            ? "Allow Nearby devices for Tabled in Android settings, then scan again."
            : result.code === "bluetooth_off"
              ? "Turn Bluetooth on, then scan again."
              : (result.error ?? "Could not read paired devices.");
        toast.error(message);
        addLog(message);
        setNativeState("paired");
        return;
      }
      const found = result.printers ?? [];
      setPrinters(found);
      setNativeState(found.length > 0 ? "paired" : "not_paired");
      addLog(
        found.length === 0
          ? "No paired devices found. Pair the printer in Android settings first."
          : `Found ${found.length} paired device${found.length === 1 ? "" : "s"}.`,
      );
    } catch {
      toast.error("Bluetooth scanning failed.");
      addLog("Scan failed: the Android bridge did not respond.");
      setNativeState("paired");
    } finally {
      setScanning(false);
    }
  }, [addLog, unavailable]);

  const connect = useCallback(
    async (printer: PairedPrinter) => {
      const native = bridge();
      if (!native) return;
      setConnecting(true);
      setNativeState("connecting");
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
          setNativeState("connected");
          onSelect(printer.address, printer.name);
          void persist(printer.address, printer.name, true);
          addLog(`Printer selected. The background service will keep it connected.`);
          toast.success(`Printer selected: ${printer.name}.`);
        } catch {
          toast.error("Could not start background printing.");
          setNativeState("disconnected");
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
          setNativeState("disconnected");
          return;
        }
        connectedRef.current = true;
        setConnected(true);
        setNativeState("connected");
        onSelect(printer.address, printer.name);
        void persist(printer.address, printer.name, true);
        addLog(`Connected to ${printer.name}.`);
        toast.success(`Connected to ${printer.name}.`);
      } catch {
        toast.error("Could not connect to the printer.");
        setNativeState("disconnected");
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
    setNativeState("disconnected");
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

  // Detect the native bridge. The bridge is injected by the Android app before
  // the page loads, so it should be present immediately; we still retry on
  // focus/visibility so a slow WebView or a cold start never leaves the page
  // stuck showing "needs the Android app".
  useEffect(() => {
    let cancelled = false;
    let attempts = 0;
    let timer: number | null = null;

    const detect = () => {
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
        setBridgeReady(true);
        addLog(
          `Android bridge v${native.bridgeVersion?.() ?? 1} ready (permission: ${
            native.bluetoothPermission?.() ?? "unknown"
          }).`,
        );
        return;
      }
      // Keep trying while the page is alive, with a short interval. Never
      // permanently declare "not available" while the app may still inject it.
      if (attempts++ < 100) {
        timer = window.setTimeout(detect, 250);
      } else {
        setSupported(false);
      }
    };

    const onVisible = () => {
      if (document.visibilityState === "visible" && !bridge()?.bluetoothScan) {
        attempts = 0;
        detect();
      }
    };

    detect();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [addLog]);

  // Mirror the native manager's real connection state into the UI. The state
  // comes from the actual socket, so "Connected" is never shown just because a
  // printer was previously selected.
  useEffect(() => {
    if (!bridgeReady) return;
    let cancelled = false;
    let handle: number | null = null;

    const tick = () => {
      if (cancelled) return;
      try {
        const status = parse<NativeStatus>(bridge()?.bluetoothStatus?.(), {});
        if (status.state) setNativeState(status.state);
        if (!serviceModeRef.current) {
          const isConnected = Boolean(status.connected);
          setConnected(isConnected);
          connectedRef.current = isConnected;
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
        }
      } catch {
        // Bridge went away mid-call; the next tick retries.
      }
      if (!cancelled) handle = window.setTimeout(tick, 2000);
    };

    tick();
    return () => {
      cancelled = true;
      if (handle) window.clearTimeout(handle);
    };
  }, [bridgeReady]);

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
          state?: string;
          name?: string | null;
          address?: string | null;
        }>(bridge()?.kotServiceStatus?.(), { ok: false, enabled: false, connected: false });
        setConnected(Boolean(status.connected));
        connectedRef.current = Boolean(status.connected);
        if (status.state) setNativeState(status.state);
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

  return (
    <div className="space-y-3">
      {unavailable && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-3 text-sm text-amber-900">
          <p className="font-medium">Bluetooth printing needs the Tabled Android app</p>
          <p className="mt-1 text-xs">
            Open this dashboard inside the Tabled Android app on the phone that is
            paired with the printer. Browser, Network and USB printing keep working
            as before. Only Bluetooth Classic ESC/POS printers are supported.
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          onClick={scan}
          disabled={scanning || !bridgeReady}
          title={unavailable ? "Open the Tabled Android app to scan" : undefined}
        >
          {scanning || !bridgeReady ? (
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
              : nativeState === "reconnecting" || nativeState === "connecting"
                ? "border-blue-200 bg-blue-50 text-blue-800"
                : nativeState === "print_failed"
                  ? "border-rose-200 bg-rose-50 text-rose-800"
                  : "border-amber-200 bg-amber-50 text-amber-800",
          )}
        >
          {connected ? (
            <Bluetooth className="size-3.5" aria-hidden />
          ) : (
            <BluetoothOff className="size-3.5" aria-hidden />
          )}
          {connected
            ? `Connected${selected ? `: ${selected.name}` : ""}`
            : (STATE_LABEL[nativeState] ?? "Not connected")}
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
