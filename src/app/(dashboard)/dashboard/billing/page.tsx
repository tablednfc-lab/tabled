import type { Metadata } from "next";
import Link from "next/link";
import { Check, IndianRupee, MessageCircle, ShieldAlert } from "lucide-react";
import { requireRestaurant } from "@/lib/session";
import {
  effectiveStatus,
  subscriptionExpiry,
  type SubscriptionStatusView,
} from "@/lib/subscriptions";
import { formatMoney } from "@/lib/money";
import { MONTHLY_PRICE } from "@/lib/plan";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Billing" };

const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

const STATUS_COPY: Record<
  SubscriptionStatusView,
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
    blurb:
      "You are on a free trial. Your first payment is collected directly by the Tabled team when it ends.",
  },
  expired: {
    label: "Expired",
    className: "border-red-200 bg-red-50 text-red-800",
    blurb:
      "Your paid access has expired. Menu editing and new orders are paused until your subscription is renewed.",
  },
  suspended: {
    label: "Suspended",
    className: "border-orange-200 bg-orange-50 text-orange-900",
    blurb:
      "Your subscription is suspended. Contact the Tabled team to restore access.",
  },
  cancelled: {
    label: "Cancelled",
    className: "border-zinc-300 bg-zinc-100 text-zinc-700",
    blurb:
      "Your subscription is cancelled. Contact the Tabled team if you would like to start again.",
  },
  none: {
    label: "Not set up",
    className: "border-zinc-300 bg-zinc-100 text-zinc-700",
    blurb: "No subscription is attached to this restaurant yet.",
  },
};

const INCLUDED = [
  "One restaurant with unlimited dishes and tables",
  "Unique QR code for every table",
  "Live order board with table-wise grouping",
  "Order history and daily sales overview",
  "Menu themes and instant menu updates",
];

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ access?: string }>;
}) {
  const params = await searchParams;
  const { restaurant, subscription } = await requireRestaurant({
    allowInactive: true,
  });

  const status = effectiveStatus(subscription);
  const meta = STATUS_COPY[status];
  const price = subscription?.price ?? MONTHLY_PRICE;
  const currency = subscription?.currency ?? restaurant.currency;
  const expires = subscriptionExpiry(subscription);
  const blocked = params.access === "inactive" || status === "expired";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl tracking-tight sm:text-3xl">Billing</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          One plan, one price. Payments are collected directly by the Tabled team.
        </p>
      </div>

      {blocked && (
        <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            Your subscription has expired, so menu changes and new orders are paused.
            Contact Tabled to renew — access returns as soon as your payment is
            recorded.
          </p>
        </div>
      )}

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
              {status === "trialing" ? "Trial ends" : "Access until"}
            </dt>
            <dd className="mt-0.5 font-medium">
              {expires ? dateFormatter.format(expires) : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Billing reference</dt>
            <dd className="mt-0.5 font-mono text-sm">/r/{restaurant.slug}</dd>
          </div>
          {subscription?.lastPaymentAt && (
            <div>
              <dt className="text-muted-foreground">Last payment recorded</dt>
              <dd className="mt-0.5 font-medium">
                {formatMoney(
                  subscription.lastPaymentAmount ?? 0,
                  subscription.currency,
                )}{" "}
                on {dateFormatter.format(subscription.lastPaymentAt)}
              </dd>
            </div>
          )}
          {subscription?.lastPaymentMonths ? (
            <div>
              <dt className="text-muted-foreground">Last plan duration</dt>
              <dd className="mt-0.5 font-medium">
                {subscription.lastPaymentMonths}{" "}
                {subscription.lastPaymentMonths === 1 ? "month" : "months"}
              </dd>
            </div>
          ) : null}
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
              Tabled does not take online payments. Pay the Tabled team directly in
              cash or by bank transfer and quote your billing reference{" "}
              <span className="font-mono">/r/{restaurant.slug}</span>. Once your
              payment is received, we activate or extend your subscription — there is
              no checkout or card payment on this site.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href={`/r/${restaurant.slug}`} target="_blank">
                  <MessageCircle className="size-4" aria-hidden />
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
