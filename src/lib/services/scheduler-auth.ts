import { createHmac, timingSafeEqual } from "node:crypto";

export const SCHEDULER_PATH = "/api/internal/scheduler";
const VERSION = "soo-rich-scheduler-v1:";
export type SchedulerConfig = { owner: string; secret: string; notBefore: Date };
export function getSchedulerConfig(env: Record<string,string|undefined> = process.env): SchedulerConfig | null {
  if (env.SOO_SCHEDULER_MODE !== "owner_demo" || env.SOO_DATABASE_MODE !== "sheets") return null;
  const owner = (env.SOO_SCHEDULER_OWNER_EMAIL || "").trim().toLowerCase();
  const allowlist = (env.EMAIL_ALLOWLIST || "").split(",").map(v => v.trim().toLowerCase()).filter(Boolean);
  const secret = env.SOO_SCHEDULER_SECRET || "";
  const cutoff = env.SOO_SCHEDULER_NOT_BEFORE || "";
  const notBefore = new Date(cutoff);
  // Only one actual recipient, pre-existing allowlist, fresh explicit activation,
  // and separate random key. Never run against ephemeral storage.
  if (!/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(owner) || !allowlist.includes(owner)
      || !/^[0-9a-f]{64}$/.test(secret) || secret === env.SOO_SHEET_SECRET
      || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(cutoff)
      || !Number.isFinite(notBefore.getTime())) return null;
  return { owner, secret, notBefore };
}
export function makeSchedulerSignature(secret: string, timestamp: string) {
  return createHmac("sha256", secret).update(VERSION + timestamp).digest("hex");
}
export function authorizedSchedulerRequest(request: Request, secret: string, now = Date.now()) {
  if (request.method !== "POST" || request.headers.has("origin") || request.headers.has("sec-fetch-site")) return false;
  const timestamp = request.headers.get("x-soo-scheduler-time") || "";
  const signature = request.headers.get("x-soo-scheduler-signature") || "";
  if (!/^\d{13}$/.test(timestamp) || !/^[0-9a-f]{64}$/.test(signature) || Math.abs(now-Number(timestamp)) > 120_000) return false;
  return timingSafeEqual(Buffer.from(signature, "hex"), Buffer.from(makeSchedulerSignature(secret, timestamp), "hex"));
}
