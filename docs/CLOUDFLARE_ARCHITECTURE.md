# DISHA architecture

[Cloudflare Pages](https://disha-cleanup.pages.dev/) serves the React application. The browser calls the [production Worker](../worker/production.json) at `https://disha.aman06052004.workers.dev/api` and connects to `wss://disha.aman06052004.workers.dev/ws`. The Worker also serves a fallback SPA with a relative API path.

- [Worker entry point](../worker/src/index.js) checks browser origins, applies rate limits and routes requests through the Auth Durable Object to Express and D1. The Updates Durable Object broadcasts refresh signals. Clients request protected data separately using their JWT.
- [Cloudinary uploads](../worker/src/media.js) use signed upload requests. [Advisory verification](../worker/src/advisory.js) records model feedback for manual review. Only the final review can approve a cleanup.
- [Scheduled jobs](../worker/src/jobs.js) handle monthly awards and recurring housekeeping. See the [schema](../worker/migrations), [maintenance guide](PRODUCTION_MAINTENANCE_GUIDE.md) and [rollback guide](DEPLOYMENT_ROLLBACK_GUIDE.md).

## Original design and API contract

The sections below preserve the design proposed during feasibility review. The single-origin design and socket ticket proposal predate the deployed Pages and refresh-signal architecture. Use the [current workflow tests](../worker/test/workflows.mjs) to verify route behavior.

```text
React browser
  ├─ pages and assets ───────── Workers Static Assets (frontend/build)
  ├─ /api/* and /health ────── Worker adapter → Express routers → D1
  │                              ├─ private auth Durable Object
  │                              ├─ Google identity and mail adapters
  │                              ├─ signed Cloudinary operations
  │                              └─ evidence job → validated inference or manual review
  ├─ signed image upload ───── existing Cloudinary account
  └─ /ws/* ─────────────────── Worker upgrade → hibernating Durable Objects
UTC Cron → scheduled handler → D1 monthly close and bounded outbox retries
```

## Entry points and reuse

Build the existing frontend locally with a clean production environment, `REACT_APP_API_URL=/api` and no development proxy. Preserve `App.jsx` routes, Navbar, Footer, cards, loading states, React Hot Toast, charts, maps and 404 page. Configure [SPA fallback](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/) with `assets.not_found_handling = single-page-application` and `run_worker_first` restricted to API, health and WebSocket paths, including bare prefixes. Unknown API paths return JSON 404. Test hard refreshes and both mobile and desktop layouts.

Use Cloudflare's [Express adapter](https://developers.cloudflare.com/workers/tutorials/deploy-an-express-app/) with a tested compatibility date, Node compatibility and `httpServerHandler` for internal HTTP routing. Separate app construction from `backend/src/server.js`. Dispatch upgrades before Express, expose scheduled handling separately and pass bindings through request-scoped dependencies. Never mutate global request identity. Remove Mongo startup, automatic admin promotion, Socket.IO process state, timers, exit calls and local ML URLs from the Worker graph. No native Sharp dependency. Keep Docker/Compose and nginx for localhost only. If a middleware fails, replace that adapter first. Require measurements before a router rewrite.

## Feature contract by router

All paths below are relative to `/api`. Retain methods, IDs, query defaults, success/error envelopes, populated objects and pagination unless an explicit change is approved.

| Router and count | Behavior to carry forward |
|---|---|
| auth · 6 | Register, login including admin UI, Google token login, email verification, me and change-password. Retain username normalization, six-character minimum, verified state and Google-only account behavior. |
| users · 8 | Search, ID/username public profile, reported/solved/rejected issues, activity and comments, follow/unfollow, edit profile and notification/privacy preferences. Apply owner-only fields and location/email visibility in all projections. |
| communities · 5 | Browse by type, region and name, detail, create with slug and creator admin membership, join and leave. Reject duplicate joins and owner departure. Review creator role promotion for existing privileged accounts. |
| issues · 11 | Public, my, tagged and detail reads. Report with before photo, location, severity, category and tags. Claim, release, after-image, privileged status, upvote toggle and comment. Keep geolocation, Leaflet, OSM tiles, Nominatim and optional Google geocoder subject to existing provider rules. |
| rankings · 6 | Lifetime users, monthly, winners, communities, individual rank, admin recompute. Maintain region filters, top-three history and silent refresh. Add true filtered total for Home, which currently reads total while the API sends count for one page. |
| rewards · 1 | Own history, totals and badges used by dashboard and profile. Keep reward references and adjustment history. |
| notifications · 3 | Recipient inbox, unread count, mark one and mark all, with read timestamps and pagination. Preserve preference fields and test which events actually honor them. |
| ngo · 4 | NGO/platform-admin dashboard, city aggregates, verified reports, ML statistics and existing client CSV export. Exclude deleted issues, missing scores and manual-only results from ML metrics. |
| admin · 11 | Platform-admin overview, live/deleted lists, review and assignment, soft-delete, restore, purge, user and community search/updates, role and active/verified controls and self-demotion guard. |
| ml · 2 | Keep admin re-verification. Replace external callback with private result application. If a caller still requires the path, require an authenticated, replay-resistant internal equivalent. Never expose a development bypass. |

Claim requires membership in a tagged community and one unclaimed eligible issue. Atomically set volunteer, community, actor, method, acceptance time and history. Reject a second claimant. Release by volunteer or privileged role returns to pending before review. After evidence is allowed for assignee, privileged role or reporter when untagged and unassigned. Preserve `pending → in_progress → under_review → verified/rejected`, direct reporter submission, closed state and explicit admin changes. Freeze a transition matrix before porting. Current after-image checks exclude verified/rejected but do not explicitly exclude closed or deleted records. Resolve these exceptions before rollout.

## Cloudinary stays authoritative

1. Import existing URLs and public IDs verbatim. Keep all evidence and URL-only avatars/covers. No downloads for migration, rehosting, renaming, overwrite, R2, or transformation of historical links.
2. Prefer a signed direct upload to avoid parsing 10 MiB multipart bodies under a 10 ms CPU limit. The Worker first checks session, issue access and quota, creates a one-use intent bound to owner, issue and purpose, and signs fixed parameters. Use unique IDs, overwrite disabled, `disha/issues/before` or `disha/issues/after`, JPG/JPEG/PNG/WebP, 10 MiB maximum, limit fit 1200 × 900 and automatic quality. Enforce constraints at provider and finalize, not only in the browser.
3. Keep the current form and progress/error UX. Behind its upload helper exchange the image for the signed receipt and submit the intent to the original issue endpoint. Verify the Cloudinary response signature and authenticated asset metadata including account, ID, version, type, format, bytes and exact secure URL. Recheck permissions and consume once with the D1 mutation. Never trust a browser-supplied URL. Intent expiry does not revoke an outstanding provider signature. Reconcile abandoned uploads only after expiry and a reference check. For non-React multipart clients, test a streaming signed relay before changing their contract.
4. Soft delete and restore never touch Cloudinary. Only platform-admin purge of a soft-deleted issue may enqueue signed destroy for its stored, unshared public IDs. Lock against restore during purge, retry failures idempotently and audit each result before completing removal. Missing IDs, unexpected ownership or shared assets require review. A database backup cannot recover destroyed images. Disable real purge during rehearsal and rollback window.
5. Follow [Cloudinary signing](https://cloudinary.com/documentation/authentication_signatures) and [Upload API](https://cloudinary.com/documentation/image_upload_api_reference). Keep API secret server-side. Use disposable, explicitly approved test assets only.

## Identity and API safety

- Keep bcryptjs cost 12 in a private, rate-limited authentication DO if verified on Free. Compare stored bytes with the established library. Benchmark register, login and change (compare plus new hash), wrong passwords, Unicode and legacy bcrypt byte boundaries. Never log secrets or store plaintext in DO storage. See [OWASP password guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).
- Keep bearer tokens and `id` claim, configured expiry (default 7 days) and algorithm allowlist. Use a DISHA-only secret. Expect a fresh login on the new origin. Read active state and role from D1 each protected request. Public DTOs must exclude password and verification/reset fields. Preserve current browser storage for parity only with explicit XSS review, restrictive CSP tested against actual asset hosts and no unsafe HTML. Cookie migration would need separate CSRF design.
- Validate [Google ID tokens](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token) against signature, issuer, audience and expiry. Require safe account linking by verified identity. Test the backend separately, since the login pages do not demonstrate a complete Google button flow. Configure only the DISHA origin.
- Registration builds `/verify-email/:token` but React lacks that route. Add a small branded bridge to `/api/auth/verify/:token` and redact tokens from logs. Existing Nodemailer uses port 587 and suppresses failures. Test STARTTLS and package compatibility, or the existing provider's free HTTPS interface. [Socket restrictions](https://developers.cloudflare.com/workers/runtime-apis/tcp-sockets/) block port 25. Persist retry state and expose delivery failures. Stop if free delivery cannot be demonstrated.
- Restrict origins, sanitize error messages, enforce method, schema, body and pagination bounds, bind SQL parameters and allowlist sort keys. Replace per-process 200 requests/15 min production limiter with shared, measured IP/account controls, tighter on expensive operations. Never accept roles, reward values or ML scores from clients. Check object ownership including deleted/private resources. Use explicit response allowlists, private no-store headers, redacted logs and no bootstrap-on-request.

## Live notifications and scheduling

Use [hibernating WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/) with SQLite DO classes for personal, authorized community and public leaderboard channels. Replace both Socket.IO clients in `NotificationContext.jsx` and `Leaderboard.jsx`. Native WebSockets need a matching server protocol. Mint short-lived single-use tickets via authenticated HTTPS, validate Origin, consume before subscription, derive room IDs server-side, recheck membership, expire sessions and close on logout. Never trust the current client-supplied join ID or log bearer tokens. Public sockets receive only ranking invalidations.

Preserve `notification`, `pointsEarned`, `mlResult`, `statusChanged`, `newIssue`, `issueReopened` and `leaderboardUpdated`. Store inbox rows and delivery intents atomically. Broadcast only after commit, with event IDs, bounded retries and deduplication. Restore socket metadata after hibernation. On reconnect use jitter, reload inbox/unread count, issue state and rankings. Limit payloads and connection rate. D1 remains authoritative during DO outages.

Replace node-cron with `0 0 1 * *` UTC and a separate bounded retry trigger if slots permit. Use scheduled time, unique period keys and resumable batches. Close the prior month once, award then reset, publish only after commit. See [database rules](DATABASE_MIGRATION_PLAN.md).
