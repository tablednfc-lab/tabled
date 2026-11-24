import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getOwnerRestaurant, requireUser } from "@/lib/session";
import { Logo } from "@/components/logo";
import { UserMenu } from "@/components/user-menu";
import { SetupForm } from "@/components/dashboard/setup-form";

export const metadata: Metadata = { title: "Set up your restaurant" };

export default async function SetupPage() {
  const user = await requireUser("/dashboard/setup");
  const restaurant = await getOwnerRestaurant(user.id);
  if (restaurant) redirect("/dashboard");

  return (
    <div className="min-h-svh bg-muted/30">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-16 w-full max-w-3xl items-center justify-between px-4">
          <Logo />
          <UserMenu />
        </div>
      </header>
      <div className="mx-auto w-full max-w-xl px-4 py-10 sm:py-14">
        <div className="mb-8">
          <p className="text-sm font-medium uppercase tracking-widest text-brand">
            Step 1 of 2
          </p>
          <h1 className="mt-2 font-display text-3xl tracking-tight">
            Set up your restaurant
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            This is what guests see when they scan your table QR code. You can
            change everything later.
          </p>
        </div>
        <div className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
          <SetupForm />
        </div>
      </div>
    </div>
  );
}
