"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowUpRight,
  BedDouble,
  Boxes,
  ClipboardList,
  CreditCard,
  KeyRound,
  LayoutDashboard,
  Menu as MenuIcon,
  Printer,
  QrCode,
  Receipt,
  Settings,
  Sparkles,
  UtensilsCrossed,
} from "lucide-react";
import { Logo } from "@/components/logo";
import { UserMenu } from "@/components/user-menu";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  OrderAlertsProvider,
  useOrderAlerts,
} from "@/components/dashboard/order-alerts";
import { cn } from "@/lib/utils";
import type { HotelRequestRow } from "@/lib/hotel";

const NAV = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/orders", label: "Live orders", icon: ClipboardList },
  { href: "/dashboard/menu", label: "Menu", icon: UtensilsCrossed },
  { href: "/dashboard/inventory", label: "Inventory", icon: Boxes },
  { href: "/dashboard/tables", label: "Tables & QR", icon: QrCode },
  { href: "/dashboard/printer", label: "Printer & KOT", icon: Printer },
  { href: "/dashboard/billing", label: "Billing", icon: CreditCard },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];

const HOTEL_NAV = [
  { href: "/dashboard/hotel/check-in", label: "Guest Check-in", icon: KeyRound },
  { href: "/dashboard/hotel/rooms", label: "Rooms & QR", icon: BedDouble },
  { href: "/dashboard/hotel/services", label: "Guest services", icon: Sparkles },
  { href: "/dashboard/hotel/requests", label: "Requests", icon: ClipboardList },
  { href: "/dashboard/hotel/folio", label: "Room bills", icon: Receipt },
];

function NavLinks({
  onNavigate,
  showHotel,
}: {
  onNavigate?: () => void;
  showHotel?: boolean;
}) {
  const pathname = usePathname();
  const { orders, alerts, requests, requestUnread } = useOrderAlerts();
  const pendingCount = orders.filter((order) => order.status === "pending").length;
  const pendingRequests = requests.filter(
    (request) => request.status === "pending",
  ).length;
  const unread = alerts.length;
  const totalUnread = alerts.length + requestUnread;
  return (
    <nav className="flex flex-col gap-1">
      {NAV.map((item) => {
        const active =
          item.href === "/dashboard"
            ? pathname === "/dashboard"
            : pathname.startsWith(item.href);
        const isOrders = item.href === "/dashboard/orders";
        const isOverview = item.href === "/dashboard";
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
              active
                ? "bg-secondary font-medium text-foreground"
                : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
            )}
          >
            <item.icon className="size-4" aria-hidden />
            <span className="flex-1">{item.label}</span>
            {isOverview && totalUnread > 0 && (
              <span
                className="inline-flex size-5 items-center justify-center rounded-full bg-rose-500 text-[11px] font-semibold tabular-nums text-white"
                aria-label={`${totalUnread} new notifications`}
              >
                {totalUnread}
              </span>
            )}
            {isOrders && pendingCount > 0 && (
              <span
                className={cn(
                  "inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums",
                  unread > 0
                    ? "animate-pulse bg-amber-500 text-white"
                    : "bg-brand text-brand-foreground",
                )}
                aria-label={`${pendingCount} open orders`}
              >
                {pendingCount}
              </span>
            )}
          </Link>
        );
      })}
      {showHotel && (
        <>
          <p className="px-3 pt-4 pb-1 text-xs font-medium uppercase tracking-widest text-muted-foreground">
            Hotel
          </p>
          {HOTEL_NAV.map((item) => {
            const active = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                  active
                    ? "bg-secondary font-medium text-foreground"
                    : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
                )}
              >
                <item.icon className="size-4" aria-hidden />
                <span className="flex-1">{item.label}</span>
                {item.href === "/dashboard/hotel/requests" &&
                  pendingRequests > 0 && (
                    <span
                      className={cn(
                        "inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums",
                        requestUnread > 0
                          ? "animate-pulse bg-sky-600 text-white"
                          : "bg-brand text-brand-foreground",
                      )}
                      aria-label={`${pendingRequests} pending room requests`}
                    >
                      {pendingRequests}
                    </span>
                  )}
              </Link>
            );
          })}
        </>
      )}
    </nav>
  );
}

export function DashboardShell({
  restaurant,
  currency,
  initialRequests = [],
  children,
}: {
  restaurant: {
    name: string;
    slug: string;
    logoUrl: string | null;
    businessType?: string | null;
  };
  currency: string;
  initialRequests?: HotelRequestRow[];
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const showHotel =
    restaurant.businessType === "hotel" || restaurant.businessType === "both";

  return (
    <OrderAlertsProvider
      currency={currency}
      hotelEnabled={showHotel}
      initialRequests={initialRequests}
    >
    <div className="min-h-svh bg-muted/20 print:bg-white">
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col border-r bg-background lg:flex print:hidden">
        <div className="flex h-16 items-center px-5">
          <Logo />
        </div>
        <div className="mx-3 rounded-xl border bg-card p-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-brand-muted text-brand">
              {restaurant.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={restaurant.logoUrl} alt="" className="size-full object-cover" />
              ) : (
                <UtensilsCrossed className="size-4" aria-hidden />
              )}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{restaurant.name}</p>
              <Link
                href={`/r/${restaurant.slug}`}
                target="_blank"
                className="block truncate text-xs text-muted-foreground hover:text-foreground"
              >
                /r/{restaurant.slug}
              </Link>
            </div>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-4">
          <NavLinks showHotel={showHotel} />
        </div>
        <div className="border-t p-3">
          <Button asChild variant="outline" className="w-full justify-between">
            <Link href={`/r/${restaurant.slug}`} target="_blank">
              View public menu
              <ArrowUpRight className="size-4" aria-hidden />
            </Link>
          </Button>
        </div>
      </aside>

      <div className="lg:pl-60 print:pl-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b bg-background/90 px-4 backdrop-blur sm:px-6 print:hidden">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
            >
              <MenuIcon className="size-5" aria-hidden />
            </Button>
            <div className="lg:hidden">
              <Logo compact />
            </div>
            <p className="hidden text-sm text-muted-foreground lg:block">
              {restaurant.name}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
              <Link href={`/r/${restaurant.slug}`} target="_blank">
                View menu <ArrowUpRight className="size-3.5" aria-hidden />
              </Link>
            </Button>
            <UserMenu />
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8 print:max-w-none print:p-0">
          {children}
        </main>
      </div>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-72 p-0">
          <SheetTitle className="sr-only">Dashboard navigation</SheetTitle>
          <div className="flex h-16 items-center px-5">
            <Logo />
          </div>
          <div className="px-3 pb-2">
            <p className="px-3 pb-2 text-xs font-medium uppercase tracking-widest text-muted-foreground">
              {restaurant.name}
            </p>
            <NavLinks showHotel={showHotel} onNavigate={() => setMobileOpen(false)} />
          </div>
          <div className="mt-auto border-t p-3">
            <Button asChild variant="outline" className="w-full justify-between">
              <Link href={`/r/${restaurant.slug}`} target="_blank">
                View public menu
                <ArrowUpRight className="size-4" aria-hidden />
              </Link>
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
    </OrderAlertsProvider>
  );
}
