# DISHA Phase 6 · public deployment report

20 December 2026 · `cloudflare-migration` · [Public website](https://disha.aman06052004.workers.dev) · [Administrator login](https://disha.aman06052004.workers.dev/admin-login)

**Live with approved limitations.** The owner approved import with local writes paused, public launch without Google and SMTP, and real admin login. The SMTP mailbox is not configured, so no email was sent. Registration and evidence workflows were not completed with synthetic production records. Staging stays gated by owner request.

## Production resources

| Component | Deployed state |
|---|---|
| Worker | disha at disha.aman06052004.workers.dev, version `3ecdc823-827b-46a8-a0a1-44fdf0574b63`. Name and D1 name were free at preflight. |
| React | Workers Static Assets via ASSETS, SPA fallback and same-origin /api and /ws. No production gate or preview URLs. Gzip JS 302.24 kB, CSS 8.23 kB. Existing styling and branding retained. |
| API | Node compatibility, Express and JWT. Production AUTH uses dedicated Auth instances for API processing, password checks and rate limits. UPDATES uses dedicated Updates objects for websocket refresh. Both namespace classes confirmed. No staging objects reused. |
| D1 | disha-db, APAC, binding DB, UUID `d46a65ec-f476-4664-9d3e-acd4a176b9a5`. Two migrations installed. Size 847,872 bytes at the post-launch check. |
| AI | AI binding, @cf/google/gemma-4-26b-a4b-it. Enabled after 341.94 of 10,000 shared daily neurons observed. Maximum 100 reserved neurons per UTC day and three attempts per actor. Advisory only. No automatic approval, prediction fabrication or AI reward. |
| Media | Existing Cloudinary Free account, new signed disha_production_signed preset. No R2. No legacy images changed or deleted. |
| Schedules | Confirmed `0 0 1 * *` monthly rollover and `*/5 * * * *` housekeeping and mail processing. Delivery requires configured credentials. Actual production monthly close has not been observed. |
| Isolation | No MokshaYatra or localhost project changes. No staging seed, test images or credentials imported. Gated staging and its six independent Cloudinary fixtures remain available. |

## Backup and production import

A Windows user-protected encrypted backup was created at 13:09:34.998 UTC and decrypted successfully. A second source scan matched the ordered raw BSON documents. See [recovery procedure](../DEPLOYMENT_ROLLBACK_GUIDE.md). The live read-only count was checked independently of Phase 5. Both a local normalized reconstruction and a separate parameterized replay passed before remote writing.

| Collection | Source | Production readback |
|---|---:|---:|
| Users | 10 | 10 |
| Communities | 2 | 2 |
| Issues | 47 | 47 |
| Rewards | 41 | 41 |
| Notifications | 424 | 424 |
| Rankings | 12 | 12 |
| Monthly awards | 0 | 0 |
| **Total** | **536** | **536** |

[Import tool](../../worker/tools/production-import.mjs) checked the destination, both migrations and empty tables. It wrote 1,282 normalized rows in 26 batches. D1 reported 4,092 row writes including indexes. Batches were individually committed, not a single cross-batch transaction. Before opening traffic all 38 application table counts matched and reverse conversion of all seven collections matched every source document after normalizing BSON IDs to strings and dates to UTC. Foreign-key checks and notification target checks returned zero broken relationships. Source remained unchanged. All ten cost-12 password hashes, all IDs, timestamps, 28 soft-deleted issues and 92 unique image references including public IDs were retained. One legacy noncanonical ranking remains archived. A prelaunch D1 recovery bookmark was saved privately.

After public tests the same collection counts were observed, with zero staging email markers, staging public IDs, advisory runs or queued emails. Successful admin logins naturally changed production login timestamps. The localhost database is no longer the live write target.

## Actual public verification

[Production smoke suite](../../worker/test/production.mjs) used installed Chrome desktop at 1440 × 950 and mobile emulation at 390 × 844. External requests were restricted to DISHA and Cloudinary images. Browser tests cannot establish physical-device behavior, actual GPS, external map rendering or complete visual parity.

| Check | Production evidence |
|---|---|
| Public access and SPA | GET /health 200. Both viewport sizes opened the homepage without a gate and matched the live API totals of 19 public issues, 2 communities and 9 eligible leaderboard users. |
| Responsive UI | Homepage, registration, existing issue detail, community listing, rankings, authenticated admin dashboard and report form measured zero horizontal page overflow. No browser page exceptions in either run. |
| Identity | Real existing administrator signed in twice through the deployed UI. JWT /auth/me returned platform_admin. Admin overview showed 19 current issues and deleted list total 28. Inbox and rewards endpoints succeeded, both empty for this admin. No new user was created. An ordinary user's successful password login was not tested live. |
| Security | Anonymous /admin redirected to login. Protected admin API, invalid JWT, unsigned upload-intent request, anonymous report and anonymous community creation returned 401. Disallowed origin returned 403. Empty registration and login returned 400. Public issue data omitted detailed coordinates, reporter emails, deleted records and staging references. Public email lookup respects sharing preferences. |
| WebSockets | Chrome clients attempted /ws. An independent live browser handshake opened successfully and a disallowed client message closed with code 1008. Actual notification fan-out from a new production mutation was not tested. |
| Cloudinary | Read existing before and after URLs, both HTTP 200, 29,561 and 24,240 bytes. Provider readback verified signed mode, overwrite false and formats JPG/JPEG, PNG and WebP. Server enforces authenticated intent ownership, expiry, single use, file declarations up to 10 MiB, signed transformation to at most 1200 × 900, stored metadata verification and 12 intents per user per 15 minutes. No new production upload. Provider enforcement of the original byte count before transformation was not established. |
| Providers | Google sign-in is hidden. Google API and password recovery API returned 503 as expected. No Google client ID or usable SMTP login was supplied. OAuth, verification and recovery mail delivery remain unverified. [Exact configuration steps](../PRODUCTION_MAINTENANCE_GUIDE.md). |
| Pending genuine workflow | A real new user, actual report, new signed upload, community creation and joining, claim, cleanup submission, Gemma inference, reviewer approval and rejection, new rewards and notification delivery remain untested on production. No artificial evidence or decisions were introduced to claim success. [Phase 5](PHASE_5_PRODUCTION_READINESS_REPORT.md) covers staging only. |

Local regression rerun passed 57/57 original route contracts, billing guard simulations, authentication, membership, ownership, privacy, ranking, moderation, JWT and rate limit tests. Two disposable import/rollback cycles passed. The production build and Wrangler dry run succeeded. Worker dry-run bundle was 388.94 KiB gzip. CRA still reports outdated Browserslist data and fs.F_OK deprecation.

## Usage and cost

The standard account returned no subscriptions. Cloudinary reported Free and 0.22 of 25 credits at preflight. No payment or paid service was activated. Expected recurring hosting cost is **₹0/month at observed demand**, conditional on continued Free eligibility, provider usage and shared capacity. Limits can interrupt service. No future traffic guarantee.

- Production-only GraphQL sample showed 74 Worker requests, zero execution errors, CPU p50 1.076 ms and p99 2.479 ms. A separate sanitized tail sample counted 49 completed HTTP Worker outcomes with CPU p50 1 ms, p95 1 ms and maximum 2 ms. Real admin login HTTP CPU was 2 and 1 ms. Object work is separately metered. AUTH had 99 completed samples, p95 24 ms and maximum 314 ms. UPDATES recorded 5 completed events at 0 ms displayed precision. Canceled browser navigations were excluded from these percentiles.
- Shared UTC-day samples reached 1,115 [Worker requests](https://developers.cloudflare.com/workers/platform/limits/) out of 100,000 and 36,076 reads / 5,017 writes against [D1](https://developers.cloudflare.com/d1/platform/pricing/) limits of 5 million / 100,000. An earlier production DB filter reported 8,808 reads and 4,250 writes. [Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/) remained at 341.94 account neurons. Production D1 recorded no inference.
- [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) account measurements reached 802 requests and 25.369 GB-s against daily allowances of 100,000 and 13,000 GB-s. The periodic sample showed 935 rows read, 551 written, no CPU or memory limit errors. Namespace-only analytics were empty at last check. Exact billed production object duration cannot be inferred from shared totals or CPU traces. These are asynchronous snapshots and include other activity where indicated.

## Handoff

Follow the [maintenance guide](../PRODUCTION_MAINTENANCE_GUIDE.md) for credentials, consent, safe updates, quota checks and operational ownership. See the [rollback guide](../DEPLOYMENT_ROLLBACK_GUIDE.md) before any restore. Keep the encrypted archive, protected JWT key, local credentials and D1 bookmarks private. Never rerun the migration on live data.
