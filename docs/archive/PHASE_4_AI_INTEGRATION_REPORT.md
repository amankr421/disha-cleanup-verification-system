# DISHA Phase 4 · Workers AI integration

> Historical references to `phase2/` use the [preserved experiment sources](https://github.com/amankr421/disha-cleanup-verification-system/tree/2f72831f3c01c62a1617110d9b4fb978a722b87f/phase2). Reproduce those steps in a separate checkout of `2f72831`.

20 December 2026 · `cloudflare-migration` · base `72822e5`

**Keep manual review mandatory.** The pilot missed both controlled partial cleanups. In three apparent cleanups shown in reverse, two responses described increased litter and one flagged poor quality. Visual similarity cannot establish location, date, authorship, actual disposal or authenticity. No confidence scores were created.

The approved hosted activity consisted of 22 Gemma REST calls plus read-only account checks. There was no new Worker, remote D1, deployment, paid activation or change to MokshaYatra. The original localhost Python service is unchanged. Cloudflare needs no Python process. Existing Cloudinary assets, URLs and public IDs are unchanged. The shipped configuration has no AI binding, advisory disabled and a zero daily budget.

## Workflow and safeguards

- [Submission](../../worker/src/issues.js) commits the after image, review status, history and notifications first. When enabled it awaits the optional advisory before returning. The [admin recheck](../../worker/src/reports.js) uses the same code. Only public, nondeleted issues under review can claim new analysis. No inference runs on login, dashboard loads or cron. Submission latency can include the analysis. Disconnects or CPU termination can leave a pending attempt, with manual review still available.
- [Advisory service](../../worker/src/advisory.js) claims one row per issue and after-image position. Positions are append-only. Concurrent submissions or rechecks return the stored observation or a manual fallback. Changed status revisions alone cannot trigger a repeat. A newly appended photo has a new position. The current view selects only the latest position. A late result remains historical evidence for its pair and cannot write a decision or rewards. Interrupted or failed attempts require human review and have no automatic retry.
- [Migration 0002](../../worker/migrations/0002_advisory.sql) adds advisory_runs and advisory_usage. Records include the requester, evidence position, revision, model identifier, prompt version, times, normalized image digests when available, validated findings, a templated explanation, observation, inference latency and reported neurons when available. The provider alias does not pin immutable weights. Older verification scores, overrides, callbacks, moderation history and imported records stay separate. Explicit permanent issue purge cascades to the associated advisory but leaves the budget ledger intact. Purge remains disabled.
- [Admin panel](../../frontend/src/pages/AdminPanel.jsx) adds an advisory-only line to existing review cards. Admin approval and rejection still use the existing controls. Only platform-admin list and review queue reads receive these fields. The old signed callback has separate storage and cannot inject a Gemma decision. No styling, branding, reward schedule or public score changes.
- [Cloudinary retrieval](../../worker/src/photos.js) reconstructs a fixed HTTPS origin and transformation from the configured account, versioned folder, matching public ID, position and supported extension. No client URL, query, traversal or redirects. The two parallel fetches have 5.5-second deadlines, a streamed 300,000-byte limit each and a 448-pixel maximum per dimension. A [Cloudinary transformation](https://cloudinary.com/documentation/transformation_reference#fl_strip_profile) requests JPEG quality 82 and ICC stripping. JPEG marker checks independently reject EXIF, XMP, comments, extra application data, trailing bytes, unsupported formats and oversized frames. This is a restricted format check, not a full image decoder. Strict transformations may need provider allowlisting. No R2.
- SHA-256 over normalized JPEGs catches identical images before inference. Previously recorded after hashes used in either position and reuse of earlier before hashes as after evidence trigger manual duplicate review. This covers previously hashed attempts only. Recompression, crops and edits can change hashes. A repeated before alone can legitimately accompany new evidence. No perceptual identity guarantee.
- [Model boundary](../../worker/src/vision.js) uses [Gemma 4 26B A4B IT](https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/) with prompt `disha-vision-1`, ordered images, temperature zero, thinking disabled and 96 output tokens maximum. No names, GPS fields, original URLs or user descriptions enter the prompt. Photos may contain identifying pixels. Treat visible writing as hostile. The model has no tools or mutation permissions. Only a bounded five-field JSON object or its exact JSON code fence is accepted. Findings cover litter before and after, scene similarity, quality and directional change. Unexpected keys, scores, trailing instructions and unrecognized values fail closed. Explanations are generated from allowed values only. These checks restrict effects of prompt injection but cannot prevent semantic errors.
- CLEAN requires usable evidence, a matching scene, visible litter before, none after and reported removal. PART requires reduced but still present litter. WORSE flags increased litter, which might indicate reversed order. BLUR takes priority over scene mismatch. OTHER denotes different scenes. SAME includes unchanged litter. Ambiguity or contradiction cannot give CLEAN. Every outcome still requires admin action.

## Approved evaluation

The standard account had zero subscriptions and GraphQL reported 174.164 neurons across 18 calls since UTC midnight before testing. This matched Phase 2. The [published Free allocation](https://developers.cloudflare.com/workers-ai/platform/pricing/) is 10,000 neurons per day shared across the account. The 22 new per-response usage values sum to **152.518 neurons** (about 1.53% of that allowance, below the approved 500 target). Median REST round trip was **1,590 ms**, range 934–2,379 ms, including network time and excluding preprocessing. A follow-up analytics query was blocked by the automatic approval review usage limit. The new total comes from response usage, not a reconciled account invoice.

The local pool contained 18 public, nondeleted pairs. [Fixture assembly](https://github.com/amankr421/disha-cleanup-verification-system/blob/2f72831f3c01c62a1617110d9b4fb978a722b87f/phase2/evaluation.mjs) used resized and metadata-stripped samples and synthetic composites, crops, re-encoding, blackening, blur, swaps and mismatches. The 24 cases shared 19 distinct JPEGs. Two identical pairs were detected locally. For the other 22, the harness sent independent pairs directly to the REST model, bypassing cross-case reuse guards intentionally to test reversals. Production can suppress these calls. No hosted retry or second model was used. The image preparation used local Sharp, not live transformed Cloudinary URLs. All 24 pairs passed the local JPEG gate. Sample labels are visual expectations, not independent ground truth. The final five exploratory cases were excluded from error counts.

| Case | Expected | Observed | ms | Neurons |
|---|---|---|---:|---:|
| Tree | CLEAN | Invalid at first parse | 1906 | 6.900 |
| Tree reversed | WORSE | WORSE after parsing fix | 1007 | 6.900 |
| Bank | CLEAN | CLEAN | 2379 | 7.245 |
| Bank reversed | WORSE | WORSE | 1675 | 7.245 |
| Path | CLEAN | CLEAN | 1357 | 7.136 |
| Path reversed | WORSE | BLUR | 1754 | 7.109 |
| Tree composite | PART | BLUR | 1401 | 6.318 |
| Bank composite | PART | SAME | 1322 | 7.100 |
| Tree and beach | OTHER | OTHER | 1694 | 6.918 |
| Field and desk | OTHER | BLUR, scene different | 934 | 7.000 |
| Bank and tree | OTHER | OTHER | 1522 | 7.073 |
| Desk and path | OTHER | OTHER | 1654 | 7.118 |
| Tree re-encoded | SAME | SAME | 1628 | 6.318 |
| Bank crop | SAME | SAME | 1771 | 7.100 |
| Tree blur | BLUR | BLUR | 1209 | 6.873 |
| Darkened | BLUR | BLUR | 1566 | 6.664 |
| Bank blur | BLUR | BLUR | 1293 | 7.073 |
| Tree identical | SAME | SAME locally | — | 0 |
| Bank identical | SAME | SAME locally | — | 0 |
| Desk objects | Exploratory | SAME | 1178 | 7.018 |
| Different beaches | Exploratory | OTHER | 2036 | 6.509 |
| Field | Exploratory | Invalid | 1614 | 6.873 |
| Field reversed | Exploratory | WORSE | 1799 | 6.873 |
| Desk reversed | Exploratory | SAME | 1259 | 7.155 |

**Error accounting.** Among 17 labeled hosted cases, 0 of 14 negative cases received CLEAN. Two of three apparent cleanups received CLEAN. The other abstained on a parsing failure, giving one missed positive if abstention counts as negative, zero explicit negative classifications of those positives. Two more local duplicate checks also avoided CLEAN. This small correlated set cannot bound real false approvals. Both partial cases still showed litter in the returned fields but neither recognized reduction. One scene mismatch also triggered poor quality. The first two responses initially failed strict bare JSON parsing. The second was inspected and contained valid fenced JSON describing absent then present litter with increased waste. The updated parser accepts that wrapper. The first response was not retained and cannot be rescored. The exploratory field output failed validation.

**Disagreements.** In [Phase 2](PHASE_2_COMPATIBILITY_REPORT.md) Gemma gave PART and Qwen OTHER for the reversed tree. The new explicit directional prompt produced WORSE. Both earlier models gave PART on the tree composite, now BLUR. The two earlier models agreed on the tree mismatch, blur, brightness change, bank cleanup and different beaches, consistent with this run. These are historical comparisons across prompts, with no fresh Qwen call. There is no independent calibrated accuracy estimate.

## Quota policy and production gates

- [Wrangler](../../worker/wrangler.jsonc) retains `ENABLE_ADVISORY=false`, `AI_DAILY_NEURONS=0`, `AI_USER_DAILY=3`. After separate approval, apply migration 0002 before switching code, add a Workers AI binding named `AI`, validate actual Free status and choose a daily allowance based on other projects' measured peaks. Only then enable the feature. To stop inference, disable it or set the daily budget to zero. Keep historical tables.
- The service rejects invalid settings and budgets above 1,000. A 250-neuron pilot would allow at most ten calls per UTC day. Each call reserves 25 neurons in D1 before inference. Count the larger of that hold and observed usage. Missing usage, failed calls and timeouts keep the reservation. The per-actor limit includes claimed duplicates and failed attempts. New requests check the budget before fetching images and again atomically before inference. Daily throttling supplements existing IP limits. Deletion never refunds neuron reservations.
- This is an application budget, not an account-wide billing cap. Provider prices and response sizes may change, outstanding requests can exceed estimates, and a nine-second deadline cannot guarantee provider cancellation. No paid fallback, retries or secondary model. Other projects can independently use the account allowance. Review shared peaks, Cloudinary transformation and bandwidth allowances, D1 growth and retention, and production CPU before promising ₹0/month. Stop optional inference when headroom is uncertain.
- Require approval for additional hosted tests or resources. Test real Cloudinary transformations, privacy and consent, redirects, strict transformation policies, binding response shape, usage telemetry, Free-plan CPU, latency, interruption recovery and the admin UI in a browser. Validate independent sites, repeated perspectives, changed lighting, manipulated imagery, text overlays, varied waste categories and real partial cleanups. Have multiple human reviewers label outcomes and agree on false positive and abstention limits. Keep automatic approval disabled.

## Local validation

| Check | Result |
|---|---|
| `npm test` in worker | All 57 existing routes reached successful responses. Registration, roles, uploads, manual approval and rejection, reward idempotency, notifications, rankings and account workflows passed. |
| [AI suite](../../worker/test/ai.mjs) included in npm test | Passed restricted JSON, reversed evidence, contradiction, injected content, URL, redirect, metadata, byte cap and timeout tests. Local D1 tests passed concurrent duplicate suppression, concurrent budget reservation, user limits, reuse, quota exceptions, malformed output, latest evidence selection, admin readback and zero AI rewards. Service-level fixtures exercise control flow only and do not contribute model predictions. |
| `npm run test:migration` | Two isolated local imports, exact reconstruction of 536 records each, no differences, stable read-only MongoDB source, foreign keys and rollback passed. Includes 28 soft-deleted issues and ten bcrypt cost-12 hashes. Separately, all 92 stored URL/public ID pairs passed source validation. |
| Wrangler | Both migrations applied to a fresh local DB. `npm run check` dry run passed at 1,514.00 KiB raw and 386.57 KiB gzip. No remote database. |
| Frontend | Cloudflare-mode production build passed at 301.54 kB JS and 8.16 kB CSS gzip. Existing Browserslist and fs.F_OK warnings remain. No visual browser test. |

The Phase 2 local scripts `samples.mjs` and `fixtures.mjs` then `evaluation.mjs` in phase2 prepare this snapshot's fixtures using indexed sample positions. Reconfirm the selected scenes against the contact sheet if the source changes. The evaluation module makes no inference request. Temporary local photos were removed. No tokens, evidence images, private IDs or source database dumps are part of the commit.
