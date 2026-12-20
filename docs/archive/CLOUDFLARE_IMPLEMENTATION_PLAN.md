# DISHA | Implementation and release gates

**Phase 1 ends with these documents.** Approval of the plan would allow the agreed next phase only. No commands below have been run against Cloudflare. No paid service, separate hosting provider, image transfer or change to MokshaYatra is proposed.

Read [feasibility and costs](CLOUDFLARE_FEASIBILITY.md), [architecture and route coverage](../CLOUDFLARE_ARCHITECTURE.md), [data preservation](../DATABASE_MIGRATION_PLAN.md) and [verification choices](ML_DEPLOYMENT_PLAN.md) together.

## Approval decisions

1. Approve or revise the single-origin Workers Static Assets and Express approach, including a private bcrypt DO trial. Keep existing login and hashes as release requirements.
2. Decide whether a temporary manual-only mode is ever acceptable. Default is no production cutover without verified automatic parity. An advisory model needs a separate quality decision.
3. Confirm the intended verification threshold, monthly winner eligibility, ties, month labels, reward reversals, closed/deleted state restrictions and email verification bridge. Resolve the Home count discrepancy as a compatibility fix. Record accepted changes against fixtures.
4. Identify an authorized DISHA-only Free target and confirm quotas and external provider terms before any remote work. Separate approval is required for a hosted prototype, production data transfer, real image destruction and final cutover. No dependency on a paid fallback.

## Sequence after approval

| Stage | Work and dependencies | Exit evidence |
|---|---|---|
| 2A · Freeze contracts locally | Work only in `cloudflare-migration`. Review pending localhost differences without merging private files. Capture desktop/mobile screenshots, API shapes and sanitized fixtures for all 57 routes plus health. Inventory real clients and provider account requirements. | Agreed compatibility matrix, no production writes or changes to main. |
| 2B · Test blockers early | Local Wrangler harness, minimal Express adapter, synthetic bcrypt cost 12, D1 query and batch tests, WebSocket hibernation, CPU-bounded scheduled close, Cloudinary and mail mocks, heuristic portability. After separate authorization repeat on isolated Free using synthetic data. | Free CPU/size measurements, no resource-limit failures, defensible quota forecast and identity proof. Stop if password parity fails. |
| 3 · D1 and identity | Versioned schema, repositories, DTOs, offline converter and reverse converter. Replace Mongoose hooks, route middleware dependencies and automatic admin bootstrap. Rehearse with disposable local data, then an approved protected copy. | Repeatable import, rollback, all seven collections reconciled, legacy login, Google and email tested. |
| 4 · Functional parity | Adapt React environment, Express feature groups, signed Cloudinary operations, status transitions, manual review, rewards, restoration, privacy and analytics. Preserve original styles and URLs. | Contract and screenshot comparisons, authorized test folder upload/destroy proof, no existing media altered. |
| 5 · Live and scheduled paths | Add authenticated DO channels, durable delivery intents, replay protection, monthly close and recovery. Run approved ML comparison in shadow mode. | Reconnect and failure tests, exactly-once business effects, no duplicate rewards, explicit ML decision. |
| 6 · Staging rehearsal | Separately approved Free deployment with synthetic fixtures first. Confirm costs, capacity, recovery and monitoring before requesting a protected-data rehearsal. | Signed-off reconciliation, workload measurements, recovery drill and documented remaining differences. |
| 7 · Cutover only on approval | Freeze writers, back up, import final snapshot, verify, switch traffic once, enable one scheduler, watch quotas and hold destructive purges. | One source of truth, working login and admin review, no unexpected changes, tested rollback available. |

## Wrangler design for future use

Keep a project-local pinned Wrangler dev dependency and dedicated configuration inside the migration worktree. Proposed distinct Worker names `disha-cleanup-staging` and `disha-cleanup-production`. Bind `DB`, `ASSETS`, SQLite DO namespaces for auth, personal/community/public sockets and optional `AI` only after evaluation. Declare DO class migrations, per-environment D1 IDs, asset routing, compatibility date and UTC triggers explicitly. Never inherit another project's account configuration, routes, DNS, credentials or existing database. Use only DISHA-specific secrets and narrow permissions. If resource isolation cannot be verified, stop.

Review [Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/) and [D1 CLI](https://developers.cloudflare.com/workers/wrangler/commands/d1/) before execution. Intended order after permission is local frontend build, `wrangler dev` with local bindings and AI mocked, `wrangler d1 migrations apply DB --local` for local fixtures and `wrangler deploy --dry-run` for bundle inspection. Never assume an AI binding is offline. Before any remote action verify identity, Free status, exact config path, environment, resource IDs and rollback owner. Remote migrations and deployment are separate release steps. No automatic Git push or deploy hook.

Store secret values outside Git and frontend bundles. Use separate session, Cloudinary and mail secrets and Google audience per environment. Exclude real data, dumps, images, raw tokens, .env files, ML weights, logs and local Wrangler state from commits. Keep `backend/scripts/migrateUsernames.js` and `backend/src/scripts` maintenance routines offline. Translate badge, ranking and deleted-point reconciliation into dry-run reports first. Never silently repair source data during migration.

## Acceptance checklist

- **Authentication** — test existing bcrypt variants with known consenting fixtures, registration, wrong password, disabled users, login expiry, password change, Google-only accounts, verified email links and admin/NGO role separation. Benchmark cold/warm p50/p95/p99 and peak CPU under parallel load. Capture worker and DO CPU separately. Target HTTP and scheduled p99 below 8 ms with no 10 ms breaches in the tested workload. This is a proposed margin, not a platform guarantee.
- **Security** — require negative tests for cross-user edits, private profile leaks, forged room joins, unauthenticated callbacks, stale tickets, replayed uploads, ownership mismatch, unsafe image URLs and duplicate commands. Test malformed inputs, bounded search, headers, CORS, secret redaction, rate limits and data isolation. No password or reset material in responses.
- **Functional** — anonymous browsing, profile privacy, follow, settings, reports, location search, filters, pagination, join/leave, competing claims, release, comments, likes, uploads, decisions, tags, unread counts, activity, rank refresh, winner history, NGO CSV, admin moderation and deletion cycle. Test direct deep links, browser back, mobile layout, slow connections and provider failures.
- **Data and operations** — verify every reference and score against the frozen manifest, duplicate-free retry, simultaneous admin/ML processing, delayed cron, quota rejection, D1 unavailability, WebSocket recovery, rollback with post-cutover writes and disabled purge during rehearsal. Record actual reads, writes, storage, requests, DO GB-s, neurons and Cloudinary usage. Approve only with measured headroom under shared Free limits.
- **Stop conditions** — unexplained data or image difference, authentication/authorization failure, unapproved feature loss, unexpected billing exposure, broken manual review, unsafe rollback or another project's resource in the target list. Keep localhost available. Freeze writes if already live and use the [rollback procedure](../DATABASE_MIGRATION_PLAN.md).
