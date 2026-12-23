// Small, product-free ritual and a personal line for the result card.
// Trust first: nothing here names a product or makes a health claim.
export type Ritual = { key: string; line: string; title: string; body: string; icon: "notebook" | "phone" | "breath" | "light" | "clock" };

const RITUALS: Record<string, Omit<Ritual, "key" | "line"> & { line: string; words: RegExp }> = {
  work: { words: /work|office|boss|meeting|call|deadline|email|client|kaam|job|project|काम/i, line: "work can wait", title: "Leave work on the page", body: "Write down one thought from work. Close the notebook and leave it for tomorrow.", icon: "notebook" },
  phone: { words: /phone|scroll|reel|insta|screen|youtube|netflix|mobile|फ़ोन|फोन/i, line: "the screen can wait", title: "Let the phone sleep first", body: "Put your phone on charge outside arm’s reach. Give the last ten minutes to something quiet.", icon: "phone" },
  worry: { words: /worr|anx|stress|think|mind|replay|overthink|tension|dimag|soch|सोच|दिमाग/i, line: "your thoughts can rest", title: "One slow minute", body: "Breathe in for four, out for six. Do it six times, with the lights low.", icon: "breath" },
  late: { words: /late|night owl|2 ?am|3 ?am|shift|second wind|awake/i, line: "tonight can end gently", title: "A clear closing cue", body: "Pick one small cue, like dimming the lights at the same time, and let it mean the day is done.", icon: "light" },
};

export function ritualFor(concern: string, answers?: Record<string, string>): Ritual {
  const text = concern || "";
  for (const [key, r] of Object.entries(RITUALS)) if (r.words.test(text)) return { key, line: r.line, title: r.title, body: r.body, icon: r.icon };
  if (answers?.last_hour === "racing_thoughts") return { key: "worry", ...pick("worry") };
  if (answers?.consistency === "rarely" || answers?.last_hour === "late_second_wind") return { key: "late", ...pick("late") };
  if (answers?.screen_cutoff === "in_bed") return { key: "phone", ...pick("phone") };
  return { key: "worry", ...pick("worry") };
}
function pick(k: string) {
  const r = RITUALS[k];
  return { line: r.line, title: r.title, body: r.body, icon: r.icon };
}

export function personalLine(name: string, r: Ritual) {
  const first = (name || "").trim().split(/\s+/)[0];
  const l = r.line.charAt(0).toUpperCase() + r.line.slice(1);
  return first ? `${first}, ${r.line}.` : `${l}.`;
}

export function quoteOf(text: string, max = 140) {
  const t = (text || "").trim().replace(/\s+/g, " ");
  if (!t) return "";
  return t.length > max ? t.slice(0, max - 1).trimEnd() + "…" : t;
}

export function to12h(hhmm: string) {
  const [h, m] = (hhmm || "23:00").split(":").map(Number);
  const ap = h >= 12 ? "pm" : "am";
  const hh = h % 12 || 12;
  return `${hh}:${String(m).padStart(2, "0")} ${ap}`;
}
export function reminderTime(hhmm: string) {
  const [h, m] = (hhmm || "23:00").split(":").map(Number);
  const t = (h * 60 + m - 45 + 1440) % 1440;
  return to12h(`${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`);
}
