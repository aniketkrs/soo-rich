import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { proxy } from "@/proxy";
import { currentSheetDb } from "@/db/sheets";
import { schema } from "@/db";
import { getDesk, getLeadFullByToken } from "@/lib/services/pipeline";
import { deliveryWords, followUpWords, stageOf, type LeadRow } from "@/lib/ui/stage";
import { fakeSheet } from "./helpers/sheet";

type NewLead = Partial<typeof schema.leads.$inferInsert> & { id: string };
const person = (lead: NewLead) => ({ name: "Asha", email: lead.id + "@mail.test", publicToken: "token-" + lead.id, referralCode: "ref-" + lead.id, emailConsent: true, route: "archetype_nurture", ...lead });

beforeEach(() => { vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("SOO_DATABASE_MODE", "sheets"); vi.stubEnv("SOO_EMAIL_MODE", "apps_script_owner"); vi.stubEnv("SOO_MAILAPP_OWNER_EMAIL", "owner@mail.test"); vi.stubEnv("EMAIL_ALLOWLIST", "owner@mail.test"); });
afterEach(() => { vi.unstubAllEnvs(); });

describe("founder desk", () => {
  it("counts every sign-up once, keeps blocked and test people out of qualified, and says why someone was blocked", () => fakeSheet().write(async () => {
    const db = currentSheetDb(), blocked = { isSpam: true, marketingPaused: true, route: "blocked_spam", flagsJson: ["empty_or_short", "bot_burst"], intentScore: 5 };
    await db.insert(schema.leads).values([
      person({ id: "good", intentScore: 90, mergedCount: 2 }),
      person({ id: "review", route: "human_review", needsHumanReview: true, marketingPaused: true }),
      person({ id: "resolved", route: "human_review", marketingPaused: true, resolvedAt: new Date() }),
      person({ id: "spam", ...blocked }),
      person({ id: "oldspam", ...blocked }),
      person({ id: "out", unsubscribedAt: new Date(), marketingPaused: true }),
      person({ id: "owner", email: "Owner@mail.test", intentScore: 95 }),
      person({ id: "qa", name: "Synthetic Owner QA", intentScore: 95 }),
      person({ id: "seeded", isSeed: true, intentScore: 95 }),
    ]);
    await db.insert(schema.events).values({ leadId: "spam", eventType: "lead_created", actor: "lead", summary: "x", detailJson: { antiAbuseReasons: ["honeypot_nonempty"] } });
    await db.insert(schema.messages).values({ id: "m1", leadId: "good", channel: "email", kind: "result_email", subject: "s", body: "b", approvalStatus: "auto_sent", deliveryStatus: "sent", sentAt: new Date("2026-12-24T09:00:00Z") });
    await db.insert(schema.messages).values({ id: "followup_good_1", leadId: "good", channel: "email", kind: "follow_up_1", subject: "s", body: "b", approvalStatus: "auto_approved", deliveryStatus: "queued", scheduledFor: "2026-12-24T09:10:00.000Z" });

    const desk = await getDesk(), { funnel } = desk.metrics;
    expect(funnel).toMatchObject({ received: 8, qualified: 1, review: 1, paused: 1, blocked: 2, optedOut: 1, test: 2, repeats: 2 });
    expect(funnel.qualified + funnel.review + funnel.paused + funnel.blocked + funnel.optedOut + funnel.test).toBe(funnel.received);
    expect(desk.metrics.highIntentPct).toBe(25); // one of four real, unblocked people
    expect(desk.metrics.liveEmailConfigured).toBe(true);

    const row = (id: string) => desk.leads.find((l) => l.id === id) as unknown as LeadRow;
    expect(stageOf(row("spam"))).toBe("blocked");
    expect(row("spam").blockedReasons).toEqual(["A hidden field that people cannot see was filled in"]);
    expect(row("oldspam").blockedReasons[0]).toContain("was not recorded");
    expect(row("owner").isTest).toBe(true);
    expect(deliveryWords(row("good").scorecard!)[0]).toMatch(/^Accepted 24 Dec.*2:30 pm IST$/);
    // The person never confirmed, so a queued note must not look like it is going out.
    expect(followUpWords(row("good"))[0]).toBe("Stopped: email updates are not confirmed");
    expect(desk.deliveries.map((d) => d.id).sort()).toEqual(["followup_good_1", "m1"]);

    await db.update(schema.leads).set({ doubleOptInConfirmed: true }).where(eq(schema.leads.id, "good"));
    const full = await getLeadFullByToken("token-good");
    expect(full?.lead).toMatchObject({ category: "qualified", source: "Website quiz", isTest: false, followUpStopped: null });
  }), 60_000);

  it("shows an unfinished send as sending first, then as not confirmed", () => {
    const m = { kind: "result_email", approvalStatus: "auto_sent", deliveryStatus: "sending", note: null, scheduledFor: null, sentAt: null };
    expect(deliveryWords({ ...m, createdAt: new Date().toISOString() })[0]).toBe("Sending now");
    expect(deliveryWords({ ...m, createdAt: new Date(Date.now() - 10 * 60_000).toISOString() })[0]).toBe("Not confirmed");
  });

  it("is closed without founder sign-in and absent from the public address", async () => {
    vi.stubEnv("VERCEL", "1"); vi.stubEnv("SPLIT_HOSTS", "on"); vi.stubEnv("FOUNDER_PASSWORD", "synthetic-founder-test-only");
    for (const path of ["/api/desk", "/api/config/follow-ups"]) {
      const at = (host: string) => proxy(new NextRequest(`https://${host}${path}`, { headers: { host } }));
      expect((await at("admin-soo-rich.vercel.app")).status).toBe(401);
      expect((await at("soo-rich.vercel.app")).status).toBe(404);
    }
  });
});
