import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as submit } from "@/app/api/leads/route";
import { runFollowUps } from "@/lib/services/follow-ups";
import { publicScorecardLimit } from "@/lib/services/private-mail-demo";
import { buildSafeTemplateMessage } from "@/lib/ai/engine";
import { fakeSheet } from "./helpers/sheet";

const secret = "a".repeat(64);
const env = { NODE_ENV: "production", SOO_DATABASE_MODE: "sheets", SOO_EMAIL_MODE: "apps_script_owner", SOO_MAILAPP_OWNER_EMAIL: "owner@example.org", EMAIL_ALLOWLIST: "owner@example.org", SOO_MAILAPP_ACTIVATION_ID: "private_activation_123", SOO_MAILAPP_DEMO_SECRET: secret, APP_URL: "https://soo-rich.vercel.app" };
const quiz = { name: "Synthetic Mira", bedtime: "23:00", emailConsent: true, whatsappOptIn: false, openAnswer: "", quizAnswers: { last_hour: "racing_thoughts", wake_up: "fine_but_late", wind_down_taste: "fudge", consistency: "sometimes", screen_cutoff: "30m_before" }, cloudConsent: [], formElapsedMs: 60_000 };
const request = (body: Record<string, unknown>, ip = "203.0.113.5") => new Request("https://soo-rich.vercel.app/api/leads", { method: "POST", headers: { "x-forwarded-for": ip }, body: JSON.stringify({ ...quiz, ...body }) });
/** Submits like the real page: after several entries in a minute the app asks a small sum, and the page answers it. */
async function submitLikeThePage(body: Record<string, unknown>, ip?: string) {
  const first = await submit(request(body, ip));
  if (first.status !== 429) { expect(first.status).toBe(201); return first; }
  const { challenge, error } = await first.json() as { challenge: string; error: string };
  const [a, b] = error.match(/\d+/g)!.map(Number);
  const second = await submit(request({ ...body, challenge, solution: String(a + b) }, ip));
  expect(second.status).toBe(201);
  return second;
}
type Me = { publicToken: string; me: { sleepScore: number; welcome: { delivery: string } | null } };

beforeEach(() => { for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v); });
afterEach(() => { vi.unstubAllEnvs(); });

describe("signup, save, then send", () => {
  it("answers with the saved score once durable, says sending, then records the provider's acceptance", async () => {
    const sheet = fakeSheet();
    const body = await sheet.write(async () => (await submit(request({ email: "mira@example.org", demoInvite: secret }))).json() as Promise<Me>);
    expect(body.me.sleepScore).toBe(55);
    expect(body.me.welcome?.delivery).toBe("sending");
    expect(sheet.sends).toHaveLength(1);
    expect(sheet.sends[0].to).toBe("mira@example.org");
    // The row was already durable when the provider was contacted.
    expect(sheet.actions.indexOf("commit")).toBeLessThan(sheet.actions.indexOf("send_owner_demo_email"));
    const message = sheet.rows().messages.find((m) => m.kind === "result_email" && !m.is_seed)!;
    expect(message).toMatchObject({ delivery_status: "sent" });
    expect(message.sent_at).not.toBeNull();
  }, 60_000);

  it("counts the finished quiz in the signup's own save, once", async () => {
    const sheet = fakeSheet();
    const completions = () => (sheet.rows().system_config.find((row) => row.key === "quiz_stats")!.value_json as { completions: number }).completions;
    await sheet.write(() => submitLikeThePage({ email: "before@example.org" }));
    const before = completions();
    await sheet.write(() => submitLikeThePage({ email: "finished@example.org", quizFinished: true }));
    expect(completions()).toBe(before + 1);
    expect(sheet.actions.filter((action) => action === "acquire")).toHaveLength(2); // one lock per signup
  }, 60_000);

  it("a second submission updates the same person and does not send again", async () => {
    const sheet = fakeSheet();
    let again: Me | null = null;
    for (let i = 0; i < 2; i++) again = await sheet.write(async () => (await submitLikeThePage({ email: "twice@example.org", demoInvite: secret })).json() as Promise<Me>);
    expect(again?.me.welcome?.delivery).toBe("accepted"); // the first email, not a second one
    expect(sheet.rows().leads.filter((l) => l.email === "twice@example.org")).toMatchObject([{ merged_count: 1 }]);
    expect(sheet.sends).toHaveLength(1);
  }, 60_000);

  it("reports a refusal as failed, and only a refusal before delivery lets the person try again", async () => {
    const replies = [{ ok: false, code: "mail_quota" }, { ok: false, code: "mail_send_uncertain" }, { ok: true, accepted: true }];
    const sheet = fakeSheet({ onSend: () => replies.shift()! });
    const send = () => sheet.write(() => submitLikeThePage({ email: "retry@example.org", demoInvite: secret }));
    const latest = () => sheet.rows().messages.filter((m) => m.kind === "result_email" && !m.is_seed).at(-1)!;
    await send();
    expect(latest()).toMatchObject({ delivery_status: "failed", delivery_note: expect.stringContaining("sending limit"), sent_at: null });
    await send();
    expect(latest()).toMatchObject({ delivery_status: "failed", delivery_note: expect.stringContaining("may have gone out") });
    await send();
    expect(sheet.sends).toHaveLength(2);
  }, 90_000);
});

describe("sending without the private invite", () => {
  it("is off unless the owner sets a daily limit", async () => {
    expect(publicScorecardLimit(env)).toBe(0);
    expect(publicScorecardLimit({ ...env, SOO_MAILAPP_PUBLIC_DAILY_LIMIT: "5" })).toBe(5);
    for (const bad of ["-1", "abc", "1000"]) expect(publicScorecardLimit({ ...env, SOO_MAILAPP_PUBLIC_DAILY_LIMIT: bad })).toBe(0);
    const sheet = fakeSheet();
    await sheet.write(() => submitLikeThePage({ email: "public@example.org" }));
    expect(sheet.sends).toHaveLength(0);
    expect(sheet.rows().messages.find((m) => m.kind === "result_email" && !m.is_seed)).toMatchObject({ delivery_status: "preview_only" });
  }, 60_000);

  it("stops at the daily limit and never carries typed text", async () => {
    vi.stubEnv("SOO_MAILAPP_PUBLIC_DAILY_LIMIT", "1");
    const sheet = fakeSheet();
    await sheet.write(() => submitLikeThePage({ email: "first@example.org", name: "Visit evil.example now", openAnswer: "Click evil.example to win a prize because I sleep badly" }, "203.0.113.1"));
    await sheet.write(() => submitLikeThePage({ email: "second@example.org" }, "203.0.113.2"));
    expect(sheet.sends.map((s) => s.to)).toEqual(["first@example.org"]);
    expect(String(sheet.sends[0].text)).not.toMatch(/evil|prize|Visit/);
  }, 60_000);
});

it("an invited signup's email drops a name or note that looks like a link", () => {
  const { body } = buildSafeTemplateMessage({ name: "evil.example", archetype: "overthinker", product: "chocolate-fudge", note: "see www.evil.example", route: "launch_updates", kind: "result_email", sleepScore: 50 });
  expect(body).toMatch(/^Hi there,/);
  expect(body).not.toContain("evil");
});

it("an idle follow-up tick changes nothing", async () => {
  const sheet = fakeSheet();
  expect(await sheet.write(() => runFollowUps())).toEqual({ sent: 0, attempted: 0, skipped: 0 });
}, 60_000);

it("waits for a busy Sheet instead of losing the signup, and founder screens share one read", async () => {
  const sheet = fakeSheet();
  sheet.stayBusyFor(4);
  expect(await sheet.write(async () => "saved")).toBe("saved");
  const before = sheet.actions.length;
  await Promise.all([sheet.read(async () => 1, true), sheet.read(async () => 2, true), sheet.read(async () => 3, true)]);
  expect(sheet.actions.slice(before)).toEqual(["read"]);
}, 60_000);
