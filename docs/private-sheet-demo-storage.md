# Optional private Google Sheet storage (demo only)
 
The default local PGlite engine is unchanged. The explicitly selected `sheets` adapter stores all 11 app tables as a shared **private** Google spreadsheet. Each request reconstructs an isolated, ephemeral relational query engine from Google Sheets; it has no separate hosted database or persistent local disk. This preserves original lead/intent, consent, replies, approval, feedback, eval, and other relational behavior. The `leads` tab exposes key lead fields, with authoritative row JSON; other tabs have row keys and JSON. **Do not hand-edit app-owned tabs or share the sheet.** Formula-like strings are written as strings, never formulas.

## Setup (owner only)
 
1. Create a dedicated Apps Script project under the intended personal Google account, and authorize only a fresh private sheet. Install `scripts/sheets/Code.gs` and its manifest `scripts/sheets/appsscript.json`; enable the Advanced Google Sheets API v4. Its `drive.file` scope permits per-app-file access. Do not broaden the scope without the owner's explicit approval.
2. If a fresh existing file is already app-authorized, set `SOO_SHEET_ID` in Script Properties and run `setupSheet()` once. Otherwise leave ID unset and run the optional `createPrivateStore()` once. The helper creates a fresh private app-authorized spreadsheet, stores the ID, and initializes it. It refuses to overwrite an existing ID. Never reinitialize an existing store.
3. Generate 32 cryptographic random bytes, lowercase hex (64 chars), and set Script Property `SOO_SHEET_SECRET` securely. Deploy versioned web app executing as the owner, reachable by the server with no Google login. Despite endpoint reachability, unsigned access is rejected; GET returns no data. No HTML page, JSONP, token query string, or public sheet sharing is needed.
4. Set Vercel server-only Sensitive environment variables: `SOO_DATABASE_MODE=sheets`, `SOO_SHEET_WEBHOOK_URL` (exact Google Apps Script HTTPS /exec deployment URL), and `SOO_SHEET_SECRET` (same secret). Do not add secrets to source, logs, browser client, or chat. Restrict `EMAIL_ALLOWLIST` to the owner-authorized demo recipients. Real email requires this list in sheet mode, and identical email content is fenced before delivery to prevent ambiguous duplicate sends. Existing unrelated provider credentials must not be changed.
5. First do a synthetic-only private QA deployment. Verify the unsigned GET and POST return only unauthorized; an authenticated synthetic write commits and can be read independently via the protected founder dashboard. If the provider response is ambiguous, verify storage receipt/actual state before retrying. Rotate the HMAC secret and redeploy if exposure is suspected. Disable deployment and clear these mode credentials to turn off sheet mode (does not delete records).

## Data integrity and safety
 
- Server-signed body HMAC with timestamp + nonce, bounded inputs, script lock, lease token, revision fencing, and atomic Sheets batch update for writes/deletions. No public read route or client-held key. Read snapshots stay isolated per request; write conflicts/storage failure fail closed, never silently revert to memory.
- Sheet storage is intentionally limited to a small concept demo: 5k records/table and ~2.9 MB serialized request. Apps Script/Sheets quotas and startup time make it unsuitable for broad public use or high concurrency. Streaming polls are slowed to 12 sec; explicit founder retry is used instead of deferred AI retry in sheet mode. Real WhatsApp is disabled for this demo. Founder alerts remain local unless an existing external alert integration is configured; turn such integrations off for QA.
- The current sheet contents reflect DPDP deletion operations, but Google retains revision history according to its own policies; this does not constitute verified erasure from history. Restrict the demo to fictitious data and explicitly approved owner-only testing. Do not claim production privacy compliance or expose/share this personal sheet to actual customers/founders. Use proper production storage before launch.
- Immediate result email remains a consent-gated allowlisted Brevo send; confirmation is a private email link, not a numeric OTP. Delayed stages are manual simulated advancement and founder approval, not an actual scheduler. Failed/unknown sends are not auto-retried after persistent reservation; inspect and reconcile status instead.

## QA checklist

1. Two independent instances: submit synthetic lead and read it in founder search after reload. Verify user result hides intent score, route, flags, reasons and private founder data.
2. Confirm email link and see founder double-opt-in flag. Simulate approved follow-up only to allowlisted owner; STOP/erase must persist.
3. Check disconnected sheet mode fails with error, and stale or competing lock cannot overwrite valid state.
4. Verify spreadsheet private ownership/access before sending any actual data. No real external sends for synthetic test.

No real Apps Script OAuth, deployed web app, real sheet commit, or real email delivery is implied by passing the synthetic tests.
