import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { auth, OTP_EXPIRY_MINUTES, OTP_RESEND_COOLDOWN_SECONDS } from "@/lib/auth";
import { db } from "@/lib/db";
import { user, verification } from "@/lib/db/auth-schema";
import { emailIsConfigured, sendPasswordResetEmail } from "@/lib/email";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
});

const IDENTIFIER = (email: string) => `forget-password-otp-${email}`;

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Send the email as JSON." },
      { status: 400 },
    );
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Enter a valid email address.",
      },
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

  const record = await db.query.verification.findFirst({
    where: eq(verification.identifier, IDENTIFIER(email)),
  });

  if (record) {
    const elapsed = Date.now() - new Date(record.createdAt).getTime();
    const cooldownMs = OTP_RESEND_COOLDOWN_SECONDS * 1000;
    if (elapsed < cooldownMs) {
      return NextResponse.json({
        ok: true,
        email,
        cooldown: Math.ceil((cooldownMs - elapsed) / 1000),
      });
    }
  }

  const existingUser = await db.query.user.findFirst({
    where: eq(user.email, email),
  });

  // Do not reveal whether the account exists. If it does not, behave exactly
  // like a successful send.
  if (!existingUser) {
    return NextResponse.json({
      ok: true,
      email,
      cooldown: OTP_RESEND_COOLDOWN_SECONDS,
    });
  }

  if (record) {
    await db
      .delete(verification)
      .where(eq(verification.identifier, IDENTIFIER(email)));
  }

  let otp: string;
  try {
    otp = await auth.api.createVerificationOTP({
      body: { email, type: "forget-password" },
    });
  } catch (error) {
    console.error("Failed to create password reset OTP", error);
    return NextResponse.json(
      { error: "We could not create a reset code. Please try again." },
      { status: 500 },
    );
  }

  const result = await sendPasswordResetEmail({
    to: email,
    name: existingUser.name,
    otp,
    expiresMinutes: OTP_EXPIRY_MINUTES,
  });

  if (!result.ok) {
    await db
      .delete(verification)
      .where(eq(verification.identifier, IDENTIFIER(email)));
    return NextResponse.json(
      {
        error:
          result.reason === "not-configured"
            ? "Email delivery is not configured yet."
            : `We could not send the reset email. ${result.message}`,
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
