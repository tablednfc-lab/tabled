import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { auth } from "./auth";
import { db } from "./db";
import { restaurants } from "./db/schema";

export function apiError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function getApiUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return null;
  if (!session.user.emailVerified) return null;
  return session.user;
}

export async function requireApiUser() {
  const user = await getApiUser();
  if (!user) return { user: null, response: apiError("You need to sign in.", 401) };
  return { user, response: null };
}

export async function getApiRestaurant(userId: string) {
  return db.query.restaurants.findFirst({
    where: eq(restaurants.ownerId, userId),
  });
}

export async function requireApiRestaurant(userId: string) {
  const restaurant = await getApiRestaurant(userId);
  if (!restaurant) {
    return {
      restaurant: null,
      response: apiError("Set up your restaurant first.", 400),
    };
  }
  return { restaurant, response: null };
}
