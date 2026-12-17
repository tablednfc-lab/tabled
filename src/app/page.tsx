import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  Check,
  ChefHat,
  ClipboardList,
  Download,
  QrCode,
  Smartphone,
  Sparkles,
  UtensilsCrossed,
} from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getAppVersionPolicy } from "@/lib/app-version";
import { MONTHLY_PRICE_LABEL } from "@/lib/plan";

const steps = [
  {
    icon: UtensilsCrossed,
    title: "Add your menu",
    body: "Create categories, dishes, prices and photos from your dashboard. Hide a dish the moment it sells out.",
  },
  {
    icon: QrCode,
    title: "Print your table codes",
    body: "Every table gets its own QR code. We generate them for you, ready to print and stick on the table.",
  },
  {
    icon: ClipboardList,
    title: "Take orders at the table",
    body: "Guests scan, order from their phone, and the order appears on your live board with the table number.",
  },
];

const features = [
  {
    icon: Smartphone,
    title: "Menu built for phones",
    body: "Fast, readable menus with veg markers, spice levels and photos. No app to download.",
  },
  {
    icon: ChefHat,
    title: "A board your kitchen understands",
    body: "New, preparing, served and completed. One tap moves each order along.",
  },
  {
    icon: Sparkles,
    title: "Change anything instantly",
    body: "Prices, availability and specials update live for every guest who opens the menu.",
  },
  {
    icon: ClipboardList,
    title: "Orders you can trust",
    body: "Totals are recalculated on the server, so prices always match your menu.",
  },
];

const plan = {
  name: "Tabled",
  price: MONTHLY_PRICE_LABEL,
  period: "per month",
  description: "One plan, one price. Everything a restaurant needs to take orders at the table.",
  features: [
    "One restaurant",
    "Unlimited tables and dishes",
    "Table QR codes, ready to print",
    "Full menu management",
    "Live order board",
    "Daily sales overview",
    "Support when you need it",
  ],
  cta: `Start for ${MONTHLY_PRICE_LABEL}`,
  href: "/auth/sign-up",
};

const menuPreview = [
  {
    name: "Paneer Tikka",
    price: "₹320",
    note: "Charred cottage cheese, mint chutney",
  },
  {
    name: "Butter Chicken",
    price: "₹420",
    note: "Slow-cooked tomato and cream",
  },
  {
    name: "Garlic Naan",
    price: "₹70",
    note: "Tandoor-baked, brushed with butter",
  },
];

export default function Home() {
  const { apkUrl, latestVersion } = getAppVersionPolicy();
  return (
    <div className="min-h-svh bg-background">
      <SiteHeader />

      <main>
        <section className="relative overflow-hidden border-b">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 -z-10 opacity-60"
            style={{
              background:
                "radial-gradient(60% 50% at 70% 0%, oklch(0.58 0.15 42 / 0.14), transparent 70%)",
            }}
          />
          <div className="mx-auto grid w-full max-w-6xl gap-14 px-4 py-16 sm:py-24 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:gap-10">
            <div className="max-w-xl">
              <Badge
                variant="outline"
                className="mb-6 border-brand/30 bg-brand-muted text-brand"
              >
                <QrCode className="size-3.5" aria-hidden /> Scan. Order. Serve.
              </Badge>
              <h1 className="font-display text-4xl leading-[1.05] tracking-tight text-balance sm:text-6xl">
                The menu that takes the order.
              </h1>
              <p className="mt-6 text-lg leading-relaxed text-muted-foreground">
                Tabled gives every table a digital menu and a direct line to your
                kitchen. Guests scan a QR code, order from their phone, and your
                team sees it instantly — no app, no waiting for attention.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Button
                  asChild
                  size="lg"
                  className="h-12 bg-brand px-6 text-brand-foreground hover:bg-brand/90"
                >
                  <Link href="/auth/sign-up">
                    Get started <ArrowRight className="size-4" aria-hidden />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline" className="h-12 px-6">
                  <Link href="/r/spice-garden/table/t4">See a live menu</Link>
                </Button>
              </div>
              <p className="mt-4 text-sm text-muted-foreground">
                {MONTHLY_PRICE_LABEL} a month. Cancel anytime.
              </p>
            </div>

            <div className="relative mx-auto w-full max-w-sm">
              <div
                aria-hidden
                className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-brand-muted"
              />
              <div className="rounded-[2rem] border bg-card p-3 shadow-xl">
                <div className="rounded-[1.5rem] border bg-background p-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-display text-xl leading-tight">
                        Spice Garden
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Table 4 · Dine in
                      </p>
                    </div>
                    <span className="flex size-9 items-center justify-center rounded-full bg-brand text-brand-foreground">
                      <UtensilsCrossed className="size-4" aria-hidden />
                    </span>
                  </div>
                  <div className="mt-5 space-y-3">
                    {menuPreview.map((item) => (
                      <div
                        key={item.name}
                        className="flex items-start justify-between gap-3 rounded-xl border p-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="flex size-3 items-center justify-center rounded-[2px] border border-emerald-600">
                              <span className="size-1.5 rounded-full bg-emerald-600" />
                            </span>
                            <p className="truncate text-sm font-medium">
                              {item.name}
                            </p>
                          </div>
                          <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                            {item.note}
                          </p>
                        </div>
                        <span className="text-sm font-medium tabular-nums">
                          {item.price}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-5 flex items-center justify-between rounded-xl bg-brand px-4 py-3 text-brand-foreground">
                    <span className="text-sm font-medium">View order</span>
                    <span className="text-sm tabular-nums">3 items · ₹810</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section
          id="how-it-works"
          className="mx-auto w-full max-w-6xl px-4 py-16 sm:py-24"
        >
          <div className="max-w-2xl">
            <p className="text-sm font-medium uppercase tracking-widest text-brand">
              How it works
            </p>
            <h2 className="mt-3 font-display text-3xl tracking-tight text-balance sm:text-4xl">
              From your kitchen to the table, without the back and forth.
            </h2>
          </div>
          <div className="mt-12 grid gap-8 md:grid-cols-3">
            {steps.map((step, index) => (
              <div key={step.title}>
                <span className="flex size-11 items-center justify-center rounded-xl border bg-card">
                  <step.icon className="size-5 text-brand" aria-hidden />
                </span>
                <p className="mt-5 text-xs font-medium uppercase tracking-widest text-muted-foreground">
                  Step {index + 1}
                </p>
                <h3 className="mt-2 text-lg font-semibold">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {step.body}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="border-y bg-muted/40">
          <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-16 sm:py-24 lg:grid-cols-[0.8fr_1.2fr]">
            <div>
              <h2 className="font-display text-3xl tracking-tight text-balance sm:text-4xl">
                Built for the way a restaurant actually runs.
              </h2>
              <p className="mt-4 max-w-md text-sm leading-relaxed text-muted-foreground">
                No tablets to buy, no new hardware. Your guests already carry the
                screen — Tabled turns it into your menu.
              </p>
            </div>
            <div className="grid gap-x-8 gap-y-8 sm:grid-cols-2">
              {features.map((feature) => (
                <div key={feature.title}>
                  <feature.icon className="size-5 text-brand" aria-hidden />
                  <h3 className="mt-3 font-medium">{feature.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    {feature.body}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section
          id="pricing"
          className="mx-auto w-full max-w-6xl px-4 py-16 sm:py-24"
        >
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="font-display text-3xl tracking-tight sm:text-4xl">
              One simple price, per restaurant.
            </h2>
            <p className="mt-3 text-sm text-muted-foreground">
              {MONTHLY_PRICE_LABEL} a month. No free tier, no tiers to compare, no surprises.
            </p>
          </div>
          <div className="mx-auto mt-12 max-w-md">
            <div className="relative rounded-2xl border border-brand/40 bg-card p-6 shadow-sm ring-1 ring-brand/10">
              <Badge className="absolute right-4 top-4 bg-brand text-brand-foreground hover:bg-brand">
                All features included
              </Badge>
              <p className="text-sm font-medium">{plan.name}</p>
              <div className="mt-3 flex items-baseline gap-1.5">
                <span className="font-display text-4xl tracking-tight">
                  {plan.price}
                </span>
                <span className="text-sm text-muted-foreground">
                  / {plan.period}
                </span>
              </div>
              <p className="mt-2 text-sm text-muted-foreground">
                {plan.description}
              </p>
              <ul className="mt-6 space-y-3">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2 text-sm">
                    <Check
                      className="mt-0.5 size-4 shrink-0 text-brand"
                      aria-hidden
                    />
                    {feature}
                  </li>
                ))}
              </ul>
              <Button
                asChild
                className="mt-8 h-11 w-full bg-brand text-brand-foreground hover:bg-brand/90"
              >
                <Link href={plan.href}>{plan.cta}</Link>
              </Button>
            </div>
          </div>
        </section>

        <section className="border-t bg-zinc-950 text-zinc-50">
          <div className="mx-auto flex w-full max-w-6xl flex-col items-start justify-between gap-6 px-4 py-14 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-display text-3xl tracking-tight text-balance">
                Put your menu in every guest&apos;s hand.
              </h2>
              <p className="mt-2 text-sm text-zinc-400">
                Create your restaurant, add a dish, print your first table code.
              </p>
            </div>
            <Button
              asChild
              size="lg"
              className="h-12 shrink-0 bg-brand px-6 text-brand-foreground hover:bg-brand/90"
            >
              <Link href="/auth/sign-up">
                Get started <ArrowRight className="size-4" aria-hidden />
              </Link>
            </Button>
          </div>
        </section>

        {apkUrl ? (
          <section className="border-t bg-muted/30">
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-14 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-4">
                <Image
                  src="/app-icon.png"
                  alt="Tabled app icon"
                  width={56}
                  height={56}
                  className="size-14 rounded-xl shadow-sm"
                />
                <div>
                  <h2 className="font-display text-2xl tracking-tight">
                    Get the Tabled app
                  </h2>
                  <p className="mt-1 max-w-md text-sm text-muted-foreground">
                    For restaurant owners and staff: manage orders, get push
                    alerts for every new order, and print KOTs — right from your
                    Android phone.
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Android · version {latestVersion}
                  </p>
                </div>
              </div>
              <Button
                asChild
                size="lg"
                className="h-12 shrink-0 bg-brand px-6 text-brand-foreground hover:bg-brand/90"
              >
                <a href={apkUrl} download>
                  <Download className="size-4" aria-hidden /> Download APK
                </a>
              </Button>
            </div>
          </section>
        ) : null}
      </main>

      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} Tabled</p>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/r/spice-garden" className="hover:text-foreground">
              Demo menu
            </Link>
            <Link href="/auth/sign-in" className="hover:text-foreground">
              Sign in
            </Link>
            <Link href="/auth/sign-up" className="hover:text-foreground">
              Get started
            </Link>
            <Link href="/admin/login" className="hover:text-foreground">
              Admin login
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
