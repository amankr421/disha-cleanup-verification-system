import { now, uid } from "./repo.js";
import { model, version, input, interpret } from "./vision.js";
import { photo } from "./photos.js";
import { createHash } from "node:crypto";

const hold = 25;
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const live =
  "status='under_review' AND isDeleted=0 AND isPublic=1 AND purging=0";
const manual = { observation: "UNSURE", reason: "Manual review required." };

export async function deadline(task, ms) {
  let timer;
  try {
    return await Promise.race([
      task,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error("timeout")), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

// At most one attempt per immutable after-image position, even across status revisions.
// No client-supplied model, evidence, prompt, score or budget.
export async function advisory(db, env, issue, actor, request = fetch) {
  const budget = Number(env.AI_DAILY_NEURONS),
    limit = Number(env.AI_USER_DAILY);
  if (
    env.ENABLE_ADVISORY !== "true" ||
    !env.AI ||
    !Number.isSafeInteger(budget) ||
    budget < hold ||
    budget > 1000 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 40
  )
    return manual;
  try {
    const images = await db.rows(
      "SELECT pos,publicId,url FROM evidence WHERE issue=? AND (pos=0 OR pos=(SELECT max(pos) FROM evidence WHERE issue=?)) ORDER BY pos",
      issue,
      issue,
    );
    if (images.length !== 2) return manual;
    const pos = images[1].pos,
      started = now(),
      day = started.slice(0, 10);
    const existing = () =>
      db.one(
        "SELECT observation,reason FROM advisory_runs WHERE issue=? AND pos=?",
        issue,
        pos,
      );
    const claim = await db
      .sql(
        `INSERT INTO advisory_runs(issue,pos,revision,actor,model,prompt,started)
 SELECT _id,?,revision,?,?,?,? FROM issues WHERE _id=? AND ${live}
 AND ?=(SELECT max(pos) FROM evidence WHERE issue=?)
 AND (SELECT coalesce(sum(max(reserved,coalesce(neurons,0))),0) FROM advisory_usage WHERE day=?)<=?
 AND (SELECT count(*) FROM advisory_runs WHERE actor=? AND started>=?)<?
 ON CONFLICT DO NOTHING`,
        pos,
        actor,
        model,
        version,
        started,
        issue,
        pos,
        issue,
        day,
        budget - hold,
        actor,
        day,
        limit,
      )
      .run();
    if (!claim.meta.changes) return (await existing()) ?? manual;
    const finish = async (result, metrics = {}) => {
      await db
        .update(
          "advisory_runs",
          { ...metrics, ...result, finished: now() },
          "issue=? AND pos=?",
          issue,
          pos,
        )
        .run();
      return result;
    };
    let reason = "Evidence unavailable or unsafe.";
    try {
      const bytes = await Promise.all(
        images.map((row) => photo(env.CLOUDINARY_CLOUD_NAME, row, request)),
      );
      reason = "Image fingerprint unavailable.";
      const [beforeHash, afterHash] = bytes.map(hash);
      // D1 serializes this update, so simultaneous copies cannot both claim a fresh hash.
      const fresh = await db
        .sql(
          `UPDATE advisory_runs SET beforeHash=?,afterHash=? WHERE issue=? AND pos=?
 AND NOT EXISTS(SELECT 1 FROM advisory_runs WHERE afterHash=? OR beforeHash=? OR afterHash=?)`,
          beforeHash,
          afterHash,
          issue,
          pos,
          afterHash,
          afterHash,
          beforeHash,
        )
        .run();
      if (beforeHash === afterHash)
        return await finish({
          observation: "SAME",
          reason: "Identical normalized images.",
        });
      if (!fresh.meta.changes)
        return await finish({
          observation: "DUPLICATE",
          reason: "Previously seen evidence. Check reuse or reversed order.",
        });
      reason = "Budget reservation unavailable.";
      const id = uid();
      // A single conditional insert reserves the full allowance before any billable work.
      const reserved = await db
        .sql(
          `INSERT INTO advisory_usage(id,day,actor,reserved)
 SELECT ?,?,?,? WHERE date('now')=? AND
 (SELECT coalesce(sum(max(reserved,coalesce(neurons,0))),0) FROM advisory_usage WHERE day=?)<=?
 AND EXISTS(SELECT 1 FROM issues JOIN advisory_runs a ON issues._id=a.issue AND issues.revision=a.revision
 WHERE issues._id=? AND a.pos=? AND ${live})`,
          id,
          day,
          actor,
          hold,
          day,
          day,
          budget - hold,
          issue,
          pos,
        )
        .run();
      if (!reserved.meta.changes)
        return await finish({
          ...manual,
          reason: "Daily allowance unavailable or review changed.",
        });
      reason = "Model unavailable, busy or timed out.";
      const start = Date.now();
      let latency,
        neurons = null;
      try {
        const response = await deadline(env.AI.run(model, input(bytes)), 9000);
        latency = Date.now() - start;
        const n = response?.usage?.neurons;
        if (Number.isFinite(n) && n >= 0) {
          neurons = n;
          await db.update("advisory_usage", { neurons }, "id=?", id).run();
        }
        reason = "Invalid model response.";
        const result = interpret(response);
        return await finish(result, { neurons, latency });
      } catch {
        return await finish(
          { ...manual, reason },
          { neurons, latency: latency ?? Date.now() - start },
        );
      }
    } catch (e) {
      if (/^http-\d{3}$/.test(e.message))
        reason = "Image provider returned " + e.message.slice(5) + ".";
      return await finish({ ...manual, reason });
    }
  } catch {
    return manual;
  }
}

// Only called on platform-admin reads. Historical results stay attached to their evidence.
export async function attachAdvisories(db, rows) {
  if (!rows.length) return rows;
  const results = await db.rows(
    `SELECT issue,observation,reason,finished,model,prompt FROM advisory_runs a
 WHERE issue IN (SELECT value FROM json_each(?)) AND pos=(SELECT max(pos) FROM evidence WHERE issue=a.issue)`,
    rows.map((i) => i._id),
  );
  for (const item of rows) {
    const result = results.find((r) => r.issue === item._id);
    if (result) item.aiAdvisory = result;
  }
  return rows;
}
