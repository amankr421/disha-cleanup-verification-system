# DISHA

**Digital Intelligence for Sustainable Human Action**

[Open the official website](https://disha-cleanup.pages.dev/) · [Maintenance](docs/PRODUCTION_MAINTENANCE_GUIDE.md) · [Rollback](docs/DEPLOYMENT_ROLLBACK_GUIDE.md)

DISHA helps residents report litter and coordinate cleanups with local communities. A report pairs a location with a photo. Volunteers claim the work and submit an after photo. An administrator reviews the evidence before DISHA awards cleanup points.

## What you can do

- Browse issues on a map, report a problem, comment and follow progress.
- Create a community, join an existing group and coordinate assignments.
- Claim or release a task and submit photographic evidence.
- Track notifications, points, badges and individual or community rankings.
- Review evidence, manage membership and moderate issues through role-specific dashboards.

## How production works

| Component | Responsibilities |
| --- | --- |
| [Cloudflare Pages](https://disha-cleanup.pages.dev/) | React 18, React Router, Leaflet and Recharts. The Pages project is `disha-cleanup`. |
| Cloudflare Worker `disha` | Express with Node.js compatibility, authenticated API, WebSocket upgrades and the fallback React site. |
| Durable Objects | `AUTH` handles bcrypt verification, request limits and API execution. `UPDATES` broadcasts refresh signals. Clients reload protected data using a bearer token. |
| D1 `disha-db` | Users, memberships, issues, review history, rankings, rewards and notifications. |
| Cloudinary | Signed direct uploads. The Worker checks ownership, type, size and provider metadata. |
| Workers AI | Gemma 4 compares evidence for the review queue. |
| Cron Triggers | Five-minute housekeeping and monthly awards at midnight UTC on the first day of each month. |

The Worker accepts browser requests from the configured production origins. Sessions are stored separately by origin. The Pages site and the fallback site share one backend and database. The deployment targets free allowances, with shared quotas across the account.

### How evidence is reviewed

DISHA checks for duplicate evidence, prepares the image pair and validates the model's structured response. Gemma can flag remaining waste, uncertain scene matches, partial cleanup, reversed evidence or poor image quality. A visual match cannot prove geographic location. Reviewers should inspect both photos, especially when camera angle or lighting changes.

**Only an administrator can approve or reject a cleanup.** Duplicate requests, unavailable inference, exhausted budgets and inconclusive results cannot grant rewards. See the [evaluation report](docs/archive/PHASE_4_AI_INTEGRATION_REPORT.md) for examples and limitations.

## Repository guide

| Path | Purpose |
| --- | --- |
| [frontend](frontend) | Shared React application |
| [worker/src](worker/src) | API, authentication, jobs, notifications and advisory verification |
| [worker/migrations](worker/migrations) | Versioned D1 schema |
| [worker/test](worker/test) | API contracts, migration checks, isolated browser scenarios and live smoke checks |
| [worker/tools](worker/tools) | Release checks, migration utilities and backup tooling |
| [backend](backend) | Original Express/MongoDB API. The Worker imports shared constants and tests use its route definitions. |
| [ml-service](ml-service) | Original Python service and training tools for localhost |
| [docs](docs) | [Architecture](docs/CLOUDFLARE_ARCHITECTURE.md), [database migration](docs/DATABASE_MIGRATION_PLAN.md), maintenance and rollback guides |
| [docs/archive](docs/archive) | Feasibility studies, original plans and completed phase reports |

`main` is the validated Cloudflare source. `cloudflare-migration` is the release worktree branch used by the deployment tools. [legacy-localhost](https://github.com/amankr421/disha-cleanup-verification-system/tree/legacy-localhost) preserves the original committed application and setup guide.

## Run locally

Use Node.js 24, npm and the checked-in lockfiles. The following PowerShell commands run from the repository root. Local development uses the local Wrangler configuration. No production database or Python process is needed.

```powershell
Set-Location frontend
npm.cmd ci --legacy-peer-deps --ignore-scripts
Set-Location ../worker
npm.cmd ci
npm.cmd test
npx.cmd wrangler d1 migrations apply disha-local --local -c wrangler.jsonc
```

Create `worker/.dev.vars` with a unique, randomly generated `JWT_SECRET` of at least 32 characters. Use separate development credentials for optional integrations. Start the API in `worker/`.

```powershell
npx.cmd wrangler dev --local --port 8787 -c wrangler.jsonc
```

In a second terminal at the repository root, run the frontend.

```powershell
Set-Location frontend
$env:REACT_APP_CLOUDFLARE = "true"
$env:REACT_APP_API_URL = "http://localhost:8787/api"
npm.cmd start
```

Open [localhost:3000](http://localhost:3000). Use the exact hostname for the configured browser origin. A new local database starts empty. Signed uploads require a compatible development Cloudinary preset. The automated tests use isolated fixtures.

### Configuration reference

| Scope | Names |
| --- | --- |
| Public React build | `REACT_APP_CLOUDFLARE`, `REACT_APP_API_URL`, optional `REACT_APP_GOOGLE_CLIENT_ID` and `REACT_APP_GOOGLE_MAPS_KEY` |
| Worker authentication and origins | `JWT_SECRET`, `JWT_EXPIRE`, `FRONTEND_URL`, `PAGES_ORIGIN` |
| Cloudinary | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_UPLOAD_PRESET` |
| Optional login and mail | `GOOGLE_CLIENT_ID`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `FROM_EMAIL` |
| Operational controls | `ENABLE_ADVISORY`, `AI_DAILY_NEURONS`, `AI_USER_DAILY`, `ENABLE_PURGE` |
| Local migration and operator tools | `DISHA_ENV` points to an owner-controlled environment file. `MONGO_URI` is needed for migration rehearsal. `ADMIN_EMAIL` and `ADMIN_PASSWORD` are used only for authorized admin checks. |

Treat all React variables as public. Keep secrets, database exports and backup keys outside Git. Google sign-in and email recovery require provider configuration. See the [setup steps](docs/PRODUCTION_MAINTENANCE_GUIDE.md) before enabling them.

## Validate and release

From `worker/`, `npm.cmd test` checks the API contracts, frontend upload adapter and AI guardrails. The optional `npm.cmd run test:migration` reads an authorized local MongoDB source and rehearses conversion and rollback in an isolated D1 instance.

The following checks are for the configured Windows release worktree on `cloudflare-migration`. They require the owner's protected settings, Chrome and Wrangler login. Review [production.json](worker/production.json) before use. The commands below do not publish.

```powershell
node tools/release.mjs build
node tools/release.mjs build-pages
node test/browser.mjs --local-pages
node test/browser.mjs --local-pages --mobile
node tools/release.mjs check
node tools/release.mjs check-pages
npx.cmd wrangler deploy --dry-run -c production.json
```

Stop on any failure. For an authorized release, follow the [Worker and Pages release procedure](docs/PRODUCTION_MAINTENANCE_GUIDE.md). Update the compatible Worker first, then upload `worker/dist/pages` to the existing Pages project. Keep the fallback build in `frontend/build`. Never import a staging seed or rerun the initial database import against live D1.

Verify [API health](https://disha.aman06052004.workers.dev/health), public totals and navigation on desktop and mobile. Use the [rollback guide](docs/DEPLOYMENT_ROLLBACK_GUIDE.md) if validation fails.

## Credits

Original DISHA project by [Aman421](https://github.com/amankr421), credited in the [project history](https://github.com/amankr421/disha-cleanup-verification-system/commits/main/). Thanks to the volunteers and community reviewers who document cleanups.
