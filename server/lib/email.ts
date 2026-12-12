/**
 * Outgoing email over HTTPS.
 *
 * Deliberately NOT SMTP: Railway (Free/Trial/Hobby) and Render (free) block the
 * SMTP ports 25/465/587, so a nodemailer + Gmail setup fails silently there.
 * Email provider HTTP APIs use port 443 like any web request, which every host
 * allows. Configure one provider:
 *
 *   BREVO_API_KEY   Brevo — 300 emails/day free; verify one sender address.
 *   RESEND_API_KEY  Resend — 3,000/month free; needs a verified domain to email
 *                   anyone other than your own account address.
 *   EMAIL_FROM      the verified From address (required)
 *   EMAIL_FROM_NAME display name (default "NSU Lost & Found")
 *   APP_URL         public site address, for links inside the email
 *
 * With none set, email is off and notifications stay in-app only.
 */

export type EmailProvider = "brevo" | "resend";

export function emailProvider(): EmailProvider | null {
  if (!process.env.EMAIL_FROM?.trim()) return null;
  if (process.env.BREVO_API_KEY?.trim()) return "brevo";
  if (process.env.RESEND_API_KEY?.trim()) return "resend";
  return null;
}

export function isEmailConfigured(): boolean {
  return emailProvider() !== null;
}

export interface OutgoingEmail {
  to: string;
  toName?: string;
  subject: string;
  text: string;
  html: string;
}

const SEND_TIMEOUT_MS = 10_000;

/** Sends one email. Throws with the provider's reason when it is refused. */
export async function sendEmail(message: OutgoingEmail): Promise<void> {
  const provider = emailProvider();
  if (!provider) throw new Error("Email is not configured");

  const from = process.env.EMAIL_FROM!.trim();
  const fromName = process.env.EMAIL_FROM_NAME?.trim() || "NSU Lost & Found";

  const request =
    provider === "brevo"
      ? {
          url: "https://api.brevo.com/v3/smtp/email",
          headers: { "api-key": process.env.BREVO_API_KEY!.trim() },
          body: {
            sender: { email: from, name: fromName },
            to: [
              {
                email: message.to,
                ...(message.toName ? { name: message.toName } : {}),
              },
            ],
            subject: message.subject,
            textContent: message.text,
            htmlContent: message.html,
          },
        }
      : {
          url: "https://api.resend.com/emails",
          headers: {
            Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`,
          },
          body: {
            from: `${fromName} <${from}>`,
            to: [message.to],
            subject: message.subject,
            text: message.text,
            html: message.html,
          },
        };

  const response = await fetch(request.url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...request.headers,
    },
    body: JSON.stringify(request.body),
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  });

  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 300);
    throw new Error(`${provider} answered ${response.status}: ${detail}`);
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function appUrl(): string {
  return (process.env.APP_URL?.trim() || "http://localhost:8080").replace(
    /\/+$/,
    "",
  );
}

/** Wraps a notification in a plain, mobile-friendly email. */
export function renderNotificationEmail(input: {
  name: string;
  title: string;
  body: string;
  link: string | null;
}): { subject: string; text: string; html: string } {
  const url = input.link ? `${appUrl()}${input.link}` : appUrl();
  const settingsUrl = `${appUrl()}/settings`;

  const text =
    `Hi ${input.name},\n\n${input.title}\n\n${input.body}\n\nOpen: ${url}\n\n` +
    `— NSU Lost & Found\nTurn these emails off: ${settingsUrl}\n`;

  const html = `<!doctype html>
<html><body style="margin:0;background:#f6f6f6;font-family:system-ui,-apple-system,'Segoe UI',sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
             style="max-width:520px;background:#ffffff;border-radius:12px;border:1px solid #e7e7e7">
        <tr><td style="padding:24px 28px">
          <p style="margin:0 0 4px;font-size:13px;color:#ea580c;font-weight:600">NSU Lost &amp; Found</p>
          <h1 style="margin:0 0 16px;font-size:20px;color:#191919">${escapeHtml(input.title)}</h1>
          <p style="margin:0 0 8px;font-size:15px;color:#333">Hi ${escapeHtml(input.name)},</p>
          <p style="margin:0 0 24px;font-size:15px;line-height:1.5;color:#333">${escapeHtml(input.body)}</p>
          <a href="${escapeHtml(url)}"
             style="display:inline-block;background:#ea580c;color:#ffffff;text-decoration:none;
                    padding:10px 18px;border-radius:8px;font-size:15px;font-weight:600">Open the portal</a>
          <p style="margin:28px 0 0;font-size:12px;color:#666">
            You get this because email notifications are on for your account.
            <a href="${escapeHtml(settingsUrl)}" style="color:#666">Turn them off</a>.
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;

  return { subject: input.title, text, html };
}
