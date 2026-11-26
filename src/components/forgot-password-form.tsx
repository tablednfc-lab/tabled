"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, KeyRound, Loader2, MailCheck } from "lucide-react";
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

export function ForgotPasswordForm({ redirectTo }: { redirectTo: string }) {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "reset">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const otpRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => {
    if (step === "reset") otpRef.current?.focus();
  }, [step]);

  async function sendCode(target: string) {
    const response = await fetch("/api/auth/password/forgot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: target }),
    });
    const data = (await response.json()) as {
      error?: string;
      cooldown?: number;
    };
    if (!response.ok) {
      throw new Error(
        data.error ?? "We could not send a reset code. Please try again.",
      );
    }
    return data.cooldown ?? RESEND_COOLDOWN;
  }

  async function handleRequest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setError("Enter a valid email address.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const wait = await sendCode(value);
      setEmail(value);
      setCooldown(wait);
      setStep("reset");
      setNotice(
        "If an account exists for that email, a 6-digit reset code is on its way.",
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "We could not send a reset code. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReset(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const otp = code.replace(/\D/g, "");
    if (otp.length !== 6) {
      setError("Enter the 6-digit code from your email.");
      return;
    }
    if (password.length < 8) {
      setError("Use at least 8 characters for your new password.");
      return;
    }
    if (password !== confirm) {
      setError("The passwords do not match.");
      return;
    }

    setSubmitting(true);
    setError(null);
    setNotice(null);

    try {
      const { error: resetError } = await authClient.emailOtp.resetPassword({
        email,
        otp,
        password,
      });

      if (resetError) {
        const message = resetError.message ?? "";
        if (/expired/i.test(message)) {
          setError("That code has expired. Request a new one below.");
        } else if (/too many/i.test(message)) {
          setError("Too many incorrect attempts. Request a new code to try again.");
        } else if (/invalid/i.test(message)) {
          setError("That code is not correct. Check your email and try again.");
        } else {
          setError(message || "We could not reset your password. Please try again.");
        }
        setSubmitting(false);
        return;
      }
    } catch {
      setError("We could not reach the server. Check your connection and try again.");
      setSubmitting(false);
      return;
    }

    const { error: signInError } = await authClient.signIn.email({
      email,
      password,
    });

    if (signInError) {
      toast.success("Password updated. Sign in with your new password.");
      router.push("/auth/sign-in");
      return;
    }

    toast.success("Password updated. You are signed in.");
    router.replace(redirectTo || "/dashboard");
    router.refresh();
  }

  async function resend() {
    if (cooldown > 0 || resending) return;
    setResending(true);
    setError(null);
    try {
      const wait = await sendCode(email);
      setCooldown(wait);
      setCode("");
      setNotice("A new reset code is on its way. It expires in 5 minutes.");
      otpRef.current?.focus();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "We could not send a new code. Try again shortly.",
      );
    } finally {
      setResending(false);
    }
  }

  if (step === "email") {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-muted text-brand">
            <KeyRound className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h1 className="font-display text-2xl leading-tight tracking-tight">
              Forgot your password?
            </h1>
            <p className="text-sm text-muted-foreground">
              Enter your account email and we&apos;ll send a 6-digit reset code.
            </p>
          </div>
        </div>

        <form onSubmit={handleRequest} className="space-y-5" noValidate>
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="you@restaurant.com"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                if (error) setError(null);
              }}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "email-error" : undefined}
              className="h-11 text-base"
            />
            {error && (
              <p id="email-error" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>

          <Button
            type="submit"
            disabled={submitting}
            className="h-11 w-full bg-brand text-brand-foreground hover:bg-brand/90"
          >
            {submitting && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {submitting ? "Sending reset code…" : "Send reset code"}
          </Button>
        </form>

        <p className="text-center text-sm text-muted-foreground">
          Remembered it?{" "}
          <Link
            href="/auth/sign-in"
            className="font-medium text-foreground underline-offset-4 hover:underline"
          >
            Back to sign in
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-muted text-brand">
          <MailCheck className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h1 className="font-display text-2xl leading-tight tracking-tight">
            Choose a new password
          </h1>
          <p className="text-sm text-muted-foreground">
            Enter the code sent to{" "}
            <span className="font-medium text-foreground">{maskEmail(email)}</span>
          </p>
        </div>
      </div>

      <form onSubmit={handleReset} className="space-y-4" noValidate>
        <div className="space-y-2">
          <Label htmlFor="otp">Reset code</Label>
          <Input
            ref={otpRef}
            id="otp"
            name="otp"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            placeholder="000000"
            value={code}
            onChange={(event) => {
              setCode(event.target.value.replace(/\D/g, "").slice(0, 6));
              if (error) setError(null);
            }}
            aria-invalid={Boolean(error)}
            className="h-14 text-center text-2xl font-semibold tracking-[0.5em] tabular-nums"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="password">New password</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              if (error) setError(null);
            }}
            className="h-11 text-base"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="confirm">Confirm new password</Label>
          <Input
            id="confirm"
            name="confirm"
            type="password"
            autoComplete="new-password"
            placeholder="Re-enter your new password"
            value={confirm}
            onChange={(event) => {
              setConfirm(event.target.value);
              if (error) setError(null);
            }}
            className="h-11 text-base"
          />
        </div>

        {error && (
          <div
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
          disabled={submitting || code.length !== 6}
          className="h-11 w-full bg-brand text-brand-foreground hover:bg-brand/90"
        >
          {submitting && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {submitting ? "Updating password…" : "Update password"}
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
        <button
          type="button"
          onClick={() => {
            setStep("email");
            setCode("");
            setPassword("");
            setConfirm("");
            setError(null);
            setNotice(null);
            setCooldown(0);
          }}
          className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-foreground underline-offset-4 hover:underline"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          Use a different email
        </button>
      </div>
    </div>
  );
}
