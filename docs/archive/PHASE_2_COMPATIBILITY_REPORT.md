# DISHA | Phase 2 compatibility report

> Historical references to `phase2/` use the [preserved experiment sources](https://github.com/amankr421/disha-cleanup-verification-system/tree/2f72831f3c01c62a1617110d9b4fb978a722b87f/phase2). Reproduce those steps in a separate checkout of `2f72831`.

20 December 2026 UTC · `cloudflare-migration` · baseline `984c4e7` · compatibility prototypes only

**Recommendation — approve development of the data and authentication adapters only after reviewing these results. Keep production on hold.** Local D1 preserved the entire observed dataset. The short hosted trial supports using a private Durable Object for bcrypt and browser-to-Cloudinary signed uploads. Direct bcrypt and maximum-size multipart parsing exceeded the Free HTTP CPU budget. Keep admin review authoritative. No model has sufficient validation for automatic approval.

## Scope and isolation

- Original frontend, backend, Python implementation, MongoDB records and MokshaYatra resources were left unchanged. The migration worktree was the only project write target. Source configuration and the Python environment were read from the original DISHA installation. No production site, remote database, R2 bucket, custom domain, cron schedule, new subscription or paid feature was created.
- The user approved a temporary Free-only trial. Before testing, the one standard account returned an empty [account subscriptions list](https://developers.cloudflare.com/api/accounts/subscriptions/methods/get/), two Workers and an existing workers.dev subdomain. GraphQL showed 148 Worker requests today and no AI or DO activity at the last preflight. This is the basis for identifying Free, not a dedicated plan-label field or a billing guarantee.
- Deployed only `disha-p2-984c4e7`, with a single SQLite `AuthTrial` class, AI binding, 15-minute access window, random bearer gate, preview URLs off and persisted Workers observability disabled. Used temporary live tail for CPU. The remote bundle contained no DB binding, account hashes, real JWT key or Cloudinary secrets. Only synthetic credentials and approved resized, re-encoded image samples went to the trial.
- Wrangler deleted the Worker. The follow-up inventory returned two Workers, zero matching trial Workers or Durable Object namespaces and zero subscriptions. Wrangler warned that its container inventory permission was unavailable. The trial had no container configuration or container deployment. No production changes were made.

## 1. Authentication and runtime

Wrangler 4.176.0, Miniflare 5.20261216.0, Node 24.13.1, compatibility date `2026-06-01`, `nodejs_compat`. The live bundle was 1,436.48 KiB uncompressed, 362.89 KiB gzip, startup 51 ms. Local checks use workerd via Miniflare. Local elapsed times include IPC and do not enforce hosted CPU ceilings.

| Hosted operation | Observed CPU (ms) | Decision |
|---|---|---|
| Direct bcryptjs 2.4.3 verify, cost 12 | 597, 480 | Both succeeded but fail the 10 ms budget. Do not put bcrypt in the HTTP Worker. |
| DO verification, cost 12 | 346, 329, 339, 292, 292 inside DO. Front Worker 1 each | Five positive checks passed. Measured end-to-end times 887, 504, 503, 477, 457 ms. Prefer this isolation. |
| DO generation, cost 12 | 296, 324 inside DO. Front Worker reported 0 both times | Both hashes checked at cost 12 and matched the original synthetic password in Node. Zero is the reported timing resolution. |
| Express health | 14, 2 | First observed sample exceeded target. |
| Express JSON, JWT and middleware probe | 17 initially, then 7, 5, 5, 5, 4, 4 | Warm examples fit. Full controller, authorization and D1 work still need measurement. |
| Multipart parsing | 1 KiB reported 0, 10 MiB took 22 | Large proxy uploads are unsafe for the budget. |

Separate hosted checks on both bcrypt paths produced true, false, true for valid, invalid and valid synthetic inputs. No credential downgrade. Locally each path compared a Node-generated and a runtime-generated cost-12 hash successfully, then rejected the same random nonmatching password for each of the ten existing hashes. No user's real password was needed. This verifies hash compatibility and negative behavior, not successful login as a real user.

Cloudflare [documents some flexibility for occasional overruns](https://developers.cloudflare.com/workers/platform/limits/). A response of 200 does not make a 480 ms operation safe under a 10 ms allowance. The [DO limits](https://developers.cloudflare.com/durable-objects/platform/limits/) list 30 seconds default CPU per invocation. These sequential samples establish functional feasibility only. Rate-limit by account and IP before costly work, isolate contention with bounded sharding, check active status and roles from D1, preserve hash bytes and test burst traffic, concurrent password changes and abuse before release. Never expose the trial's hash comparison interface in production.

## 2. Express, authentication middleware and images

The first Wrangler default bundle failed at startup because the browser mapping in iconv-lite disabled streams used by Express body-parser. `bundle.mjs` builds for Node with esbuild and Node require support, then Wrangler takes the result with `no_bundle`. This preserved Express 4.22.1. No framework rewrite was needed for the prototype.

Local and remote tests passed GET health 200, dynamic POST JSON 200, existing JWT error mapping 401, unknown route 404, Helmet nosniff and the configured CORS response. jsonwebtoken 9.0.3 signed and verified an HS256 token with seven-day expiry. Tampered, expired and wrong-key tokens were rejected. This self-test does not exercise persistent sessions, actual Google login, mail, or a full authorization matrix.

| Component | Decision for the existing API |
|---|---|
| Router paths and contracts | Keep all 57 route contracts from the [Phase 1 matrix](../CLOUDFLARE_ARCHITECTURE.md). Only representative probes ran. Replace model imports behind repositories before loading real routers. |
| Middleware | Reused `middleware/errorHandler.js` and `utils/constants.js` directly. Retain role checks, JWT semantics, CORS, Helmet and JSON parsing. Replace Mongoose lookups, process-local rate limits and Mongo error translations, and avoid sensitive logging. |
| Controllers and business logic | Reuse normalization, visibility, validation, status policy, reward amounts, badge thresholds, ranking formulas and response serialization. Extract D1 queries from auth, users, community, issue, admin, rewards, ranking, notification and NGO handlers. Preserve claim exclusivity, clawback and restoration with guarded transactional writes. |
| Process services | Replace DB startup/admin bootstrap, Socket.IO transport, cron, Multer storage and Python loopback requests. Native WebSocket hibernation, scheduled monthly close and mail delivery were outside these tests. |

Multipart tests used the Worker Request API. Locally a 102-byte real PNG passed, text/plain returned 415, exactly 10 MiB passed and one byte over returned 413. Hosted tests accepted the PNG and two boundary-oriented payloads. Size fixtures were zero-filled parts declared as PNG. These tests verify transport and limits, not content validation. The prototype's multipart path bypasses Express middleware and is unsuitable as a production endpoint.

A separate local workerd signer used Web Crypto SHA-256 with the existing Cloudinary configuration. A Node multipart client uploaded a fresh 1600 × 1200 solid-color PNG to a unique `disha/phase2-test/` public ID with overwrite disabled, existing format limits, fit and quality settings. Cloudinary returned HTTP 200, 1200 × 900 PNG, 226 bytes and a secure URL. Signed destroy of only that new public ID returned 200 and `ok`. No original media was overwritten, destroyed or moved. No browser CORS test or production purge was performed.

Use [signed uploads](https://cloudinary.com/documentation/authentication_signatures) with an expiring one-use intent, authenticated metadata and receipt validation, byte/format checks, permissions checked again at commit and server-only [destroy](https://cloudinary.com/documentation/image_upload_api_reference) after reference checks. Retain existing image URLs/public IDs. Soft delete and restore must never destroy assets.

## 3. Isolated D1 conversion

`phase2/0001_local.sql` and `convert.mjs` ran against fresh ephemeral Miniflare D1, without Wrangler remote access. The local Mongo driver issued sorted reads only. A second full source read at the end matched the first. No data dump is committed and no persistent copy is required to repeat the test.

| Table | Source | D1 | Verification |
|---|---:|---:|---|
| users | 10 | 10 | All ten password hash strings exact, cost 12 |
| communities | 2 | 2 | Admin and membership links preserved |
| issues | 45 | 45 | 28 soft-deleted, 17 remaining |
| rewards | 38 | 38 | Amounts, references and types preserved |
| notifications | 418 | 418 | Recipient, payload and read state preserved |
| rankings | 11 | 11 | Both entity types supported |
| monthlyawards | 0 | 0 | Schema only, no live award data to test |
| **Total** | **524** | **524** | All rows compared successfully |

Every source document was stored as canonical Extended JSON plus indexed relational projections. Exact ordered readback checked projected fields and full serialized documents, including original ObjectIds, timestamps, nested history, preferences, restoration state and password strings. This proves preservation for the observed snapshot. Private staging rows contain sensitive data twice. Never expose them from a route. Phase 3 should finalize normalized mutable tables and discard unnecessary duplicate secrets before any production import.

- 89 images matched byte-for-byte on stored URL and public ID strings, 45 before and 44 after. 89 distinct public IDs. This comparison concerns references, not the binary image contents.
- Matched 10 follow edges and eight memberships in both directions, 40 issue tags, 170 history entries, 22 comments and 11 upvotes. 2,007 reference paths captured. 41 historical reward reversal references were retained separately from 1,966 live paths. No unresolved live references and zero foreign-key violations.
- A deliberate duplicate primary key after clearing deletion flags in a [D1 batch](https://developers.cloudflare.com/d1/worker-api/d1-database/) rejected the entire batch and retained all 28 deleted flags. Repeated conversions from fresh state matched. This does not prove resumable in-place upgrades.
- Local database size 1,130,496 bytes. Insert batches reported 6,480 row writes including indexes. Ordered comparison queries reported 2,882 reads. Additional checks and schema creation are excluded. No remote D1 quota was used. Test production indexes, query plans, multi-writer races, real award rows, reverse conversion and backup restore later.

## 4. Image verification

The Python service still has no deployed trained weights. Its native dependencies and Uvicorn entry point cannot be moved unchanged to [Python Workers](https://developers.cloudflare.com/workers/languages/python/packages/). A bounded WASM or compatible Python port remains a separate engineering experiment. This trial exercised the existing `verify_cleanup` routine offline with local image decoding, threshold 0.50 and detector off. It also tested two real hosted vision models on the same first five pairs and four extra challenges.

The sample pool used the before and latest after photo of each of 17 public, non-deleted issues, downloaded from the existing Cloudinary account for local selection. Only selected, resized and metadata-stripped fixtures were transmitted to Workers AI. Local samples were removed after testing. The first pair shows visible litter removal near a tree and wall. Its real-world provenance cannot be independently certified. Identical reused the before photo, unrelated paired it with a beach, partial was a controlled composite retaining the littered lower area, and poor quality heavily downsampled the after photo. Additional checks used another apparent cleanup by an embankment, two different beaches, a brightness/re-encoding change and reversed evidence order.

### Observed outputs

Each model cell shows its literal decision code, round-trip milliseconds and neurons from the API rounded to three decimals. Round-trip includes local network overhead. OpenCV shows the actual heuristic score and Python verdict, not a calibrated probability. No inferred confidence was assigned to either vision model.

| Pair | Local OpenCV · score / verdict / ms | [Gemma 4 26B A4B](https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/) | [Qwen 3.8 27B](https://developers.cloudflare.com/workers-ai/models/qwen3.8-27b/) |
|---|---|---|---|
| Apparent genuine cleanup | 0.6077 VERIFIED 77.5 | CLEAN 1251 / 5.473 | CLEAN 1035 / 12.409 |
| Identical | 0.1502 NEEDS_REVIEW 20.0 | SAME 1400 / 5.445 | SAME 574 / 12.118 |
| Unrelated locations | 0.5841 VERIFIED 32.0 | OTHER 578 / 5.464 | OTHER 369 / 14.982 |
| Controlled partial cleanup | 0.3099 NEEDS_REVIEW 36.4 | PART 1134 / 5.445 | PART 324 / 12.118 |
| Poor quality | 0.7954 VERIFIED 28.7 | BLUR 678 / 5.473 | BLUR 530 / 12.409 |
| Second apparent cleanup | — | CLEAN 2110 / 5.818 | CLEAN 2795 / 19.282 |
| Different beaches | — | OTHER 905 / 5.636 | OTHER 1715 / 18.418 |
| Same scene, brightness changed | — | SAME 773 / 3.991 | SAME 872 / 12.118 |
| Cleanup reversed | — | PART 692 / 5.445 | OTHER 1160 / 12.118 |

**Observed risk.** OpenCV marked unrelated and degraded evidence verified, both with the clean flag true. The configured Node score rule would also approve them. For identical images Node would instead reject below 0.20 despite Python asking for review. No decision was applied to any issue.

Both hosted models matched the five intended scenario labels on this hand-selected sample. They agreed on 8/9 labels overall. The reversed pair shows deterioration. The prompt lacked a dedicated deterioration class, and neither output identified the direction correctly. Several cases reuse a single scene. This is not a statistically valid accuracy estimate, a benchmark of real partial cleanups or evidence for autonomous moderation.

- Gemma median 905 ms, range 578–2,110 ms, 48.191 neurons for nine calls. Qwen median 872 ms, range 324–2,795 ms, 125.973 neurons for nine calls.
- Combined 18 calls consumed 174.164 neurons, about 1.74% of the daily Free allowance. Aggregate Cloudflare analytics confirmed 8,328 input tokens, 42 output tokens and 7,574 ms summed inference time. A cached input reduced one call's cost. Actual usage varies with image dimensions, prompt, model and retries.
- Prefer Gemma for a future advisory pilot. Add explicit deterioration, uncertainty and identity checks. Validate on independent labeled sites, realistic partial cleanups, multiple categories and adversarial evidence. Track false approvals and abstentions against an agreed threshold. Keep human admin review, existing override history and reward controls. Never accept a client prediction, award points from this harness or convert a text label into a score. On quota failure leave evidence pending manual review. No automatic approval was enabled.

## 5. Shared Free limits and cost controls

Published limits reviewed 20 December 2026. These are account ceilings, not dedicated capacity for DISHA. The trial stayed under the approved 100 requests and 1,000-neuron target.

| Service | Applicable published limits | Measured use and risk |
|---|---|---|
| [Workers](https://developers.cloudflare.com/workers/platform/limits/) | 100,000 dynamic requests/day, 10 ms CPU per HTTP/cron event, 128 MB per isolate, 50 subrequests, six concurrent outgoing connections, 64 MiB uncompressed, 1 s startup. 100 Workers and five cron triggers per Free account. 64 variables of up to 5 KB each. Free zone request body 100 MB. | Filtered analytics showed 49 trial requests, zero Worker execution errors, 2,193,198 µs summed CPU and approximate 597 ms p99 across mixed requests. Account total later reached 199 including other traffic. HTTP negative tests intentionally returned 401/404. No production load or peak memory test. |
| [Static Assets](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) | Direct asset requests free and unlimited, up to 20,000 files and 25 MiB each. Worker-first traffic counts as dynamic. | No frontend build published. Restrict Worker-first paths to API and sockets. |
| [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) and [limits](https://developers.cloudflare.com/d1/platform/limits/) | 10 databases, 500 MB each, 5 GB total, 5 million row reads and 100,000 writes/day. 50 queries per invocation, 100 parameters per query, 100 KB statement, 2 MB row, 30 s query, seven days recovery. | Account already had one database. Aggregate today showed 704 reads and zero writes at check. DISHA used ephemeral local D1 only. A similar remote load could consume about 6.5% of daily writes plus validation and setup. |
| [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) and [limits](https://developers.cloudflare.com/durable-objects/platform/limits/) | SQLite only, 100,000 requests and 13,000 GB-s per day, 5 million reads and 100,000 writes/day, 1 GB/object, 5 GB aggregate, incoming WebSocket billing ratio 20:1. | Ten DO calls from the harness, no application storage writes. Tail confirmed per-event execution. Aggregate DO analytics returned empty, so exact billed duration remains unverified. Use authenticated hibernating sockets and limit fan-out. |
| [Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/) and [rate limits](https://developers.cloudflare.com/workers-ai/platform/limits/) | 10,000 neurons/day, standard text generation default 300 requests/minute for eligible models. Check model-specific restrictions. | Under 175 neurons consumed. Never assume full allocation is available. Cap by measured usage and leave reserve for other projects. |

MokshaYatra shares the account. Separate Worker names do not isolate account quotas. Today's observations are partial and analytics lagged. No changes to its code, bindings, domains or traffic routing were made. Before any production decision, obtain representative multi-day peaks, set per-feature request and AI budgets, monitor D1 row usage and socket fan-out, and stop optional work before shared capacity is threatened. If isolation is needed use a separately approved Free account. No paid upgrade or overage path. Check Cloudinary, maps and email entitlements separately. Zero ongoing cost is a conditional target.

## 6. Files and reproduction

All implementation files are confined to [phase2](https://github.com/amankr421/disha-cleanup-verification-system/tree/2f72831f3c01c62a1617110d9b4fb978a722b87f/phase2).

| Files | Purpose |
|---|---|
| `package.json`, `package-lock.json`, `.gitignore` | Isolated dependencies, private fixture and build exclusions |
| `wrangler.jsonc`, `bundle.mjs`, `worker.js` | Default local-only configuration, Node-targeted build, gated Express, bcrypt DO and advisory vision probes |
| `client.mjs`, `local.mjs`, `live.mjs`, `measure.mjs` | Synthetic test client, local workerd checks, temporary remote client and CPU tail reader |
| `source.mjs`, `0001_local.sql`, `convert.mjs` | Local read-only source, migration schema, D1 import, rollback and integrity checks |
| `media.mjs`, `samples.mjs`, `fixtures.mjs`, `reference.py` | Signed test asset lifecycle, approved evidence preparation and offline reference |

Local reproduction from `phase2` with Node 24 and local MongoDB available, using the sibling DISHA configuration or `DISHA_ENV` pointing to a protected local environment file. The converter deliberately asserts the reviewed baseline counts. If source data changes, inspect the discrepancy before updating expectations.

```powershell
npm.cmd ci
node node_modules/wrangler/bin/wrangler.js deploy --dry-run
node local.mjs
node convert.mjs
npm.cmd audit
```

The dry run compiles locally. The remaining media and live scripts are **not** part of this local sequence. They can contact external services. Trial credentials, URLs, temporary configuration and image samples have been removed. A future hosted test needs separate approval, new access controls, a verified Free target and cleanup.

An initial npm audit found four prototype dependency advisories. The final lock updates MongoDB driver to 7.10.1, Sharp to 0.35.6, esbuild to 0.28.2 and overrides qs to 6.16.3. Final npm audit found zero known vulnerabilities for this isolated package. The rebuilt dry run measured 1,384.34 KiB uncompressed and 352.75 KiB gzip. Local API, hashing, D1 and rollback tests passed again. Final local hash creation took 482 ms direct and 359 ms through DO. Comparison wall times ranged 344–505 ms and 353–551 ms respectively. Hosted measurements and real Cloudinary operations predate these dependency changes and were not repeated against the final lock. The original application's dependency tree was not upgraded or certified.

## Decision gate

Stop after Phase 2. Proposed Phase 3 scope is normalized D1 repositories, protected authentication and rate limits, regression fixtures and signed upload integration in isolation. Retest the patched bundle and full handlers before release. Resolve monthly award rules, missing verification route, leaderboard count, quota protection and rollback rehearsal separately. Keep every real decision under existing moderation controls. No production deployment is authorized by this report.
