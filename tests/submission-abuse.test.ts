import { describe,it,expect } from "vitest";
import { submissionAbuseSignals } from "@/lib/domain/submission-abuse";
import { shortNoteResultOnly } from "@/lib/services/private-mail-demo";
import { readFileSync } from "node:fs";
describe("signup abuse reasons are independent of optional quiz text or wall clock",()=>{
  it("client skew and historical wall clock cannot cause bot_burst",()=>{
    expect(submissionAbuseSignals({formLoadedAt:Date.now()+7200000},0)).toEqual({botBurst:false,reasons:["legacy_client_clock_ignored"]});
    expect(submissionAbuseSignals({formLoadedAt:Date.now()-5},0).botBurst).toBe(false);
    expect(submissionAbuseSignals({formElapsedMs:120000},0).botBurst).toBe(false);
    expect(submissionAbuseSignals({},0).botBurst).toBe(false);
  });
  it("retains explicit trap, monotonic instant submission and trusted server burst",()=>{
    expect(submissionAbuseSignals({website:"synthetic autofill"},0)).toEqual({botBurst:true,reasons:["honeypot_nonempty"]});
    expect(submissionAbuseSignals({formElapsedMs:25},0)).toEqual({botBurst:true,reasons:["monotonic_elapsed_too_short"]});
    expect(submissionAbuseSignals({formElapsedMs:3000},8)).toEqual({botBurst:true,reasons:["server_signup_burst"]});
    expect(submissionAbuseSignals({website:"synthetic",formElapsedMs:10},9).reasons).toEqual(["honeypot_nonempty","monotonic_elapsed_too_short","server_signup_burst"]);
  });
  it("quiz transmits elapsed monotonic time and no autofillable hidden trap",()=>{
    const code=readFileSync("src/components/user/SleepCheck.tsx","utf8");
    expect(code).toContain("performance.now()");
    expect(code).toContain("formElapsedMs");
    expect(code).not.toContain("setHoney");
    expect(code).not.toContain("formLoadedAt:");
  });
  it("short-answer review is eligible for score only; other review and unsafe flags are not",()=>{
    const base={route:"human_review",flagsJson:["empty_or_short"],marketingPaused:true,needsHumanReview:true};
    expect(shortNoteResultOnly(base)).toBe(true);
    for(const flagsJson of [[],["empty_or_short","prompt_injection"],["empty_or_short","bot_burst"],["empty_or_short","nut_allergy"],["stop_request"]])expect(shortNoteResultOnly({...base,flagsJson})).toBe(false);
    expect(shortNoteResultOnly({...base,route:"safety_care"})).toBe(false);
  });
});
