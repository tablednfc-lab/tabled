import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { printJobs } from "@/lib/db/schema";
import { apiError } from "@/lib/api";
import { resolvePrintAuth } from "@/lib/print-auth";
import { completePrintJob, markPrinterSeen } from "@/lib/printing";

export const dynamic = "force-dynamic";

const schema = z.object({
  ok: z.boolean(),
  error: z.string().trim().max(500).optional().nullable(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await resolvePrintAuth(request);
  if (!auth) return apiError("Printer is not authorised.", 401);

  const { id } = await params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Send the print result as JSON.");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return apiError("Send whether the print succeeded.");

  try {
    const [job] = await db
      .select({ id: printJobs.id })
      .from(printJobs)
      .where(
        and(eq(printJobs.id, id), eq(printJobs.restaurantId, auth.restaurantId)),
      )
      .limit(1);
    if (!job) return apiError("Print job not found.", 404);

    await completePrintJob(id, parsed.data.ok, parsed.data.error);
    if (auth.via === "bridge") {
      await markPrinterSeen(auth.restaurantId);
    }
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Failed to record print result", error);
    return apiError("We could not record the print result.", 500);
  }
}
