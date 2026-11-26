import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { VerifyEmailForm } from "@/components/verify-email-form";
import { getSession } from "@/lib/session";

export const metadata: Metadata = { title: "Verify your email" };

function safeRedirect(value: string | undefined) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) {
    return "/dashboard";
  }
  return value;
}

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; redirectTo?: string }>;
}) {
  const session = await getSession();
  const params = await searchParams;
  const redirectTo = safeRedirect(params.redirectTo);

  if (session) redirect(redirectTo);

  const email = params.email?.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    redirect("/auth/sign-up");
  }

  return (
    <AuthShell
      title="One last step"
      subtitle="Confirm your email address to activate your Tabled account."
      footer="Codes expire after 5 minutes. You can request a new one any time."
    >
      <VerifyEmailForm email={email} redirectTo={redirectTo} />
    </AuthShell>
  );
}
