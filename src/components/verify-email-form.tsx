"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2, MailCheck, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const RESEND_COOLDOWN = 60;

function maskEmail(email: string) {
  const [local, domain] = email.split("@");
  if (!domain) return email;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${"•".repeat(Math.max(1, local.length - visible.length))}@${domain}`;
}

export function VerifyEmailForm({
  email,
  redirectTo,
}: {
  email: string;
  redirectTo: string;
}) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const verify = useCallback(
    async (value: string) => {
      const otp = value.replace(/\D/g, "");
      if (otp.length !== 6) {
        setError("Enter the 6-digit code from your email.");
        return;
      }
      setVerifying(true);
      setError(null);
      setNotice(null);

      try {
        const { error: verifyError } = await authClient.emailOtp.verifyEmail({
          email,
          otp,
        });

        if (verifyError) {
          const message = verifyError.message ?? "";
          if (/expired/i.test(message)) {
            setError("That code has expired. Request a new one below.");
          } else if (/too many/i.test(message)) {
            setError(
              "Too many incorrect attempts. Request a new code to try again.",
            );
          } else if (/invalid/i.test(message)) {
            setError("That code is not correct. Check your email and try again.");
          } else {
            setError(message || "We could not verify that code. Please try again.");
          }
          setVerifying(false);
          return;
        }
      } catch {
        setError("We could not reach the server. Check your connection and try again.");
        setVerifying(false);
        return;
      }

      toast.success("Email verified. Welcome to Tabled.");
      router.replace(redirectTo || "/dashboard");
      router.refresh();
    },
    [email, redirectTo, router],
  );

  async function resend() {
    if (cooldown > 0 || resending) return;
    setResending(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = (await response.json()) as {
        error?: string;
        retryAfter?: number;
        cooldown?: number;
      };
      if (!response.ok) {
        setError(data.error ?? "We could not send a new code. Try again shortly.");
        if (data.retryAfter) setCooldown(data.retryAfter);
        return;
      }
      setCooldown(data.cooldown ?? RESEND_COOLDOWN);
      setNotice("A new code is on its way. It expires in 5 minutes.");
      setCode("");
      inputRef.current?.focus();
    } catch {
      setError("We could not reach the server. Try again.");
    } finally {
      setResending(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-muted text-brand">
          <MailCheck className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h1 className="font-display text-2xl leading-tight tracking-tight">
            Verify your email
          </h1>
          <p className="text-sm text-muted-foreground">
            We sent a 6-digit code to{" "}
            <span className="font-medium text-foreground">{maskEmail(email)}</span>
          </p>
        </div>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void verify(code);
        }}
        className="space-y-4"
        noValidate
      >
        <div className="space-y-2">
          <Label htmlFor="otp">Verification code</Label>
          <Input
            ref={inputRef}
            id="otp"
            name="otp"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            placeholder="000000"
            value={code}
            onChange={(event) => {
              const next = event.target.value.replace(/\D/g, "").slice(0, 6);
              setCode(next);
              if (error) setError(null);
              if (next.length === 6) void verify(next);
            }}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "otp-error" : "otp-hint"}
            className="h-14 text-center text-2xl font-semibold tracking-[0.5em] tabular-nums"
          />
          <p id="otp-hint" className="text-xs text-muted-foreground">
            The code expires in 5 minutes and can only be used once.
          </p>
        </div>

        {error && (
          <div
            id="otp-error"
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </div>
        )}

        {notice && !error && (
          <div
            role="status"
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
          >
            {notice}
          </div>
        )}

        <Button
          type="submit"
          disabled={verifying || code.length !== 6}
          className="h-11 w-full bg-brand text-brand-foreground hover:bg-brand/90"
        >
          {verifying && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {verifying ? "Verifying…" : "Verify email"}
        </Button>
      </form>

      <div className="flex flex-col gap-3 border-t pt-4 text-sm">
        <div className="flex items-center justify-between gap-3">
          <span className="text-muted-foreground">Didn&apos;t get the code?</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={resend}
            disabled={cooldown > 0 || resending}
          >
            {resending && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
            {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
          </Button>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <ShieldCheck className="size-3.5" aria-hidden />
          Check your spam folder if it doesn&apos;t arrive within a minute.
        </div>
        <Link
          href="/auth/sign-up"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground underline-offset-4 hover:underline"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          Use a different email
        </Link>
      </div>
    </div>
  );
}
