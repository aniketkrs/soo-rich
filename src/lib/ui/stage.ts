// Plain-words stage tags for the founder desk.
export type DeliverySummary = { kind: string; approvalStatus: string; deliveryStatus: string; note: string | null; scheduledFor: string | null; sentAt: string | null; createdAt: string };
export type LeadRow = {
  id: string; publicToken: string; name: string; email: string; city: string | null; sleepScore: number; intentScore: number; confidence: number;
  route: string; routeReason: string; becameBuyer: boolean; needsHumanReview: boolean; marketingPaused: boolean; aiPending: boolean;
  isSeed: boolean; isSpam: boolean; resolvedAt: string | null; openAnswer: string; journeyStage: string; createdAt: string; flags: string[];
  bedtime?: string; unsubscribedAt?: string | null; pauseReason?: string | null; emailConsent?: boolean; holdout?: boolean; language?: string;
  category: string; isTest: boolean; source: string; mergedCount: number; doubleOptInConfirmed: boolean; blockedReasons: string[];
  scorecard: DeliverySummary | null; followUp: DeliverySummary | null; followUpStopped: string | null;
  pendingMessage: { id: string; kind: string; subject: string | null; body: string; claimCheckPassed: boolean; claimCheckReason: string } | null;
};
export type Tone = "gold" | "mint" | "rose" | "lilac" | "grey";
export type StageKey = "blocked" | "opted_out" | "paused" | "review" | "waiting" | "buyer" | "holdout" | "journey" | "new";

export const STAGE_LABEL: Record<StageKey, [string, Tone]> = {
  waiting: ["Waiting approval", "gold"],
  review: ["Needs a look", "rose"],
  paused: ["Paused", "lilac"],
  blocked: ["Blocked", "rose"],
  opted_out: ["Opted out · stopped", "grey"],
  buyer: ["Buyer", "mint"],
  holdout: ["No Night 2 reminder (holdout)", "grey"],
  journey: ["In journey", "lilac"],
  new: ["New", "mint"],
};

/** Rejected as spam or abuse. Kept apart from people whose messages are only paused. */
export function isBlocked(l: { isSpam: boolean; route: string }): boolean {
  return l.isSpam || l.route === "blocked_spam" || l.route === "blocked_abuse";
}

export function stageOf(l: LeadRow): StageKey {
  if (isBlocked(l)) return "blocked";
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
  result_email: "Scorecard email", welcome_wa: "Welcome WhatsApp", launch_day: "Launch day note", night_2: "Night 2 reminder", week_1: "Week 1 check-in",
  reorder: "Reorder nudge", back_in_stock: "Back in stock note", safety_care: "Safe care note", distress_helpline: "Care note with helpline",
  stop_confirm: "Stop confirmation", founder_alert: "Founder alert", follow_up: "Follow-up question",
  follow_up_1: "Follow-up 1 · evening ritual", follow_up_2: "Follow-up 2 · quiet moment", follow_up_3: "Follow-up 3 · check-in",
  nugget_1: "Automatic nugget 1 · evening cue", nugget_2: "Automatic nugget 2 · quiet moment", nugget_3: "Automatic nugget 3 · check-in",
};

export const ROUTE_WORDS: Record<string, string> = {
  founding_tester: "Founding tester invite", archetype_nurture: "Gentle nurture", launch_updates: "Launch updates only", human_review: "Founder review",
  safety_care: "Safe care, no product", distress_helpline: "Care first, all marketing stopped", city_waitlist: "City waitlist", spam: "Spam",
  blocked_spam: "Blocked as spam", blocked_abuse: "Blocked for abusive words", commercial_review: "Business enquiry, founder review",
};

/** Indian time wherever the founder opens the desk. */
export function istTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) + " IST";
}

/** A send with no final status after three minutes was interrupted, so its outcome is unknown. */
export function isStillSending(startedAt: number): boolean {
  return Date.now() - startedAt < 3 * 60_000;
}

/** What really happened to an email. "Accepted" is the most the mail provider ever confirms. */
export function deliveryWords(m: DeliverySummary): [string, Tone] {
  if (m.approvalStatus === "pending_approval") return ["Waiting approval", "gold"];
  if (m.approvalStatus === "rejected") return ["Held", "grey"];
  switch (m.deliveryStatus) {
    case "sent": return ["Accepted " + istTime(m.sentAt ?? m.createdAt), "mint"];
    case "sending": return isStillSending(Date.parse(m.sentAt ?? m.createdAt)) ? ["Sending now", "gold"] : ["Not confirmed", "rose"];
    case "failed": return ["Failed", "rose"];
    case "preview_only": return ["Preview only, not sent", "grey"];
    case "skipped_stopped": return ["Stopped", "grey"];
    case "queued": return m.scheduledFor && Number.isFinite(Date.parse(m.scheduledFor)) ? ["Due " + istTime(m.scheduledFor), "lilac"] : ["Queued", "lilac"];
    default: return [m.deliveryStatus.replaceAll("_", " "), "grey"];
  }
}

export function followUpWords(l: Pick<LeadRow, "followUp" | "followUpStopped" | "doubleOptInConfirmed">): [string, Tone] {
  if (l.followUpStopped) return ["Stopped: " + l.followUpStopped, "grey"];
  if (l.followUp) return deliveryWords(l.followUp);
  return [l.doubleOptInConfirmed ? "None planned" : "Not confirmed yet", "grey"];
}

export function ago(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return Math.round(s / 60) + " min ago";
  if (s < 86400) return Math.round(s / 3600) + " h ago";
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}
