"use client";

import { useState } from "react";
import { Download, RefreshCw } from "lucide-react";

export function AppUpdateScreen({
  currentVersion,
  latestVersion,
  apkUrl,
}: {
  currentVersion: string | null;
  latestVersion: string;
  apkUrl: string | null;
}) {
  const [checking, setChecking] = useState(false);

  function checkAgain() {
    setChecking(true);
    // Re-request the page so the server re-evaluates the version gate.
    window.location.reload();
  }

  return (
    <div className="flex min-h-svh flex-col items-center justify-center bg-gradient-to-b from-brand-muted via-background to-background px-6 py-12">
      <div className="w-full max-w-sm text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/app-icon.png"
          alt="Tabled"
          width={72}
          height={72}
          className="mx-auto size-18 rounded-2xl shadow-sm"
        />

        <h1 className="mt-6 font-display text-2xl tracking-tight">
          Update required
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This version of the Tabled app is no longer supported. Install the
          latest version to keep taking orders.
        </p>

        <dl className="mt-6 space-y-2 rounded-xl border bg-card p-4 text-left text-sm">
          <div className="flex items-center justify-between gap-4">
            <dt className="text-muted-foreground">Installed</dt>
            <dd className="font-mono">{currentVersion ?? "unknown"}</dd>
          </div>
          <div className="flex items-center justify-between gap-4">
            <dt className="text-muted-foreground">Latest</dt>
            <dd className="font-mono">{latestVersion}</dd>
          </div>
        </dl>

        <div className="mt-6 space-y-2">
          {apkUrl ? (
            <a
              href={apkUrl}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-brand px-6 text-sm font-medium text-brand-foreground hover:bg-brand/90"
            >
              <Download className="size-4" aria-hidden />
              Download update
            </a>
          ) : (
            <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Ask your manager for the latest Tabled app.
            </p>
          )}

          <button
            type="button"
            onClick={checkAgain}
            disabled={checking}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border px-6 text-sm font-medium hover:bg-muted disabled:opacity-60"
          >
            <RefreshCw
              className={`size-4 ${checking ? "animate-spin" : ""}`}
              aria-hidden
            />
            {checking ? "Checking…" : "Check again"}
          </button>
        </div>

        <p className="mt-6 text-xs text-muted-foreground">
          After installing, open Tabled again. Your login and printer settings are
          kept.
        </p>
      </div>
    </div>
  );
}
