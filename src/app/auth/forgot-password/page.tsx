import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { ForgotPasswordForm } from "@/components/forgot-password-form";
import { getSession } from "@/lib/session";

export const metadata: Metadata = { title: "Reset your password" };

function safeRedirect(value: string | undefined) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) {
    return "/dashboard";
  }
  return value;
}

export default async function ForgotPasswordPage({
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
      title="Reset your password"
      subtitle="We'll email you a one-time code to set a new password."
      footer="Codes expire after 5 minutes. Your current password stays active until you finish."
    >
      <ForgotPasswordForm redirectTo={redirectTo} />
    </AuthShell>
  );
}
