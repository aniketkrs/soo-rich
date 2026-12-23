

export interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
  unsubscribeUrl?: string;
  confirmUrl?: string;
}

export interface SendEmailResult {
  deliveryStatus: "sent" | "preview_only" | "failed";
  providerMessageId?: string;
  note: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function buildSooRichEmailHtml(params: {
  subject: string;
  body: string;
  unsubscribeUrl?: string;
  confirmUrl?: string;
  journeyUrl?: string;
}): string {
  const paragraphs = params.body
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px 0;line-height:1.65;color:#FFF6E7;font-size:15px;">${escapeHtml(p).replaceAll("\n", "<br/>")}</p>`)
    .join("");

  const ctaHtml = params.confirmUrl
    ? `<p style="margin:22px 0;"><a href="${escapeHtml(params.confirmUrl)}" style="display:inline-block;background:#F3CD87;color:#0C0A21;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:999px;font-size:14px;">Confirm email updates</a></p>`
    : params.journeyUrl
      ? `<p style="margin:22px 0;"><a href="${escapeHtml(params.journeyUrl)}" style="display:inline-block;background:#F3CD87;color:#0C0A21;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:999px;font-size:14px;">Open your sleep journey</a></p>`
      : "";

  const unsubHtml = params.unsubscribeUrl
    ? `<a href="${escapeHtml(params.unsubscribeUrl)}" style="color:#CBC6DE;text-decoration:underline;">Unsubscribe in one tap</a>`
    : "Unsubscribe available on your journey page";

  return `<!DOCTYPE html>
<html lang="en">
<head><base target="_top"/><meta name="viewport" content="width=device-width, initial-scale=1"/><meta charset="utf-8" /><title>${escapeHtml(params.subject)}</title></head>
<body style="margin:0;padding:0;background:#0C0A21;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#0C0A21;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#191637;border:1px solid rgba(244,232,214,0.12);border-radius:18px;overflow:hidden;">
          <tr>
            <td style="padding:24px 28px 14px 28px;border-bottom:1px solid rgba(244,232,214,0.08);">
              <span style="font-size:13px;letter-spacing:0.18em;text-transform:uppercase;color:#F3CD87;font-weight:600;">SOO RICH · LOCAL PREVIEW</span>
              <div style="font-size:12px;color:#B1ABC9;margin-top:4px;">For the last hour of your day · Not medicine</div>
            </td>
          </tr>
          <tr>
            <td style="padding:26px 28px;">
              ${paragraphs}
              ${ctaHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;background:#12102C;border-top:1px solid rgba(244,232,214,0.08);font-size:12px;color:#B1ABC9;line-height:1.6;">
              Concept built for Soo Rich by Aniket Kumar. Not an official Soo Rich page.<br/>
              ${unsubHtml}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function saveEmailPreview(input: SendEmailInput): Promise<SendEmailResult> {
  return {deliveryStatus:"preview_only", note:"Saved in the local inbox. No email left this device."};
}
