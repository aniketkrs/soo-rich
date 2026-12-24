// Founder sign-in: one password from FOUNDER_PASSWORD, kept in a signed, HttpOnly cookie.
// Locally with no password set, the founder screens stay open as before (only the Mac can reach them).
// On a deployment with no password set, the founder screens stay closed.
import { isDeployed } from "@/lib/deploy";

export const FOUNDER_COOKIE = "soo_founder";
export const FOUNDER_SESSION_SECONDS = 12 * 60 * 60;

export type FounderGate = "open" | "password" | "closed";

export function founderPassword(): string | undefined {
  const p = process.env.FOUNDER_PASSWORD;
  return p && p.length > 0 ? p : undefined;
}

/** open: no password needed (local only). password: sign-in needed. closed: deployed with no password set. */
export function founderGate(): FounderGate {
  if (founderPassword()) return "password";
  return isDeployed() ? "closed" : "open";
}

function secret(): string {
  // A separate FOUNDER_SESSION_SECRET is optional; without it the password itself signs the cookie,
  // so changing the password signs everyone out.
  return (process.env.FOUNDER_SESSION_SECRET || "") + "|" + (founderPassword() || "");
}

const enc = new TextEncoder();

async function hmac(message: string, key = secret()): Promise<string> {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(message)));
  let out = "";
  for (const b of sig) out += b.toString(16).padStart(2, "0");
  return out;
}

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Compares the typed password without leaking its length or content through timing. */
export async function passwordMatches(typed: string): Promise<boolean> {
  const real = founderPassword();
  if (!real) return false;
  const [a, b] = await Promise.all([hmac("pw:" + typed, "compare"), hmac("pw:" + real, "compare")]);
  return sameText(a, b);
}

export async function makeSessionValue(now = Date.now()): Promise<string> {
  const exp = Math.floor(now / 1000) + FOUNDER_SESSION_SECONDS;
  return exp + "." + (await hmac("founder:" + exp));
}

export async function sessionIsValid(value: string | undefined | null, now = Date.now()): Promise<boolean> {
  if (!value || !founderPassword()) return false;
  const [expText, sig] = value.split(".");
  const exp = Number(expText);
  if (!Number.isInteger(exp) || !sig || exp * 1000 < now) return false;
  return sameText(sig, await hmac("founder:" + exp));
}

/** Whether this request may see founder screens and data. */
export async function isFounderRequest(cookieValue: string | undefined | null): Promise<boolean> {
  const gate = founderGate();
  if (gate === "open") return true;
  if (gate === "closed") return false;
  return sessionIsValid(cookieValue);
}

/** Only same-site paths, so the sign-in page can't be used to send someone elsewhere. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/dashboard";
  return next;
}

// ---- Which paths belong to whom. Anything not listed as public is founder-only. ----

const PUBLIC_PAGES = [/^\/$/, /^\/result\/[^/]+\/?$/, /^\/confirm\/[^/]+\/?$/, /^\/unsubscribe\/[^/]+\/?$/, /^\/founder-login\/?$/];
const STATIC_FILE = /^\/(?!api\/)[^?#]*\.(svg|png|jpe?g|webp|gif|ico|woff2?|ttf|txt|webmanifest|xml)$/i;

export function isPublicPath(pathname: string, method: string): boolean {
  if (pathname.startsWith("/_next/")) return true;
  if (STATIC_FILE.test(pathname)) return true;
  if (PUBLIC_PAGES.some((r) => r.test(pathname))) return true;
  const m = method.toUpperCase();
  if (pathname === "/api/leads" && m === "POST") return true; // the sign-up itself
  if (/^\/api\/me\/[^/]+(\/reply)?\/?$/.test(pathname)) return true;
  if (/^\/api\/me\/[^/]+\/confirm\/?$/.test(pathname) && m === "POST") return true; // a person's own result, by their private link
  if (pathname === "/api/completion" && m === "POST") return true; // quiz completion counter
  if (/^\/api\/card\/[^/]+\/?$/.test(pathname) && (m === "GET" || m === "HEAD")) return true; // share card image
  if (pathname === "/api/connections" && (m === "GET" || m === "HEAD")) return true; // reduced view for the AI consent box
  if (pathname === "/api/founder-login" || pathname === "/api/founder-logout") return true;
  return false;
}
