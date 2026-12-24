import { releaseSheetEmail, reserveSheetEmail, sheetsEnabled, sendSheetOwnerDemoEmail } from "@/db/sheets";
import { FOLLOW_UP_SUBJECTS } from "@/lib/domain/follow-up-content";


export interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
  unsubscribeUrl?: string;
  confirmUrl?: string;
  demoActivationId?: string; // internal-only; never copied from public request
  /** Runs once the reservation (and everything saved before it) is durable, just before the provider is called. */
  onReserved?: () => Promise<void> | void;
}

export interface SendEmailResult {
  deliveryStatus: "sent" | "preview_only" | "failed";
  providerMessageId?: string;
  note: string;
  /** True only when the provider refused before attempting delivery for a reason that passes on its own. */
  retrySafe?: boolean;
}

/** Plain founder-facing reasons for the script's refusal codes. None of these reached a mailbox. */
const REFUSED_BEFORE_SENDING: Record<string, { note: string; retrySafe?: boolean }> = {
  mail_quota: { note: "Not sent: today's sending limit is used up.", retrySafe: true },
  mail_provider_unavailable: { note: "Not sent: Google mail was unavailable.", retrySafe: true },
  busy: { note: "Not sent: the mail script was busy.", retrySafe: true },
  read_quota: { note: "Not sent: the private Sheet was rate limited.", retrySafe: true },
  read_transient: { note: "Not sent: the private Sheet was unavailable.", retrySafe: true },
  conflict: { note: "Not sent: the record changed before the send.", retrySafe: true },
  mail_activation_quota: { note: "Not sent: this demo's recipient limit is used up." },
  mail_activation_required: { note: "Not sent: the mail script's activation ID does not match the app." },
  mail_private_demo_required: { note: "Not sent: no sending permission is recorded for this person." },
  mail_owner_only: { note: "Not sent: the installed mail script allows this message for the owner only." },
  mail_not_eligible: { note: "Not sent: consent or journey status does not allow it." },
  mail_invalid: { note: "Not sent: the installed mail script does not recognise this message. Redeploy scripts/sheets/Code.gs." },
  mail_fence_missing: { note: "Not sent: the duplicate guard was missing." },
  mail_followup_quota: { note: "Not sent: this person already had the maximum follow-ups." },
};
const ALREADY_ATTEMPTED = new Set(["mail_already_reserved", "mail_recipient_already_reserved"]);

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
  live?: boolean;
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
              <span style="font-size:13px;letter-spacing:0.18em;text-transform:uppercase;color:#F3CD87;font-weight:600;">${params.live ? "SOO RICH · CONCEPT DEMO" : "SOO RICH · LOCAL PREVIEW"}</span>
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

/** MailApp remains opt-in, restrictive and entirely separate from the Brevo default. */
const singleEmail=/^[a-z0-9.!#$%&'+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
export function ownerMailAppAddress(env:Record<string,string|undefined>=process.env):string|null{
  if(env.SOO_EMAIL_MODE!=="apps_script_owner"||env.SOO_DATABASE_MODE!=="sheets")return null;
  const owner=(env.SOO_MAILAPP_OWNER_EMAIL||"").trim().toLowerCase();
  const allowlist=(env.EMAIL_ALLOWLIST||"").split(",").map(v=>v.trim().toLowerCase()).filter(Boolean);
  if(!singleEmail.test(owner)||!allowlist.includes(owner))return null;
  const configured=env.SOO_MAILAPP_ALLOWED_EMAILS?.trim()?env.SOO_MAILAPP_ALLOWED_EMAILS.split(",").map(v=>v.trim().toLowerCase()):[owner];
  if(configured.length<1||configured.length>2||new Set(configured).size!==configured.length||!configured.includes(owner)||configured.some(v=>!singleEmail.test(v)||!allowlist.includes(v)))return null;
  return owner;
}
/** A second explicitly configured address may receive only the transactional quiz result. */
export function permittedMailAppRecipient(to:string,subject:string,env:Record<string,string|undefined>=process.env){
  const owner=ownerMailAppAddress(env),recipient=to.trim().toLowerCase();
  if(!owner)return false;
  if(recipient===owner)return true;
  return !!env.SOO_MAILAPP_ALLOWED_EMAILS?.split(",").map(v=>v.trim().toLowerCase()).includes(recipient)
      && /^(?:Your Soo Rich archetype: [^\r\n]{1,100}|Your city waitlist|Your sleep check)$/.test(subject);
}
function isFollowUpSubject(subject:string){return (FOLLOW_UP_SUBJECTS as readonly string[]).includes(subject);}
export function allowedOwnerMailContent(subject:string,text:string){
  if(!isFollowUpSubject(subject)&&!/^(?:Owner demo retry: )?Your Soo Rich archetype: [^\r\n]{1,100}$|^Your city waitlist$|^Your sleep check$|^Your evening nugget [123]$/.test(subject)||subject.length>150||text.length>8000)return false;
  const links=text.match(/https?:\/\/[^\s]+/g)||[];
  return links.length>=2 && links.every(link=>/^https:\/\/soo-rich\.vercel\.app\/(?:result|confirm|unsubscribe)\/[A-Za-z0-9_-]{8,128}$/.test(link))
    && links.some(link=>link.includes("/result/"))&&links.some(link=>link.includes("/unsubscribe/"));
}
/** True when the selected provider is configured (never in tests). */
export function realEmailOn() {
  const mode=process.env.SOO_EMAIL_MODE?.trim()||"brevo";
  return process.env.NODE_ENV !== "test" && (mode === "apps_script_owner" ? !!ownerMailAppAddress() : mode==="brevo" && !!process.env.BREVO_API_KEY && !!process.env.BREVO_SENDER_EMAIL);
}

/** Optional safety list for testing: EMAIL_ALLOWLIST="me@x.com,delivered@resend.dev". Empty means anyone who signed up. */
function allowed(to: string) {
  const list = (process.env.EMAIL_ALLOWLIST || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  return !list.length || list.includes(to.trim().toLowerCase());
}

/**
 * Sends through Brevo's transactional email API when it is switched on.
 * Otherwise, or on any failure, it keeps the local preview so the demo never breaks.
 */
export async function sendEmail(input: SendEmailInput & { journeyUrl?: string }): Promise<SendEmailResult> {
  if (!realEmailOn()) return saveEmailPreview(input);
  if (sheetsEnabled() && !(process.env.EMAIL_ALLOWLIST || "").trim()) return { deliveryStatus: "preview_only", note: "Shared sheet demo requires an explicit email allowlist." };
  const ownerMode=process.env.SOO_EMAIL_MODE==="apps_script_owner";
  const activation=process.env.SOO_MAILAPP_ACTIVATION_ID||"";
  const ordinaryResult=/^(?:Your Soo Rich archetype: [^\r\n]{1,100}|Your city waitlist|Your sleep check)$/.test(input.subject);
  // With an activation configured, a scorecard needs a recorded grant. So does a follow-up to anyone but the owner.
  const toOwner=input.to.trim().toLowerCase()===ownerMailAppAddress();
  const dynamic=ownerMode&&!!activation&&(ordinaryResult||(isFollowUpSubject(input.subject)&&!toOwner));
  const inviteVerified=dynamic&&input.demoActivationId===activation;
  if(dynamic&&!inviteVerified)return {deliveryStatus:"preview_only",note:"Preview only: this address has no sending permission in this demo."};
  if(!inviteVerified&&!allowed(input.to))return {deliveryStatus:"preview_only",note:"Address not on EMAIL_ALLOWLIST. Preview saved only."};
  if(ownerMode && ((!inviteVerified&&!permittedMailAppRecipient(input.to,input.subject))||!allowedOwnerMailContent(input.subject,input.text)))return {deliveryStatus:"preview_only",note:"MailApp demo permits only explicitly listed transactional results and owner nuggets."};
  if (!(await reserveSheetEmail(ownerMode?input.to.trim().toLowerCase():input.to,input.subject,input.text))) return {deliveryStatus:"preview_only",note:"Identical email already reserved; no duplicate send."};
  await input.onReserved?.();
  if(ownerMode){
    const to=input.to.trim().toLowerCase();
    try {
      const {accepted,code}=await sendSheetOwnerDemoEmail({to,subject:input.subject,text:input.text,activationId:inviteVerified?activation:undefined});
      if(accepted)return {deliveryStatus:"sent",note:"Accepted by Google MailApp; inbox receipt not verified."};
      if(ALREADY_ATTEMPTED.has(code))return {deliveryStatus:"preview_only",note:"An email was already sent to this address in this demo; no duplicate."};
      const refusal=REFUSED_BEFORE_SENDING[code];
      if(refusal){
        await releaseSheetEmail(to,input.subject,input.text);
        return {deliveryStatus:"failed",...refusal};
      }
    } catch { /* the outcome is unknown, handled below */ }
    return {deliveryStatus:"failed",note:"Google MailApp did not confirm the send. Not retried, because it may have gone out."};
  }
  const html = input.html ?? buildSooRichEmailHtml({ subject: input.subject, body: input.text.split("\n\nYour sleep journey")[0], unsubscribeUrl: input.unsubscribeUrl, confirmUrl: input.confirmUrl, journeyUrl: input.journeyUrl, live: true });
  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: { "api-key": process.env.BREVO_API_KEY!, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { email: process.env.BREVO_SENDER_EMAIL, name: process.env.BREVO_SENDER_NAME || "Soo Rich (concept demo)" },
        to: [{ email: input.to }],
        subject: input.subject,
        htmlContent: html,
        textContent: input.text,
        headers: input.unsubscribeUrl ? { "List-Unsubscribe": `<${input.unsubscribeUrl}>` } : undefined,
      }),
    });
    if (!res.ok) return { deliveryStatus: "failed", note: `Brevo refused the email (${res.status}). Preview saved only.` };
    const json = (await res.json().catch(() => ({}))) as { messageId?: string };
    return { deliveryStatus: "sent", providerMessageId: json.messageId, note: "Sent by email through Brevo." };
  } catch {
    return { deliveryStatus: "failed", note: "Brevo could not be reached. Preview saved only." };
  }
}
