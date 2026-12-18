import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db } from "@/lib/db";
import { hotelFolioCharges, hotelStays } from "@/lib/db/schema";
import { requireRestaurant } from "@/lib/session";
import { businessHasHotel } from "@/lib/hotel";
import { summarizeFolio } from "@/lib/hotel-folio";
import { formatMoney } from "@/lib/money";
import { PrintButton } from "@/components/dashboard/print-button";

export const metadata: Metadata = { title: "Stay invoice" };

const KIND_LABEL: Record<string, string> = {
  food: "Food",
  service: "Service",
  room: "Room rent",
  adjustment: "Waiver / credit",
};

function formatWhen(value: Date | string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default async function HotelInvoicePage({
  params,
}: {
  params: Promise<{ stayId: string }>;
}) {
  const { restaurant } = await requireRestaurant({ allowInactive: true });
  if (!businessHasHotel(restaurant.businessType)) notFound();

  const { stayId } = await params;
  const stay = await db.query.hotelStays.findFirst({
    where: and(
      eq(hotelStays.id, stayId),
      eq(hotelStays.restaurantId, restaurant.id),
    ),
  });
  if (!stay) notFound();

  const charges = await db.query.hotelFolioCharges.findMany({
    where: eq(hotelFolioCharges.stayId, stay.id),
    orderBy: [asc(hotelFolioCharges.createdAt)],
  });
  const summary = summarizeFolio(charges);

  const payments = new Map<string, number>();
  for (const charge of charges) {
    if (charge.isPaid && charge.kind !== "adjustment") {
      const method = charge.paymentMethod ?? "cash";
      payments.set(method, (payments.get(method) ?? 0) + charge.amount);
    }
  }

  return (
    <main className="min-h-svh bg-muted/30 px-4 py-6 print:bg-white print:p-0">
      <div className="mx-auto w-full max-w-2xl">
        <div className="mb-4 flex items-center justify-between gap-3 print:hidden">
          <Link
            href="/dashboard/hotel/folio"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden /> Room bills
          </Link>
          <PrintButton label="Print invoice" />
        </div>

        <article className="rounded-2xl border bg-white p-6 shadow-sm print:rounded-none print:border-0 print:p-0 print:shadow-none">
          <header className="flex flex-col gap-3 border-b pb-5 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h1 className="font-display text-2xl tracking-tight">
                {restaurant.name}
              </h1>
              {restaurant.address && (
                <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                  {restaurant.address}
                </p>
              )}
              {restaurant.phone && (
                <p className="text-xs text-muted-foreground">
                  {restaurant.phone}
                </p>
              )}
            </div>
            <div className="sm:text-right">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Stay invoice
              </p>
              <p className="mt-1 font-medium">
                #{stay.id.slice(0, 8).toUpperCase()}
              </p>
              <p className="text-xs text-muted-foreground">
                Room {stay.roomLabel}
              </p>
              <p className="text-xs text-muted-foreground">
                {stay.status === "closed" ? "Checked out" : "In house"}
              </p>
            </div>
          </header>

          <section className="grid gap-4 border-b py-5 sm:grid-cols-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Guest
              </p>
              <p className="mt-1 font-medium">{stay.guestName ?? "Guest"}</p>
              <p className="text-sm">{stay.guestPhone ?? "—"}</p>
              {stay.guestEmail && (
                <p className="text-sm text-muted-foreground">{stay.guestEmail}</p>
              )}
              {stay.guestAddress && (
                <p className="mt-1 max-w-xs text-sm text-muted-foreground">
                  {stay.guestAddress}
                </p>
              )}
              {stay.idProofType && (
                <p className="mt-1 text-xs text-muted-foreground">
                  ID: {stay.idProofType} · {stay.idProofNumber}
                </p>
              )}
            </div>
            <div className="sm:text-right">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Stay
              </p>
              <p className="mt-1 text-sm">
                Check-in: {formatWhen(stay.checkInAt)}
              </p>
              <p className="text-sm">
                Expected: {formatWhen(stay.expectedCheckOutAt)}
              </p>
              <p className="text-sm">Checked out: {formatWhen(stay.closedAt)}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {stay.nights} night{stay.nights === 1 ? "" : "s"} ·{" "}
                {stay.adults} adult{stay.adults === 1 ? "" : "s"}
                {stay.children > 0 ? `, ${stay.children} child` : ""} ·{" "}
                {formatMoney(stay.ratePerNight, restaurant.currency)}/night
              </p>
            </div>
          </section>

          <section className="py-5">
            <table className="w-full text-sm">
              <thead className="border-b text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="pb-2 text-left font-medium">Charge</th>
                  <th className="pb-2 text-right font-medium">Qty</th>
                  <th className="pb-2 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {charges.length === 0 ? (
                  <tr>
                    <td
                      colSpan={3}
                      className="py-8 text-center text-xs text-muted-foreground"
                    >
                      No charges recorded.
                    </td>
                  </tr>
                ) : (
                  charges.map((charge) => (
                    <tr key={charge.id}>
                      <td className="py-2">
                        <p className="font-medium">{charge.description}</p>
                        <p className="text-xs text-muted-foreground">
                          {KIND_LABEL[charge.kind] ?? charge.kind} ·{" "}
                          {formatWhen(charge.createdAt)}
                          {charge.isPaid && charge.paymentMethod
                            ? ` · paid by ${charge.paymentMethod.toUpperCase()}`
                            : ""}
                        </p>
                      </td>
                      <td className="py-2 text-right tabular-nums">
                        {charge.quantity}
                      </td>
                      <td className="py-2 text-right tabular-nums">
                        {formatMoney(charge.amount, restaurant.currency)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>

          <section className="ml-auto w-full max-w-xs space-y-1.5 border-t pt-4 text-sm">
            <Row
              label="Room rent"
              value={formatMoney(summary.roomTotal, restaurant.currency)}
            />
            <Row
              label="Food"
              value={formatMoney(summary.foodTotal, restaurant.currency)}
            />
            <Row
              label="Services"
              value={formatMoney(summary.serviceTotal, restaurant.currency)}
            />
            {summary.adjustmentTotal !== 0 && (
              <Row
                label="Waiver / credit"
                value={formatMoney(summary.adjustmentTotal, restaurant.currency)}
              />
            )}
            <div className="flex items-center justify-between border-t pt-2 font-semibold">
              <span>Total</span>
              <span className="tabular-nums">
                {formatMoney(summary.total, restaurant.currency)}
              </span>
            </div>
            <Row
              label="Paid"
              value={formatMoney(summary.paid, restaurant.currency)}
            />
            <div className="flex items-center justify-between font-semibold">
              <span>Balance</span>
              <span className="tabular-nums">
                {formatMoney(summary.balance, restaurant.currency)}
              </span>
            </div>
          </section>

          {payments.size > 0 && (
            <p className="mt-4 border-t pt-3 text-xs text-muted-foreground">
              Payments recorded:{" "}
              {Array.from(payments.entries())
                .map(
                  ([method, amount]) =>
                    `${method.toUpperCase()} ${formatMoney(
                      amount,
                      restaurant.currency,
                    )}`,
                )
                .join(" · ")}
            </p>
          )}

          {stay.notes && (
            <p className="mt-3 text-xs text-muted-foreground">
              Notes: {stay.notes}
            </p>
          )}

          <footer className="mt-6 border-t pt-4 text-center text-xs text-muted-foreground">
            Thank you for staying with {restaurant.name}. This is a
            computer-generated invoice.
          </footer>
        </article>
      </div>
    </main>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}
