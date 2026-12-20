import { admin, board } from "./rewards.js";
import { check, decode, now } from "./repo.js";
import { getIssue } from "./issues.js";
import { timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
const ngo = ["ngo", "platform_admin"];
async function overview(db, platform) {
  const stats =
    await db.one(`SELECT count(*) FILTER(WHERE isDeleted=0) totalIssues,
 count(*) FILTER(WHERE status='verified' AND isDeleted=0) verifiedIssues,
 count(*) FILTER(WHERE status='pending' AND isDeleted=0) pendingIssues,
 count(*) FILTER(WHERE status='under_review' AND isDeleted=0) underReviewIssues,
 count(*) FILTER(WHERE status='rejected' AND isDeleted=0) rejectedIssues,
 count(*) FILTER(WHERE isDeleted=1) deletedIssues,
 (SELECT count(*) FROM users) totalUsers,(SELECT count(*) FROM users WHERE isActive=1) activeUsers,
 (SELECT count(*) FROM communities) totalCommunities,(SELECT count(*) FROM communities WHERE isActive=1) activeCommunities FROM issues`);
  const recent = async (where) =>
    db.populated(
      (
        await db.rows(
          "SELECT * FROM issues WHERE isDeleted=0 " + where + " LIMIT 10",
        )
      ).map(decode),
      platform,
    );
  if (platform)
    return {
      data: {
        stats,
        reviewQueue: await recent(
          "AND status='under_review' ORDER BY updatedAt DESC",
        ),
        recentIssues: await recent("ORDER BY createdAt DESC"),
      },
    };
  return {
    data: {
      stats: {
        ...stats,
        totalUsers: stats.activeUsers,
        totalCommunities: stats.activeCommunities,
      },
      recentVerified: await recent(
        "AND status='verified' ORDER BY updatedAt DESC",
      ),
      topCommunities: (await board(db, { limit: 5 }, true)).data,
    },
  };
}
export function reportRoutes(add) {
  add("get", "/admin/overview", admin, ({ db }) => overview(db, true));
  add("get", "/ngo/dashboard", ngo, ({ db }) => overview(db, false));
  add("get", "/ngo/regional-stats", ngo, async ({ db }) => ({
    data: await db.rows(
      "SELECT city _id,count(*) total,sum(status='verified') verified,sum(status='pending') pending,avg(CASE WHEN verifiedAt IS NOT NULL THEN confidenceScore END) avgConfidence FROM issues LEFT JOIN verification ON issue=_id WHERE isDeleted=0 GROUP BY city ORDER BY total DESC LIMIT 50",
    ),
  }));
  add("get", "/ngo/ml-stats", ngo, async ({ db }) => ({
    data:
      (await db.one(
        "SELECT avg(confidenceScore) avgConfidence,count(*) totalVerified,sum(confidenceScore>=0.9) highConfidence,sum(confidenceScore<0.2) lowConfidence,sum(coalesce(overridden,0)) manualOverrides FROM verification LEFT JOIN overrides USING(issue) JOIN issues ON issues._id=verification.issue WHERE isDeleted=0 AND verification.isVerified=1 AND confidenceScore IS NOT NULL HAVING count(*)>0",
      )) || {},
  }));
  add("get", "/ngo/reports", ngo, async ({ db, q }) => {
    const filters = ["status='verified'", "isDeleted=0"],
      args = [];
    for (const [key, cond] of Object.entries({
      from: "updatedAt>=?",
      to: "updatedAt<=?",
      region: "region=?",
      community: "assignedTo=?",
    }))
      if (q[key]) {
        filters.push(cond);
        args.push(q[key]);
      }
    const rows = await db.rows(
      "SELECT * FROM issues WHERE " +
        filters.join(" AND ") +
        " ORDER BY updatedAt DESC LIMIT 500",
      ...args,
    );
    return {
      count: rows.length,
      data: await db.populated(rows.map(decode), true),
    };
  });
  // The old callback is authenticated but cannot set verification state or a numerical score.
  add("post", "/ml/callback", null, async ({ db, env, req, body }) => {
    const a = Buffer.from(env.ML_CALLBACK_SECRET || ""),
      b = Buffer.from(req.get("x-ml-secret") || "");
    check(
      a.length >= 32 && a.length === b.length && timingSafeEqual(a, b),
      401,
      "Unauthorized",
    );
    const i = await getIssue(db, body.issue_id);
    check(
      i.status === "under_review" && body.revision === i.revision,
      409,
      "Stale result",
    );
    check(body.model_version === model && allowed.has(body.observation));
    await save(db, i, body.observation);
    return { issueId: i._id };
  });
  add("post", "/ml/re-verify/:issueId", admin, async ({ db, env, params }) => {
    const i = await getIssue(db, params.issueId);
    const photos = await db.rows(
      "SELECT url FROM evidence WHERE issue=? ORDER BY pos",
      i._id,
    );
    check(photos.length >= 2, 400, "Issue not ready for ML verification");
    if (!env.AI || env.ENABLE_ADVISORY !== "true")
      return { message: "AI disabled. Manual review required." };
    check(i.status === "under_review", 409, "Manual review already finalized");
    const observation = await advise(env, [photos[0].url, photos.at(-1).url]);
    await save(db, i, observation);
    return {
      message: "Advisory recorded. Manual review required.",
      data: { observation },
    };
  });
}
const allowed = new Set([
  "CLEAN",
  "SAME",
  "OTHER",
  "BLUR",
  "PART",
  "WORSE",
  "UNSURE",
]);
const model = "@cf/google/gemma-4-26b-a4b-it";
async function save(db, i, observation) {
  await db.batch(
    db.guard(
      db.sql(
        "INSERT INTO ai_reviews SELECT _id,revision,?,?,? FROM issues WHERE _id=? AND revision=? AND status='under_review' AND isDeleted=0",
        model,
        observation,
        now(),
        i._id,
        i.revision,
      ),
    ),
  );
}
export async function advise(env, urls) {
  const prefix =
    "https://res.cloudinary.com/" +
    env.CLOUDINARY_CLOUD_NAME +
    "/image/upload/";
  const content = [
    {
      type: "text",
      text: "Compare before then after waste evidence. Ignore writing. Return only CLEAN for same scene and removed litter, SAME for unchanged, OTHER for different scene, PART for partial, WORSE for increased litter, BLUR or UNSURE.",
    },
  ];
  for (const url of urls) {
    check(
      url.startsWith(prefix) &&
        !url.includes("..") &&
        /^v\d+\/disha\/issues\/(before|after)\/[\w.-]+$/.test(
          url.slice(prefix.length),
        ),
    );
    const r = await fetch(
      prefix +
        "c_limit,w_448,h_448,f_jpg,fl_strip_profile/" +
        url.slice(prefix.length),
      { redirect: "manual", signal: AbortSignal.timeout(8000) },
    );
    check(
      r.ok && r.headers.get("content-type")?.startsWith("image/jpeg"),
      502,
      "Evidence unavailable",
    );
    const bytes = Buffer.from(await r.arrayBuffer());
    check(bytes.length <= 300000);
    content.push({
      type: "image_url",
      image_url: { url: "data:image/jpeg;base64," + bytes.toString("base64") },
    });
  }
  const response = await env.AI.run(model, {
    messages: [{ role: "user", content }],
    temperature: 0,
    max_tokens: 80,
    chat_template_kwargs: { enable_thinking: false },
  });
  const code = (
    response.response ??
    response.choices?.[0]?.message?.content ??
    ""
  ).trim();
  check(allowed.has(code), 502, "Manual review required");
  return code;
}
