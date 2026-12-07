"use client";

import { useCallback, useState } from "react";
import { Loader2, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

type NativeBridge = {
  printPage?: () => string;
  bluetoothPrint?: (base64: string) => string;
  bluetoothConnect?: (address: string) => string;
  bluetoothStatus?: () => string;
  kotServiceStatus?: () => string;
};

type PrinterInfo = {
  connectionType?: string;
  bluetoothAddress?: string | null;
  enabled?: boolean;
};

function native(): NativeBridge | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as unknown as { TabledNative?: NativeBridge }).TabledNative;
}

function parse<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function BillPrintButton({ orderId }: { orderId: string }) {
  const [printing, setPrinting] = useState(false);

  const printBill = useCallback(async () => {
    // Guard against duplicate bills from repeated taps.
    if (printing) return;
    setPrinting(true);
    try {
      const bridge = native();
      const inApp = Boolean(bridge);

      // In the Android app, prefer the configured Bluetooth thermal printer.
      let printer: PrinterInfo | null = null;
      if (inApp) {
        try {
          const res = await fetch("/api/printer", { cache: "no-store" });
          if (res.ok) {
            printer = ((await res.json()) as { printer?: PrinterInfo }).printer ?? null;
          }
        } catch {
          // Fall through to the system print dialog.
        }
      }

      if (inApp && printer?.connectionType === "bluetooth") {
        const address = printer.bluetoothAddress ?? null;
        // The single BluetoothManager owns the one shared socket. Ask it for
        // the real state and only connect if it is not already alive, so a bill
        // never tears down a working KOT connection.
        const status = parse<{ connected?: boolean; state?: string }>(
          bridge?.bluetoothStatus?.(),
          { connected: false },
        );

        if (!status.connected) {
          if (!address) {
            toast.error("No Bluetooth printer selected. Open Printer & KOT settings.");
            return;
          }
          const connected = parse<{ ok?: boolean; error?: string }>(
            bridge?.bluetoothConnect?.(address),
            { ok: false, error: "Could not connect to the Bluetooth printer." },
          );
          if (!connected.ok) {
            toast.error(
              connected.error ??
                "Could not connect to the Bluetooth printer. Check it is on and paired.",
            );
            return;
          }
        }

        const escposRes = await fetch(
          `/api/printer/bill?orderId=${encodeURIComponent(orderId)}`,
          { cache: "no-store" },
        );
        const escposData = (await escposRes.json()) as {
          escpos?: string;
          error?: string;
        };
        if (!escposRes.ok || !escposData.escpos) {
          toast.error(escposData.error ?? "Could not prepare the bill for printing.");
          return;
        }

        const printed = parse<{ ok?: boolean; error?: string }>(
          bridge?.bluetoothPrint?.(escposData.escpos),
          { ok: false, error: "The Bluetooth printer did not respond." },
        );
        if (!printed.ok) {
          toast.error(printed.error ?? "Bluetooth printing failed. Check the printer.");
          return;
        }
        toast.success("Bill sent to the Bluetooth printer.");
        return;
      }

      // Android app without a Bluetooth printer: use the native print dialog
      // (works with network/Wi-Fi printers, USB via a print service, or PDF).
      if (inApp && bridge?.printPage) {
        const result = parse<{ ok?: boolean; error?: string }>(bridge.printPage(), {
          ok: false,
          error: "The Android print service is unavailable.",
        });
        if (!result.ok) {
          toast.error(result.error ?? "Could not open the Android print dialog.");
          return;
        }
        toast.success("Opening the print dialog…");
        return;
      }

      // Website: the browser's own print dialog renders the bill page.
      window.print();
    } catch {
      toast.error("Could not print the bill. Please try again.");
    } finally {
      setPrinting(false);
    }
  }, [orderId, printing]);

  return (
    <Button
      onClick={() => void printBill()}
      disabled={printing}
      className="bg-brand text-brand-foreground hover:bg-brand/90 print:hidden"
    >
      {printing ? (
        <Loader2 className="size-4 animate-spin" aria-hidden />
      ) : (
        <Printer className="size-4" aria-hidden />
      )}
      {printing ? "Printing…" : "Print bill"}
    </Button>
  );
}
