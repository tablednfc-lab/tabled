import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { AuthShell } from "@/components/auth-shell";
import { getSession } from "@/lib/session";
import { MONTHLY_PRICE_LABEL } from "@/lib/plan";

export const metadata: Metadata = { title: "Create your account" };

function safeRedirect(value: string | undefined) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) {
    return "/dashboard";
  }
  return value;
}

export default async function SignUpPage({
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
      title="Get started"
      subtitle="Set up your restaurant, add your menu, and share your first table link."
      footer={`${MONTHLY_PRICE_LABEL} a month. Cancel anytime.`}
    >
      <AuthForm mode="sign-up" redirectTo={redirectTo} />
    </AuthShell>
  );
}
