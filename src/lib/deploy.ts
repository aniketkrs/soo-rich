// Where the app is running: on Aniket's Mac (127.0.0.1:3417) or on a deployment such as Vercel.

export const LOCAL_HOSTS = ["127.0.0.1:3417", "localhost:3417"] as const;

/** True on Vercel (it sets VERCEL=1) or when SOO_DEPLOYED=1 marks another hosted copy. */
export function isDeployed(): boolean {
  return process.env.VERCEL === "1" || process.env.SOO_DEPLOYED === "1";
}

export function onVercel(): boolean {
  return process.env.VERCEL === "1";
}

function hostOf(value: string | undefined): string | undefined {
  const v = value?.trim();
  if (!v) return undefined;
  try {
    return new URL(/^https?:\/\//i.test(v) ? v : "https://" + v).host.toLowerCase();
  } catch {
    return undefined;
  }
}

/** The deployment's own addresses, from Vercel's system variables and the optional APP_URL / ALLOWED_HOSTS. */
export function deploymentHosts(): string[] {
  const list = [
    hostOf(process.env.APP_URL),
    hostOf(process.env.VERCEL_PROJECT_PRODUCTION_URL),
    hostOf(process.env.VERCEL_BRANCH_URL),
    hostOf(process.env.VERCEL_URL),
    ...(process.env.ALLOWED_HOSTS || "").split(",").map((h) => hostOf(h)),
  ];
  return [...new Set(list.filter((h): h is string => !!h))];
}

export function isLocalHost(host: string | null | undefined): boolean {
  return !!host && (LOCAL_HOSTS as readonly string[]).includes(host.toLowerCase());
}

/**
 * Hosts the app answers on. Locally only the Mac's own address, which keeps the DNS-rebinding guard.
 * On Vercel the platform only routes this project's own domains to it, so the request's host is its own.
 */
export function isAllowedHost(host: string | null | undefined): boolean {
  if (!host) return false;
  const h = host.toLowerCase();
  if (isLocalHost(h)) return true;
  if (deploymentHosts().includes(h)) return true;
  return onVercel();
}

// ---- Two addresses on one deployment: the user side and the founder (admin) side. ----

export const DEFAULT_ADMIN_HOST = "admin-soo-rich.vercel.app";
export const DEFAULT_USER_URL = "https://soo-rich.vercel.app";

/** The founder side's own address on a deployment. ADMIN_HOST changes it. */
export function adminHost(): string {
  return hostOf(process.env.ADMIN_HOST) || DEFAULT_ADMIN_HOST;
}

/** SPLIT_HOSTS=off serves both sides on every address again, as before. */
export function hostSplitOn(): boolean {
  return process.env.SPLIT_HOSTS !== "off";
}

export type Side = "both" | "admin" | "user";

/** Which side a request's address serves. The Mac serves both on 127.0.0.1:3417. */
export function sideFor(host: string | null | undefined): Side {
  if (!host || isLocalHost(host) || !hostSplitOn()) return "both";
  return host.toLowerCase() === adminHost() ? "admin" : "user";
}

/** The address used in emails, share cards and links: always the user side, never the admin address. */
export function appBaseUrl(requestOrigin?: string | null): string {
  const explicit = process.env.APP_URL?.trim();
  if (explicit) return (/^https?:\/\//i.test(explicit) ? explicit : "https://" + explicit).replace(/\/+$/, "");
  if (requestOrigin) {
    try {
      const u = new URL(requestOrigin);
      if (sideFor(u.host) === "admin") return userSideUrl();
      // A deployment is always served over https, even if a proxy in front reports http.
      if (isAllowedHost(u.host)) return isLocalHost(u.host) ? u.origin : "https://" + u.host;
    } catch {}
  }
  const vercelHost =
    process.env.VERCEL_ENV === "production"
      ? process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL
      : process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL;
  if (isDeployed() && vercelHost && sideFor(hostOf(vercelHost)) !== "admin") return "https://" + hostOf(vercelHost);
  if (isDeployed()) return userSideUrl();
  return "http://127.0.0.1:3417";
}

/** The user side's address when the request came in on the admin address. */
function userSideUrl(): string {
  const prod = hostOf(process.env.VERCEL_PROJECT_PRODUCTION_URL);
  return prod && sideFor(prod) !== "admin" ? "https://" + prod : DEFAULT_USER_URL;
}

/** This request's own address: http for the Mac, https for a deployment (whatever a proxy in front reports). */
export function requestOrigin(req: Request): string {
  const host = req.headers.get("host");
  if (!host) return new URL(req.url).origin;
  return (isLocalHost(host) ? "http://" : "https://") + host;
}
