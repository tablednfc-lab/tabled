import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { QrCode } from "lucide-react";
import { db } from "@/lib/db";
import { restaurantTables, restaurants } from "@/lib/db/schema";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Table QR code" };

export const dynamic = "force-dynamic";

export default async function TableQrPage({
  params,
}: {
  params: Promise<{ tableId: string }>;
}) {
  const { tableId } = await params;

  const row = await db
    .select({
      code: restaurantTables.code,
      slug: restaurants.slug,
    })
    .from(restaurantTables)
    .innerJoin(restaurants, eq(restaurants.id, restaurantTables.restaurantId))
    .where(eq(restaurantTables.id, tableId))
    .limit(1);

  const table = row[0];
  if (table) {
    redirect(`/r/${table.slug}/table/${table.code}`);
  }

  return (
    <main className="flex min-h-svh items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm rounded-2xl border bg-card p-8 text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-brand-muted text-brand">
          <QrCode className="size-6" aria-hidden />
        </span>
        <h1 className="mt-4 font-display text-xl tracking-tight">
          This QR code is no longer active
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          The table it belonged to was removed. Please ask a member of staff for
          a new code.
        </p>
        <Button asChild variant="outline" className="mt-6">
          <Link href="/">Go home</Link>
        </Button>
      </div>
    </main>
  );
}
