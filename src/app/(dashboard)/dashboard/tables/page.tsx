import type { Metadata } from "next";
import { headers } from "next/headers";
import { asc, eq } from "drizzle-orm";
import QRCode from "qrcode";
import { db } from "@/lib/db";
import { restaurantTables } from "@/lib/db/schema";
import { requireRestaurant } from "@/lib/session";
import { TablesManager, type TableWithQr } from "@/components/dashboard/tables-manager";

export const metadata: Metadata = { title: "Tables & QR codes" };

export default async function TablesPage() {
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

  const withQr: TableWithQr[] = await Promise.all(
    tables.map(async (table) => {
      const link = `${baseUrl}/r/${restaurant.slug}/table/${table.code}`;
      const qrDataUrl = await QRCode.toDataURL(link, {
        margin: 1,
        width: 320,
        color: { dark: "#1c1917", light: "#ffffff" },
      });
      return {
        id: table.id,
        label: table.label,
        code: table.code,
        link,
        qrDataUrl,
      };
    }),
  );

  return <TablesManager tables={withQr} />;
}
