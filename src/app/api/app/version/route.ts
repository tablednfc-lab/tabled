import { getAppVersionPolicy } from "@/lib/app-version";

export const dynamic = "force-dynamic";

/**
 * Public version manifest the Android app checks on launch. No auth: an app
 * that must update should be able to learn that before signing in.
 */
export function GET() {
  const policy = getAppVersionPolicy();
  return Response.json(
    {
      latestVersion: policy.latestVersion,
      latestVersionCode: policy.latestVersionCode,
      minVersion: policy.minVersion,
      minVersionCode: policy.minVersionCode,
      apkUrl: policy.apkUrl,
    },
    { headers: { "cache-control": "no-store" } },
  );
}
