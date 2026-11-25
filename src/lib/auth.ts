import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db } from "./db";
import * as authSchema from "./db/auth-schema";
import * as appSchema from "./db/schema";

const isProduction = process.env.NODE_ENV === "production";
const configuredUrl = process.env.BETTER_AUTH_URL?.trim();

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { ...authSchema, ...appSchema },
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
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
