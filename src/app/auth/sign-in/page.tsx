import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { AuthShell } from "@/components/auth-shell";
import { getSession } from "@/lib/session";

export const metadata: Metadata = { title: "Sign in" };

function safeRedirect(value: string | undefined) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) {
    return "/dashboard";
  }
  return value;
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ redirectTo?: string }>;
}) {
  const session = await getSession();
  const params = await searchParams;
  const redirectTo = safeRedirect(params.redirectTo);
  if (session) redirect(redirectTo);

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to manage your menu and see live orders."
      footer="By signing in you agree to use Tabled responsibly for your restaurant."
    >
      <AuthForm mode="sign-in" redirectTo={redirectTo} />
    </AuthShell>
  );
}
