import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { Check, CreditCard, IndianRupee } from "lucide-react";
import { db } from "@/lib/db";
import { subscriptions } from "@/lib/db/schema";
import { requireRestaurant } from "@/lib/session";
import { formatMoney } from "@/lib/money";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Billing" };

const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

const STATUS_COPY: Record<
  string,
  { label: string; className: string; blurb: string }
> = {
  active: {
    label: "Active",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800",
    blurb: "Your subscription is paid and your restaurant is live.",
  },
  trialing: {
    label: "Trial",
    className: "border-amber-200 bg-amber-50 text-amber-900",
    blurb: "You are on a free trial. Your first ₹499 payment is due when it ends.",
  },
  past_due: {
    label: "Payment due",
    className: "border-orange-200 bg-orange-50 text-orange-900",
    blurb: "We have not received this month's payment yet.",
  },
  cancelled: {
    label: "Cancelled",
    className: "border-zinc-300 bg-zinc-100 text-zinc-700",
    blurb: "Your subscription is cancelled. Reactivate to keep taking orders.",
  },
};

const INCLUDED = [
  "One restaurant with unlimited dishes and tables",
  "Unique QR code for every table",
  "Live order board with table-wise grouping",
  "Order history and daily sales overview",
  "Menu themes and instant menu updates",
];

export default async function BillingPage() {
  const { restaurant } = await requireRestaurant();
  const subscription = await db.query.subscriptions.findFirst({
    where: eq(subscriptions.restaurantId, restaurant.id),
  });

  const status = subscription?.status ?? "trialing";
  const meta = STATUS_COPY[status] ?? STATUS_COPY.trialing;
  const price = subscription?.price ?? 49900;
  const currency = subscription?.currency ?? restaurant.currency;
  const renews = subscription?.currentPeriodEnd ?? subscription?.trialEndsAt ?? null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl tracking-tight sm:text-3xl">Billing</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          One plan, one price. No add-ons and no per-table charges.
        </p>
      </div>

      <section className="rounded-2xl border bg-card p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-sm font-medium">Tabled</p>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="font-display text-4xl tracking-tight">
                {formatMoney(price, currency)}
              </span>
              <span className="text-sm text-muted-foreground">/ month</span>
            </div>
            <p className="mt-2 max-w-md text-sm text-muted-foreground">
              {meta.blurb}
            </p>
          </div>
          <span
            className={`inline-flex w-fit items-center rounded-full border px-2.5 py-1 text-xs font-medium ${meta.className}`}
          >
            {meta.label}
          </span>
        </div>

        <dl className="mt-5 grid gap-3 border-t pt-5 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">
              {status === "trialing" ? "Trial ends" : "Renews on"}
            </dt>
            <dd className="mt-0.5 font-medium">
              {renews ? dateFormatter.format(renews) : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Billing reference</dt>
            <dd className="mt-0.5 font-mono text-sm">/r/{restaurant.slug}</dd>
          </div>
        </dl>

        <ul className="mt-5 grid gap-2 border-t pt-5 text-sm sm:grid-cols-2">
          {INCLUDED.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <Check className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
              {item}
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border bg-muted/30 p-5">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-muted text-brand">
            <IndianRupee className="size-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className="font-medium">How to pay</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Tabled bills you directly. Send your payment to the Tabled team and
              quote your billing reference{" "}
              <span className="font-mono">/r/{restaurant.slug}</span>. Once received,
              we mark the month paid and extend your subscription by 30 days.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href={`/r/${restaurant.slug}`} target="_blank">
                  <CreditCard className="size-4" aria-hidden />
                  View my public menu
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
