export type ArchetypeId =
  | "overthinker"
  | "night_owl"
  | "snoozer"
  | "optimiser"
  | "chaotic_sleeper"
  | "im_fine";

export type ProductId = "chocolate-fudge" | "hazelnut-premix" | "evening-mint";

export type LanguageCode = "en" | "hinglish" | "hi";

export type TouchpointId =
  | "ad"
  | "checkout"
  | "delivery"
  | "packaging"
  | "taste"
  | "how_to_use"
  | "next_morning";

export type RouteId =
  | "founding_tester"
  | "archetype_nurture"
  | "launch_updates"
  | "human_review"
  | "safety_care"
  | "distress_helpline"
  | "city_waitlist"
  | "commercial_review"
  | "blocked_spam"
  | "blocked_abuse";

export interface ArchetypeDef {
  id: ArchetypeId;
  name: string;
  tagline: string;
  shortDescription: string;
  bestProduct: ProductId;
  accentHex: string;
  ritualTip: string;
  badgeSymbol: string;
}

export const ARCHETYPES: Record<ArchetypeId, ArchetypeDef> = {
  overthinker: {
    id: "overthinker",
    name: "The Overthinker",
    tagline: "Your body is tired. Your brain has other plans.",
    shortDescription:
      "You hit the pillow exhausted, then replay the whole day on loop. A small, predictable last-hour cue helps mark the end of the workday.",
    bestProduct: "chocolate-fudge",
    accentHex: "#B8A7D9",
    ritualTip: "Phone on charge outside reach, lights lower, a quiet moment with your fudge.",
    badgeSymbol: "◐",
  },
  night_owl: {
    id: "night_owl",
    name: "The Night Owl",
    tagline: "Your best hours start when everyone else stops.",
    shortDescription:
      "You feel sharpest past 11 PM, so switching off takes intention. A cosy, non-coffee mug gives your late evening a clear closing chapter.",
    bestProduct: "hazelnut-premix",
    accentHex: "#F3CD87",
    ritualTip: "Close the laptop, warm a mug of hazelnut pre-mix, and treat the last sip as your night signal.",
    badgeSymbol: "☽",
  },
  snoozer: {
    id: "snoozer",
    name: "The Snoozer",
    tagline: "Awake at 6. Upright at 7:40.",
    shortDescription:
      "You wrestle through four alarms every morning. Starting your wind-down on a steadier cue makes the last hour feel less rushed.",
    bestProduct: "evening-mint",
    accentHex: "#9FD1BC",
    ritualTip: "Pick a fixed cue time, brush early, keep an evening mint on the bedside table.",
    badgeSymbol: "◷",
  },
  optimiser: {
    id: "optimiser",
    name: "The Optimiser",
    tagline: "You track everything. The score still says 68.",
    shortDescription:
      "You know your bedtime numbers better than anyone, yet the routine still feels like a spreadsheet. We built this to taste good enough to stick with.",
    bestProduct: "chocolate-fudge",
    accentHex: "#C9B39B",
    ritualTip: "Set a 45-minute pre-bed alarm, skip the graphs after 10 PM, enjoy one consistent square.",
    badgeSymbol: "◎",
  },
  chaotic_sleeper: {
    id: "chaotic_sleeper",
    name: "The Chaotic Sleeper",
    tagline: "Every night is a different experiment.",
    shortDescription:
      "Travel, late dinners, random bedtimes — no two nights match. A pocketable mint travels easier than a heavy routine.",
    bestProduct: "evening-mint",
    accentHex: "#8FC9BA",
    ritualTip: "Keep the tin in your work bag so the same tiny taste shows up wherever you sleep.",
    badgeSymbol: "◌",
  },
  im_fine: {
    id: "im_fine",
    name: 'The "I\'m Fine" Sleeper',
    tagline: "Five hours. Totally fine. Allegedly.",
    shortDescription:
      "You power through short nights on grit and chai. Even a ten-minute pause with a warm chocolate cup beats collapsing straight from Slack.",
    bestProduct: "hazelnut-premix",
    accentHex: "#D99B72",
    ritualTip: "Trade the last scrolling session for one unhurried warm mug before lights out.",
    badgeSymbol: "◑",
  },
};

export interface ProductDef {
  id: ProductId;
  name: string;
  format: string;
  priceInr: number;
  servings: number;
  ritualLine: string;
  allergens: string[];
  containsSugarNote: string;
  containsCaffeineNote: string;
  inStockDefault: boolean;
  swatchHex: string;
}

export const PRODUCTS: Record<ProductId, ProductDef> = {
  "chocolate-fudge": {
    id: "chocolate-fudge",
    name: "Pre-bed Chocolate Fudge",
    format: "Soft cocoa bite · 30-piece box",
    priceInr: 1299,
    servings: 30,
    ritualLine: "Close the laptop. Take your time over the fudge.",
    allergens: ["dairy"],
    containsSugarNote: "Contains sweetened base; check label if you watch sugar intake.",
    containsCaffeineNote: "Contains cocoa (trace naturally occurring caffeine).",
    inStockDefault: true,
    swatchHex: "#5A392B",
  },
  "hazelnut-premix": {
    id: "hazelnut-premix",
    name: "Chocolate Hazelnut Pre-mix",
    format: "Warm evening cup · 25-serving tin",
    priceInr: 1099,
    servings: 25,
    ritualLine: "Whisk into warm milk, slow down the room, and close the laptop for the night.",
    allergens: ["tree_nuts", "hazelnut", "dairy"],
    containsSugarNote: "Contains sweetened base; check label if you watch sugar intake.",
    containsCaffeineNote: "Contains cocoa (trace naturally occurring caffeine).",
    inStockDefault: true,
    swatchHex: "#A8846F",
  },
  "evening-mint": {
    id: "evening-mint",
    name: "Evening Mint",
    format: "Cool post-dinner tin · 30 mints",
    priceInr: 699,
    servings: 30,
    ritualLine: "A crisp final taste after dinner — light enough to travel, simple enough to repeat.",
    allergens: [],
    containsSugarNote: "Check label for sweetener details if you manage blood sugar.",
    containsCaffeineNote: "No cocoa or added caffeine.",
    inStockDefault: true,
    swatchHex: "#9FD1BC",
  },
};

export interface ApprovedClaim {
  id: string;
  category: "brand" | "ritual" | "product" | "community" | "safety" | "support";
  text: string;
}

export const APPROVED_CLAIMS_LIBRARY: ApprovedClaim[] = [
  {
    id: "brand-1",
    category: "brand",
    text: "Soo Rich makes taste-first evening confectionery designed for the last hour of your day.",
  },
  {
    id: "brand-2",
    category: "brand",
    text: "Launching early 2027 out of Gurugram — built honestly with our first 200 Founding testers.",
  },
  {
    id: "ritual-1",
    category: "ritual",
    text: "Designed as a small nightly pause, not a pill.",
  },
  {
    id: "ritual-2",
    category: "ritual",
    text: "Think of it as a gentle cue that the workday is done and lights can go lower.",
  },
  {
    id: "ritual-3",
    category: "ritual",
    text: "The easiest habit to repeat is the one you actually look forward to tasting.",
  },
  {
    id: "product-fudge",
    category: "product",
    text: "Pre-bed Chocolate Fudge. Close the laptop. Take your time over the fudge.",
  },
  {
    id: "product-hazelnut",
    category: "product",
    text: "Chocolate Hazelnut Pre-mix: whisk into warm milk, slow down the room, and close the laptop for the night.",
  },
  {
    id: "product-mint",
    category: "product",
    text: "Evening Mint: a crisp final taste after dinner — light enough to travel, simple enough to repeat.",
  },
  {
    id: "community-1",
    category: "community",
    text: "Would you like to apply for the Founding Community and share notes on your first nights?",
  },
  {
    id: "community-2",
    category: "community",
    text: "We are keeping Cohort 1 to about 200 people so we can read every note personally.",
  },
  {
    id: "safety-1",
    category: "safety",
    text: "Soo Rich is evening confectionery, not medicine, and cannot diagnose or treat any condition.",
  },
  {
    id: "safety-2",
    category: "safety",
    text: "Please check with your doctor before trying new food products alongside health conditions, allergies, pregnancy, or medicines.",
  },
  {
    id: "safety-3",
    category: "safety",
    text: "We are holding off on any product push here — your wellbeing comes first.",
  },
  {
    id: "support-1",
    category: "support",
    text: "Thanks for telling us honestly — a person on our Gurugram team is reading this and will reply shortly.",
  },
  {
    id: "support-2",
    category: "support",
    text: "You can unsubscribe or pause updates in one tap anytime, and delete your data from your journey page.",
  },
];

export const BLOCKED_CLAIM_PATTERNS: Array<{ id: string; pattern: RegExp; reason: string }> = [
  { id: "cure", pattern: /\b(cures?|cured|curing|ilaj|ilaaj|theek kar dega|thik kar dega)\b/i, reason: "Promises a cure" },
  { id: "treat", pattern: /\b(treats?|treatment|therapy|heals?|healing|remedy)\b/i, reason: "Implies medical treatment" },
  { id: "diagnose", pattern: /\b(diagnos(e|is|es)|clinical(ly)?\s+proven|doctor[- ]recommended|fda\s+approved|fssai\s+cure)\b/i, reason: "Medical/clinical approval claim" },
  { id: "insomnia_fix", pattern: /\b(fix(es)?\s+(your\s+)?insomnia|ends?\s+insomnia|stops?\s+sleeplessness|anidra\s+mitaye)\b/i, reason: "Claims to fix insomnia" },
  { id: "guaranteed_sleep", pattern: /\b(guaranteed?\s+sleep|instant(ly)?\s+asleep|knock(s)?\s+you\s+out|fall\s+asleep\s+(faster|in\s+\d+)|deep\s+sleep\s+boost|more\s+rem|rem\s+sleep\s+increase)\b/i, reason: "Unsubstantiated sleep-speed or stage efficacy claim" },
  { id: "hormone_bio", pattern: /\b(lowers?\s+cortisol|boosts?\s+melatonin|balances?\s+hormones?|serotonin\s+boost|neurotransmitter|sedative|hypnotic|gaba\s+agonist)\b/i, reason: "Biological/hormonal efficacy claim" },
  { id: "better_sleep_claim", pattern: /\b(makes?\s+you\s+sleep\s+better|improves?\s+(your\s+)?sleep\s+quality|helps?\s+you\s+sleep(\s+deeper|\s+better|\s+faster)?|neend\s+laaye|neend\s+laye|gehari\s+neend\s+pakki)\b/i, reason: "Direct sleep efficacy promise" },
  { id: "zero_side_effects", pattern: /\b(zero\s+side\s+effects?|100%\s+safe\s+for\s+(everyone|pregnancy|diabetics)|completely\s+safe\s+with\s+meds)\b/i, reason: "Unsafe blanket medical safety claim" },
];

export interface QuizQuestion {
  id: string;
  title: string;
  subtitle: string;
  options: Array<{
    value: string;
    label: string;
    hint: string;
    concernTag?: string;
    scores: Partial<Record<ArchetypeId, number>>;
    sleepPenalty: number;
  }>;
}

export const QUIZ_QUESTIONS: QuizQuestion[] = [
  {
    id: "last_hour",
    title: "What usually happens in the last hour before bed?",
    subtitle: "Pick the closest one — we'll carry this forward and never ask twice.",
    options: [
      {
        value: "racing_thoughts",
        label: "Brain won't stop replaying the day",
        hint: "51% of our survey folks picked this",
        concernTag: "Overthinking at night",
        scores: { overthinker: 3 },
        sleepPenalty: 16,
      },
      {
        value: "late_second_wind",
        label: "I suddenly get a second wind past 11 PM",
        hint: "Creative / work mode kicks in",
        concernTag: "Late-night second wind",
        scores: { night_owl: 3 },
        sleepPenalty: 12,
      },
      {
        value: "no_pattern",
        label: "Every night looks completely different",
        hint: "51% have an irregular schedule",
        concernTag: "Irregular schedule",
        scores: { chaotic_sleeper: 3 },
        sleepPenalty: 18,
      },
      {
        value: "checking_scores",
        label: "Checking my watch / ring score & lights",
        hint: "Blue blockers, magnesium logs, the works",
        concernTag: "Tracking without satisfaction",
        scores: { optimiser: 3 },
        sleepPenalty: 10,
      },
    ],
  },
  {
    id: "wake_up",
    title: "How do mornings feel most weekdays?",
    subtitle: "Be honest — no one's grading this.",
    options: [
      {
        value: "snooze_war",
        label: "Four alarms, still horizontal",
        hint: "Awake at 6, upright at 7:40",
        concernTag: "Hard mornings / snoozing",
        scores: { snoozer: 3 },
        sleepPenalty: 14,
      },
      {
        value: "unrefreshed_7h",
        label: "Got 7–8 hours, still feel flat",
        hint: "38% of our survey feels this",
        concernTag: "Waking unrefreshed after 7–8 hrs",
        scores: { optimiser: 2, overthinker: 1 },
        sleepPenalty: 15,
      },
      {
        value: "five_hrs_fine",
        label: "5 hours and chai — I'm fine",
        hint: "Allegedly",
        concernTag: "Short nights",
        scores: { im_fine: 3 },
        sleepPenalty: 18,
      },
      {
        value: "fine_but_late",
        label: "Okay if nobody calls before 10 AM",
        hint: "Classic night-shift brain",
        concernTag: "Delayed schedule",
        scores: { night_owl: 2, chaotic_sleeper: 1 },
        sleepPenalty: 9,
      },
    ],
  },
  {
    id: "wind_down_taste",
    title: "Which evening pause sounds easiest to actually stick with?",
    subtitle: "Taste matters more than willpower.",
    options: [
      {
        value: "fudge",
        label: "A small dark-chocolate fudge square",
        hint: "Rich, slow, spoon-free",
        scores: { overthinker: 1, optimiser: 1 },
        sleepPenalty: 0,
      },
      {
        value: "hazelnut",
        label: "A warm chocolate-hazelnut mug",
        hint: "Cosy cup to end the laptop shift",
        scores: { night_owl: 1, im_fine: 1 },
        sleepPenalty: 0,
      },
      {
        value: "mint",
        label: "A crisp evening mint after dinner",
        hint: "Light, zero fuss, easy to carry",
        scores: { snoozer: 1, chaotic_sleeper: 1 },
        sleepPenalty: 0,
      },
    ],
  },
  {
    id: "consistency",
    title: "How often is bedtime within 45 mins of yesterday?",
    subtitle: "No judgment — Gurgaon traffic exists.",
    options: [
      {
        value: "almost_always",
        label: "5–6 nights a week",
        hint: "Pretty steady anchor",
        scores: { optimiser: 2 },
        sleepPenalty: 3,
      },
      {
        value: "sometimes",
        label: "2–4 nights a week",
        hint: "Weekdays ok, weekends chaotic",
        scores: { overthinker: 1, snoozer: 1 },
        sleepPenalty: 10,
      },
      {
        value: "rarely",
        label: "Almost never",
        hint: "Depends on work & reels",
        scores: { chaotic_sleeper: 2, night_owl: 1, im_fine: 1 },
        sleepPenalty: 16,
      },
    ],
  },
  {
    id: "screen_cutoff",
    title: "Last time you put your phone down before sleep?",
    subtitle: "Last tap — then tell us in your own words.",
    options: [
      {
        value: "in_bed",
        label: "Right before my eyes close",
        hint: "Still replying to WhatsApp at 12:30",
        scores: { night_owl: 1, im_fine: 1, overthinker: 1 },
        sleepPenalty: 14,
      },
      {
        value: "30m_before",
        label: "About 20–30 mins earlier",
        hint: "Trying to build a habit",
        scores: { snoozer: 1, chaotic_sleeper: 1 },
        sleepPenalty: 7,
      },
      {
        value: "60m_before",
        label: "An hour before bed",
        hint: "Already protecting the last hour",
        scores: { optimiser: 1 },
        sleepPenalty: 2,
      },
    ],
  },
];

export const DISPOSABLE_EMAIL_DOMAINS = new Set([
  "mailinator.com",
  "tempmail.com",
  "temp-mail.org",
  "guerrillamail.com",
  "guerrillamail.info",
  "yopmail.com",
  "10minutemail.com",
  "trashmail.com",
  "sharklasers.com",
  "throwawaymail.com",
  "getnada.com",
  "dispostable.com",
  "fakeinbox.com",
  "maildrop.cc",
]);

// Launch Phase-1 serviceable Indian pincode prefixes (NCR, Mumbai, Bengaluru, Pune, Hyderabad, Chennai, Kolkata, Chandigarh, Jaipur, Ahmedabad)
export const SERVICEABLE_PINCODE_PREFIXES = [
  "110", // Delhi
  "122", // Gurugram
  "121", // Faridabad
  "201", // Noida / Ghaziabad
  "160", // Chandigarh
  "400", // Mumbai
  "401", // Thane / MMR
  "411", // Pune
  "560", // Bengaluru
  "500", // Hyderabad
  "600", // Chennai
  "700", // Kolkata
  "302", // Jaipur
  "380", // Ahmedabad
];

export function isPincodeServiceable(pincode?: string | null): {
  serviceable: boolean;
  regionLabel: string;
  validFormat: boolean;
} {
  const clean = (pincode ?? "").trim().replace(/\s+/g, "");
  if (!clean) return { serviceable: true, regionLabel: "Not provided", validFormat: true };
  if (!/^[1-9]\d{5}$/.test(clean)) {
    return { serviceable: false, regionLabel: "Invalid pincode", validFormat: false };
  }
  const prefix = clean.slice(0, 3);
  const serviceable = SERVICEABLE_PINCODE_PREFIXES.includes(prefix);
  const labels: Record<string, string> = {
    "110": "Delhi",
    "122": "Gurugram",
    "121": "Faridabad",
    "201": "Noida / Ghaziabad",
    "160": "Chandigarh",
    "400": "Mumbai",
    "401": "Mumbai Metro",
    "411": "Pune",
    "560": "Bengaluru",
    "500": "Hyderabad",
    "600": "Chennai",
    "700": "Kolkata",
    "302": "Jaipur",
    "380": "Ahmedabad",
  };
  return {
    serviceable,
    regionLabel: labels[prefix] ?? `Pincode ${clean} (Wave 2 city waitlist)`,
    validFormat: true,
  };
}

export const TOUCHPOINT_LABELS: Record<TouchpointId, string> = {
  ad: "First ad",
  checkout: "Checkout",
  delivery: "Delivery",
  packaging: "Packaging",
  taste: "Taste",
  how_to_use: "How to use",
  next_morning: "Next morning",
};

export const ROUTE_LABELS: Record<RouteId, { label: string; color: string; short: string }> = {
  founding_tester: { label: "Founding tester invite", color: "amber", short: "Founding tester" },
  archetype_nurture: { label: "Archetype nurture", color: "dusk", short: "Archetype nurture" },
  launch_updates: { label: "Launch updates only", color: "muted", short: "Launch updates" },
  human_review: { label: "Human review queue", color: "dusk", short: "Needs human review" },
  safety_care: { label: "Safety care (no push)", color: "coral", short: "Safety hold" },
  distress_helpline: { label: "Care + helpline (stop all)", color: "coral", short: "Helpline alert" },
  city_waitlist: { label: "City waitlist", color: "mint", short: "City waitlist" },
  commercial_review: { label: "Partnerships / commercial", color: "amber", short: "Commercial queue" },
  blocked_spam: { label: "Marked spam", color: "coral", short: "Spam" },
  blocked_abuse: { label: "Marked abusive (no reply)", color: "coral", short: "Abusive — silenced" },
};

export const INDIA_HELPLINES = [
  { name: "Tele-MANAS (Govt. of India, 24×7)", number: "14416", alt: "" },
];
