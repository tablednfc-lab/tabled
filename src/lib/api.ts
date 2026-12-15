import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { auth } from "./auth";
import { db } from "./db";
import { restaurants } from "./db/schema";
import { businessHasHotel } from "./hotel";
import {
  effectiveStatus,
  getSubscription,
  hasAccess,
  syncExpiredSubscriptions,
} from "./subscriptions";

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

  await syncExpiredSubscriptions();
  const subscription = await getSubscription(restaurant.id);
  if (!hasAccess(subscription)) {
    return {
      restaurant,
      response: apiError(accessDeniedMessage(subscription), 402),
    };
  }

  return { restaurant, response: null };
}

export async function requireApiHotelRestaurant(userId: string) {
  const result = await requireApiRestaurant(userId);
  if (result.response) return { restaurant: null, response: result.response };
  if (!result.restaurant) return result;
  if (!businessHasHotel(result.restaurant.businessType)) {
    return {
      restaurant: null,
      response: apiError(
        "Hotel features are only available for hotel accounts.",
        403,
      ),
    };
  }
  return result;
}

export function accessDeniedMessage(
  subscription: Parameters<typeof effectiveStatus>[0],
) {
  const status = effectiveStatus(subscription);
  if (status === "suspended") {
    return "This restaurant's subscription is suspended. Contact Tabled to restore access.";
  }
  if (status === "cancelled") {
    return "This restaurant's subscription is cancelled. Contact Tabled to reactivate it.";
  }
  return "This restaurant's subscription has expired. Contact Tabled to renew it.";
}
