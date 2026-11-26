import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { auth, OTP_RESEND_COOLDOWN_SECONDS } from "@/lib/auth";
import { db } from "@/lib/db";
import { verification } from "@/lib/db/auth-schema";
import { emailIsConfigured } from "@/lib/email";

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

  try {
    await auth.api.requestPasswordResetEmailOTP({
      body: { email },
    });
  } catch (error) {
    // Respond generically so the endpoint cannot be used to probe for
    // accounts. Delivery problems are logged for the operator.
    console.error("Failed to send password reset OTP", error);
  }

  return NextResponse.json({
    ok: true,
    email,
    cooldown: OTP_RESEND_COOLDOWN_SECONDS,
  });
}
