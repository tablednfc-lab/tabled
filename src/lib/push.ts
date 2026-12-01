import "server-only";
import { createSign } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "./db";
import { deviceTokens } from "./db/schema";

type ServiceAccount = {
  projectId: string;
  clientEmail: string;
  privateKey: string;
};

type PushPayload = {
  title: string;
  body: string;
  path: string;
};

/**
 * Firebase Cloud Messaging is optional. When the three service-account
 * environment variables are absent the app keeps working and every push call
 * becomes a silent no-op.
 */
function getServiceAccount(): ServiceAccount | null {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const rawKey = process.env.FIREBASE_PRIVATE_KEY;
  if (!projectId || !clientEmail || !rawKey) return null;
  return {
    projectId,
    clientEmail,
    privateKey: rawKey.replace(/\\n/g, "\n"),
  };
}

export function isPushConfigured(): boolean {
  return getServiceAccount() !== null;
}

let cachedAccessToken: { value: string; expiresAt: number } | null = null;

async function getAccessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedAccessToken && cachedAccessToken.expiresAt - 60 > now) {
    return cachedAccessToken.value;
  }

  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "RS256", typ: "JWT" });
  const claim = encode({
    iss: sa.clientEmail,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  });
  const unsigned = `${header}.${claim}`;
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  const signature = signer.sign(sa.privateKey).toString("base64url");
  const assertion = `${unsigned}.${signature}`;

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!response.ok) {
    throw new Error(`FCM token request failed (${response.status})`);
  }
  const data = (await response.json()) as {
    access_token: string;
    expires_in?: number;
  };
  cachedAccessToken = {
    value: data.access_token,
    expiresAt: now + (data.expires_in ?? 3600),
  };
  return cachedAccessToken.value;
}

async function sendToToken(
  sa: ServiceAccount,
  accessToken: string,
  token: string,
  payload: PushPayload,
): Promise<boolean> {
  const response = await fetch(
    `https://fcm.googleapis.com/v1/projects/${sa.projectId}/messages:send`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: {
          token,
          notification: { title: payload.title, body: payload.body },
          data: { path: payload.path },
          android: {
            priority: "high",
            notification: {
              channel_id: "orders",
              icon: "ic_notification",
              sound: "default",
            },
          },
        },
      }),
    },
  );
  if (response.ok) return true;

  // 404 / UNREGISTERED means the token is dead; drop it so we stop retrying.
  if (response.status === 404) {
    await db.delete(deviceTokens).where(eq(deviceTokens.token, token));
  }
  return false;
}

/** Fire-and-forget push to every device registered for a restaurant. */
export async function sendOrderPush(
  restaurantId: string,
  payload: PushPayload,
): Promise<void> {
  const sa = getServiceAccount();
  if (!sa) return;

  try {
    const rows = await db
      .select({ token: deviceTokens.token })
      .from(deviceTokens)
      .where(eq(deviceTokens.restaurantId, restaurantId));
    if (rows.length === 0) return;

    const accessToken = await getAccessToken(sa);
    await Promise.all(
      rows.map((row) =>
        sendToToken(sa, accessToken, row.token, payload).catch(() => false),
      ),
    );
  } catch (error) {
    console.error("Failed to send order push", error);
  }
}
