/**
 * Android app version policy.
 *
 * The installed app sends `TabledApp/<version>` (and `;code=<versionCode>` from
 * 1.2.0 onwards) in its User-Agent. These helpers decide whether that build is
 * still allowed to use the dashboard.
 *
 * Override per deployment with:
 *   ANDROID_LATEST_APP_VERSION      e.g. "1.3.1"
 *   ANDROID_LATEST_APP_VERSION_CODE e.g. "5"
 *   ANDROID_MIN_APP_VERSION         oldest build still allowed
 *   ANDROID_LATEST_RELEASE_NOTES    short "what's new" text shown in the app
 *   ANDROID_LATEST_APK_SHA256       hex SHA-256 of the release APK (integrity)
 *
 * `ANDROID_MIN_APP_VERSION` defaults to one release behind the latest, so the
 * previous build keeps working while a new APK rolls out.
 */

const LATEST_VERSION = process.env.ANDROID_LATEST_APP_VERSION ?? "1.3.1";
const LATEST_CODE = Number(process.env.ANDROID_LATEST_APP_VERSION_CODE ?? "5");
const MIN_VERSION = process.env.ANDROID_MIN_APP_VERSION ?? "1.2.0";
const MIN_CODE = Number(process.env.ANDROID_MIN_APP_VERSION_CODE ?? "3");

export type AppVersionPolicy = {
  latestVersion: string;
  latestVersionCode: number;
  minVersion: string;
  minVersionCode: number;
  apkUrl: string | null;
  releaseNotes: string;
  apkSha256: string | null;
};

export function getAppVersionPolicy(): AppVersionPolicy {
  return {
    latestVersion: LATEST_VERSION,
    latestVersionCode: Number.isFinite(LATEST_CODE) ? LATEST_CODE : 0,
    minVersion: MIN_VERSION,
    minVersionCode: Number.isFinite(MIN_CODE) ? MIN_CODE : 0,
    apkUrl: process.env.NEXT_PUBLIC_ANDROID_APK_URL?.trim() || null,
    releaseNotes:
      process.env.ANDROID_LATEST_RELEASE_NOTES?.trim() ||
      "Bug fixes and performance improvements.",
    apkSha256: process.env.ANDROID_LATEST_APK_SHA256?.trim().toLowerCase() || null,
  };
}

/** Numeric parts of a "1.2.3" string, or null when it is not a version. */
function parts(version: string): [number, number, number] | null {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version.trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function compareVersions(a: string, b: string): number {
  const pa = parts(a);
  const pb = parts(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  }
  return 0;
}

export type AppUserAgent = { version: string; code: number | null };

/** Reads the Tabled app version from a User-Agent, or null for browsers. */
export function parseAppUserAgent(userAgent: string | null | undefined): AppUserAgent | null {
  if (!userAgent) return null;
  const match = /TabledApp\/(\d+\.\d+\.\d+)(?:;code=(\d+))?/.exec(userAgent);
  if (!match) return null;
  return {
    version: match[1],
    code: match[2] ? Number(match[2]) : null,
  };
}

export function isAppOutdated(userAgent: string | null | undefined): boolean {
  const app = parseAppUserAgent(userAgent);
  if (!app) return false;
  return compareVersions(app.version, MIN_VERSION) < 0;
}
