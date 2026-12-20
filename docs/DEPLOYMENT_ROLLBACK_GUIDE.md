# DISHA deployment rollback guide

Scope is the production Worker disha, D1 disha-db and the production Auth and Updates objects in the aman06052004 workers.dev account. Use `cloudflare-migration` and run commands from worker/. Never target staging, MokshaYatra or the original MongoDB for destructive actions. No production restore was run during launch.

## Preserve evidence before rollback

1. Record the incident UTC time, affected endpoints, failing release, schema version, quota and latest healthy transaction. Restrict traffic with an approved maintenance response if data integrity is at risk. Stop writes and scheduled processing before a data restore. Do not run two active writers or two monthly jobs.
2. Identify the target using `npx.cmd wrangler deployments list -c production.json` and `npx.cmd wrangler d1 info disha-db -c production.json`. Verify the UUID in production.json. Record the current bookmark in a private file before making any change. Keep a protected export and a reconciliation log of writes newer than the proposed restore point.
3. Protect all exports like credentials. An SQL export includes password hashes and may include account tokens and private locations. Use only an encrypted, user-restricted volume and never put exports under frontend/build or in Git.

```powershell
npx.cmd wrangler d1 time-travel info disha-db --json -c production.json | Set-Content -Encoding utf8NoBOM .private/incident-bookmark.json
```

## Code-only rollback

The initial release is `3ecdc823-827b-46a8-a0a1-44fdf0574b63`. There was no earlier production DISHA Worker version at launch. If the first version fails, use an approved maintenance release or disable its workers.dev endpoint while repairing it. Never repoint public traffic to staging. For a future bad release, select a compatible, previously tested version of this exact Worker. Confirm it supports the current D1 schema, secrets, Durable Object migrations and static assets. After owner authorization run the following with the selected version.

```powershell
npx.cmd wrangler rollback <known-good-version-id> -c production.json --message "DISHA incident recovery"
```

Check routing and cron separately. [Worker rollback](https://developers.cloudflare.com/workers/configuration/versions-and-deployments/rollbacks/) changes the served version. It does not restore D1, object storage state, emails or Cloudinary images. A later Durable Object migration may make rollback unavailable. Prefer a forward fix in that case.

## Recover data only when necessary

The prelaunch private file `worker/.private/prelaunch-bookmark.json` was obtained for 2026-12-20 13:13:15 UTC after import and before public requests. Use it only if the desired point is that exact baseline and retention still permits it. The installed Wrangler reports a seven-day Free window. Verify current [D1 Time Travel availability](https://developers.cloudflare.com/d1/reference/time-travel/) and select the latest consistent point before the incident. Restoring to launch discards newer logins, password changes, submissions, rewards and other writes unless reconciled. Pause traffic, capture the current state and obtain explicit restore approval first.

```powershell
npx.cmd wrangler d1 time-travel info disha-db --timestamp <approved-UTC-timestamp> -c production.json
npx.cmd wrangler d1 time-travel restore disha-db --bookmark <approved-bookmark> -c production.json
npx.cmd wrangler d1 execute disha-db --remote -c production.json --command "PRAGMA foreign_key_check"
```

Record the undo bookmark returned by the restore. Reconcile post-bookmark changes before reopening. Review password resets and disabled accounts for access regressions. Rotate signing credentials when old sessions may have become valid again. Compare ID sets and relationship targets, deleted flags, permissions, plaintext-free identity records, evidence URLs and public IDs, decision history, reward ledgers, rankings, notification ownership and month markers. Never re-award a resolved issue. Do not delete provider assets to match a historical snapshot.

## Original encrypted backup

`worker/.private/backups/mongo-2026-12-20T13-09-34-998Z.bson.gz.dpapi` contains the original seven collections as ordered raw BSON documents in a compressed, Windows CurrentUser DPAPI-protected envelope. This is a document backup, not a physical MongoDB server or index backup. Decryption requires the owner's Windows profile and protected keys. Retain an independent protected copy with a tested user-profile recovery process. The original localhost MongoDB was left intact. It is not updated by production.

For a nondestructive check on the original Windows account, from worker/ run the following. It reads the encrypted archive and prints counts only.

```powershell
node --input-type=module -e "import {unpack,documents} from './tools/snapshot.mjs'; const d=documents(unpack('.private/backups/mongo-2026-12-20T13-09-34-998Z.bson.gz.dpapi')); console.log(Object.fromEntries(Object.entries(d).map(([k,v])=>[k,v.length])))"
```

If the original source still matches, `node tools/production-import.mjs rehearse .private/backups/mongo-2026-12-20T13-09-34-998Z.bson.gz.dpapi` checks both disposable local imports without a remote write. The tool deliberately refuses a changed source. Prelaunch verify is not a general live database checker. Never run the disposable DROP script on production or rerun the importer against populated D1. After a partial import, quarantine the target and rehearse a fresh empty target with new approval.

A return to localhost requires a separately validated conversion of all post-launch changes, including D1-only data. The frozen import reverse mapper cannot perform that reconciliation. Reopen only after verifying public reads, protected admin login, websocket, current totals, one real authorized workflow, quota health and exactly one active scheduler.
