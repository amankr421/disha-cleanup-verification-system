# DISHA · Phase 3 implementation report

20 December 2026 · branch `cloudflare-migration` · implementation based on `4ab9c37`

**Local migration and regression checks passed. Production release remains on hold.** The Worker, normalized database, application adapters and tests live in the migration worktree. Phase 3 did not provision or deploy any remote resources, enable paid features, change MokshaYatra, write to MongoDB or contact Cloudinary, Google or Workers AI with test data. No production cutover is implied.

## What changed

| Area | Implementation |
|---|---|
| Database | [Initial D1 migration](../../worker/migrations/0001_init.sql), [conversion and reverse mapping](../../worker/tools/conversion.mjs), [repository](../../worker/src/repo.js). Thirty-six application tables, foreign keys, constraints, indexes, prepared queries, transactional writes and optimistic revision checks. |
| Worker | [Entry point](../../worker/src/index.js), [Node-targeted build](../../worker/bundle.mjs) and [local Wrangler configuration](../../worker/wrangler.jsonc). Express 4.22.1, Node compatibility, Helmet, origin checks, capped JSON, private API responses, bounded pagination and safe errors. Reuses existing constants. No runtime Mongoose connection, admin bootstrap, Python process or in-process cron. |
| Identity | [Auth](../../worker/src/auth.js). Private SQLite Durable Object RPC for bcrypt cost 12 and fixed-window throttling. JWT subject ID, issuer, audience, expiry, algorithm and session revision checks. Active role fetched from D1. Google JWKS verification and issuer/audience checks. |
| Workflows | [Users and groups](../../worker/src/people.js), [issue state and moderation](../../worker/src/issues.js), [rewards and notifications](../../worker/src/rewards.js), [reporting and advisory ML](../../worker/src/reports.js), [jobs](../../worker/src/jobs.js). |
| Media | [Server signer and asset validation](../../worker/src/media.js), [React adapter](../../frontend/src/utils/cloud.js) and [API client](../../frontend/src/utils/api.jsx). Cloudinary remains the only image store. No R2. |
| Client | Opt-in Cloudflare transport in NotificationContext and Leaderboard. IssueDetail, AdminPanel and NGODashboard show absent scores without inventing a number. Preserve score zero when observed in exports. No layout, styling, navigation or branding redesign. |

The original Express/Mongoose app remains intact. The new entry point uses the same Express router conventions and response structures. Persistence-heavy handlers were ported because their original control flow depended on Mongoose population, hooks, Mongo operators, Socket.IO and process globals.

## Data reconciliation

The local source grew after Phase 2. The test compares against two reads of the current database, with stable before/after content. It does not assume the earlier 524-record baseline or silently discard newer records.

| Collection | Phase 2 | Current MongoDB | Reconstructed D1 |
|---|---:|---:|---:|
| Users | 10 | 10 | 10 |
| Communities | 2 | 2 | 2 |
| Issues | 45 | 47 | 47 |
| Rewards | 38 | 41 | 41 |
| Notifications | 418 | 424 | 424 |
| Rankings | 11 | 12 | 12 |
| Monthly awards | 0 | 0 | 0 |
| **Total** | **524** | **536** | **536** |

- The [migration test](../../worker/test/migrate.mjs) converted BSON ObjectIds to the same 24-character strings and dates to UTC ISO strings with millisecond precision. Full nested document comparison after reverse mapping returned zero differences twice. IDs, timestamps, optional fields, explicit nulls, password strings and ordered arrays were checked. This compares application data after BSON-to-JSON conversion, not raw BSON encoding. No full source-document JSON fallback is stored.
- Preserved 10 cost-12 hashes, 28 soft-deleted issues, 19 public issues, 92 exact image URL and public-ID pairs, eight memberships, ten follows, 22 comments, 172 history entries, 41 tags and 12 votes. Foreign-key validation and separate notification payload target checks found no unresolved references. Historical reward IDs remain valid audit references even after the underlying award was removed.
- One user had two ranking documents. The first uniqueness check caught this. Both source rows survive. The latest updated row, with ID as a tie-breaker, is canonical. A partial unique index prevents a second canonical row. Public readback returned nine distinct active non-admin users, two communities and 19 issues.
- Local D1 reported 798,720 bytes and 4,092 insert-related row writes per run including indexes. These are local metrics. No remote D1 consumption was measured. The separate Wrangler CLI rehearsal applied the migration successfully to a blank local database.
- A duplicate-key error after updating deletion flags rolled back the full [transactional batch](https://developers.cloudflare.com/d1/worker-api/d1-database/). The test then dropped only the disposable schema using [test-only rollback SQL](../../worker/test/rollback.sql), recreated it and repeated import and validation. The database holding copied records was ephemeral.
- Input should be a frozen, consistent snapshot. The converter writes in batches of 40 to an empty target, rejects unknown columns, records sparse value markers and seeds current UTC period points. A failed multi-batch import can leave a partial isolated target. Discard that target and rebuild before routing traffic. The reverse mapper is for frozen snapshots. Restore of a live database with new writes requires a separate delta-replay rehearsal.

## Endpoint contract and behavior

[Workflow tests](../../worker/test/workflows.mjs) discover the original method/path pairs from `backend/src/routes`. All **57 of 57** received a successful response in the local Worker, with additional negative and state assertions. This is route and workflow coverage. It is not a byte-for-byte differential test of every optional response field or third-party client.

| Router | Passed | Coverage |
|---|---:|---|
| Auth | 6 | Registration, login, Google token fixture, verification, current user, change password |
| Users | 8 | Search, privacy, public profiles, issues and activity, follow/unfollow, profile and settings |
| Communities | 5 | Create, filtered lists, detail, join, leave |
| Issues | 11 | Report, public/my/tagged lists, detail, geographic query, claim, release, after photo, status, vote and comment |
| Admin | 11 | Overview, users, communities, live/deleted lists, review, deactivate, restore, clawback and mocked permanent purge |
| Rankings | 6 | Users, communities, monthly, prior winners, individual rank and recompute |
| Notifications | 3 | Recipient inbox, unread totals and single/bulk read |
| Rewards | 1 | Own reward history |
| NGO | 4 | Dashboard, regional statistics, reports and ML metrics |
| ML | 2 | Admin recheck and authenticated, revision-checked advisory callback |

**Compatibility decisions**

- New `POST /api/uploads/sign` supplements the 57 existing routes. The same React forms now exchange their multipart file for an upload intent when `REACT_APP_CLOUDFLARE=true`. The original issue POST URLs take JSON plus `uploadId` in Worker mode. Legacy third-party clients sending multipart directly to the Worker need the same two-step change. The old localhost API continues accepting multipart.
- New sessions require login on the new origin. Password changes rotate the JWT and the React interceptor stores the replacement. Deactivation invalidates issued sessions. Legacy recovery fields are preserved. The prior backend offered verification and authenticated password change, with no forgot-password route. No new public reset flow was added.
- Registration queues email delivery. A scheduled SMTP client requires TLS, and links point to the existing API verification endpoint, avoiding the missing React verification route. SMTP dispatch and inbox delivery need real provider validation. No password or token is returned through public profiles.
- The roles remain user, community_admin, ngo and platform_admin. Privileged issue status and upload paths retain the broad roles in the original API. Platform administration and purge remain platform-admin only. Creating a group promotes ordinary users without demoting existing NGO or platform admins. Review broad community-admin permissions before deployment, particularly because creating a community grants that role.
- Lifetime ranking reflects current reward points. User and community rank lists use SQL ordering. Manual approval grants 50 points and 75 to an assigned community, once per resolution. Reporting earns 10 and joining earns 5. No ML bonus is generated by advisory results. Deletion reverses related user and community points. Restore uses stored reversal entries. An incomplete historical snapshot with missing reversal details requires reconciliation instead of guessing.
- WebSockets replace Socket.IO in opt-in mode. A hibernating DO broadcasts only a refresh signal. Private inbox contents, unread counts and points are fetched with JWT. Hidden tabs defer refresh and reconnect uses backoff. This preserves the React interactions without trusting client room IDs. External Socket.IO consumers would need adaptation. High fan-out could multiply requests. Measure before release.
- Cron closes the previous UTC month, creates awards, badges and notifications transactionally and uses a period key to avoid repeats. Per-month points protect new earnings during delayed close. The prior job's top-three positive-score eligibility was retained. The monthly award badge constraint is deferred until commit, resolving a failure found during the first rehearsal.

## Security, media and ML

- Authenticated routes reject missing, incorrect, expired or invalidated tokens. Production secrets belong in Worker secrets. Set a unique `JWT_SECRET` of at least 32 characters. The defaults allow 200 requests per IP per 15-minute window, 30 on sensitive endpoints, 12 password comparisons per account and six hashes per account. DO operations consume shared allowance too. No hash is accepted as login proof. New passwords enforce the existing minimum and bcrypt's 72-byte limit. Existing password hashes are never rehashed during import.
- Cloudinary signed parameters use server-side SHA-256 and a unique, non-overwriting ID under `disha/issues/before` or `disha/issues/after`. Intent ownership, issue, expiry, claim permissions, file type and size are checked. Finalization reads the actual resource using the authenticated [Cloudinary Admin API](https://cloudinary.com/documentation/admin_api) and checks public ID, delivery type, format, host, bytes and dimensions. A guarded single-use write prevents replay. The browser only sends the file to Cloudinary. See [Cloudinary signatures](https://cloudinary.com/documentation/authentication_signatures).
- The browser and signing route cap declared input at 10 MiB. The server verifies stored bytes after transformation. A provider-side input restriction must also be validated for malicious clients that misstate original size. The Cloudinary preset, API rate limits, expiry of abandoned uploads and cleanup of unreferenced assets need review. The 10-minute D1 intent does not revoke a provider signature.
- Soft deletion never calls Cloudinary. Permanent deletion is disabled by default. When enabled, it requires a soft-deleted issue with reconciled rewards and recognized public IDs. A purge locks against restore and checkpoints successful provider operations. Retry is required on failure or for more than eight assets. No existing image was deleted. Mock destroy calls only affected synthetic in-memory assets.
- Gemma 4 is prepared as an optional advisory interface. There is no configured AI binding, automatic approval or generated confidence. Recheck defaults to manual review. The legacy callback requires a secret and current revision and records an advisory only. Old clients cannot force verification, rejection or rewards by posting scores. Manual decisions and existing scores retain their own provenance.


## Regression evidence

Local environment used Node 24.13.1, Wrangler 4.176.0, Miniflare 5.20261216.0 and compatibility date 2026-06-01. The workflow suite runs the bundled Worker in workerd with local bindings and synthetic accounts. The migration test uses a separate disposable database. These results do not measure deployed CPU or production traffic.

| Check | Observed result |
|---|---|
| `npm run check` in worker | Wrangler dry run passed. Bundle 1,504.67 KiB raw and 383.50 KiB gzip. No upload. |
| `npm test` in worker | [Workflow suite](../../worker/test/workflows.mjs) and [client suite](../../worker/test/client.mjs) passed. All 57 original method and path pairs reached a successful response. This measures coverage, not equivalence of every optional field, error message or status. |
| Authentication after dependency updates | Registration, login, wrong password, inactive account, admin login, invalid token, verification token reuse, password and session rotation, role checks and throttling including HTTP 429 passed. Google used locally signed tokens and test JWKS. No real user password was submitted. |
| Actions and authorization | Community creation, membership, follows, profile visibility, search, geographic queries, issue reporting, comments, votes, NGO and admin actions passed. Competing claims produced one winner and a conflict. Repeated manual verification did not duplicate rewards. Leaderboard, monthly rollover, duplicate cron delivery and late close with new points passed. |
| Notifications | Inbox ownership, individual and bulk updates, rejection of an invalid WebSocket origin and receipt of a refresh signal passed. |
| Upload and removal | Mock provider and local Axios adapter passed direct submission and bearer isolation. Invalid types, sizes, ownership, forged evidence and replay were rejected. Simulated deletion failure returned 502 and retry succeeded. No provider asset was touched. |
| `npm run test:migration` | [Migration suite](../../worker/test/migrate.mjs) passed full conversion, readback, transactional failure, disposable teardown and reimport. Wrangler also applied the blank schema locally with 70 commands. |
| Dependency and UI checks | `npm audit` for the Worker reported zero known vulnerabilities at test time. Cloudflare-mode React production build passed with 301.48 kB gzip JS and 8.16 kB CSS. Browserslist and fs.F_OK warnings remain. No full browser or visual comparison was run. |

### Reproduction on Windows

Use the migration worktree. Install frontend dependencies first because the client test imports Axios. The database test expects the local source environment at `../../DISHA/backend/.env` from worker or an explicit `DISHA_ENV` path. Use only an authorized local read-only source. Keep local state and secrets out of Git.

```powershell
Set-Location frontend
npm.cmd ci --ignore-scripts --legacy-peer-deps --no-audit --no-fund
$env:REACT_APP_CLOUDFLARE='true'
$env:REACT_APP_API_URL='/api'
$env:GENERATE_SOURCEMAP='false'
npm.cmd run build
Set-Location ../worker
npm.cmd ci
npm.cmd run check
npm.cmd test
npm.cmd run test:migration
npx.cmd wrangler d1 migrations apply DB --local --persist-to .wrangler/phase3-schema
```

## Remaining release gates and next steps

1. Review the route exceptions above, community-admin scope, duplicate ranking policy, verification links and manual-only moderation. Run browser acceptance tests for mobile and desktop with same-origin API and WebSocket routing. The static frontend is not deployed or bound by this local configuration.
2. **Obtain approval before creating remote resources.** Verify account plan and shared headroom with MokshaYatra. The all-zero D1 identifier is a placeholder. Keep previews, purge and AI disabled. Recheck [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) and [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/). The Phase 2 prototype does not certify this larger build. Measure CPU for JWT, Google, signing, reporting, scheduled jobs and bcrypt RPC, plus database reads and writes, WebSocket fan-out, mail retries and provider quotas. ₹0/month remains a target pending those checks.
3. Configure `FRONTEND_URL`, `JWT_SECRET` (at least 32 random characters), optional `JWT_EXPIRE`, `GOOGLE_CLIENT_ID`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `FROM_EMAIL`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_UPLOAD_PRESET` and a separate strong `ML_CALLBACK_SECRET` if callbacks are used. Use Worker secrets for sensitive values. Confirm real Google origins, TLS mail delivery, direct upload policy and cleanup against new disposable assets only. Never include provider secrets in React.
4. After authorization, rehearse an empty staging import and rollback using a consistent snapshot. Freeze writes for final reconciliation, verify every count and relationship again and retain the original database. Keep the old service available until acceptance. A rollback after new D1 writes requires replay or reconciliation of those writes before routing back. The disposable test teardown is unsafe for production.
5. Require explicit cutover approval. Enable scheduled jobs only on the active system. Keep manual verification as the sole approval path. Evaluate Gemma 4 separately with labeled evidence, privacy controls and a measured quota budget before considering any policy change.
