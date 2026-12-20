# DISHA | Cloudflare feasibility

Phase 1 · 20 December 2026 · DISHA main at `5e3d804` plus local observations

**Decision — proceed only to an approved feasibility prototype.** The current data volume and static site are good candidates for Free. Full parity at zero monthly cost remains unproven. Password CPU, image analysis, email delivery and actual account headroom can each block cutover. Keep localhost as the working system until they pass. No infrastructure, data transfer, subscriptions or deployment are part of this review.

## What the repository establishes

The inventory covers 97 tracked files, including React routes, components, styles and assets, both Node manifests and locks, 10 Express routers with 57 method/path pairs plus health, seven Mongoose models, middleware, services, maintenance scripts, Python inference and training, Docker, nginx and Compose. Local design notes and DFD provide context. Runtime code takes precedence over the README. No tracked automated test suite or Wrangler configuration was found.

The separate `cloudflare-migration` worktree starts at committed main. The original five modified files (ML route whitespace, development rate limiting, frontend proxy and two socket endpoints) and untracked `database_design.md` and `dfd.svg` remain in the localhost tree. Review these differences before implementation. Do not copy environment files or vendor, cache or virtual environment directories.

| Area | Reuse | Required change or blocker |
|---|---|---|
| React 18 / CRA | Branding, hero SVG, CSS, Inter, pages, forms, charts, router and Axios shapes | Serve production build, fix environment origins, WebSockets and absent-score states. Retain deep links. |
| Express 4 | Route names, validators where present, controllers' business decisions, errors | Adapt HTTP entry point, isolate bindings, remove process startup dependencies, audit middleware and measure bundle and CPU. |
| MongoDB | IDs, hashes, records, relationships, audit and reward semantics | Replace Mongoose queries, hooks, population, aggregation and geospatial operators with D1 repositories. A URI swap cannot do this. |
| Images | Existing Cloudinary account, originals, URLs, public IDs, upload constraints and purge semantics | Replace Multer storage adapter with signed Cloudinary operations. No R2 or image migration. |
| Identity | bcrypt format, bearer sessions, Google identity and email templates | Prove cost-12 operations on Free. Test mail and Google end to end. |
| Live updates / schedule | Event payloads, UI effects, UTC monthly intent | Socket.IO and node-cron need replacement. Use SQLite Durable Objects, native sockets and scheduled events. |
| ML | OpenCV algorithm as reference, evidence, manual review, historical decisions | Python stack cannot run unchanged. A replacement must earn approval through comparison. |

## Official limits checked on the review date

| Resource | Free allowance and consequence |
|---|---|
| [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [pricing](https://developers.cloudflare.com/workers/platform/pricing/) | 100,000 dynamic requests/day, 10 ms CPU per HTTP or cron invocation, 128 MB per isolate, 50 subrequests, six concurrent outbound connections. Current table lists 64 MiB Worker size and one second startup. Network wait differs from CPU. Test cold starts, JSON, middleware and crypto together. |
| [Static Assets](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) and [Pages](https://developers.cloudflare.com/pages/platform/limits/) | Direct static requests are free and unlimited. Workers allow 20,000 assets of up to 25 MiB each on Free. Pages also fits, with 500 builds/month. Choose Workers Assets for one origin and a single release. |
| [D1 quotas](https://developers.cloudflare.com/d1/platform/pricing/) and [hard limits](https://developers.cloudflare.com/d1/platform/limits/) | 5 million rows read and 100,000 written per day, 500 MB/database, 10 databases, 5 GB aggregate. Include index writes, full scans, migrations and backups in capacity tests. Daily exhaustion can stop queries. Free Time Travel covers seven days. |
| [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) and [limits](https://developers.cloudflare.com/durable-objects/platform/limits/) | SQLite only on Free. 100,000 requests and 13,000 GB-s daily. Incoming WebSocket messages count 20 to one for billing. Include upgrades, RPC and alarms. SQLite allowance is 5 million rows read and 100,000 written daily, 5 GB total. Use hibernation. |
| [Cron](https://developers.cloudflare.com/workers/configuration/cron-triggers/) and [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) | Five triggers/account, UTC. Use one for monthly close and optionally one for bounded retries. Verify available slots first. |
| [Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/) | 10,000 neurons daily, reset at 00:00 UTC. Usage depends on model and actual input/output. Over-limit requests fail on Free. Manual review must remain available when AI alone is exhausted. |

These are published ceilings. No account or billing dashboard was accessed. Check remaining shared quotas without touching MokshaYatra. If the chosen account is paid or shared headroom cannot be guaranteed, require an isolated authorized Free account or stop. Use workers.dev, no new domain, paid add-ons, plan upgrade or automatic overage path. Cloudinary storage, transformations and delivery, existing mail, map services and identity provider have separate terms and limits. Their remaining balances are unknown. A guaranteed zero bill or unlimited uptime would be misleading.

**Illustrative daily budget**, not a traffic measurement. At 1,000 visits × 12 dynamic requests, 150 rows read per request and 500 changes × 30 rows written including indexes, consumption is 12,000 requests, 1.8 million reads and 15,000 writes. Add reconnects, job activity, retries and fan-out separately. One continuously active 128 MB object alone consumes about 10,800 GB-s/day. Replaying the leaderboard's four reads on each broadcast to 100 viewers 250 times would use 100,000 requests alone. Coalesce updates, defer hidden tabs and measure D1 metadata. Reserve headroom, e.g. pause optional work at 70% and shed nonessential traffic at 85% of available daily capacity. Never acknowledge a failed write.

## What was actually verified

- Local React compiled. Public lists, rankings, API health, anonymous 401 responses, report redirect and Socket.IO handshake worked. This does not test authorized mutations or hosted behavior.
- Read-only local counts found 524 documents across seven collections, approximately 255,458 BSON bytes before SQLite overhead. All ten accounts had cost-12 bcrypt hashes. No hashes were exported. One synthetic bcryptjs run on local Node consumed around 251 ms CPU to hash and 234 ms to compare. Correct and incorrect inputs behaved as expected. This is a warning, not a Worker benchmark.
- The [DO limits page](https://developers.cloudflare.com/durable-objects/platform/limits/) lists a default 30 seconds of CPU per DO invocation and also references Worker plan limits. Test a private SQLite-backed authentication object on actual Free before relying on that allowance. No bcrypt in the front HTTP handler. If the object cannot sustain existing hashes within limits, block parity. Never reduce cost or silently replace login.
- The Python health check reported heuristic mode. A synthetic pair exercised the endpoint only. No measured accuracy, remote execution, successful account login, mail receipt, actual Cloudinary write/delete or Cloudflare security certification is claimed.

Continue with the [architecture](../CLOUDFLARE_ARCHITECTURE.md), [data plan](../DATABASE_MIGRATION_PLAN.md), [ML decision](ML_DEPLOYMENT_PLAN.md) and [approval gates](CLOUDFLARE_IMPLEMENTATION_PLAN.md).
