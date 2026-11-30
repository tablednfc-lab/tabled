import { apiError } from "@/lib/api";
import { resolvePrintAuth } from "@/lib/print-auth";
import { claimNextPrintJob, markPrinterSeen } from "@/lib/printing";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await resolvePrintAuth(request);
  if (!auth) return apiError("Printer is not authorised.", 401);

  try {
    const job = await claimNextPrintJob(auth.restaurantId);
    if (auth.via === "bridge") {
      await markPrinterSeen(auth.restaurantId);
    }
    return Response.json({ job: job ?? null });
  } catch (error) {
    console.error("Failed to claim print job", error);
    return apiError("We could not fetch the next print job.", 500);
  }
}
