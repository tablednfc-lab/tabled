import { apiError } from "@/lib/api";
import { escPosBase64 } from "@/lib/escpos";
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
    // Render the ticket on the server so the native Android printing service
    // can write bytes straight to the printer without reimplementing the
    // ticket layout in Kotlin. Older bridge versions simply ignore this field.
    return Response.json({
      job: job ? { ...job, escpos: escPosBase64(job.snapshot) } : null,
    });
  } catch (error) {
    console.error("Failed to claim print job", error);
    return apiError("We could not fetch the next print job.", 500);
  }
}
