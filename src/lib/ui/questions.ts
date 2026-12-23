// The five sleep-check questions from the Pencil design.
// Each answer maps onto an existing scored answer, so scoring in rules.ts is unchanged.
// "Waking in the night" has no scored slot; it is saved as night_waking and shown to the founder only.
export type UiQuestion = {
  id: string;
  title: string;
  options: { label: string; key: string; value: string }[];
};

export const UI_QUESTIONS: UiQuestion[] = [
  {
    id: "falling_asleep",
    title: "How easily do you fall asleep?",
    options: [
      { label: "Pretty easily", key: "screen_cutoff", value: "60m_before" },
      { label: "It takes a little while", key: "screen_cutoff", value: "30m_before" },
      { label: "I lie awake for ages", key: "screen_cutoff", value: "in_bed" },
      { label: "It changes each night", key: "screen_cutoff", value: "30m_before" },
    ],
  },
  {
    id: "busy_thoughts",
    title: "Does your mind keep running at bedtime?",
    options: [
      { label: "Most nights", key: "last_hour", value: "racing_thoughts" },
      { label: "Some nights", key: "last_hour", value: "late_second_wind" },
      { label: "Hardly ever", key: "last_hour", value: "checking_scores" },
      { label: "I’m not sure", key: "last_hour", value: "no_pattern" },
    ],
  },
  {
    id: "night_waking",
    title: "Do you wake up during the night?",
    options: [
      { label: "I usually sleep through", key: "night_waking", value: "sleep_through" },
      { label: "Once or twice", key: "night_waking", value: "once_twice" },
      { label: "Several times", key: "night_waking", value: "several" },
      { label: "It varies", key: "night_waking", value: "varies" },
    ],
  },
  {
    id: "morning_energy",
    title: "How do you feel when you wake up?",
    options: [
      { label: "Rested", key: "wake_up", value: "fine_but_late" },
      { label: "Still a little tired", key: "wake_up", value: "unrefreshed_7h" },
      { label: "Exhausted", key: "wake_up", value: "snooze_war" },
      { label: "It depends", key: "wake_up", value: "five_hrs_fine" },
    ],
  },
  {
    id: "bedtime_rhythm",
    title: "Does your bedtime change much?",
    options: [
      { label: "About the same time", key: "consistency", value: "almost_always" },
      { label: "By an hour or so", key: "consistency", value: "sometimes" },
      { label: "By several hours", key: "consistency", value: "rarely" },
      { label: "I work different shifts", key: "consistency", value: "rarely" },
    ],
  },
];

/** Turns picked option indexes into the answer object the backend already understands. */
export function toBackendAnswers(picked: Record<string, number>) {
  const out: Record<string, string> = {};
  for (const q of UI_QUESTIONS) {
    const i = picked[q.id];
    if (i === undefined) continue;
    const o = q.options[i];
    out[o.key] = o.value;
  }
  return out;
}

/** Plain-words summary of the answers for the founder. */
export function describeAnswers(answers: Record<string, string> | null | undefined) {
  if (!answers) return [];
  const rows: { q: string; a: string }[] = [];
  for (const q of UI_QUESTIONS) {
    const o = q.options.find((x) => answers[x.key] === x.value);
    if (o) rows.push({ q: q.title, a: o.label });
  }
  return rows;
}
