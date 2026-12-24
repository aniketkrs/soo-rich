// Plain-words stage tags for the founder desk.
export type LeadRow = {
  id: string; publicToken: string; name: string; email: string; city: string | null; sleepScore: number; intentScore: number; confidence: number;
  route: string; routeReason: string; becameBuyer: boolean; needsHumanReview: boolean; marketingPaused: boolean; aiPending: boolean;
  isSeed: boolean; isSpam: boolean; resolvedAt: string | null; openAnswer: string; journeyStage: string; createdAt: string; flags: string[];
  bedtime?: string; unsubscribedAt?: string | null; pauseReason?: string | null; emailConsent?: boolean; holdout?: boolean; language?: string;
  pendingMessage: { id: string; kind: string; subject: string | null; body: string; claimCheckPassed: boolean; claimCheckReason: string } | null;
};
export type Tone = "gold" | "mint" | "rose" | "lilac" | "grey";
export type StageKey = "opted_out" | "paused" | "review" | "waiting" | "buyer" | "holdout" | "journey" | "new";

export const STAGE_LABEL: Record<StageKey, [string, Tone]> = {
  waiting: ["Waiting approval", "gold"],
  review: ["Needs a look", "rose"],
  paused: ["Paused", "lilac"],
  opted_out: ["Opted out · stopped", "grey"],
  buyer: ["Buyer", "mint"],
  holdout: ["No Night 2 reminder (holdout)", "grey"],
  journey: ["In journey", "lilac"],
  new: ["New", "mint"],
};

export function stageOf(l: LeadRow): StageKey {
  if (l.unsubscribedAt) return "opted_out";
  if (l.marketingPaused && !(l.needsHumanReview && !l.resolvedAt)) return "paused";
  if (l.needsHumanReview && !l.resolvedAt) return "review";
  if (l.pendingMessage) return "waiting";
  if (l.becameBuyer) return "buyer";
  if (l.holdout) return "holdout";
  if (l.journeyStage && l.journeyStage !== "quiz_done") return "journey";
  return "new";
}

export const JOURNEY_WORDS: Record<string, string> = {
  quiz_done: "Joined", launch_day: "Launch day", night_2: "Night 2", week_1: "Week 1", reorder: "Reorder time",
};

export const KIND_WORDS: Record<string, string> = {
  result_email: "Welcome email", welcome_wa: "Welcome WhatsApp", launch_day: "Launch day note", night_2: "Night 2 reminder", week_1: "Week 1 check-in",
  reorder: "Reorder nudge", back_in_stock: "Back in stock note", safety_care: "Safe care note", distress_helpline: "Care note with helpline",
  stop_confirm: "Stop confirmation", founder_alert: "Founder alert", follow_up: "Follow-up question",
  nugget_1: "Automatic nugget 1 · evening cue", nugget_2: "Automatic nugget 2 · quiet moment", nugget_3: "Automatic nugget 3 · check-in",
};

export const ROUTE_WORDS: Record<string, string> = {
  founding_tester: "Founding tester invite", archetype_nurture: "Gentle nurture", launch_updates: "Launch updates only", human_review: "Founder review",
  safety_care: "Safe care, no product", distress_helpline: "Care first, all marketing stopped", city_waitlist: "City waitlist", spam: "Spam",
};

export function ago(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return Math.round(s / 60) + " min ago";
  if (s < 86400) return Math.round(s / 3600) + " h ago";
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}
