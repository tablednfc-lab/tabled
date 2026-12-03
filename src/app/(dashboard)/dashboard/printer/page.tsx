import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { printJobs } from "@/lib/db/schema";
import { requireRestaurant } from "@/lib/session";
import { ensurePrinterSettings, type KotSnapshot } from "@/lib/printing";
import {
  PrinterSetup,
  type PrintJobRow,
  type PrinterInfo,
} from "@/components/dashboard/printer-setup";

export const metadata: Metadata = { title: "Printer & KOT" };

export default async function PrinterPage() {
  const { restaurant } = await requireRestaurant();

  const settings = await ensurePrinterSettings(restaurant.id);

  const printer: PrinterInfo = {
    id: settings.id,
    enabled: settings.enabled,
    paperWidth: settings.paperWidth === "58" ? "58" : "80",
    connectionType:
      settings.connectionType === "network" ||
      settings.connectionType === "usb" ||
      settings.connectionType === "bluetooth"
        ? settings.connectionType
        : "browser",
    printerName: settings.printerName,
    model: settings.model,
    host: settings.host,
    port: settings.port,
    bluetoothAddress: settings.bluetoothAddress,
    bluetoothName: settings.bluetoothName,
    status: settings.status,
    tokenHint: settings.tokenHint,
    hasToken: Boolean(settings.tokenHash),
    lastSeenAt: settings.lastSeenAt ? settings.lastSeenAt.toISOString() : null,
    lastError: settings.lastError,
  };

  const rows = await db
    .select()
    .from(printJobs)
    .where(eq(printJobs.restaurantId, restaurant.id))
    .orderBy(desc(printJobs.createdAt))
    .limit(50);

  const jobs: PrintJobRow[] = rows.map((job) => {
    const snapshot = job.snapshot as KotSnapshot;
    return {
      id: job.id,
      orderId: job.orderId,
      kotType: job.kotType,
      kind: job.kind,
      status: job.status,
      attempts: job.attempts,
      lastError: job.lastError,
      createdAt: job.createdAt.toISOString(),
      printedAt: job.printedAt ? job.printedAt.toISOString() : null,
      orderShort: snapshot?.orderShort ?? null,
      tableLabel: snapshot?.tableLabel ?? null,
      orderType: snapshot?.orderType ?? null,
      itemCount:
        snapshot?.items?.reduce((sum, item) => sum + item.quantity, 0) ?? 0,
    };
  });

  return <PrinterSetup initialPrinter={printer} initialJobs={jobs} />;
}
