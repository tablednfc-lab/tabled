import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db } from "./db";
import * as authSchema from "./db/auth-schema";
import * as appSchema from "./db/schema";

const isProduction = process.env.NODE_ENV === "production";

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { ...authSchema, ...appSchema },
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
  },
  baseURL: isProduction
    ? process.env.BETTER_AUTH_URL
    : {
        allowedHosts: ["*"],
        fallback: process.env.BETTER_AUTH_URL ?? "http://localhost:4000",
      },
  trustedOrigins: isProduction ? [] : ["*"],
  advanced: isProduction
    ? {}
    : {
        defaultCookieAttributes: {
          sameSite: "none",
          secure: true,
          partitioned: true,
        },
      },
});
