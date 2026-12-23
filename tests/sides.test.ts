import { expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { ensureDbReady, schema } from "@/db";
import { QUIZ_QUESTIONS } from "@/lib/domain/catalog";
import { scoreQuiz } from "@/lib/domain/rules";
import { processLeadSubmission, fastForwardLead, applyFounderMessageDecision, getLeadFullByToken, listLeadsForDashboard } from "@/lib/services/pipeline";
import { GET as me, DELETE as forget } from "@/app/api/me/[token]/route";
import { POST as reply } from "@/app/api/me/[token]/reply/route";
import { PATCH as patchLead } from "@/app/api/leads/[id]/route";
import { UI_QUESTIONS, toBackendAnswers } from "@/lib/ui/questions";
import { ritualFor, personalLine } from "@/lib/ui/ritual";
import { sendEmail, realEmailOn } from "@/lib/email/local";

const origin = "http://127.0.0.1:3417";
const base = { name: "Mira", city: "Gurugram", pincode: "122001", bedtime: "23:00", emailConsent: true, whatsappOptIn: false, openAnswer: "I keep replaying work conversations when I close my eyes.", quizAnswers: { last_hour: "racing_thoughts" } };
const ctx = (token: string) => ({ params: Promise.resolve({ token }) });

it("maps every Pencil answer to a real scored answer, so scoring stays the same", () => {
  for (const q of UI_QUESTIONS) for (const o of q.options) {
    if (o.key === "night_waking") continue;
    const real = QUIZ_QUESTIONS.find((x) => x.id === o.key);
    expect(real?.options.some((x) => x.value === o.value)).toBe(true);
  }
  const answers = toBackendAnswers({ busy_thoughts: 0, night_waking: 2 });
  expect(answers).toEqual({ last_hour: "racing_thoughts", night_waking: "several" });
  expect(scoreQuiz(answers)).toEqual(scoreQuiz({ last_hour: "racing_thoughts" }));
  const r = ritualFor("work keeps me up");
  expect(r.title).toBe("Leave work on the page");
  expect(personalLine("Mira Rao", r)).toBe("Mira, work can wait.");
});

it("gives the user screen no founder data, and handles a STOP reply and a delete", async () => {
  const lead = await processLeadSubmission({ ...base, email: "sides-user@example.org" } as never, { origin });
  const body = await (await me(new Request(origin), ctx(lead.publicToken))).json();
  for (const k of ["intentScore", "route", "routeReason", "flags", "reasons", "email", "id"]) expect(body).not.toHaveProperty(k);
  expect(body.firstName).toBe("Mira");
  expect(body.welcome?.body).toBeTruthy();
  const res = await (await reply(new Request(origin, { method: "POST", body: JSON.stringify({ text: "STOP, band karo" }) }), ctx(lead.publicToken))).json();
  expect(res.optedOut).toBe(true);
  expect((await forget(new Request(origin), ctx(lead.publicToken))).status).toBe(200);
  expect((await me(new Request(origin), ctx(lead.publicToken))).status).toBe(404);
}, 20000);

it("lets the founder approve an unedited Night 2 draft, pause a journey, and shows holdout and bedtime in the list", async () => {
  const db = await ensureDbReady();
  const lead = await processLeadSubmission({ ...base, email: "sides-founder@example.org" } as never, { origin });
  await db.update(schema.leads).set({ doubleOptInConfirmed: true, becameBuyer: true }).where(eq(schema.leads.id, lead.id));
  expect((await fastForwardLead({ leadId: lead.id, stage: "launch_day" })).ok).toBe(true);
  expect((await fastForwardLead({ leadId: lead.id, stage: "night_2" })).ok).toBe(true);
  const full = (await getLeadFullByToken(lead.publicToken))!;
  const night = full.messages.find((m) => m.kind === "night_2" && m.approvalStatus === "pending_approval");
  if (night) expect((await applyFounderMessageDecision({ messageId: night.id, decision: "approved" })).ok).toBe(true);
  else expect(full.events.some((e) => e.eventType === "holdout")).toBe(true);
  const row = (await listLeadsForDashboard("real", "")).find((l) => l.id === lead.id)!;
  expect(row.bedtime).toBe("23:00");
  expect(row.holdout).toBe(!night);
  const p = await patchLead(new Request(origin, { method: "PATCH", body: JSON.stringify({ pauseJourney: true }) }), { params: Promise.resolve({ id: lead.id }) });
  expect(p.status).toBe(200);
  const [after] = await db.select().from(schema.leads).where(eq(schema.leads.id, lead.id));
  expect(after.marketingPaused).toBe(true);
  expect(after.pauseReason).toBe("Paused by founder");
}, 30000);

it("keeps email as a local preview when Brevo is not set", async () => {
  expect(realEmailOn()).toBe(false);
  expect((await sendEmail({ to: "a@example.org", subject: "Hi", text: "Hello" })).deliveryStatus).toBe("preview_only");
});
