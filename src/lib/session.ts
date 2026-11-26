import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { auth } from "./auth";
import { db } from "./db";
import { restaurants, type Restaurant } from "./db/schema";
import {
  getSubscription,
  hasAccess,
  syncExpiredSubscriptions,
} from "./subscriptions";

export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

export async function requireUser(redirectTo = "/dashboard") {
  const session = await getSession();
  if (!session) {
    redirect(`/auth/sign-in?redirectTo=${encodeURIComponent(redirectTo)}`);
  }
  if (!session.user.emailVerified) {
    redirect(
      `/auth/verify-email?email=${encodeURIComponent(session.user.email)}&redirectTo=${encodeURIComponent(redirectTo)}`,
    );
  }
  return session.user;
}

export async function getOwnerRestaurant(
  userId: string,
): Promise<Restaurant | undefined> {
  return db.query.restaurants.findFirst({
    where: eq(restaurants.ownerId, userId),
  });
}

export async function requireRestaurant({
  allowInactive = false,
}: { allowInactive?: boolean } = {}) {
  const user = await requireUser();
  const restaurant = await getOwnerRestaurant(user.id);
  if (!restaurant) redirect("/dashboard/setup");

  await syncExpiredSubscriptions();
  const subscription = await getSubscription(restaurant.id);

  if (!allowInactive && !hasAccess(subscription)) {
    redirect("/dashboard/billing?access=inactive");
  }

  return { user, restaurant, subscription };
}
