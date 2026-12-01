import { z } from "zod";
import { db } from "@/lib/db";
import { deviceTokens } from "@/lib/db/schema";
import { apiError, getApiRestaurant, requireApiUser } from "@/lib/api";

export const dynamic = "force-dynamic";

const registerSchema = z.object({
  token: z.string().trim().min(20).max(4096),
  platform: z.enum(["android", "ios"]).default("android"),
});

export async function POST(request: Request) {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Send the device token as JSON.");
  }
  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("That device token is not valid.");
  }

  const restaurant = await getApiRestaurant(user.id);
  const { token, platform } = parsed.data;

  await db
    .insert(deviceTokens)
    .values({
      userId: user.id,
      restaurantId: restaurant?.id ?? null,
      token,
      platform,
    })
    .onConflictDoUpdate({
      target: deviceTokens.token,
      set: {
        userId: user.id,
        restaurantId: restaurant?.id ?? null,
        platform,
        lastSeenAt: new Date(),
      },
    });

  return Response.json({ ok: true });
}
