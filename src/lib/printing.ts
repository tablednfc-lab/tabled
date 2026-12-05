import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "./db";
import { printerSettings, printJobs } from "./db/schema";
import { orderTypeLabel } from "./order-type";
import type { KotItem, KotSnapshot, PaperWidth, PrintSnapshot } from "./kot-types";

export type { KotItem, KotSnapshot, PaperWidth, PrintSnapshot } from "./kot-types";

const MAX_ATTEMPTS = 5;
const LEASE_SECONDS = 120;

export function hashPrinterToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function generatePrinterToken() {
  const token = `tbl_${randomBytes(24).toString("hex")}`;
  return { token, hash: hashPrinterToken(token), hint: token.slice(-4) };
}

export function kotDedupeKey(
  orderId: string,
  kotType: "new" | "additional",
  nonce: string,
) {
  return `kot:${orderId}:${kotType}:${nonce}`;
}

export async function getPrinterSettings(restaurantId: string) {
  return db.query.printerSettings.findFirst({
    where: eq(printerSettings.restaurantId, restaurantId),
  });
}

export async function ensurePrinterSettings(restaurantId: string) {
  const existing = await getPrinterSettings(restaurantId);
  if (existing) return existing;
  const [created] = await db
    .insert(printerSettings)
    .values({ restaurantId })
    .onConflictDoNothing()
    .returning();
  return created ?? (await getPrinterSettings(restaurantId))!;
}

type Executor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function enqueuePrintJob(
  exec: Executor,
  job: {
    restaurantId: string;
    orderId: string | null;
    kotType: "new" | "additional" | "reprint" | "test" | "bill";
    kind: "kot" | "test" | "bill";
    dedupeKey: string;
    snapshot: PrintSnapshot;
  },
) {
  await exec
    .insert(printJobs)
    .values({
      restaurantId: job.restaurantId,
      orderId: job.orderId,
      kotType: job.kotType,
      kind: job.kind,
      dedupeKey: job.dedupeKey,
      snapshot: job.snapshot,
    })
    .onConflictDoNothing();
}

export type ClaimedJob = {
  id: string;
  restaurantId: string;
  orderId: string | null;
  kotType: string;
  kind: string;
  snapshot: PrintSnapshot;
  attempts: number;
};

export async function claimNextPrintJob(
  restaurantId: string,
): Promise<ClaimedJob | null> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`
      update print_jobs
      set status = 'pending', claimed_at = null
      where restaurant_id = ${restaurantId}
        and status = 'printing'
        and claimed_at < now() - interval '${sql.raw(String(LEASE_SECONDS))} seconds'
    `);

    const picked = await tx.execute(sql`
      select id from print_jobs
      where restaurant_id = ${restaurantId} and status = 'pending'
      order by created_at asc
      limit 1
      for update skip locked
    `);
    const row = (picked.rows as { id: string }[])[0];
    if (!row) return null;

    const updated = await tx.execute(sql`
      update print_jobs
      set status = 'printing', attempts = attempts + 1, claimed_at = now()
      where id = ${row.id}
      returning id, restaurant_id, order_id, kot_type, kind, snapshot, attempts
    `);
    const job = (updated.rows as Record<string, unknown>[])[0];
    if (!job) return null;
    return {
      id: String(job.id),
      restaurantId: String(job.restaurant_id),
      orderId: job.order_id ? String(job.order_id) : null,
      kotType: String(job.kot_type),
      kind: String(job.kind),
      snapshot: job.snapshot as KotSnapshot,
      attempts: Number(job.attempts),
    };
  });
}

export async function completePrintJob(
  jobId: string,
  ok: boolean,
  error?: string | null,
) {
  if (ok) {
    await db.execute(sql`
      update print_jobs
      set status = 'printed', printed_at = now(), claimed_at = null, last_error = null
      where id = ${jobId}
    `);
    return;
  }
  await db.execute(sql`
    update print_jobs
    set status = case when attempts >= ${MAX_ATTEMPTS} then 'failed' else 'pending' end,
        last_error = ${error ?? "Print failed"},
        claimed_at = null
    where id = ${jobId}
  `);
}

export async function markPrinterSeen(restaurantId: string) {
  await db
    .update(printerSettings)
    .set({ lastSeenAt: new Date(), status: "connected", lastError: null })
    .where(eq(printerSettings.restaurantId, restaurantId));
}

export async function findPrinterByToken(token: string) {
  const hash = hashPrinterToken(token);
  return db.query.printerSettings.findFirst({
    where: eq(printerSettings.tokenHash, hash),
  });
}

export function buildKotSnapshot(input: {
  restaurant: {
    name: string;
    address: string | null;
    phone: string | null;
  };
  order: {
    id: string;
    tableLabel: string;
    orderType: string;
    customerName: string | null;
    customerPhone: string | null;
    deliveryAddress: string | null;
    note: string | null;
    createdAt: Date;
  };
  items: KotItem[];
  kotType: "new" | "additional" | "reprint" | "test";
  paperWidth: PaperWidth;
}): KotSnapshot {
  return {
    kind: input.kotType === "test" ? "test" : "kot",
    kotType: input.kotType,
    restaurantName: input.restaurant.name,
    restaurantAddress: input.restaurant.address,
    restaurantPhone: input.restaurant.phone,
    orderId: input.order.id,
    orderShort: input.order.id.slice(0, 6).toUpperCase(),
    tableLabel: input.order.tableLabel,
    orderType: orderTypeLabel(input.order.orderType),
    customerName: input.order.customerName,
    customerPhone: input.order.customerPhone,
    deliveryAddress: input.order.deliveryAddress,
    note: input.order.note,
    createdAt: input.order.createdAt.toISOString(),
    items: input.items,
    paperWidth: input.paperWidth,
  };
}

export function buildTestSnapshot(restaurant: {
  name: string;
  address: string | null;
  phone: string | null;
}, paperWidth: PaperWidth): KotSnapshot {
  return {
    kind: "test",
    kotType: "test",
    restaurantName: restaurant.name,
    restaurantAddress: restaurant.address,
    restaurantPhone: restaurant.phone,
    orderId: "test",
    orderShort: "TEST",
    tableLabel: "—",
    orderType: "Test",
    customerName: null,
    customerPhone: null,
    deliveryAddress: null,
    note: "If you can read this, your printer is set up correctly.",
    createdAt: new Date().toISOString(),
    items: [{ name: "Test print", quantity: 1, note: "KOT printer check" }],
    paperWidth,
  };
}

export function buildBillSnapshot(input: {
  restaurant: {
    name: string;
    address: string | null;
    phone: string | null;
    taxPercent: number;
    currency: string;
  };
  order: {
    id: string;
    tableLabel: string;
    orderType: string;
    customerName: string | null;
    note: string | null;
    createdAt: Date;
    paidAt: Date | null;
    paymentMethod: string | null;
    subtotal: number;
    tax: number;
    total: number;
  };
  items: { name: string; quantity: number; price: number }[];
  paymentLabel: string | null;
  paperWidth: PaperWidth;
}): PrintSnapshot {
  const items = input.items.map((item) => ({
    name: item.name,
    quantity: item.quantity,
    unitPrice: item.price,
    amount: item.price * item.quantity,
  }));
  return {
    kind: "bill",
    kotType: "bill",
    restaurantName: input.restaurant.name,
    restaurantAddress: input.restaurant.address,
    restaurantPhone: input.restaurant.phone,
    orderId: input.order.id,
    orderShort: input.order.id.slice(0, 6).toUpperCase(),
    tableLabel: input.order.tableLabel,
    orderType: orderTypeLabel(input.order.orderType),
    customerName: input.order.customerName,
    note: input.order.note,
    createdAt: input.order.createdAt.toISOString(),
    paidAt: input.order.paidAt ? input.order.paidAt.toISOString() : null,
    paymentLabel: input.paymentLabel,
    items,
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    subtotal: input.order.subtotal,
    taxPercent: input.restaurant.taxPercent,
    tax: input.order.tax,
    total: input.order.total,
    currency: input.restaurant.currency,
    paperWidth: input.paperWidth,
  };
}
