import { afterEach, expect, it, vi } from "vitest";
import { rememberSavedScore, takeSavedScore } from "@/lib/ui/score-handoff";
import { toBackendAnswers } from "@/lib/ui/questions";
import { scoreQuiz } from "@/lib/domain/rules";
import { LeadSubmitSchema } from "@/lib/domain/schemas";

const a = "synthetic_token1", b = "synthetic_token2";
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it("uses the same deterministic score as the validated server quiz input", () => {
  for (let i = 0; i < 4; i++) {
    const answers = toBackendAnswers({ busy_thoughts:i, wake_up:i, screen_cutoff:i, wind_down_taste:i, night_waking:i });
    const input = LeadSubmitSchema.parse({ name:"Synthetic",email:"synthetic@example.org",emailConsent:true,quizAnswers:answers });
    expect(scoreQuiz(answers).sleepScore).toEqual(scoreQuiz(input.quizAnswers).sleepScore);
  }
});

it("handoff is memory-only, exact-token, one-use, expires, and rejects invalid scores", () => {
  // No browser storage exists in this mock. Handoff must not touch it.
  vi.stubGlobal("window", {});
  vi.useFakeTimers();
  rememberSavedScore(a, 0);
  expect(takeSavedScore(a)).toBe(0);
  expect(takeSavedScore(a)).toBeNull();
  rememberSavedScore(a, 55);
  expect(takeSavedScore(b)).toBeNull();
  expect(takeSavedScore(a)).toBeNull();
  rememberSavedScore(a, 77);
  vi.advanceTimersByTime(20_001);
  expect(takeSavedScore(a)).toBeNull();
  rememberSavedScore(a, 101);
  expect(takeSavedScore(a)).toBeNull();
  rememberSavedScore(a, 50.5);
  expect(takeSavedScore(a)).toBeNull();
  rememberSavedScore("short", 50);
  expect(takeSavedScore("short")).toBeNull();
});
