# Optional shared demo storage

This concept demo defaults to local PGlite. Local use stores the dev database in `data/pglite`; hosted default PGlite uses independent process memory, so a lead saved by the public function may not be visible to the founder or confirmation page on another instance. A phone-side cached result is not durable server persistence.

Only if an isolated Soo Rich database is explicitly approved, configure both production-only environment variables:

- `SOO_DATABASE_MODE=postgres`
- `DATABASE_URL` as a **Sensitive** TLS PostgreSQL connection string for that isolated database (a pooler endpoint is recommended).

The PostgreSQL adapter uses verified TLS, a bounded per-instance connection pool, no prepared statements, and transaction-serialized idempotent schema initialization. The dedicated demo role needs permission to create its isolated schema/tables and to read/write them; never connect an existing app/customer database. The first data-route request seeds the existing clearly marked synthetic demo fixtures transactionally. Existing ephemeral memory records are not migrated.

With the mode absent, the app remains PGlite and ignores any ambient DATABASE_URL. With PostgreSQL mode selected, invalid/missing credentials fail closed: no silent fallback to temporary records. To return to PGlite, remove the mode and URL from the deployment configuration. This does not delete any external database.

## Verification checklist (after authorized provisioning)

1. Start two independent app instances against the exact isolated database; make a synthetic signup via one, query only that lead from the other.
2. Verify the public result API does not expose founder intent/routing fields and the authenticated founder sees the new lead/intent. Check unauthenticated founder API remains denied.
3. Confirm the result email contains the private journey, email opt-in and unsubscribe links. Only the owner's approved allowlisted address should receive any real demo email.
4. Open the private opt-in link, then verify `doubleOptInConfirmed` on the founder side. This is email-link double opt-in, **not numerical OTP**.
5. Fast-forward the synthetic lead to a journey stage, verify an eligible draft is queued, and confirm the founder must approve before any marketing send. Test STOP/unsubscribe blocks further marketing.
6. Restart both app instances and recheck the same synthetic record. No real customer data or live provider calls are needed for initial storage testing.

The flow sends the requested result email immediately if consent and delivery settings permit. Later launch/Night 2/week 1/reorder follow-ups are manually advanced per lead and must pass founder approval/safety checks. There is no autonomous cron/scheduler for timed campaigns, no numerical OTP, and founder alerts are currently local dashboard events. A scheduled timestamp in a draft is a plan, not a real scheduler. Do not advertise these as live timed automation.

The adapter alone does not provision, connect or modify any cloud database; hosted cross-instance behavior remains unverified until the approved isolated database is configured and QA'd.
