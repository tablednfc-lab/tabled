import type { Metadata } from "next";
import Link from "next/link";
import { LayoutDashboard, LogOut, ShieldCheck, Users, UtensilsCrossed } from "lucide-react";
import { requireAdmin } from "@/lib/admin";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { UserMenu } from "@/components/user-menu";

export const metadata: Metadata = { title: "Platform console" };

const NAV = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/clients", label: "Clients", icon: Users },
  { href: "/admin/restaurants", label: "Restaurants", icon: UtensilsCrossed },
];

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireAdmin();

  return (
    <div className="min-h-svh bg-zinc-950 text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-zinc-800 bg-zinc-950/90 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link href="/admin" className="flex items-center gap-2">
              <Logo />
              <span className="rounded-full border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
                Admin
              </span>
            </Link>
            <nav className="hidden items-center gap-1 sm:flex">
              {NAV.map((item) => (
                <Button
                  key={item.href}
                  asChild
                  variant="ghost"
                  size="sm"
                  className="text-zinc-300 hover:bg-zinc-900 hover:text-white"
                >
                  <Link href={item.href}>
                    <item.icon className="size-4" aria-hidden />
                    {item.label}
                  </Link>
                </Button>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 text-xs text-zinc-400 sm:inline-flex">
              <ShieldCheck className="size-3.5" aria-hidden />
              {user.email}
            </span>
            <Button
              asChild
              variant="outline"
              size="sm"
              className="border-zinc-700 bg-transparent text-zinc-200 hover:bg-zinc-900 hover:text-white"
            >
              <Link href="/dashboard">
                <LogOut className="size-3.5" aria-hidden />
                My dashboard
              </Link>
            </Button>
            <UserMenu />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
        {children}
      </main>
    </div>
  );
}
