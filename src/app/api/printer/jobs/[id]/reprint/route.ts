import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { printJobs } from "@/lib/db/schema";
import { apiError, requireApiRestaurant, requireApiUser } from "@/lib/api";
import { enqueuePrintJob, type KotSnapshot } from "@/lib/printing";

export const dynamic = "force-dynamic";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } = await requireApiRestaurant(
    user.id,
  );
  if (!restaurant) return restaurantError;

  const { id } = await params;

  try {
    const [job] = await db
      .select()
      .from(printJobs)
      .where(
        and(eq(printJobs.id, id), eq(printJobs.restaurantId, restaurant.id)),
      )
      .limit(1);
    if (!job) return apiError("Print job not found.", 404);

    const snapshot: KotSnapshot = {
      ...(job.snapshot as KotSnapshot),
      kotType: "reprint",
    };

    await enqueuePrintJob(db, {
      restaurantId: restaurant.id,
      orderId: job.orderId,
      kotType: "reprint",
      kind: job.kind === "test" ? "test" : "kot",
      dedupeKey: `reprint:${job.id}:${crypto.randomUUID()}`,
      snapshot,
    });

    return Response.json({ ok: true });
  } catch (error) {
    console.error("Failed to queue reprint", error);
    return apiError("We could not queue a reprint.", 500);
  }
}
