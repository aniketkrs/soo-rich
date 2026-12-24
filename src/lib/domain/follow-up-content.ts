import { eveningTip } from "./evening-tips";

/**
 * The only automatic follow-up texts that can leave the app. No quiz words, names or
 * founder drafts are inserted, so a signup form cannot put its own text into an email.
 */
export const FOLLOW_UP_STEPS = [
  {
    kind: "follow_up_1",
    subject: "A small evening ritual for tonight",
    body: (archetype: string) =>
      `Thank you for joining the Soo Rich community. Here’s a small evening ritual to try tonight:\n\n${eveningTip(archetype)}\n\nA simple reflection from your sleep check, not medical advice.`,
  },
  {
    kind: "follow_up_2",
    subject: "One quiet moment tonight",
    body: () =>
      "Tonight, try keeping your phone out of reach for one quiet moment. What tiny evening cue would you actually look forward to repeating?",
  },
  {
    kind: "follow_up_3",
    subject: "Which little ritual stayed with you?",
    body: () =>
      "Which little ritual felt easiest to make time for? You can share your thoughts from your journey page. Thanks for being part of this concept demo.",
  },
] as const;

export const FOLLOW_UP_SUBJECTS = FOLLOW_UP_STEPS.map((step) => step.subject);
export const FOLLOW_UP_VERSION = "follow-up-v1";
