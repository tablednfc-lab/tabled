import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { asc, eq } from "drizzle-orm";
import QRCode from "qrcode";
import { ArrowLeft } from "lucide-react";
import { db } from "@/lib/db";
import { restaurantTables } from "@/lib/db/schema";
import { requireRestaurant } from "@/lib/session";
import { PrintButton } from "@/components/dashboard/print-button";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Print table QR codes" };

export default async function PrintTablesPage() {
  const { restaurant } = await requireRestaurant();
  const requestHeaders = await headers();
  const host =
    requestHeaders.get("x-forwarded-host") ??
    requestHeaders.get("host") ??
    "localhost:4000";
  const proto =
    requestHeaders.get("x-forwarded-proto") ??
    (process.env.NODE_ENV === "production" ? "https" : "http");
  const baseUrl = `${proto}://${host}`;

  const tables = await db.query.restaurantTables.findMany({
    where: eq(restaurantTables.restaurantId, restaurant.id),
    orderBy: [asc(restaurantTables.createdAt)],
  });

  const withQr = await Promise.all(
    tables.map(async (table) => ({
      id: table.id,
      label: table.label,
      code: table.code,
      qrDataUrl: await QRCode.toDataURL(`${baseUrl}/q/${table.id}`, {
        margin: 1,
        width: 480,
        color: { dark: "#1c1917", light: "#ffffff" },
      }),
    })),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between print:hidden">
        <div>
          <Button asChild variant="ghost" size="sm" className="-ml-2 mb-1 h-7 px-2">
            <Link href="/dashboard/tables">
              <ArrowLeft className="size-3.5" aria-hidden />
              Tables &amp; QR codes
            </Link>
          </Button>
          <h1 className="font-display text-2xl tracking-tight sm:text-3xl">
            Print table QR codes
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            One unique code per table. Print, cut and place one on each table.
          </p>
        </div>
        <PrintButton />
      </div>

      {withQr.length === 0 ? (
        <div className="rounded-2xl border border-dashed bg-card px-6 py-16 text-center print:hidden">
          <p className="font-medium">No tables to print yet</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            Add tables first, then come back to print their QR codes.
          </p>
          <Button asChild variant="outline" className="mt-4">
            <Link href="/dashboard/tables">Add a table</Link>
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 print:grid-cols-3 print:gap-3">
          {withQr.map((table) => (
            <article
              key={table.id}
              className="break-inside-avoid rounded-2xl border bg-white p-4 text-center text-zinc-900 print:rounded-none print:border-zinc-300"
            >
              <p className="font-display text-base leading-tight">
                {restaurant.name}
              </p>
              <p className="mt-0.5 text-[11px] uppercase tracking-widest text-zinc-500">
                {table.label}
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={table.qrDataUrl}
                alt={`QR code for ${table.label}`}
                className="mx-auto mt-3 size-full max-w-[220px]"
              />
              <p className="mt-2 text-xs font-medium">Scan to see the menu</p>
              <p className="text-[11px] text-zinc-500">
                Order from your table · {table.code}
              </p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
