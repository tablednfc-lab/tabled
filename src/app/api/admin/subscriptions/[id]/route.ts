import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { subscriptionPayments, subscriptions } from "@/lib/db/schema";
import { apiError, requireApiUser } from "@/lib/api";
import {
  addMonths,
  hasAccess,
  PLAN_MONTHS,
  TRIAL_DAYS,
} from "@/lib/subscriptions";

const schema = z.object({
  action: z.enum([
    "activate",
    "renew",
    "extend",
    "suspend",
    "resume",
    "cancel",
    "trial",
  ]),
  months: z.number().int().min(1).max(24).optional(),
  amount: z.number().int().min(0).max(100_000_000).optional(),
  paidAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a YYYY-MM-DD payment date.")
    .optional(),
  note: z.string().trim().max(300).optional().nullable(),
});

const DAY = 24 * 60 * 60 * 1000;

function parsePaidAt(value: string | undefined, now: Date) {
  if (!value) return now;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  if (Number.isNaN(parsed.getTime())) return null;
  const endOfTomorrow = new Date(now.getTime() + 2 * DAY);
  if (parsed.getTime() > endOfTomorrow.getTime()) return null;
  return parsed;
}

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
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ?? "Unknown subscription action.",
    );
  }

  const existing = await db.query.subscriptions.findFirst({
    where: eq(subscriptions.id, id),
  });
  if (!existing) return apiError("Subscription not found.", 404);

  const now = new Date();
  const action = parsed.data.action;
  const changes: Partial<typeof subscriptions.$inferInsert> = {};

  if (action === "activate" || action === "renew" || action === "extend") {
    const months = parsed.data.months;
    if (!months || !PLAN_MONTHS.includes(months as (typeof PLAN_MONTHS)[number])) {
      return apiError("Choose a plan duration of 1, 3, 6, or 12 months.");
    }

    const paidAt = parsePaidAt(parsed.data.paidAt, now);
    if (!paidAt) return apiError("Enter a valid payment date that is not in the future.");

    const amount = parsed.data.amount ?? months * existing.price;
    if (!Number.isInteger(amount) || amount < 0) {
      return apiError("Enter the cash amount received.");
    }

    const currentEnd =
      existing.currentPeriodEnd && existing.currentPeriodEnd > now
        ? existing.currentPeriodEnd
        : null;

    // Activation starts a fresh term; renew and extend add on to any remaining
    // paid time so a client never loses days they already paid for.
    const base = action === "activate" ? now : currentEnd ?? now;
    const periodEnd = addMonths(base, months);

    changes.status = "active";
    changes.currentPeriodEnd = periodEnd;
    changes.cancelledAt = null;
    changes.suspendedAt = null;
    changes.lastPaymentAmount = amount;
    changes.lastPaymentMonths = months;
    changes.lastPaymentAt = paidAt;
    if (parsed.data.note !== undefined) changes.note = parsed.data.note;

    const [updated] = await db.transaction(async (tx) => {
      const result = await tx
        .update(subscriptions)
        .set(changes)
        .where(eq(subscriptions.id, id))
        .returning();

      await tx.insert(subscriptionPayments).values({
        subscriptionId: id,
        amount,
        currency: existing.currency,
        months,
        paidAt,
        note: parsed.data.note ?? null,
        recordedBy: user.id,
      });

      return result;
    });

    return Response.json({ subscription: updated });
  }

  switch (action) {
    case "suspend": {
      changes.status = "suspended";
      changes.suspendedAt = now;
      break;
    }
    case "resume": {
      changes.suspendedAt = null;
      changes.status = hasAccess(existing, now) ? "active" : "expired";
      break;
    }
    case "cancel": {
      changes.status = "cancelled";
      changes.cancelledAt = now;
      break;
    }
    case "trial": {
      changes.status = "trialing";
      changes.trialEndsAt = new Date(now.getTime() + TRIAL_DAYS * DAY);
      changes.currentPeriodEnd = null;
      changes.cancelledAt = null;
      changes.suspendedAt = null;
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
