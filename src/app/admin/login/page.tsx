import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { AuthForm } from "@/components/auth-form";
import { getSession } from "@/lib/session";
import { isPlatformAdmin } from "@/lib/admin";
import { Logo } from "@/components/logo";

export const metadata: Metadata = { title: "Platform sign in" };

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string }>;
}) {
  const session = await getSession();
  if (session) {
    redirect(isPlatformAdmin(session.user) ? "/admin" : "/dashboard");
  }

  const params = await searchParams;
  const defaultEmail = (params.email ?? "").trim().slice(0, 200);

  return (
    <main className="flex min-h-svh items-center justify-center bg-zinc-950 px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="flex justify-center">
          <Logo />
        </div>
        <div className="mt-8 rounded-2xl border border-zinc-800 bg-zinc-900 p-6 text-zinc-100 shadow-2xl">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-300">
            <ShieldCheck className="size-3.5" aria-hidden />
            Platform admin
          </span>
          <h1 className="mt-4 font-display text-2xl tracking-tight">
            Tabled console
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Sign in with your admin email and password to manage every restaurant
            and subscription.
          </p>
          <div className="mt-6 [&_input]:border-zinc-700 [&_input]:bg-zinc-950 [&_input]:text-zinc-100 [&_label]:text-zinc-300">
            <AuthForm
              mode="sign-in"
              redirectTo="/admin"
              defaultEmail={defaultEmail}
            />
          </div>
        </div>
        <p className="mt-4 text-center text-xs text-zinc-500">
          Restaurant owner?{" "}
          <a href="/auth/sign-in" className="underline underline-offset-4">
            Sign in to your dashboard
          </a>
        </p>
      </div>
    </main>
  );
}
