/** One small, product-free evening cue per quiz pattern. Shared by the scorecard and automatic notes. */
export const EVENING_TIPS: Readonly<Record<string, string>> = {
  overthinker: "Put tomorrow’s to-do list on paper, then set it aside for the evening.",
  night_owl: "Choose a closing cue for the evening, such as putting your laptop away.",
  snoozer: "Pick one small evening cue you can repeat, such as setting out tomorrow’s things.",
  optimiser: "Set aside the trackers for a few minutes and enjoy a simple evening pause.",
  chaotic_sleeper: "Choose a small, portable evening ritual that fits the places you travel.",
  im_fine: "Make a tiny pocket of time for yourself before you move on from the workday.",
};

export function eveningTip(archetype: string): string {
  return EVENING_TIPS[archetype] ?? "Choose one small cue that marks the end of your day.";
}
