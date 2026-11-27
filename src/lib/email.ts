import "server-only";

const RESEND_ENDPOINT = "https://api.resend.com/emails";

// Sender for every Tabled email. Must be on the verified Resend domain
// (tabled.co.in). Set EMAIL_FROM to override; there is intentionally no
// sandbox/onboarding fallback.
export const DEFAULT_EMAIL_FROM = "Tabled <noreply@tabled.co.in>";

export type EmailResult =
  | { ok: true; id: string | null }
  | { ok: false; reason: "not-configured" | "send-failed"; message: string };

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function codeEmailHtml({
  heading,
  intro,
  note,
  preview,
  otp,
  expiresMinutes,
}: {
  heading: string;
  intro: string;
  note: string;
  preview: string;
  otp: string;
  expiresMinutes: number;
}) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${escapeHtml(heading)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f5f3ef;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preview)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f5f3ef;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background-color:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e7e2da;">
            <tr>
              <td style="background-color:#c15627;padding:22px 28px;">
                <span style="font-size:20px;font-weight:700;letter-spacing:-0.02em;color:#ffffff;">Tabled</span>
              </td>
            </tr>
            <tr>
              <td style="padding:32px 28px 8px 28px;">
                <h1 style="margin:0;font-size:22px;line-height:1.3;color:#1c1917;">${escapeHtml(heading)}</h1>
                <p style="margin:12px 0 0 0;font-size:15px;line-height:1.6;color:#57534e;">
                  ${intro}
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:24px 28px;">
                <div style="background-color:#fdf1ea;border:1px solid #f2d7c6;border-radius:12px;padding:20px;text-align:center;">
                  <p style="margin:0 0 6px 0;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:#9a6a4f;">Your code</p>
                  <p style="margin:0;font-size:36px;line-height:1.1;font-weight:700;letter-spacing:0.28em;color:#1c1917;font-family:'Courier New',Courier,monospace;">${otp}</p>
                </div>
                <p style="margin:16px 0 0 0;font-size:14px;line-height:1.6;color:#57534e;text-align:center;">
                  This code expires in <strong>${expiresMinutes} minutes</strong> and can only be used once.
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:0 28px 28px 28px;">
                <div style="border-top:1px solid #eee9e1;padding-top:16px;">
                  <p style="margin:0;font-size:13px;line-height:1.6;color:#78716c;">
                    ${escapeHtml(note)}
                  </p>
                </div>
              </td>
            </tr>
            <tr>
              <td style="background-color:#faf8f5;padding:16px 28px;border-top:1px solid #eee9e1;">
                <p style="margin:0;font-size:12px;line-height:1.6;color:#a8a29e;">
                  Tabled · QR menus and table ordering for restaurants
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function codeEmailText({
  heading,
  intro,
  note,
  otp,
  expiresMinutes,
}: {
  heading: string;
  intro: string;
  note: string;
  otp: string;
  expiresMinutes: number;
}) {
  return [
    heading,
    "",
    intro.replace(/<[^>]+>/g, ""),
    "",
    `    ${otp}`,
    "",
    `This code expires in ${expiresMinutes} minutes and can only be used once.`,
    "",
    note,
    "",
    "— Tabled",
  ].join("\n");
}

export function emailIsConfigured() {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

async function sendEmail({
  to,
  subject,
  html,
  text,
}: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<EmailResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      reason: "not-configured",
      message: "Email sending is not configured (RESEND_API_KEY is missing).",
    };
  }

  const from = process.env.EMAIL_FROM?.trim() || DEFAULT_EMAIL_FROM;

  try {
    const response = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: [to], subject, html, text }),
    });

    const payload = (await response.json().catch(() => null)) as
      | { id?: string; message?: string; name?: string }
      | null;

    if (!response.ok) {
      const raw =
        payload?.message ??
        payload?.name ??
        `Resend rejected the request (HTTP ${response.status}).`;
      console.error("Resend send failed", response.status, raw);

      // Translate the most common Resend rejection into something a restaurant
      // owner can act on.
      const message = /verify a domain|testing emails/i.test(raw)
        ? "The sending domain is not verified in Resend, so this email could not be delivered."
        : /invalid `to` field|invalid.*recipient/i.test(raw)
          ? "Resend rejected that recipient address."
          : raw;

      return { ok: false, reason: "send-failed", message };
    }

    return { ok: true, id: payload?.id ?? null };
  } catch (error) {
    console.error("Resend request error", error);
    return {
      ok: false,
      reason: "send-failed",
      message: "We could not reach the email service. Please try again.",
    };
  }
}

export async function sendOtpEmail({
  to,
  name,
  otp,
  expiresMinutes,
}: {
  to: string;
  name: string;
  otp: string;
  expiresMinutes: number;
}): Promise<EmailResult> {
  const safeName = escapeHtml(name);
  const heading = "Verify your email address";
  const intro = `Hi ${safeName}, welcome to Tabled. Enter the code below to confirm your email address and finish setting up your account.`;
  const note =
    "If you did not create a Tabled account, you can safely ignore this email. Never share this code with anyone.";

  return sendEmail({
    to,
    subject: "Verify Your Email Address",
    html: codeEmailHtml({
      heading,
      intro,
      note,
      preview: `Your Tabled verification code is ${otp}. It expires in ${expiresMinutes} minutes.`,
      otp,
      expiresMinutes,
    }),
    text: codeEmailText({
      heading,
      intro,
      note,
      otp,
      expiresMinutes,
    }),
  });
}

export async function sendPasswordResetEmail({
  to,
  name,
  otp,
  expiresMinutes,
}: {
  to: string;
  name: string;
  otp: string;
  expiresMinutes: number;
}): Promise<EmailResult> {
  const safeName = escapeHtml(name);
  const heading = "Reset your password";
  const intro = `Hi ${safeName}, we received a request to reset the password for your Tabled account. Enter the code below to choose a new password.`;
  const note =
    "If you did not ask to reset your password, you can ignore this email — your current password will stay the same. Never share this code with anyone.";

  return sendEmail({
    to,
    subject: "Reset Your Password",
    html: codeEmailHtml({
      heading,
      intro,
      note,
      preview: `Your Tabled password reset code is ${otp}. It expires in ${expiresMinutes} minutes.`,
      otp,
      expiresMinutes,
    }),
    text: codeEmailText({
      heading,
      intro,
      note,
      otp,
      expiresMinutes,
    }),
  });
}
