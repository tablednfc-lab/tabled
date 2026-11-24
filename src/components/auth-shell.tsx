import Link from "next/link";
import { ArrowLeft, QrCode, ReceiptText, UtensilsCrossed } from "lucide-react";
import { Logo } from "@/components/logo";

const points = [
  {
    icon: QrCode,
    title: "A QR code on every table",
    body: "Guests scan, browse your live menu, and order without waiting for a server.",
  },
  {
    icon: ReceiptText,
    title: "Orders land instantly",
    body: "Your team sees each order on a live board and moves it from new to served.",
  },
  {
    icon: UtensilsCrossed,
    title: "Update the menu in seconds",
    body: "Change prices, hide sold-out dishes, and add specials from your dashboard.",
  },
];

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer: React.ReactNode;
}) {
  return (
    <div className="grid min-h-svh lg:grid-cols-2">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-zinc-950 p-10 text-zinc-100 lg:flex">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-70"
          style={{
            background:
              "radial-gradient(circle at 20% 15%, oklch(0.58 0.15 42 / 0.45), transparent 45%), radial-gradient(circle at 80% 85%, oklch(0.58 0.15 42 / 0.25), transparent 50%)",
          }}
        />
        <div className="relative">
          <Logo href="/" className="text-zinc-100" />
        </div>
        <div className="relative max-w-md">
          <h2 className="font-display text-4xl leading-tight text-balance">
            Every table, a better way to order.
          </h2>
          <ul className="mt-10 space-y-6">
            {points.map((point) => (
              <li key={point.title} className="flex gap-4">
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-white/10">
                  <point.icon className="size-4" aria-hidden />
                </span>
                <div>
                  <p className="text-sm font-medium">{point.title}</p>
                  <p className="mt-1 text-sm leading-relaxed text-zinc-400">
                    {point.body}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-zinc-500">
          Tabled · Menus and table ordering for restaurants
        </p>
      </div>

      <div className="flex flex-col">
        <div className="flex items-center justify-between px-4 py-5 lg:justify-end">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden /> Back to site
          </Link>
          <div className="lg:hidden">
            <Logo compact />
          </div>
        </div>
        <div className="flex flex-1 items-center justify-center px-4 pb-16">
          <div className="w-full max-w-sm">
            <div className="mb-8 space-y-2">
              <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
              <p className="text-sm text-muted-foreground">{subtitle}</p>
            </div>
            {children}
            <div className="mt-6 text-sm text-muted-foreground">{footer}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
