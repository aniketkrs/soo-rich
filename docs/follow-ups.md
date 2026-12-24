# Scorecards and automatic follow-ups

How a signup becomes an email, who may receive one, and how to switch each part on or off.

## What happens after a signup

1. The quiz shows its score at once. It is computed on the phone with the same rules the server uses.
2. The signup is saved with its scorecard marked **sending**, and the page gets its answer.
3. The scorecard goes to the mail provider. The result is saved as **sent** (accepted by the provider), **failed**, or **preview only** (this address has no sending permission). The result page and the founder desk show that status separately from the score.
4. The scorecard contains a **Confirm email updates** link. Pressing Confirm starts the follow-up clock and proves the address belongs to the person.
5. The scheduler checks every five minutes. The first follow-up is due 10 minutes after confirming, so expect it 10 to 15 minutes after.

"Sent" means Google accepted the email. It does not prove that the email reached the inbox.

## Who can receive real email

| Signup | Scorecard | Follow-ups |
|---|---|---|
| Private invite link | Yes, one per address | Yes, after confirming |
| Public page, daily limit unset or 0 (default) | Preview only | No |
| Public page, daily limit set | Yes, until the limit is reached | Yes, after confirming |

Every send also passes the limits below. An email to a public signup never contains the typed name or note, so the form cannot be used to send someone else's words.

| Limit | Value | Where to change it |
|---|---|---|
| Public scorecards per day (IST) | 0 | Vercel `SOO_MAILAPP_PUBLIC_DAILY_LIMIT`, up to 40 |
| Different people per activation | 10 | `SOO_MAILAPP_RECIPIENT_LIMIT` in **both** Vercel and Script Properties, up to 50 |
| All emails per day | 15 | Script Property `SOO_MAILAPP_DAILY_LIMIT`, up to 60 |
| New addresses per network address per hour | 3 | Fixed |
| Follow-ups per person | 3 | Fixed |

Emails leave from the owner's own Google account, which also has Google's daily quota. For a real public launch, use a transactional email provider with a verified sending domain.

## Follow-up timing

In the founder desk, open **Overview → Automatic follow-ups**. Choose 10 minutes for a demo, 8 and 12 hours for normal use, or up to three delays between 10 minutes and 24 hours, at least 10 minutes apart. **Pause all** holds every follow-up until it is turned on again.

- A change applies to people who confirm after it. Times already planned do not move.
- Nothing is sent in the person's sleeping hours, after an opt-out, or while their journey is paused. A follow-up more than a day late is skipped.
- A refusal before delivery (for example, the daily limit) is tried again an hour later, at most three times. An attempt with an unknown outcome is never repeated, because it may have gone out.

## Deploy in this order

1. In the Sheet's Apps Script project, replace the code with `scripts/sheets/Code.gs` and publish a **new version of the existing web app deployment**, so its URL stays the same. The new script also works with the previous app.
2. Merge the pull request. Vercel deploys `main`.
3. Check that the five-minute trigger for `runSooRichScheduler` exists in the scheduler's Apps Script project. If it is missing, run `installSooRichScheduler` once.

If step 1 is skipped, scorecards still work. Follow-ups are refused before sending and the desk says to redeploy the script.

## Turn it off

- Follow-ups only: **Pause all** in the founder desk.
- Public scorecards: remove `SOO_MAILAPP_PUBLIC_DAILY_LIMIT` in Vercel and redeploy.
- All real email: remove `SOO_MAILAPP_OWNER_EMAIL` in Vercel and redeploy. Everything becomes a preview.
