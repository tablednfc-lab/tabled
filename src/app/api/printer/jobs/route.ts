import { desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { printJobs } from "@/lib/db/schema";
import { apiError, requireApiRestaurant, requireApiUser } from "@/lib/api";
import type { KotSnapshot } from "@/lib/printing";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } = await requireApiRestaurant(
    user.id,
  );
  if (!restaurant) return restaurantError;

  try {
    const rows = await db
      .select()
      .from(printJobs)
      .where(eq(printJobs.restaurantId, restaurant.id))
      .orderBy(desc(printJobs.createdAt))
      .limit(50);

    return Response.json({
      jobs: rows.map((job) => {
        const snapshot = job.snapshot as KotSnapshot;
        return {
          id: job.id,
          orderId: job.orderId,
          kotType: job.kotType,
          kind: job.kind,
          status: job.status,
          attempts: job.attempts,
          lastError: job.lastError,
          createdAt: job.createdAt.toISOString(),
          printedAt: job.printedAt ? job.printedAt.toISOString() : null,
          orderShort: snapshot?.orderShort ?? null,
          tableLabel: snapshot?.tableLabel ?? null,
          orderType: snapshot?.orderType ?? null,
          itemCount:
            snapshot?.items?.reduce((sum, item) => sum + item.quantity, 0) ?? 0,
        };
      }),
    });
  } catch (error) {
    console.error("Failed to load print jobs", error);
    return apiError("We could not load print history.", 500);
  }
}
