"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { renderKotHtml } from "@/lib/kot-html";
import type { KotSnapshot } from "@/lib/kot-types";

type ClaimedJob = {
  id: string;
  kotType: string;
  snapshot: KotSnapshot;
};

function printHtml(html: string) {
  return new Promise<void>((resolve) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.position = "fixed";
    frame.style.right = "0";
    frame.style.bottom = "0";
    frame.style.width = "0";
    frame.style.height = "0";
    frame.style.border = "0";
    document.body.appendChild(frame);

    const done = () => {
      window.setTimeout(() => frame.remove(), 1200);
      resolve();
    };

    frame.onload = () => {
      const win = frame.contentWindow;
      if (!win) {
        done();
        return;
      }
      win.focus();
      win.print();
      done();
    };
    frame.srcdoc = html;
  });
}

export function BrowserPrintStation({ enabled }: { enabled: boolean }) {
  const [running, setRunning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const runningRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  const addLog = useCallback((line: string) => {
    const stamp = new Date().toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    setLog((current) => [`${stamp} · ${line}`, ...current].slice(0, 20));
  }, []);

  const tick = useCallback(async () => {
    if (!runningRef.current) return;
    try {
      const response = await fetch("/api/print/jobs/next", { cache: "no-store" });
      if (response.status === 401) {
        addLog("Session expired. Sign in again to keep printing.");
        runningRef.current = false;
        setRunning(false);
        return;
      }
      const data = (await response.json()) as { job?: ClaimedJob | null };
      if (data.job) {
        const job = data.job;
        setBusy(true);
        addLog(
          `Printing ${job.kotType} KOT for ${job.snapshot.tableLabel} (#${job.snapshot.orderShort})…`,
        );
        await printHtml(renderKotHtml(job.snapshot));
        await fetch(`/api/print/jobs/${job.id}/result`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ok: true }),
        });
        addLog(`Sent to printer: #${job.snapshot.orderShort}.`);
        setBusy(false);
      }
    } catch {
      addLog("Could not reach the server. Retrying…");
    } finally {
      if (runningRef.current) {
        timerRef.current = window.setTimeout(tick, 4000);
      }
    }
  }, [addLog]);

  const start = useCallback(() => {
    runningRef.current = true;
    setRunning(true);
    addLog("Browser print station started. Waiting for orders…");
    void tick();
  }, [addLog, tick]);

  const stop = useCallback(() => {
    runningRef.current = false;
    setRunning(false);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    addLog("Browser print station stopped.");
  }, [addLog]);

  useEffect(() => {
    return () => {
      runningRef.current = false;
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {running ? (
          <Button variant="outline" onClick={stop}>
            <Square className="size-4" aria-hidden />
            Stop station
          </Button>
        ) : (
          <Button onClick={start} className="bg-brand text-brand-foreground hover:bg-brand/90">
            <Play className="size-4" aria-hidden />
            Start browser printing
          </Button>
        )}
        {busy && (
          <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Printing…
          </span>
        )}
        <span className="text-xs text-muted-foreground">
          Keep this tab open. Each new KOT prints to this computer&apos;s default
          printer.
        </span>
      </div>

      {!enabled && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Automatic printing is currently off. Turn it on above so new orders are
          queued for this station.
        </p>
      )}

      <div className="max-h-48 overflow-y-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs">
        {log.length === 0 ? (
          <p className="text-muted-foreground">No activity yet.</p>
        ) : (
          log.map((line, index) => (
            <p key={index} className="py-0.5">
              {line}
            </p>
          ))
        )}
      </div>

      <p className="text-xs text-muted-foreground">
        Tip: for silent, no-dialog printing, launch Chrome with{" "}
        <code className="rounded bg-muted px-1">--kiosk-printing</code> or use the
        Windows print bridge for ESC/POS thermal printers.
      </p>
    </div>
  );
}
