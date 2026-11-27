"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Mode = "sign-in" | "sign-up";

type FieldErrors = {
  name?: string;
  email?: string;
  password?: string;
  form?: string;
};

async function requestOtp(
  email: string,
): Promise<{ ok: true } | { ok: false; message: string; status?: number }> {
  try {
    const response = await fetch("/api/auth/otp/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const data = (await response.json()) as { error?: string };
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        message:
          data.error ??
          "We could not send your verification email. Please try again.",
      };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      message: "We could not reach the server. Check your connection and try again.",
    };
  }
}

export function AuthForm({
  mode,
  redirectTo,
  defaultEmail = "",
}: {
  mode: Mode;
  redirectTo: string;
  defaultEmail?: string;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState(defaultEmail);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);

  const isSignUp = mode === "sign-up";

  function validate(): FieldErrors {
    const next: FieldErrors = {};
    if (isSignUp && name.trim().length < 2) {
      next.name = "Enter your name.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      next.email = "Enter a valid email address.";
    }
    if (password.length < 8) {
      next.password = "Use at least 8 characters.";
    }
    return next;
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      const first = isSignUp
        ? nextErrors.name
          ? "name"
          : nextErrors.email
            ? "email"
            : "password"
        : nextErrors.email
          ? "email"
          : "password";
      document.getElementById(first)?.focus();
      return;
    }

    setSubmitting(true);

    try {
      if (isSignUp) {
        const { error: signUpError } = await authClient.signUp.email({
          email: email.trim(),
          password,
          name: name.trim(),
        });

        if (signUpError) {
          const message = signUpError.message?.trim();
          setErrors({
            form:
              message && message.length > 0 && message.length < 200
                ? message
                : "We could not create your account. Try a different email.",
          });
          setSubmitting(false);
          return;
        }

        const sent = await requestOtp(email.trim());
        if (!sent.ok && sent.status !== 429) {
          setErrors({ form: sent.message });
          setSubmitting(false);
          return;
        }

        router.push(
          `/auth/verify-email?email=${encodeURIComponent(email.trim())}&redirectTo=${encodeURIComponent(redirectTo)}`,
        );
        return;
      }

      const { error: signInError } = await authClient.signIn.email({
        email: email.trim(),
        password,
      });

      if (signInError) {
        const message = signInError.message ?? "";
        const code = (signInError as { code?: string }).code;
        if (code === "EMAIL_NOT_VERIFIED" || /verif/i.test(message)) {
          const sent = await requestOtp(email.trim());
          if (!sent.ok && sent.status !== 429) {
            setErrors({ form: sent.message });
            setSubmitting(false);
            return;
          }
          router.push(
            `/auth/verify-email?email=${encodeURIComponent(email.trim())}&redirectTo=${encodeURIComponent(redirectTo)}`,
          );
          return;
        }
        setErrors({
          form:
            message && message.length > 0 && message.length < 200
              ? message
              : "Email or password is incorrect.",
        });
        setSubmitting(false);
        return;
      }
    } catch {
      setErrors({
        form: "We could not reach the server. Check your connection and try again.",
      });
      setSubmitting(false);
      return;
    }

    router.replace(redirectTo || "/dashboard");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      {isSignUp && (
        <div className="space-y-2">
          <Label htmlFor="name">Your name</Label>
          <Input
            id="name"
            name="name"
            autoComplete="name"
            placeholder="Asha Rao"
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? "name-error" : undefined}
            className="h-11 text-base"
          />
          {errors.name && (
            <p id="name-error" className="text-sm text-destructive">
              {errors.name}
            </p>
          )}
        </div>
      )}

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
          onChange={(event) => setEmail(event.target.value)}
          aria-invalid={Boolean(errors.email)}
          aria-describedby={errors.email ? "email-error" : undefined}
          className="h-11 text-base"
        />
        {errors.email && (
          <p id="email-error" className="text-sm text-destructive">
            {errors.email}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="password">Password</Label>
          {!isSignUp && (
            <Link
              href={`/auth/forgot-password?redirectTo=${encodeURIComponent(redirectTo)}`}
              className="text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              Forgot password?
            </Link>
          )}
        </div>
        <div className="relative">
          <Input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete={isSignUp ? "new-password" : "current-password"}
            placeholder={isSignUp ? "At least 8 characters" : "Your password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={Boolean(errors.password)}
            aria-describedby={errors.password ? "password-error" : undefined}
            className="h-11 pr-11 text-base"
          />
          <button
            type="button"
            onClick={() => setShowPassword((value) => !value)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground transition-colors hover:text-foreground"
          >
            {showPassword ? (
              <EyeOff className="size-4" aria-hidden />
            ) : (
              <Eye className="size-4" aria-hidden />
            )}
          </button>
        </div>
        {errors.password && (
          <p id="password-error" className="text-sm text-destructive">
            {errors.password}
          </p>
        )}
      </div>

      {errors.form && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          {errors.form}
        </div>
      )}

      <Button
        type="submit"
        disabled={submitting}
        className="h-11 w-full bg-brand text-brand-foreground hover:bg-brand/90"
      >
        {submitting && <Loader2 className="size-4 animate-spin" aria-hidden />}
        {submitting
          ? isSignUp
            ? "Creating your account…"
            : "Signing you in…"
          : isSignUp
            ? "Create account"
            : "Sign in"}
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        {isSignUp ? "Already have an account? " : "New to Tabled? "}
        <Link
          href={`${isSignUp ? "/auth/sign-in" : "/auth/sign-up"}?redirectTo=${encodeURIComponent(redirectTo)}`}
          className="font-medium text-foreground underline-offset-4 hover:underline"
        >
          {isSignUp ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </form>
  );
}
