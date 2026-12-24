import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { currentSheetDb } from "@/db/sheets";
import { schema } from "@/db";
import { GET, POST } from "@/app/api/config/follow-ups/route";
import { POST as confirm } from "@/app/api/me/[token]/confirm/route";
import { DEFAULT_FOLLOW_UPS, confirmFollowUps, getFollowUpSchedule, hasConfirmedFollowUps, planFollowUps, runFollowUps, setFollowUpSchedule, validFollowUpMinutes } from "@/lib/services/follow-ups";
import { FOLLOW_UP_STEPS } from "@/lib/domain/follow-up-content";
import { allowedOwnerMailContent, type SendEmailInput, type SendEmailResult } from "@/lib/email/local";
import { checkClaimsByRules } from "@/lib/domain/rules";
import { isPublicPath } from "@/lib/founder-auth";
import { fakeSheet } from "./helpers/sheet";

const MINUTE = 60_000;
const confirmedAt = new Date("2026-12-24T09:00:00.000Z"); // 14:30 IST, far from the sleep window
const at = (minutes: number) => new Date(confirmedAt.getTime() + minutes * MINUTE);
const activation = "private_activation_123", token = "syntheticToken1234";

function sender(result: Partial<SendEmailResult> = {}) {
  return vi.fn(async (_input: SendEmailInput): Promise<SendEmailResult> => ({ deliveryStatus: "sent", note: "Accepted.", ...result }));
}
async function person(overrides: Partial<typeof schema.leads.$inferInsert> = {}) {
  const db = currentSheetDb(), id = overrides.id ?? "lead1";
  await db.insert(schema.leads).values({ id, name: "Synthetic person", publicToken: token, referralCode: "ref-" + id, email: id + "@example.org", emailConsent: true, route: "archetype_nurture", bedtime: "23:00", archetype: "overthinker", ...overrides });
  const [lead] = await db.select().from(schema.leads).where(eq(schema.leads.id, id));
  return lead;
}
const followUps = async () => (await currentSheetDb().select().from(schema.messages)).filter((m) => m.kind.startsWith("follow_up_")).sort((a, b) => a.id.localeCompare(b.id));
const inScope = (work: () => Promise<void>) => fakeSheet().write(work);

beforeEach(() => {
  const env = { SOO_DATABASE_MODE: "sheets", SOO_EMAIL_MODE: "apps_script_owner", SOO_MAILAPP_OWNER_EMAIL: "owner@example.org", EMAIL_ALLOWLIST: "owner@example.org", SOO_MAILAPP_ACTIVATION_ID: activation, SOO_MAILAPP_DEMO_SECRET: "a".repeat(64), APP_URL: "https://soo-rich.vercel.app" };
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
});
afterEach(() => { vi.unstubAllEnvs(); });

describe("follow-up schedule", () => {
  it("defaults to ten minutes and accepts only bounded, spaced delays", () => {
    expect(DEFAULT_FOLLOW_UPS).toEqual({ enabled: true, minutes: [10] });
    for (const good of [[10], [480, 720], [10, 20, 30], [1440]]) expect(validFollowUpMinutes(good)).toBe(true);
    for (const bad of [[], [5], [10, 15], [720, 480], [1441], [10.5], ["10"], [10, 20, 30, 40], null]) expect(validFollowUpMinutes(bad)).toBe(false);
  });
  it("uses fixed texts that pass the claims check and the mail content check", () => {
    for (const step of FOLLOW_UP_STEPS) {
      const text = `${step.body("overthinker")}\n\nYour sleep journey: https://soo-rich.vercel.app/result/${token}\nUnsubscribe anytime: https://soo-rich.vercel.app/unsubscribe/${token}`;
      expect(checkClaimsByRules(step.body("overthinker")).passed).toBe(true);
      expect(allowedOwnerMailContent(step.subject, text)).toBe(true);
    }
  });
  it("only a founder can read or change it; a confirmation freezes the times and is counted once", () => inScope(async () => {
    const url = "https://admin-soo-rich.vercel.app/api/config/follow-ups";
    const post = (body: unknown, founder = true) => POST(new Request(url, { method: "POST", headers: founder ? { "x-soo-founder": "1" } : {}, body: JSON.stringify(body) }));
    expect(isPublicPath("/api/config/follow-ups", "GET")).toBe(false);
    expect((await GET(new Request(url))).status).toBe(401);
    expect((await post({ enabled: true, minutes: [480, 720] }, false)).status).toBe(401);
    expect((await post({ enabled: true, minutes: [1] })).status).toBe(400);
    expect((await post({ enabled: true, minutes: [480, 720] })).status).toBe(200);
    expect(await getFollowUpSchedule()).toEqual({ enabled: true, minutes: [480, 720] });

    const lead = await person();
    const press = (value: string) => confirm(new Request(`https://soo-rich.vercel.app/api/me/${token}/confirm`, { method: "POST", body: new URLSearchParams({ confirm: value }) }), { params: Promise.resolve({ token }) });
    expect((await press("no")).status).toBe(400);
    expect((await press("yes")).status).toBe(303);
    const planned = (await followUps()).map((m) => m.scheduledFor);
    await setFollowUpSchedule({ enabled: true, minutes: [10] });
    expect((await press("yes")).status).toBe(303);
    expect(planned).toHaveLength(2);
    expect((await followUps()).map((m) => m.scheduledFor)).toEqual(planned);
    const events = await currentSheetDb().select().from(schema.events).where(eq(schema.events.leadId, lead.id));
    expect(events.filter((e) => e.eventType === "double_opt_in_confirmed")).toHaveLength(1);
  }), 60_000);
  it("still honours a confirmation recorded by the earlier hours-based schedule, without enrolling it again", () => inScope(async () => {
    const lead = await person({ doubleOptInConfirmed: true });
    await currentSheetDb().insert(schema.events).values({ leadId: lead.id, eventType: "double_opt_in_confirmed", actor: "lead", summary: "Earlier", detailJson: { nuggetHours: [8, 12] } });
    expect(await hasConfirmedFollowUps(lead.id)).toBe(true);
    expect(await planFollowUps(at(10_000))).toEqual([]);
  }), 60_000);
});

describe("follow-up delivery", () => {
  it("sends once, ten minutes after confirmation, under the recorded permission", () => inScope(async () => {
    const lead = await person(), send = sender();
    await currentSheetDb().insert(schema.systemConfig).values({ key: "mail_demo_grant_" + lead.id, valueJson: { activation_id: activation } });
    await confirmFollowUps(lead, confirmedAt);
    expect(await runFollowUps({ now: at(9), sender: send })).toMatchObject({ attempted: 0 });
    expect(await runFollowUps({ now: at(10), sender: send })).toMatchObject({ attempted: 1, sent: 1 });
    expect(await runFollowUps({ now: at(15), sender: send })).toMatchObject({ attempted: 0 });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({ to: lead.email, demoActivationId: activation });
    expect(send.mock.calls[0][0].text).toContain("/unsubscribe/" + token);
    expect((await followUps())[0]).toMatchObject({ deliveryStatus: "sent" });
  }), 60_000);
  it("an opt-out before the due time stops it for good", () => inScope(async () => {
    const lead = await person(), send = sender();
    await confirmFollowUps(lead, confirmedAt);
    await currentSheetDb().update(schema.leads).set({ unsubscribedAt: at(5), marketingPaused: true, emailConsent: false }).where(eq(schema.leads.id, lead.id));
    expect(await runFollowUps({ now: at(10), sender: send })).toMatchObject({ attempted: 0, skipped: 1 });
    expect((await followUps())[0]).toMatchObject({ deliveryStatus: "skipped_stopped", deliveryNote: "Stopped: they opted out." });
    expect(send).not.toHaveBeenCalled();
  }), 60_000);
  it("a pause, by schedule or by person, holds the note; quiet hours defer it; a day late is too late", () => inScope(async () => {
    const lead = await person(), send = sender(), db = currentSheetDb();
    await confirmFollowUps(lead, confirmedAt);
    await setFollowUpSchedule({ enabled: false, minutes: [10] });
    expect(await planFollowUps(at(10))).toEqual([]);
    await setFollowUpSchedule({ enabled: true, minutes: [10] });
    await db.update(schema.leads).set({ marketingPaused: true, pauseReason: "Paused by founder" }).where(eq(schema.leads.id, lead.id));
    expect(await planFollowUps(at(10))).toEqual([]);
    await db.update(schema.leads).set({ marketingPaused: false, pauseReason: null }).where(eq(schema.leads.id, lead.id));
    expect(await planFollowUps(new Date("2026-12-24T18:00:00.000Z"))).toEqual([]); // 23:30 IST, after bedtime
    expect(await runFollowUps({ now: at(10 + 24 * 60 + 1), sender: send })).toMatchObject({ skipped: 1 });
    expect(send).not.toHaveBeenCalled();
  }), 60_000);
  it("retries only a refusal that happened before any delivery attempt, at most three times", () => inScope(async () => {
    const lead = await person(), refused = sender({ deliveryStatus: "failed", retrySafe: true, note: "Not sent: today's sending limit is used up." });
    await confirmFollowUps(lead, confirmedAt);
    for (const minute of [10, 15, 71, 75, 132]) await runFollowUps({ now: at(minute), sender: refused });
    expect(refused).toHaveBeenCalledTimes(3);
    expect(await runFollowUps({ now: at(200), sender: refused })).toMatchObject({ skipped: 1 });
    expect((await followUps())[0].deliveryStatus).toBe("failed");
  }), 60_000);
  it("never retries an unknown outcome or an interrupted attempt", () => inScope(async () => {
    const lead = await person(), unknown = sender({ deliveryStatus: "failed", note: "Not confirmed." });
    await confirmFollowUps(lead, confirmedAt);
    await runFollowUps({ now: at(10), sender: unknown });
    await runFollowUps({ now: at(80), sender: unknown });
    expect(unknown).toHaveBeenCalledTimes(1);
    const other = await person({ id: "lead2", publicToken: "anotherToken12345" });
    await confirmFollowUps(other, confirmedAt);
    await currentSheetDb().update(schema.messages).set({ deliveryStatus: "sending" }).where(eq(schema.messages.leadId, other.id));
    await runFollowUps({ now: at(80), sender: unknown });
    expect(unknown).toHaveBeenCalledTimes(1);
    expect((await followUps()).map((m) => m.deliveryStatus)).toEqual(["failed", "failed"]);
  }), 60_000);
});
