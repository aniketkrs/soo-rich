# Soo Rich Sleep Intent Engine

A local demo for one Mac. A sleep check becomes a personal card and a place in line. The founder can review the reasoning, approve a draft, simulate a purchase, read a reply and see how decisions affect later drafts.

![Soo Rich sleep check design preview](docs/hero-desktop.png)

## First run after cloning

With Node.js and pnpm installed, open a terminal in the cloned folder and run the following commands.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

Open [the local app](http://127.0.0.1:3417). To generate the standalone browser file, run `pnpm run offline` after the build. Git excludes generated builds, API keys and the local database.

## Start on the original Mac

1. Double-click **Start Soo Rich.command** in Finder. Keep the Terminal window open. The launcher checks for a local database response before opening [the sleep check](http://127.0.0.1:3417).
2. Open [Founder dashboard](http://127.0.0.1:3417/dashboard) in a second tab. Choose **Local sign-ups** to isolate your run. Use fictional names and addresses.
3. Follow the [two-minute demo](docs/demo-script.md). Open the local inbox on the result page and confirm updates before approving any marketing. Mark the first purchase before Night 2. A holdout receives no reminder.
4. Press Control-C in the launcher window to stop. Start only one server per database.

No key, remote database, public host or platform account is required. It uses port 3417 on 127.0.0.1. The local profile, referral and opt-out links work on this Mac. The dashboard has no password. Keep the service private and do not expose it through a tunnel.

[One-page brief](docs/write-up.md) · [Sample card](docs/sample-card.png) · [Link preview](docs/sample-link.png) · [AI and rules](http://127.0.0.1:3417/ai-vs-rules) · [Live test](http://127.0.0.1:3417/playground)


## Two separate screens

* **User screen** (`/`, `/result/[token]`, `/confirm/[token]`, `/unsubscribe/[token]`): mobile first, built from the Pencil reference (Night 01 to 20). One question per screen, a moon sleep score, a personal line from the person's own words, a product-free one-minute ritual, a share card without score or private words, My journey, the Night 2 check-in, and calm states for paused, opted out, missing link, loading and errors. It reads only `/api/me/[token]`, which carries no intent score, route, flags or drafts. "Continue without email" shows a private result computed on the phone; nothing is saved.
* **Founder desk** (`/dashboard` and the rest): desktop, private. Overview with what needs attention and sign-up quality, People with stage filters, Person detail (score, own words, answers, permission, timeline, Night 2 reply, why the next step was prepared, the draft marked Not sent yet, Approve and send, Hold for now, Edit first, Pause journey, Mark as buyer, demo clock, delete data), Approval queue, Replies, Safety review, and every earlier tool under The system. The desk never links to the user screen.

The five Pencil questions map onto the existing scored answers (see `src/lib/ui/questions.ts`), so scoring is unchanged. "Do you wake up during the night?" is saved as `night_waking` for the founder and is not scored.

## On Vercel

- The user side opens on `soo-rich.vercel.app`. The founder desk opens on `admin-soo-rich.vercel.app` (change it with `ADMIN_HOST`). On the user address, founder pages and founder data answer "Not found". On the Mac both stay on `127.0.0.1:3417`.
- The founder desk needs `FOUNDER_PASSWORD`. On a deployment without it, the desk stays closed.
- There is no database on Vercel: the app starts with the demo data in memory, and new sign-ups can disappear when Vercel restarts it. The founder desk says so, and each phone keeps a copy of its own card.
- Emails, share cards and links always use the user address (`APP_URL` if set).

## Vercel AI Gateway and real email

Copy `.env.example` to `.env.local`. Set `AI_GATEWAY_API_KEY` and the gateway (AI SDK, model `AI_GATEWAY_MODEL`, default the free `nvidia/nemotron-3.5-lightning-free`) becomes the default for every AI job. A person's words reach it only if they tick the optional AI box on the form; otherwise rules read them. Set `BREVO_API_KEY` and a verified `BREVO_SENDER_EMAIL` to send the welcome email and every approved email for real through Brevo. Without them, emails stay local previews. `EMAIL_ALLOWLIST` limits real mail to listed addresses while testing. Sample (seed) people never get real mail. Email links point to 127.0.0.1:3417, so they open only on this Mac.

## Optional model connections

Start with [Connections](http://127.0.0.1:3417/connections). The app starts each server session in local mode. Choose one provider for everything or assign different ones to intent, message drafting, claim checks, reply tags and the digest.

| Choice | What to supply |
| --- | --- |
| Ollama | A model available locally. The default is llama3.2:3b. Rules take over if it cannot answer. |
| [Codex](https://developers.openai.com/codex/auth/) | An eligible account in the installed Codex CLI. Use the sign-in button or run `codex login`. |
| [Claude Code](https://code.claude.com/docs/en/headless) | An eligible account in the installed Claude Code CLI. Use the sign-in button or run `claude auth login`. |
| [Gemini API](https://ai.google.dev/gemini-api/docs/api-key) | A Google AI Studio API key. Pick a [supported model](https://ai.google.dev/gemini-api/docs/deprecations) if the default is unavailable. |
| [OpenAI API](https://platform.openai.com/docs/api-reference/authentication) | An OpenAI project API key. |
| [Claude API](https://platform.claude.com/docs/en/api/overview) | An Anthropic API key. |

The account buttons use this Mac’s executables under `~/.local/bin`. If already signed in, skip login. Never paste a password, browser cookie or subscription token. API usage can be billed separately from subscriptions.

1. Choose an account or enter a key and optionally change the model ID. **Test & connect** sends a synthetic JSON request to that provider. This can use paid quota. A successful test makes the provider available in the selectors.
2. Assign tasks, review the limits and tick the processing permission. **Save workflow** activates the choices. For example, use Codex for intent, Gemini for replies and keep the remaining steps local. Use a fictional note in the test box.
3. A new participant separately opts in to the named providers on the form. With that box empty the app keeps their note and replies local. Changing providers does not grant the new provider permission to read earlier notes. Rules check for sensitive text before routing. Detection and redaction can miss private details. Avoid using actual customer data.
4. **Return to local only** clears the app’s session credentials and assignments. Restarting also resets assignments. The CLI retains its own sign-in. Keys entered in the UI stay in server memory for the session. For optional persistent keys copy `.env.example` to `.env.local` and set only the ones you need. Remove those variables separately to forget them. Environment keys alone never activate cloud processing.

## What travels and what learns

* The selected services receive task inputs such as opted-in free text, quiz summaries, approved wording, prompts and synthetic evaluation notes. A cloud digest gets aggregate counts and simulated quotes. The live test box sends its sample to the assigned providers. Use fictional inputs. A service’s own data and retention terms apply when enabled.
* The database keeps approval reasons, edits, buyer outcomes, prompt versions and experiment results in one place across model changes. Similar drafts use the three nearest approved examples. The app limits shared wording from local approvals to library and ritual lines. This is retrieval and measurement. It does not fine-tune any account or merge provider histories.
* Routing, sleep windows, unsubscribe, consent, inventory and founder approval remain rule-controlled. Results and first drafts use fast local templates. Later journey drafts can use the assigned model to select approved lines. Output is schema checked. Invalid JSON gets one repair attempt. Failed or slow reads fall back to rules with retry where eligible.
* The starting allowance is 80 external requests per IST day. Each direct API attempt reserves an estimated USD 0.02 against a USD 2 daily budget. Tests, retries and evaluation calls count. CLI requests consume request allowance and may consume subscription quota. The dashboard divides daily reservations by new local leads, including testing overhead. This estimate cannot enforce a provider invoice limit. Set any hard billing limit with the provider.
* A prompt evaluation can use up to 60 calls before retries. Allow enough requests to compare two versions or run them on different days. A fallback run cannot promote a prompt. Use the same model and threshold for both runs. Promotion needs higher agreement, no drop in safety recall and founder approval.

## Local defaults and limits

* This is a new local Git repo adapted from the existing Soo Rich prototype on this Mac. No private database, credentials or Git history were imported. The brief, audit slides and role description informed the work. The live brand pages and Instagram could not be read in this environment. The visual treatment uses original SVG landscapes and locally bundled fonts.
* Next.js App Router, TypeScript, Tailwind, a local shadcn-style button, Lucide and Recharts. CSS handles reduced-motion-aware transitions and stars. The offline package set did not include Framer Motion or the Magic UI components. Next ImageResponse renders the 1080 × 1350 and 1200 × 630 PNGs.
* Drizzle runs embedded Postgres through PGlite in `data/pglite`. It persists after a restart, outside Git. The first run seeds 120 simulated profiles, 60 simulated replies, four weeks of example activity and 60 labelled test cases. Treat historical metrics as illustrations. Use **Delete my data** on a profile to remove its local records. This cannot retract data already sent to an external provider.
* Email and WhatsApp are local previews. Opens count preview activity. Alerts appear inside the demo. No delivery service, remote webhook or automated public outreach runs. Time travel simulates timing in IST. The weekly digest runs on demand. Stock, service areas, serving counts, labels and order outcomes are illustrative. The check is a self-reported reflection, with no diagnostic or efficacy claims.
* The launcher starts a local Ollama server if needed and available. Set `LOCAL_AI=off` for rule-only processing without connections. Optional `OLLAMA_EMBED_MODEL` selects an installed local embedding model. The default uses deterministic feature vectors. No model is downloaded by the launcher.

## Development

Use the installed Node and pnpm. From this directory run `pnpm install --offline --frozen-lockfile` if dependencies are missing and cached. Use `pnpm dev` for development or `pnpm build` followed by `pnpm start`. Stop the launcher first. Run `pnpm typecheck` and `pnpm test`.

Tests use in-memory Postgres, directly exercise route handlers, inspect generated PNG dimensions and check dashboard events. Account commands and API responses are simulated. These checks do not verify browser sign-in, account entitlements, real delivery, a physical phone or a running web server.

Concept built for Soo Rich by Aniket Kumar. Not an official Soo Rich page.

## Open without a server

After generating it, double-click **Soo Rich Offline.html** in a modern browser. It runs the React screens and an in-memory PGlite database inside one tab. Stay in that tab for the whole demo. Use fictional details. Refreshing or closing the tab clears its entries. The preview uses local rules and canvas cards. External services, account sign-in and key entry are disabled. Use the Mac launcher for saved history and provider connections.

Build the standalone file with `pnpm build && pnpm run offline`. The generated file stays outside Git. [Desktop](docs/hero-desktop.png) and [phone](docs/hero-mobile.png) are design previews using the original sky illustration and substitute typefaces. Browser layout and lettering may differ.
