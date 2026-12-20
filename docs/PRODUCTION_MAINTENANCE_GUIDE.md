# DISHA production maintenance

Deployed 20 December 2026 from `cloudflare-migration`. [Public site](https://disha-cleanup.pages.dev/) · [Admin](https://disha-cleanup.pages.dev/admin-login) · [Worker fallback](https://disha.aman06052004.workers.dev) · [Health](https://disha.aman06052004.workers.dev/health) · [Production config](../worker/production.json) · [Rollback](DEPLOYMENT_ROLLBACK_GUIDE.md).

## Operating boundaries

Use the separate migration worktree. The original localhost instance is independent and has no replication. D1 is the live system of record. Do not merge new MongoDB writes automatically. Never import the staging seed into production. Do not run `tools/production-import.mjs import-approved` on a live database. Leave the staging gate, its D1, its objects, its six test images and MokshaYatra alone.

Use Node 24, the package locks and the owner's Wrangler login. In PowerShell start in the migration worktree root and run `git status -sb` and `Set-Location worker`. Commands below assume worker/ unless indicated. Specify `-c production.json` on production Worker operations. Use the explicit project name for Pages. Default wrangler.jsonc is local, and staging.json points to a different remote deployment. Check the account, subscription and target before each change.

## Pages frontend

The canonical site is [disha-cleanup.pages.dev](https://disha-cleanup.pages.dev/). The Worker still serves its own build and the only production API and WebSocket endpoint. Both sites use the same accounts. Browser storage is origin-specific so sign in again on Pages. Requests use bearer tokens without cross-site session cookies. Only the exact production Pages origin is added to the Worker allowlist. Preview URLs cannot access the live API from a browser. Keep the production alias under your control while it is trusted.

From worker/ after installing dependencies, use these commands for an authorized frontend release. For full releases also follow the Worker procedure below. Publish compatible backend changes first. Keep the two browser builds separate. [Pages SPA routing](https://developers.cloudflare.com/pages/configuration/serving-pages/) depends on omitting a top-level 404.html.

```powershell
node tools/release.mjs build-pages
node tools/release.mjs check-pages
node test/browser.mjs --local-pages
node test/browser.mjs --local-pages --mobile
# Stop on any failure. Run browser tests after npm.cmd test has built the Worker.
Set-Location ../frontend
../worker/node_modules/.bin/wrangler.cmd pages deploy ../worker/dist/pages --project-name disha-cleanup --branch cloudflare-migration
Set-Location ../worker
node test/production.mjs --pages --limited
```

To recover, direct users to the Worker fallback and select a known good production deployment in Workers & Pages → disha-cleanup → Deployments → Rollback, if available. For the first release, rebuild a known good revision if needed. Leave D1 untouched. Before releasing the Pages name, revoke PAGES_ORIGIN in the Worker and remove the Google origin. Future password resets land on Pages. Verification links continue to use the Worker API.

## Enable Google sign-in

1. In [Google Cloud](https://console.cloud.google.com/) select or create a DISHA-specific project. Do not change a shared client. In Google Auth Platform open Branding, set the app name, support email and developer contacts. Set the audience appropriate for DISHA. Use External for public users. During Testing add only approved test accounts. Publish the consent configuration for general use after verification. Request only basic identity information.
2. Open [Clients](https://console.cloud.google.com/auth/clients), select Create client, then Web application. Name it DISHA Web. Under Authorized JavaScript origins enter `https://disha-cleanup.pages.dev` and `https://disha.aman06052004.workers.dev` as separate entries with no path, wildcard or trailing slash. This app uses the Google Identity Services popup with a JS credential callback. No redirect URI is used. Do not register /api/auth/google as a redirect. If Google refuses a shared hosting origin, verify domain eligibility before selecting another address. [Google setup](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid).
3. Put the web client ID ending in `.apps.googleusercontent.com` in GOOGLE_CLIENT_ID in the ignored `worker/.private/providers.env`. No Google client secret is needed. Do not enable paid Maps. The map fallback is independent of sign-in.
4. Rebuild and release both the Worker and Pages frontend. The browser client ID and the backend audience must match. Perform a real login with an authorized account and verify its expected identity. A first-time Google login can create a real account. Do not use synthetic production identities. Verify cancellation, logout and invalid credentials. A simulated callback does not prove that Google accepts the deployed origin.

## Enable mail

1. Select an existing authorized SMTP mailbox. For Gmail, enable two-step verification and create a dedicated DISHA [app password](https://myaccount.google.com/apppasswords) if the account permits it. Do not use a normal mailbox password. [Eligibility and revocation](https://support.google.com/accounts/answer/185833). If app passwords are unavailable, use an approved existing mailbox supporting SMTP AUTH PLAIN over verified TLS. No paid provider is required by this project.
2. In the same private providers.env set SMTP_HOST to the provider host, SMTP_PORT to 465 for implicit TLS or 587 for STARTTLS, SMTP_USER to the full account, SMTP_PASS to its application password and FROM_EMAIL to the verified sender address without a display name. Gmail uses smtp.gmail.com. Remove grouping spaces from a Gmail app password. Quote dotenv values containing a #. Never put passwords in chat, command arguments, React variables, screenshots or Git. Protect the local file with user-only access. [Workers socket constraints](https://developers.cloudflare.com/workers/runtime-apis/tcp-sockets/).
3. Inspect the count and age of pending verification messages before activation. The five-minute job can send previously queued mail when SMTP becomes available. It handles three messages per run and stops retrying after five failures. The reset endpoint sends separately. Confirm the sender and authorization to deliver before enabling. Check actual delivery to the approved sender mailbox, spam folder and headers. A generic reset response alone does not prove delivery. A real password reset changes the password and invalidates existing sessions. Test only on an approved account. Verify delivered links and one-use expiry without changing another user's password.

## Release procedure

Only after authorization for the specific change. The helper uses the original backend .env read-only for the three Cloudinary values. Set DISHA_ENV to a secure alternative file if the original path is unavailable. Provision `.private/providers.env` as described above. Leave Google ID and SMTP user/password empty for the limited configuration. The Windows user-bound production JWT key is independent of staging. Never copy it into the public build.

```powershell
git branch --show-current
npm.cmd ci
node tools/preset.mjs
node tools/release.mjs build
npm.cmd test
node tools/release.mjs check
npx.cmd wrangler deploy --dry-run -c production.json
```

Install frontend dependencies in frontend/ with `npm.cmd ci --legacy-peer-deps --ignore-scripts` before a clean build. Review the diff and inspect only safe build output. The helper verifies account, Free status, AI headroom, DB name, selected asset types and configured sensitive values. It uses a short-lived private JSON secrets file and removes it in a finally block. If interrupted check for orphaned deploy files. Use `node tools/release.mjs update-approved` only when ready. Never reuse launch-approved for updates. Wrangler keeps omitted secrets on updates. To revoke a provider, remove its secret bindings explicitly for disha, rotate at the provider, rebuild the browser without the ID and verify the new deployment. Do not rotate the JWT key casually. It invalidates existing logins.

For the current limited launch run `node test/production.mjs --limited` for public checks. Omit --limited once Google or SMTP is configured. The --admin switch signs in twice using the owner's credential and changes login timestamps. Use only with permission. Installed Chrome is required. Do not run the staging browser mutation harness against production. Verify /health, homepage totals, protected routes, /ws and existing issue photos after each change.

## Monitoring and cost controls

- Daily during rollout, inspect Workers & Pages → disha → Metrics, D1 → disha-db, Durable Objects (both production namespaces), Workers AI and Cloudinary usage. Include staging and other projects when judging shared headroom. Look for spikes in HTTP 429, 5xx, CPU failures, D1 row scans, DO duration and SMTP retries. Use `node tools/production-tail.mjs` for a short sanitized trace in .private. Do not store raw tail events containing headers or links.
- Recommended warning level is 70% of any shared allowance. At 80% stop optional AI by setting ENABLE_ADVISORY to false and AI_DAILY_NEURONS to 0 in production.json and releasing the reviewed change. Do not activate overage billing. The AI guard reserves 25 neurons per attempt up to 100 per UTC day and allows three attempts per actor. It is an application guard, not a billing guarantee. Never treat a model response as proof of location, authenticity or authorization to award points.
- Review AUTH duration as well as Worker CPU. Each dynamic request has rate limiting. Express runs in the same dedicated DO class on separate internal object IDs. /ws sends refresh signals, so many simultaneous tabs multiply API reads. Unauthorized attempts consume quota too. Static assets use selective [Worker routing](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/).
- Monthly awards run at 00:00 UTC on day one. Check eligible winners and ensure one period close. The five-minute job also expires stale upload intents. No automatic purge. Inspect orphaned uploads without deleting existing photos. The preset is signed, overwrite off, JPG/JPEG, PNG and WebP only. New evidence must have an authenticated, unexpired owner-bound intent and pass Cloudinary metadata checks. Keep API secrets server-side. Provider signatures can outlive local intents. Limit provider usage and investigate abnormal direct uploads.
- Maintain independent encrypted backups of live D1 and a recovery plan for the Windows user profile. Review Cloudflare [Workers](https://developers.cloudflare.com/workers/platform/limits/), [D1](https://developers.cloudflare.com/d1/platform/pricing/), [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) and [AI](https://developers.cloudflare.com/workers-ai/platform/pricing/) terms before expanding traffic.
