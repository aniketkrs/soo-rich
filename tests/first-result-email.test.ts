import { describe, expect, it } from "vitest";
import { buildSafeTemplateMessage, draftPersonalMessage } from "@/lib/ai/engine";
import { buildSooRichEmailHtml } from "@/lib/email/local";
import { checkClaimsByRules } from "@/lib/domain/rules";
const params = { name: "Synthetic QA", archetype: "overthinker" as const, product: "chocolate-fudge" as const, note: "I replay work conversations.", language: "en" as const, sleepScore: 67, similarExamples: [], underBudget: false, kind: "result_email" };
describe("immediate requested result email", () => {
  for (const route of ["founding_tester", "archetype_nurture", "launch_updates"]) it("includes a saved waitlist signup and deterministic score for "+route, async () => {
    const draft = await draftPersonalMessage({ ...params, route });
    expect(draft.body).toContain("Your Soo Rich concept waitlist signup is saved.");
    expect(draft.body).toContain("Your sleep check score: 67/100 (a quiz-based reflection, not a medical assessment).");
    expect(draft.body).toContain("Confirm your email to receive optional follow-ups.");
    expect(draft.subject).not.toContain("67");
    expect(checkClaimsByRules(draft.body).passed).toBe(true);
    const html = buildSooRichEmailHtml({ subject:draft.subject, body:draft.body, confirmUrl:"https://example.org/confirm/qa", unsubscribeUrl:"https://example.org/unsubscribe/qa", live:true });
    expect(html).toContain("67/100");
    expect(html).toContain("https://example.org/confirm/qa");
    expect(html).toContain("https://example.org/unsubscribe/qa");
  });
  it("retains city waitlist limits", () => {
    const result=buildSafeTemplateMessage({...params,route:"city_waitlist"});
    expect(result.body).toContain("don’t have a delivery date");
    expect(result.body).toContain("67/100");
  });
  it("never adds score or waitlist copy to care, review, blocked or scheduled marketing templates", () => {
    for (const route of ["distress_helpline","safety_care","human_review","commercial_review","blocked_abuse","blocked_spam"]) {
      const result=buildSafeTemplateMessage({...params,route});
      expect(result.body).not.toContain("67/100");
      expect(result.body).not.toContain("concept waitlist");
    }
    expect(buildSafeTemplateMessage({...params,route:"founding_tester",kind:"launch_day"}).body).not.toContain("67/100");
  });
});
