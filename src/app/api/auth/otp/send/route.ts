import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { auth, OTP_RESEND_COOLDOWN_SECONDS } from "@/lib/auth";
import { db } from "@/lib/db";
import { user, verification } from "@/lib/db/auth-schema";
import { emailIsConfigured } from "@/lib/email";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
});

const IDENTIFIER = (email: string) => `email-verification-otp-${email}`;

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Send the email as JSON." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Enter a valid email address." },
      { status: 400 },
    );
  }

  if (!emailIsConfigured()) {
    return NextResponse.json(
      {
        error:
          "Email delivery is not configured yet. Add RESEND_API_KEY to the environment.",
      },
      { status: 503 },
    );
  }

  const email = parsed.data.email.toLowerCase();

  const existingUser = await db.query.user.findFirst({
    where: eq(user.email, email),
  });
  if (!existingUser) {
    return NextResponse.json(
      { error: "We could not find an account for that email." },
      { status: 404 },
    );
  }
  if (existingUser.emailVerified) {
    return NextResponse.json(
      { error: "That email is already verified. You can sign in." },
      { status: 409 },
    );
  }

  const record = await db.query.verification.findFirst({
    where: eq(verification.identifier, IDENTIFIER(email)),
  });

  if (record) {
    const elapsed = Date.now() - new Date(record.createdAt).getTime();
    const cooldownMs = OTP_RESEND_COOLDOWN_SECONDS * 1000;
    if (elapsed < cooldownMs) {
      const retryAfter = Math.ceil((cooldownMs - elapsed) / 1000);
      return NextResponse.json(
        {
          error: `Please wait ${retryAfter}s before requesting another code.`,
          retryAfter,
        },
        { status: 429, headers: { "Retry-After": String(retryAfter) } },
      );
    }
  }

  try {
    await auth.api.sendVerificationOTP({
      body: { email, type: "email-verification" },
    });
  } catch (error) {
    console.error("Failed to send verification OTP", error);
    return NextResponse.json(
      {
        error:
          "We could not send the verification email. Please check the sending domain in Resend and try again.",
      },
      { status: 502 },
    );
  }

  return NextResponse.json({
    ok: true,
    email,
    cooldown: OTP_RESEND_COOLDOWN_SECONDS,
  });
}
