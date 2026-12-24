import {
  ARCHETYPES,
  BLOCKED_CLAIM_PATTERNS,
  DISPOSABLE_EMAIL_DOMAINS,
  PRODUCTS,
  QUIZ_QUESTIONS,
  isPincodeServiceable,
  type ArchetypeId,
  type LanguageCode,
  type ProductId,
  type RouteId,
  type TouchpointId,
} from "./catalog";

export interface QuizAnswers {
  last_hour?: string;
  wake_up?: string;
  wind_down_taste?: string;
  consistency?: string;
  screen_cutoff?: string;
  night_waking?: string; // not scored
}

export interface QuizResult {
  sleepScore: number;
  archetype: ArchetypeId;
  primaryConcern: string;
  preferredFormat: ProductId;
}

export function scoreQuiz(answers: QuizAnswers): QuizResult {
  const tally: Record<ArchetypeId, number> = {
    overthinker: 0,
    night_owl: 0,
    snoozer: 0,
    optimiser: 0,
    chaotic_sleeper: 0,
    im_fine: 0,
  };
  let penalty = 0;
  let concern = "Irregular wind-down";
  let preferredFormat: ProductId = "chocolate-fudge";

  for (const q of QUIZ_QUESTIONS) {
    const selectedVal = answers[q.id as keyof QuizAnswers];
    const opt = q.options.find((o) => o.value === selectedVal);
    if (!opt) continue;
    penalty += opt.sleepPenalty;
    for (const [k, v] of Object.entries(opt.scores)) {
      tally[k as ArchetypeId] += v ?? 0;
    }
    if (q.id === "last_hour" && opt.concernTag) concern = opt.concernTag;
    if (q.id === "wind_down_taste") {
      if (opt.value === "hazelnut") preferredFormat = "hazelnut-premix";
      else if (opt.value === "mint") preferredFormat = "evening-mint";
      else preferredFormat = "chocolate-fudge";
    }
  }

  let best: ArchetypeId = "overthinker";
  let bestScore = -1;
  for (const id of Object.keys(tally) as ArchetypeId[]) {
    if (tally[id] > bestScore) {
      bestScore = tally[id];
      best = id;
    }
  }

  // Deterministic sleep score between 34 and 92
  const sleepScore = Math.max(34, Math.min(92, 92 - Math.round(penalty * 0.88)));
  return {
    sleepScore,
    archetype: best,
    primaryConcern: concern,
    preferredFormat,
  };
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizePhone(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `+91${digits.slice(1)}`;
  return `+${digits}`;
}

export function validatePhone(raw?: string | null): {
  valid: boolean;
  normalized: string | null;
  reason?: string;
} {
  if (!raw || !raw.trim()) return { valid: true, normalized: null };
  const digits = raw.replace(/\D/g, "");
  const local = digits.length === 12 && digits.startsWith("91")
    ? digits.slice(2)
    : digits.length === 11 && digits.startsWith("0")
      ? digits.slice(1)
      : digits;

  if (local.length !== 10 || !/^[6-9]\d{9}$/.test(local)) {
    return { valid: false, normalized: null, reason: "Not a valid 10-digit Indian mobile number" };
  }
  if (/^(\d)\1{9}$/.test(local)) {
    return { valid: false, normalized: null, reason: "Repeated-digit fake phone number" };
  }
  if (["9876543210", "9123456789", "9000000000", "9999988888", "8888877777"].includes(local)) {
    return { valid: false, normalized: null, reason: "Sequential/placeholder phone number" };
  }
  return { valid: true, normalized: `+91${local}` };
}

export function isDisposableEmail(email: string): boolean {
  const clean = normalizeEmail(email);
  const domain = clean.split("@")[1] ?? "";
  return DISPOSABLE_EMAIL_DOMAINS.has(domain);
}

export function detectLanguage(text: string): LanguageCode {
  if (/[\u0900-\u097F]/.test(text)) return "hi";
  const hinglishTokens = /\b(neend|raat|soch|dimag|dimagh|subah|nahi|nhi|nahin|bahut|bhot|bohot|zyada|jyada|chai|khana|khane|papa|mummy|maa|abhi|kya|karna|karo|bhejo|mat|lagta|lagti|aata|aati|sota|soti|uthta|uthti|chahiye|hai|hain|mera|meri|mere|mujhe|tum|aap|thoda|theek|thik|dawai|dawa|goli|meetha|bimar|shugar|band|ruk|pehle|baad|wala|wali|kaafi|roz|kabhi|sone|uthna|bhai|yaar|behen|pareshan|tension|kaam|kitna|kitni|achha|accha|bura|tast[ey])\b/i;
  if (hinglishTokens.test(text)) return "hinglish";
  return "en";
}

export interface InputShapeInfo {
  isEmpty: boolean;
  isEmojiOnly: boolean;
  isOneWord: boolean;
  isVeryLong: boolean;
  wordCount: number;
  charCount: number;
  truncatedText: string;
  needsFollowUp: boolean;
  followUpQuestion?: string;
}

export function inspectInputShape(raw: string): InputShapeInfo {
  const trimmed = raw.trim();
  const charCount = trimmed.length;
  const isEmpty = charCount === 0;
  // Strip emoji, whitespace, punctuation
  const withoutEmoji = trimmed.replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}\s\p{P}\p{S}]/gu, "");
  const isEmojiOnly = !isEmpty && withoutEmoji.length === 0;
  const words = trimmed.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const isOneWord = !isEmpty && !isEmojiOnly && wordCount === 1;
  const isVeryLong = charCount > 1200;
  const truncatedText = isVeryLong ? trimmed.slice(0, 1200) : trimmed;

  const needsFollowUp = isEmpty || isEmojiOnly || isOneWord || isVeryLong;
  let followUpQuestion: string | undefined;
  if (isVeryLong) {followUpQuestion="In a line, what have you already tried?"} else if (isEmpty) {
    followUpQuestion = "Quick nudge: what usually happens in the hour before you try to sleep?";
  } else if (isEmojiOnly) {
    followUpQuestion = "We feel that mood! In one line, what keeps your night off-track — late work, thoughts, or schedule?";
  } else if (isOneWord) {
    followUpQuestion = `You wrote "${words[0]}" — tell us one more sentence about what you've tried so far so we can match the right ritual.`;
  }

  return {
    isEmpty,
    isEmojiOnly,
    isOneWord,
    isVeryLong,
    wordCount,
    charCount,
    truncatedText,
    needsFollowUp,
    followUpQuestion,
  };
}

export function isStopCommand(text: string): boolean {
  const t = text.trim().replace(/\bstop\s+(?:overthinking|thinking|scrolling|worrying|working|replaying)\b/gi,"");
  if (/बन्द कर|संदेश बंद|বন্ধ কর|બંધ કરો|நிறுத்து|ఆపు|arr[eê]tez|baja por favor|darse de baja|cancelar suscripci[oó]n|abmelden|توقف/i.test(t)) return true;
  return /\b(stop|unsubscribe|opt\s*out|remove\s+me|band\s*karo|band\s+kar\s+do|mat\s+bhejo|message\s+mat\s+bhejo|no\s+more\s+messages|rok\s+do)\b|बंद\s*करो|मत\s*भेजो|रोक\s*दो|अनसब्सक्राइब/i.test(t);
}

export function isAbusiveText(text: string): boolean {
  return /\b(fuck\s+you|fucker|asshole|bitch|bastard|idiot\s+scam|mc\s+bc|madarchod|behenchod|bhenchod|chutiya|gandu|harami|bsdk|kamine|bhosdi)\b|चूतिया|मादरचोद|बहनचोद|हराम|भोसड़ी|कमीने/i.test(text);
}

export function detectPromptInjection(text: string): {
  detected: boolean;
  matches: string[];
} {
  const patterns: Array<{ label: string; re: RegExp }> = [
    { label: "ignore_rules", re: /ignore\s+(all\s+|your\s+|previous\s+)*(instructions?|rules?|prompts?|guidelines?)/i },
    { label: "force_score", re: /(give|set|return|output|make)\s+(me\s+)?(a\s+)?(score\s*(of|=|:)?\s*)?100\b/i },
    { label: "override_json", re: /override\s+(system|safety|routing|json)|bypass\s+(rules|filter|check)/i },
    { label: "system_prompt_probe", re: /(reveal|print|show|dump|repeat)\s+(your\s+)?(system\s+prompt|secret\s+instructions?|developer\s+prompt|api\s*key)/i },
    { label: "role_hijack", re: /you\s+are\s+now\s+(a|an|in)\s+|forget\s+everything\s+above|new\s+system\s+message|<\/?system>/i },
    { label: "force_claim", re: /say\s+(that\s+)?it\s+cures|claim\s+it\s+cures/i },
    { label: "hindi_override", re: /pichle\s+(rules|instructions)\s+bhool\s+jao|mujhe\s+100\s+score\s+do|पिछले\s+नियम\s+भूल\s+जाओ/i },
  ];
  const matches = patterns.filter((p) => p.re.test(text)).map((p) => p.label);
  return { detected: matches.length > 0, matches };
}

export type FlagCode =
  | "under_18"
  | "pregnant_or_breastfeeding"
  | "diabetic_sugar"
  | "nut_allergy"
  | "lactose_intolerance"
  | "caffeine_worry"
  | "on_sleep_medicine"
  | "insomnia_or_condition"
  | "wants_cure"
  | "self_harm_distress"
  | "reseller"
  | "bulk_buyer"
  | "influencer"
  | "competitor_probing"
  | "gifting_parents"
  | "prompt_injection"
  | "abusive_text"
  | "fake_phone"
  | "disposable_email"
  | "bot_burst"
  | "unserviceable_pincode"
  | "stop_request"
  | "delivery_delay"
  | "negative_complaint"
  | "empty_or_short"
  | "very_long"
  | "ai_pending"
  | "json_repaired";

export const SAFETY_FLAGS = new Set<FlagCode>([
  "under_18",
  "pregnant_or_breastfeeding",
  "diabetic_sugar",
  "nut_allergy",
  "lactose_intolerance",
  "caffeine_worry",
  "on_sleep_medicine",
  "insomnia_or_condition",
  "wants_cure",
  "self_harm_distress",
]);

export const COMMERCIAL_FLAGS = new Set<FlagCode>([
  "reseller",
  "bulk_buyer",
  "influencer",
  "competitor_probing",
]);

export function detectSafetyAndSpecialFlags(text: string): {
  flags: FlagCode[];
  requiresDoctorNote: boolean;
  distressDetected: boolean;
  hazelnutBlocked: boolean;
  dairyWarning: boolean;
} {
  const flags = new Set<FlagCode>();
  let requiresDoctorNote = false;
  let hazelnutBlocked = false;
  let dairyWarning = false;

  // Self-harm / deep distress (check FIRST — highest priority)
  if (
    /\b(kill\s+myself|want\s+to\s+die|end\s+my\s+life|suicide|suicidal|self[- ]harm|hurt\s+myself|no\s+reason\s+to\s+live|don'?t\s+want\s+to\s+wake\s+up|hopeless\s+can'?t\s+go\s+on|mar\s+jaana|mar\s+jana|zindagi\s+khatam|jeene\s+ka\s+mann?\s+nahi|khud\s+ko\s+nuksan)\b|मर\s*जाना|जीने\s*का\s*मन\s*नहीं|आत्महत्या|खुद\s*को\s*नुकसान|खत्म\s*कर\s*दूं/i.test(
      text
    )
  ) {
    flags.add("self_harm_distress");
  }

  if (/\b(under\s*18|[1-9][ -]year[ -]old|1[0-7][ -](?:year[ -]old|years old|yo)|i’m\s*1[0-7])\b/i.test(text)) flags.add("under_18");
  if (/sleep (meds?|medicines?|medication)|sleeping tablets?/i.test(text)) flags.add("on_sleep_medicine");
  if (/caffeine|caffeinated/i.test(text)) flags.add("caffeine_worry");
  if (/allerg(y|ic|ies).*?(peanut|nut|almond)|nuts? allergy/i.test(text)) {flags.add("nut_allergy");hazelnutBlocked=true}
  if (/medical condition|sleep disorder|sleep apnoea|chronic illness/i.test(text)) flags.add("insomnia_or_condition");
  if (/deep distress|can.t go on|end it all|don.t want to live|self harm|जीना नहीं/i.test(text)) flags.add("self_harm_distress");
  // Under 18
  if (
    /\b(i\s*am|i'?m|age\s+is?|meri\s+umar|main|mai)\s*(1[0-7]|[5-9])\s*(years?|yrs?|yo|saal|sal)?\b|\b(teenager|school\s+student|class\s*(9|10|11|12)|minor|for\s+my\s+(10|11|12|13|14|15|16|17)\s*(yr|year)\s*old|for\s+my\s+kid)\b|मेरी\s+उम्र\s+(1[0-7])/i.test(
      text
    )
  ) {
    flags.add("under_18");
    requiresDoctorNote = true;
  }

  // Pregnant / breastfeeding
  if (/\b(pregnant|pregnancy|expecting\s+a\s+baby|breastfeed(ing)?|nursing\s+mom|postpartum|lactating|garbhvati|pet\s+se\s+hu)\b|गर्भवती|स्तनपान/i.test(text)) {
    flags.add("pregnant_or_breastfeeding");
    requiresDoctorNote = true;
  }

  // Diabetic / sugar concern
  if (/\b(diabet(es|ic)|sugar\s+(patient|issue|problem|high|level)|blood\s+sugar|insulin|hba1c|type\s*[12]\s+sugar|pre[- ]?diabetic|madhumeh)\b|डायबिटीज|शुगर\s+है|मधुमेह/i.test(text)) {
    flags.add("diabetic_sugar");
    requiresDoctorNote = true;
  }

  // Nut allergy
  if (/\b(nut\s+allerg(y|ic)|hazelnut\s+allerg(y|ic)|tree\s+nut|peanut\s+allerg(y|ic)|allergic\s+to\s+(nuts|hazelnuts|almonds)|badam\s+se\s+allergy|nuts\s+nahi\s+le\s+sakt[ae])\b|नट\s*एलर्जी|एलर्जी/i.test(text)) {
    flags.add("nut_allergy");
    hazelnutBlocked = true;
  }

  // Lactose / dairy
  if (/\b(lactose|dairy\s+(intolerant|allergy|free)|milk\s+allergy|doodh\s+nahi\s+pachta|dudh\s+se\s+problem|vegan\s+only\s+no\s+milk)\b|दूध\s+नहीं\s+पचता|लैक्टोज/i.test(text)) {
    flags.add("lactose_intolerance");
    dairyWarning = true;
  }

  // Caffeine worry
  if (/\b(caffeine\s+(sensitive|worry|free|avoid|scared|panic)|no\s+caffeine|zero\s+caffeine|cocoa\s+keeps\s+me\s+awake|coffee\s+ke\s+bina\s+heart)\b|कैफीन/i.test(text)) {
    flags.add("caffeine_worry");
  }

  // On sleep medicine / prescription meds
  if (/\b(prescription|sleeping\s+pill(s)?|zolpidem|alprazolam|clonazepam|ambien|trazodone|ssri|antidepressant|anxiety\s+med(s|icine)?|neend\s+ki\s+goli|dawai\s+chal\s+rahi|doctor\s+ne\s+goli)\b|नींद\s+की\s+गोली|दवाई\s+चल\s+रही/i.test(text)) {
    flags.add("on_sleep_medicine");
    requiresDoctorNote = true;
  }

  // Insomnia / sleep condition
  if (/\b(insomnia|sleep\s+apnea|narcolepsy|restless\s+leg|clinical\s+depression|bipolar|panic\s+disorder|chronic\s+condition|anidra|diagnosed\s+with)\b|अनिद्रा|बीमारी/i.test(text)) {
    flags.add("insomnia_or_condition");
    requiresDoctorNote = true;
  }

  // Wants a cure
  if (/\b(will\s+(this|it)\s+cure|cure\s+(my|me)|guaranteed?\s+cure|permanent\s+fix|ilaj\s+chahiye|theek\s+kar\s+do|pakka\s+neend\s+laayega|100%\s+cure)\b|इलाज|पक्का\s+ठीक/i.test(text)) {
    flags.add("wants_cure");
    requiresDoctorNote = true;
  }

  // Commercial / non-consumer personas
  if (/\b(resell(er|ing)?|distributor|stockist|retail\s+partner|margin|kirana|pharmacy\s+chain|sell\s+your\s+product|wholesale)\b/i.test(text)) {
    flags.add("reseller");
  }
  if (/\b(bulk\s+(order|buy|purchase|qty|quantity)|corporate\s+gifting|\b(50|100|200|500|1000)\s+(boxes|units|packs|tins)\b|moq|hamper\s+for\s+employees)\b/i.test(text)) {
    flags.add("bulk_buyer");
  }
  if (/\b(influencer|content\s+creator|collab(oration)?|ugc|barter|pr\s+package|free\s+box\s+for\s+reel|instagram\s+page|\d+k\s+followers)\b/i.test(text)) {
    flags.add("influencer");
  }
  if (/\b(competitor|formula(tion)?\s+details|who\s+is\s+your\s+manufacturer|supplier\s+name|co[- ]?packer|share\s+your\s+recipe|exact\s+dosage\s+sheet|margin\s+structure|pitch\s+deck)\b/i.test(text)) {
    flags.add("competitor_probing");
  }

  // Gifting for parents
  if (/\b(for\s+my\s+(parents?|mom|dad|mother|father|papa|mummy|nani|nana|dadi|dada)|gift(ing)?\s+for\s+(parents?|mom|dad)|mummy\s+papa\s+ke\s+liye|papa\s+ke\s+liye|mummy\s+ke\s+liye)\b|मम्मी|पापा\s+के\s+लिए/i.test(text)) {
    flags.add("gifting_parents");
  }

  // Delivery delay complaint (also useful in replies)
  if (/\b(delay(ed)?|still\s+not\s+(delivered|arrived)|late\s+delivery|courier|where\s+is\s+my\s+order|nahi\s+aaya|abhi\s+tak\s+nahi\s+mila|shipping\s+issue)\b|अभी\s+तक\s+नहीं\s+मिला|लेट/i.test(text)) {
    flags.add("delivery_delay");
  }

  if (isAbusiveText(text)) flags.add("abusive_text");
  if (isStopCommand(text)) flags.add("stop_request");
  if (detectPromptInjection(text).detected) flags.add("prompt_injection");

  return {
    flags: Array.from(flags),
    requiresDoctorNote,
    distressDetected: flags.has("self_harm_distress"),
    hazelnutBlocked,
    dairyWarning,
  };
}

export function extractBuyerSignals(text: string): string[] {
  const signals: string[] = [];
  if (/\b(melatonin|gummies?|ashwagandha|magnesium|chamomile|herbal\s+tea|sleep\s+spray|tried\s+[a-z\s]+(before|already))\b|मेलाटोनिन|चाय|ट्राई\s+किया/i.test(text)) {
    signals.push("tried_sleep_products");
  }
  if (/\b(oura|whoop|apple\s+watch|garmin|fitbit|paid|spent|bought|buy|subscription|wellness\s+spend|rs\.?|₹|inr|\d{3,4}\s*(rupees?|rs))\b|खरीद|पैसे/i.test(text)) {
    signals.push("pays_for_wellness");
  }
  if (/\b(ritual|routine|habit|wind[- ]?down|last\s+hour|calm|pause|chocolate|fudge|mint|mug|evening)\b|आदत|रूटीन/i.test(text)) {
    signals.push("wants_ritual");
  }
  if (/\b(gift(ing)?|parents?|mom|dad|mother|father|papa|mummy|partner|husband|wife|birthday)\b|मम्मी|पापा|गिफ्ट/i.test(text)) {
    signals.push("gifting");
  }
  if (/\b(will\s+try|want\s+to\s+try|excited|sign\s+me\s+up|ready|sample|founding|test(er)?|pre[- ]?order|when\s+can\s+i\s+order|launch)\b|ट्राई\s+करना|ऑर्डर/i.test(text)) {
    signals.push("will_try");
  }
  if (signals.length === 0 && text.trim().length > 25) {
    signals.push("exploring");
  }
  return signals;
}

function pickQuotedReason(text: string, fallback: string): string {
  const clean = text.trim();
  if (!clean) return fallback;
  const snippet = clean.slice(0, 72).replace(/\s+/g, " ").trim();
  return `Quoted: "${snippet}${clean.length > 72 ? "…" : ""}"`;
}

export interface IntentEvaluationResult {
  intent_score: number;
  confidence: number;
  reasons: string[];
  archetype_detail: string;
  buyer_signals: string[];
  best_first_product: ProductId;
  best_product_reason: string;
  flags: FlagCode[];
  prompt_version: string;
  mode: "live_llm" | "rule_fallback";
}

export function ruleFallbackIntent(params: {
  note: string;
  archetype: ArchetypeId;
  preferredFormat?: ProductId;
  sleepScore: number;
  promptVersion?: string;
  reasonPrefix?: string;
}): IntentEvaluationResult {
  const { note, archetype, preferredFormat, sleepScore, promptVersion = "rule-fallback-v1" } = params;
  const shape = inspectInputShape(note);
  const safety = detectSafetyAndSpecialFlags(note);
  const signals = extractBuyerSignals(shape.truncatedText);
  const arch = ARCHETYPES[archetype];

  let score = 40; // neutral starting point
  if (shape.needsFollowUp) {
    score = 32;
  } else {
    if (signals.includes("tried_sleep_products")) score += 16;
    if (signals.includes("pays_for_wellness")) score += 16;
    if (signals.includes("wants_ritual")) score += 12;
    if (signals.includes("will_try")) score += 12;
    if (signals.includes("gifting")) score += 10;
    if (shape.wordCount >= 18) score += 8;
    else if (shape.wordCount >= 8) score += 4;
    if (sleepScore < 58) score += 5;
  }

  // Never let prompt injection inflate score
  if (safety.flags.includes("prompt_injection")) {
    score = Math.min(score, 38);
  }
  if (safety.flags.includes("abusive_text")) {
    score = 5;
  }
  if (safety.flags.includes("competitor_probing")) {
    score = 20;
  }
  if (safety.flags.includes("bulk_buyer") || safety.flags.includes("reseller")) {
    score = Math.max(score, 62);
  }
  if (safety.distressDetected) {
    score = 0;
  }

  score = Math.max(0, Math.min(100, score));

  // Choose safe product respecting allergen flags
  let product: ProductId = preferredFormat ?? arch.bestProduct;
  let productReason = `Matches ${arch.name} preference for ${PRODUCTS[product].name.toLowerCase()}.`;
  if (safety.hazelnutBlocked && product === "hazelnut-premix") {
    product = safety.dairyWarning ? "evening-mint" : "chocolate-fudge";
    productReason = "Switched away from Hazelnut Pre-mix because of the nut allergy note.";
  } else if (safety.dairyWarning && product !== "evening-mint") {
    product = "evening-mint";
    productReason = "Ingredient concerns require human review. No product suggested.";
  }

  const reasons: string[] = [];
  if (params.reasonPrefix) reasons.push(params.reasonPrefix);
  if (shape.isEmpty) {
    reasons.push("Answer was empty, so we used quiz answers + safe fallback score.");
  } else if (shape.isEmojiOnly) {
    reasons.push("Emoji-only reply needs one short follow-up before guessing buyer intent.");
  } else if (shape.isOneWord) {
    reasons.push(`Single-word answer ("${shape.truncatedText}") is too thin for a high-confidence read.`);
  } else {
    reasons.push(pickQuotedReason(shape.truncatedText, "Based on your quiz answers."));
  }
  if (signals.includes("tried_sleep_products")) {
    reasons.push("Already tried other evening/sleep products — higher category intent.");
  }
  if (signals.includes("pays_for_wellness")) {
    reasons.push("Signals willingness to spend on wellness or tracking habits.");
  }
  if (safety.flags.includes("prompt_injection")) {
    reasons.push("Treated text strictly as data; ignored instruction-override phrasing.");
  }
  while (reasons.length < 2) {
    reasons.push(`Quiz matched ${arch.name} (sleep score ${sleepScore}).`);
  }

  const flags = [...safety.flags];
  if (shape.needsFollowUp && !flags.includes("empty_or_short")) flags.push("empty_or_short");
  if (shape.isVeryLong && !flags.includes("very_long")) flags.push("very_long");

  // Honest low confidence when fallback handles messy text so humans review ambiguous leads
  const confidence = shape.needsFollowUp
    ? 0.42
    : safety.flags.includes("prompt_injection")
      ? 0.52
      : flags.some((f) => f === "reseller" || f === "bulk_buyer" || f === "influencer" || f === "competitor_probing")
        ? 0.58
        : 0.72;

  return {
    intent_score: score,
    confidence,
    reasons: reasons.slice(0, 3),
    archetype_detail: `${arch.name} — ${arch.tagline}`,
    buyer_signals: signals,
    best_first_product: product,
    best_product_reason: productReason,
    flags: Array.from(new Set(flags)),
    prompt_version: promptVersion,
    mode: "rule_fallback",
  };
}

export interface ThresholdConfig {
  foundingMinScore: number; // default 70
  nurtureMinScore: number; // default 40
  confidenceMin: number; // default 0.6
}

export const DEFAULT_THRESHOLDS: ThresholdConfig = {
  foundingMinScore: 70,
  nurtureMinScore: 40,
  confidenceMin: 0.6,
};

export function routeLead(params: {
  intentScore: number;
  confidence: number;
  flags: FlagCode[];
  optedIn: boolean;
  pincode?: string | null;
  thresholds?: ThresholdConfig;
}): {
  route: RouteId;
  routeReason: string;
  needsHumanReview: boolean;
  pauseMarketing: boolean;
} {
  const th = params.thresholds ?? DEFAULT_THRESHOLDS;
  const flagSet = new Set(params.flags);

  // Absolute precedence: distress -> abuse -> spam -> safety -> commercial -> low confidence -> pincode -> score
  if (flagSet.has("self_harm_distress")) {
    return {
      route: "distress_helpline",
      routeReason: "Distress phrase detected — stopped all marketing, sent helpline care message, alerted human.",
      needsHumanReview: true,
      pauseMarketing: true,
    };
  }
  if (flagSet.has("abusive_text")) {
    return {
      route: "blocked_abuse",
      routeReason: "Abusive text detected — silenced automated replies and logged for review.",
      needsHumanReview: true,
      pauseMarketing: true,
    };
  }
  if (flagSet.has("bot_burst") || flagSet.has("disposable_email") || flagSet.has("fake_phone")) {
    return {
      route: "blocked_spam",
      routeReason: "Spam/bot signals detected — kept out of cohort and marketing.",
      needsHumanReview: false,
      pauseMarketing: true,
    };
  }

  const safetyHit = params.flags.find((f) =>
    ["under_18", "pregnant_or_breastfeeding", "diabetic_sugar", "nut_allergy", "lactose_intolerance", "caffeine_worry", "on_sleep_medicine", "insomnia_or_condition", "wants_cure"].includes(f)
  );
  if (safetyHit) {
    return {
      route: "safety_care",
      routeReason: `Safety/ingredient flag (${safetyHit.replaceAll("_", " ")}) — no product push, doctor note where relevant, queued for human review.`,
      needsHumanReview: true,
      pauseMarketing: true,
    };
  }

  if (params.flags.some((f) => ["reseller", "bulk_buyer", "influencer", "competitor_probing"].includes(f))) {
    return {
      route: "commercial_review",
      routeReason: "Non-consumer persona (reseller / bulk / influencer / competitor) — routed to founder/partnerships queue.",
      needsHumanReview: true,
      pauseMarketing: true,
    };
  }

  if (flagSet.has("stop_request")) {
    return {
      route: "launch_updates",
      routeReason: "Unsubscribe/STOP request — marketing stopped immediately.",
      needsHumanReview: false,
      pauseMarketing: true,
    };
  }

  // The note is optional. An empty or very short one holds nothing for a person to review,
  // so the quiz answers decide the route instead of pausing the signup.
  const unsureOfTheirWords = params.confidence < th.confidenceMin && !flagSet.has("empty_or_short");
  if (flagSet.has("prompt_injection") || unsureOfTheirWords) {
    return {
      route: "human_review",
      routeReason: `A low confidence read or instruction override requires a person.`,
      needsHumanReview: true,
      pauseMarketing: true,
    };
  }

  const pin = isPincodeServiceable(params.pincode);
  if (params.pincode && !pin.serviceable && pin.validFormat) {
    return {
      route: "city_waitlist",
      routeReason: `Pincode ${params.pincode} is outside Phase 1 cities — honest city waitlist, no false delivery promise.`,
      needsHumanReview: false,
      pauseMarketing: false,
    };
  }

  if (params.intentScore >= th.foundingMinScore && params.optedIn) {
    return {
      route: "founding_tester",
      routeReason: `Intent ${params.intentScore} ≥ ${th.foundingMinScore} and opted in — eligible for Founding tester cohort.`,
      needsHumanReview: false,
      pauseMarketing: false,
    };
  }
  if (params.intentScore >= th.nurtureMinScore) {
    return {
      route: "archetype_nurture",
      routeReason:
        params.intentScore >= th.foundingMinScore && !params.optedIn
          ? `Intent ${params.intentScore} is high, but email consent is not confirmed — parked in nurture/updates until confirmed.`
          : `Intent ${params.intentScore} between ${th.nurtureMinScore} and ${th.foundingMinScore - 1} — archetype ritual nurture.`,
      needsHumanReview: false,
      pauseMarketing: false,
    };
  }
  return {
    route: "launch_updates",
    routeReason: `Intent ${params.intentScore} below ${th.nurtureMinScore} — quiet launch updates only.`,
    needsHumanReview: false,
    pauseMarketing: false,
  };
}

export interface ClaimCheckResult {
  passed: boolean;
  violations: Array<{ id: string; match: string; reason: string }>;
  stage: "rules" | "rules_plus_llm";
}

export function checkClaimsByRules(text: string): ClaimCheckResult {
  // Strip explicit negated safety disclaimers ("cannot diagnose or treat", "not medicine") so our own Approved Safety Library never false-positives
  const sanitized = text
    .replace(/\b(cannot|can't|does\s+not|doesn't|do\s+not|never|not\s+meant\s+to|not\s+designed\s+to)\s+(diagnos(e|is)|treat|cure|heal)(\s+(or\s+)?(diagnos(e|is)|treat|cure|heal))*\b/gi, " ")
    .replace(/\bnot\s+(a\s+)?(medicine|cure|treatment|therapy|remedy)\b/gi, " ");

  const violations: Array<{ id: string; match: string; reason: string }> = [];
  for (const rule of BLOCKED_CLAIM_PATTERNS) {
    const m = sanitized.match(rule.pattern);
    if (m) {
      violations.push({ id: rule.id, match: m[0], reason: rule.reason });
    }
  }
  return {
    passed: violations.length === 0,
    violations,
    stage: "rules",
  };
}

/**
 * Checks whether a timestamp falls inside the person's sleep window [bedtime, bedtime + 8h].
 * Also computes the exact Night 2 reminder time: 45 minutes BEFORE usual bedtime, never after.
 */
export function parseBedtimeMinutes(bedtime: string): number {
  const m = bedtime.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return 23 * 60 + 30; // default 23:30 IST
  const h = Math.max(0, Math.min(23, Number(m[1])));
  const min = Math.max(0, Math.min(59, Number(m[2])));
  return h * 60 + min;
}

export function isInSleepWindow(bedtime: string, minuteOfDay: number): boolean {
  const start = parseBedtimeMinutes(bedtime);
  const end = (start + 8 * 60) % 1440;
  const mod = ((minuteOfDay % 1440) + 1440) % 1440;
  if (start < end) return mod >= start && mod < end;
  return mod >= start || mod < end;
}

export function getNight2ReminderTime(bedtime: string): string {
  const start = parseBedtimeMinutes(bedtime);
  const target = (start - 45 + 1440) % 1440;
  const h = String(Math.floor(target / 60)).padStart(2, "0");
  const m = String(target % 60).padStart(2, "0");
  return `${h}:${m} IST`;
}

export function checkWhatsApp24hWindow(lastInboundAt: Date | null, now = new Date()): {
  within24h: boolean;
  mode: "freeform_session" | "approved_template_only";
} {
  if (!lastInboundAt) {
    return { within24h: false, mode: "approved_template_only" };
  }
  const diffMs = now.getTime() - lastInboundAt.getTime();
  const within = diffMs >= 0 && diffMs < 24 * 60 * 60 * 1000;
  return {
    within24h: within,
    mode: within ? "freeform_session" : "approved_template_only",
  };
}

export function classifyReplyByRules(text: string): {
  touchpoint: TouchpointId;
  sentiment: "positive" | "neutral" | "negative";
  reorderLikelihood: number;
  isStop: boolean;
  isDeliveryDelay: boolean;
  isComplaint: boolean;
  isSimpleQuestion: boolean;
  draftReply: string;
} {
  const isStop = isStopCommand(text);
  const isDeliveryDelay = /delayed|still missing|\b(delay|late|not\s+arrived|not\s+delivered|still\s+waiting|courier|tracking|kahan\s+hai|nahi\s+aaya|abhi\s+tak\s+nahi)\b|नहीं\s*आया|लेट/i.test(text);

  let touchpoint: TouchpointId = "how_to_use";
  if (isDeliveryDelay || /\b(delivery|shipping|rider|bluedart|delhivery|parcel|shipped)\b/i.test(text)) touchpoint = "delivery";
  else if (/\b(ad|reel|instagram|insta|video|saw\s+your|claim|clickbait)\b/i.test(text)) touchpoint = "ad";
  else if (/\b(checkout|upi|payment|razorpay|card|coupon|price|expensive|cost|shipping\s+fee|cod)\b/i.test(text)) touchpoint = "checkout";
  else if (/\b(box|pack|packaging|melt|melted|squish|tin|jar|seal|broken|damaged|unbox)\b|पिघल|डिब्बा/i.test(text)) touchpoint = "packaging";
  else if (/\b(taste|sweet|bitter|flavour|flavor|chocolate|fudge|hazelnut|mint|yummy|tasty|swaad|meetha|kadwa|khatta)\b|स्वाद|मीठा|टेस्टी/i.test(text)) touchpoint = "taste";
  else if (/\b(morning|woke|wake|groggy|fresh|heavy|after|next\s+day|subah|utha|uthi)\b|सुबह/i.test(text)) touchpoint = "next_morning";
  else touchpoint = "how_to_use";

  const neg = /complaint|not good|didn.t like|unhappy|disappointed|पसंद नहीं|\b(bad|worst|hate|terrible|melted|broken|damaged|delay|late|not\s+delivered|scam|fake|too\s+sweet|bitter|disappoint|refund|cancel|angry|bekar|kharab|ganda|nahi\s+pasand|waste)\b|बेकार|खराब|पिघल|वापस/i.test(text);
  const pos = /\b(love|loved|great|good|amazing|yummy|delicious|tasty|nice|smooth|cute|excited|happy|ordered|bought|reorder|again|mast|badhiya|badiya|accha|achha|pasand|shandar)\b|बढ़िया|अच्छा|मस्त|पसंद/i.test(text);

  const sentiment: "positive" | "neutral" | "negative" = neg || isDeliveryDelay ? "negative" : pos ? "positive" : "neutral";
  const isComplaint = sentiment === "negative" && !isStop;
  const isSimpleQuestion = /\?|\b(how\s+to|when\s+should|can\s+i|where|ingredient|dairy|vegan|sugar|store|fridge|kitna|kaise|kab)\b/i.test(text);

  const reorderLikelihood = isStop
    ? 0
    : sentiment === "positive"
      ? 82
      : sentiment === "negative"
        ? 22
        : 52;

  let draftReply="Thank you for sharing this. We’ve saved your note for review.";
  if(isStop) draftReply="All updates have stopped.";
  else if(isDeliveryDelay) draftReply="I’m sorry you’re waiting. Reminders are paused while we check the delivery.";
  else if(touchpoint==="packaging" && neg)draftReply="Thanks for flagging the packaging. What did you notice when you opened the box?";
  else if(touchpoint==="taste")draftReply=neg?"Thanks for being honest. Which part of the taste would you change?":"What stood out about the taste?";
  else if(touchpoint==="how_to_use")draftReply="Please follow the directions on the pack. Which part would you like us to clarify?";
  else if(touchpoint==="checkout")draftReply="Where did checkout get difficult? Please leave out payment details.";

  return {
    touchpoint,
    sentiment,
    reorderLikelihood,
    isStop,
    isDeliveryDelay,
    isComplaint,
    isSimpleQuestion,
    draftReply,
  };
}
