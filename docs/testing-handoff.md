# Soo Rich: testing handoff

Read this file first. It covers what was changed on 24 December 2026, the decisions behind it, what is proven on the live site, and what to test next. All times are IST.

To write the submission email, read [submission-email-brief.md](submission-email-brief.md) after this.

## Read before you test

**The live site sends real email from the owner's own Gmail.** Follow these rules:

1. Use only email addresses that Aniket owns or has approved. Never invent an address: it may belong to a stranger.
2. Every new address uses one of **50 total** places and one of **40 a day**. Test the live site with one or two addresses, and do everything else on a local copy.
3. Only **3 new people an hour** get email from the same network. A fourth sign-up still saves and shows a score, but gets no email. That is a limit, not a bug.
4. Never open someone else's unsubscribe link. Opening it is enough to opt that person out.
5. In the founder desk, do not approve, pause, delete or change anything for real people. Two older owner messages are queued for 6:01 pm and 10:01 pm. Leave them alone.
6. Do not ask for, print or commit passwords, API keys, the private invite link, Script Properties values or the Sheet link. Aniket types the founder password.
7. Do not commit, push or merge to `main`. It deploys to production in about a minute. Use a branch and a pull request, and let Aniket merge.
8. Do not weaken the limits, the spam checks or the founder sign-in to make a test pass.

## Links

| What | Where |
|---|---|
| User side | https://soo-rich.vercel.app |
| Founder side | https://admin-soo-rich.vercel.app/founder-login |
| Live code | `main` at `074e13d` |
| First pull request | https://github.com/aniketkrs/soo-rich/pull/18 |
| Second pull request | https://github.com/aniketkrs/soo-rich/pull/19 |

## What Aniket asked for

- Anyone opens the user link, enters any email address, and sees their sleep score at once.
- The scorecard also arrives in that person's inbox quickly.
- The same person appears in the founder desk with their email address and score.
- No hard-coded recipient addresses and no invite link needed.
- Keep the existing design. Keep the founder data private. Keep the anti-spam checks.

## What was changed

### Pull request 18

| Problem | Fix |
|---|---|
| Real people were blocked as bots | Timing no longer trusts the visitor's clock, and the block reason is now saved |
| Skipping the optional note stopped the email | Routing now uses the quiz answers |
| Sign-ups failed or stalled while the dashboard refreshed | Sign-ups wait their turn for the Sheet, and the dashboard shares one read |
| Email status was unclear | The person is saved first. Status is then sending, sent, failed or unconfirmed |
| Follow-ups worked only for the owner | They now work for anyone who confirms, 10 minutes later by default, with limits, quiet hours and a pause switch |
| Dashboard numbers mixed in sample people | Real sign-ups are counted separately, and blocked people show a reason |

### Pull request 19

| Problem | Fix |
|---|---|
| Saving took about 20 seconds | The "quiz completed" counter held the Sheet's only write lock. It is now saved together with the sign-up |
| The result page said "Email updates on" too early | It says "Email updates not confirmed" until the person confirms |

### Settings changed outside the code

| Where | Change |
|---|---|
| Mail script (Apps Script) | Version 4 published on the same web address. Version 3 is the rollback |
| Mail script properties | `SOO_MAILAPP_RECIPIENT_LIMIT` = 50, `SOO_MAILAPP_DAILY_LIMIT` = 60 |
| Vercel, Production | `SOO_MAILAPP_PUBLIC_DAILY_LIMIT` = 40, `SOO_MAILAPP_RECIPIENT_LIMIT` = 50 |

## Decisions made along the way

- **Email for everyone, with a limit.** Aniket wanted any visitor to get the scorecard. The caps stay because the mail comes from a personal Gmail account.
- **No "within 10 seconds" promise.** The email leaves about 15 seconds after the button is pressed, because each Google Sheet step is slow.
- **Public emails do not repeat typed words.** A scorecard sent without the invite leaves out the typed name and note, so nobody can use the form to send their own text to someone else.
- **One scorecard per address.** A second try with the same address updates the person and sends nothing new.
- **Aniket merges.** An agent never merges to `main` in this project.

## Proven on the live site

One real sign-up on the public page, with no invite link:

| Check | Result |
|---|---|
| Score on screen | 0.04 seconds, score 53 |
| Saved to the Sheet | About 12 seconds, one record |
| Scorecard sent | About 15 seconds after the button, one email |
| Scorecard received | Yes, Aniket confirmed it in the inbox |
| Confirm email updates | Works, and planned one follow-up for 10 minutes later |
| Founder desk after sign-in | Shows the same person, score 53, the email address and "Scorecard: Accepted" |
| Founder pages without a password | Closed. Pages go to sign-in, and data requests return 401 |
| Follow-up email | Sent once, 14.5 minutes after confirming, and not early. **Inbox arrival not confirmed yet** |
| Unsubscribe | The founder desk changed to "Opted out", with email permission off. **Not shown live:** stopping an email that was already queued, because none was waiting. Automated tests cover that case |

The address used for this test is now opted out and has had its one scorecard. Use a different approved address for part B.

## Test plan

### A. Local copy, no real email

Do this first. The local app uses its own database and does not touch the live Sheet. Do not create a `.env.local` with live values.

```sh
git clone https://github.com/aniketkrs/soo-rich.git
cd soo-rich
pnpm install --frozen-lockfile
pnpm exec tsc --noEmit
pnpm exec vitest run
pnpm exec next build --webpack
pnpm exec next start -H 127.0.0.1 -p 3417
```

Run the type check and the build one after the other. Together they can fail, because the build rewrites files the type check reads.

Expected test result: 103 tests. On Windows, 2 in `tests/accounts.test.ts` fail because they expect a Mac or Linux path. They failed before these changes too. On a slow PC, one test in `tests/deploy.test.ts` can pass its 5 second limit. If so, run it again with `--testTimeout=60000`.

Then open http://127.0.0.1:3417 and check, using made-up details:

| # | Do this | Expect |
|---|---|---|
| A1 | Finish the quiz and skip the note | A score, and no spam block |
| A2 | Double-click **See my result** | One sign-up, not two |
| A3 | Leave out consent, or type an invalid email | Nothing is saved |
| A4 | Look at the result page | "Email updates not confirmed" |
| A5 | Confirm email updates, then return to the result page | "Email updates on" |
| A6 | Open the pages at 375px and 1440px wide | No sideways scrolling |
| A7 | Open `/dashboard` | The new person is there with the same score |

### B. Live user side, one approved address

| # | Do this | Expect |
|---|---|---|
| B1 | Open the user link in a private window and finish the quiz | The score appears at once |
| B2 | Time from the button to the email | Roughly 15 to 30 seconds. Check Spam too |
| B3 | Compare the score on the page and in the email | They match |
| B4 | Count the scorecard emails | Exactly one |
| B5 | Sign up again with the same address | The person is updated, with no second scorecard |
| B6 | Press **Confirm email updates** | "You're confirmed" |
| B7 | Wait 10 to 15 minutes | One follow-up, "A small evening ritual for tonight" |
| B8 | Open **your own** unsubscribe link from the email | You are opted out, and nothing more arrives |

### C. Live founder side

Aniket signs in first.

| # | Do this | Expect |
|---|---|---|
| C1 | Open the dashboard link signed out | The sign-in page, with no data shown |
| C2 | Open **People → Only real sign-ups** | The new person is at the top with the same score |
| C3 | Click the person | Their email address and email status |
| C4 | After B8, refresh that person | Opted out |
| C5 | Open `/dashboard` on the user address | "Not found" |

## Report back

For each check, write the number, pass or fail, the time, and what you saw. For a failure, add the exact steps and a screenshot with email addresses hidden. Do not call the demo production-ready. Do not mark an email as received unless a person saw it in the inbox.

## Known limits

- Saving takes about 12 seconds, because the data lives in a Google Sheet.
- Follow-ups arrive 10 to 15 minutes after confirming, and wait through the person's sleeping hours.
- "Accepted" means Google took the email. It does not prove that it reached the inbox.
- The unsubscribe link acts as soon as it opens, so a mail scanner could trigger it.
- For a real public launch, use an email service with its own sending domain.

## Undo

- **Stop public email:** remove `SOO_MAILAPP_PUBLIC_DAILY_LIMIT` in Vercel and redeploy.
- **Stop follow-ups:** press **Pause all** in the founder desk.
- **Undo the app changes:** revert the merge on a branch and let Aniket merge it.
- **Undo the mail script:** choose version 3 in Apps Script under Deploy → Manage deployments.

More detail: [follow-ups.md](follow-ups.md).
