import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { emailOTP } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { db } from "./db";
import * as authSchema from "./db/auth-schema";
import * as appSchema from "./db/schema";
import { sendOtpEmail, sendPasswordResetEmail } from "./email";

const isProduction = process.env.NODE_ENV === "production";
const configuredUrl = process.env.BETTER_AUTH_URL?.trim();

export const OTP_EXPIRY_MINUTES = 5;
export const OTP_LENGTH = 6;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_SECONDS = 60;

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { ...authSchema, ...appSchema },
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    requireEmailVerification: true,
    autoSignIn: false,
  },
  emailVerification: {
    // Send the code from our own route so delivery failures reach the user
    // instead of being swallowed as a background task.
    sendOnSignUp: false,
    autoSignInAfterVerification: true,
  },
  user: {
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "owner",
        input: false,
      },
    },
  },
  plugins: [
    emailOTP({
      otpLength: OTP_LENGTH,
      expiresIn: OTP_EXPIRY_MINUTES * 60,
      allowedAttempts: OTP_MAX_ATTEMPTS,
      resendStrategy: "rotate",
      storeOTP: "hashed",
      overrideDefaultEmailVerification: true,
      sendVerificationOTP: async ({ email, otp, type }) => {
        if (type !== "email-verification" && type !== "forget-password") return;

        const found = await db.query.user.findFirst({
          where: eq(authSchema.user.email, email.toLowerCase()),
        });

        const payload = {
          to: email,
          name: found?.name ?? "there",
          otp,
          expiresMinutes: OTP_EXPIRY_MINUTES,
        };

        const result =
          type === "forget-password"
            ? await sendPasswordResetEmail(payload)
            : await sendOtpEmail(payload);

        if (!result.ok) {
          throw new Error(`Could not send ${type} email: ${result.message}`);
        }
      },
    }),
  ],
  baseURL: configuredUrl
    ? configuredUrl
    : {
        allowedHosts: ["*"],
        fallback: "http://localhost:4000",
      },
  trustedOrigins: isProduction && configuredUrl ? [configuredUrl] : ["*"],
  advanced: {
    defaultCookieAttributes: {
      sameSite: "none",
      secure: true,
      partitioned: true,
    },
  },
});
