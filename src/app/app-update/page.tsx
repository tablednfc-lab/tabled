import type { Metadata } from "next";
import { headers } from "next/headers";
import { AppUpdateScreen } from "@/components/app-update-screen";
import { getAppVersionPolicy, parseAppUserAgent } from "@/lib/app-version";

export const metadata: Metadata = { title: "Update Tabled" };
export const dynamic = "force-dynamic";

export default async function AppUpdatePage() {
  const policy = getAppVersionPolicy();
  const app = parseAppUserAgent((await headers()).get("user-agent"));

  return (
    <AppUpdateScreen
      currentVersion={app?.version ?? null}
      latestVersion={policy.latestVersion}
      apkUrl={policy.apkUrl}
    />
  );
}
