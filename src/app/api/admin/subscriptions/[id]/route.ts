import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { subscriptions } from "@/lib/db/schema";
import { apiError, requireApiUser } from "@/lib/api";

const schema = z.object({
  action: z.enum(["mark-paid", "activate", "trial", "past-due", "cancel"]),
  months: z.number().int().min(1).max(24).optional(),
  note: z.string().trim().max(200).optional().nullable(),
});

const DAY = 24 * 60 * 60 * 1000;

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  if (user.role !== "admin") return apiError("Admins only.", 403);

  const { id } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Send the action as JSON.");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return apiError("Unknown subscription action.");

  const existing = await db.query.subscriptions.findFirst({
    where: eq(subscriptions.id, id),
  });
  if (!existing) return apiError("Subscription not found.", 404);

  const now = new Date();
  const changes: Partial<typeof subscriptions.$inferInsert> = {};

  switch (parsed.data.action) {
    case "mark-paid": {
      const months = parsed.data.months ?? 1;
      const base =
        existing.currentPeriodEnd && existing.currentPeriodEnd > now
          ? existing.currentPeriodEnd
          : now;
      changes.status = "active";
      changes.currentPeriodEnd = new Date(base.getTime() + months * 30 * DAY);
      changes.cancelledAt = null;
      break;
    }
    case "activate": {
      changes.status = "active";
      changes.currentPeriodEnd =
        existing.currentPeriodEnd && existing.currentPeriodEnd > now
          ? existing.currentPeriodEnd
          : new Date(now.getTime() + 30 * DAY);
      changes.cancelledAt = null;
      break;
    }
    case "trial": {
      changes.status = "trialing";
      changes.trialEndsAt = new Date(now.getTime() + 14 * DAY);
      changes.currentPeriodEnd = null;
      changes.cancelledAt = null;
      break;
    }
    case "past-due": {
      changes.status = "past_due";
      break;
    }
    case "cancel": {
      changes.status = "cancelled";
      changes.cancelledAt = now;
      break;
    }
  }

  if (parsed.data.note !== undefined) changes.note = parsed.data.note;

  const [updated] = await db
    .update(subscriptions)
    .set(changes)
    .where(eq(subscriptions.id, id))
    .returning();

  return Response.json({ subscription: updated });
}
