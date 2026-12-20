import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { snapshot, encode } from "./source.mjs";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";

const raw = await snapshot();
const mf = new Miniflare(
  convertV4MiniflareOptions({
    modules: true,
    script: "export default {fetch(){return new Response(null,{status:404})}}",
    d1Databases: ["DB"],
    compatibilityDate: "2026-06-01",
  }),
);
const id = (x) => x?.toString() ?? null;
const ms = (d) => d?.getTime() ?? null;
const expected = {};
function push(table, ...values) {
  (expected[table] ??= []).push(values.map((x) => x ?? null));
}
const mappings = {
  users: (x) => [x.email, x.username, x.password, x.role, +x.isActive],
  communities: (x) => [x.name, x.slug, id(x.admin)],
  issues: (x) => [
    id(x.reporter),
    x.status,
    Number(!!x.isDeleted),
    x.location.coordinates.lat,
    x.location.coordinates.lng,
    id(x.assignedVolunteer),
    id(x.assignedTo),
  ],
  rewards: (x) => [id(x.user), id(x.relatedIssue), x.points, x.type],
  notifications: (x) => [id(x.recipient), +x.isRead, x.type],
  rankings: (x) => [
    x.entityType === "user" ? id(x.entityId) : null,
    x.entityType === "community" ? id(x.entityId) : null,
    x.scores.totalScore,
  ],
  monthlyawards: (x) => [id(x.userId), x.year, x.month, x.rank],
};
const references = {
  users:
    "followers following admin members.user linkedNGO reporter mlVerification.manualOverride.overriddenBy statusHistory.changedBy deletedBy rewardClawback.reversedEntries.user afterImages.uploadedBy comments.user upvotes assignedBy assignedVolunteer rewardClawback.appliedBy communityClawback.appliedBy communityRestore.appliedBy rewardRestore.appliedBy moderationOutcome.actor user recipient data.userId userId",
  issues: "relatedIssue data.issueId",
  communities:
    "communities taggedCommunities.community assignedTo relatedCommunity data.communityId",
  rewards: "rewardClawback.reversedRewards rewardRestore.restoredRewards",
};
for (const [name, docs] of Object.entries(raw)) {
  expected[name] = [];
  for (const x of docs) {
    const key = id(x._id);
    push(
      name,
      key,
      ms(x.createdAt),
      ms(x.updatedAt),
      encode(x),
      ...mappings[name](x),
    );
    function walk(obj, path) {
      if (obj?._bsontype === "ObjectId") {
        if (path.at(-1) === "_id") return;
        const field = path.filter((k) => !/^\d+$/.test(k)).join(".");
        const table =
          field === "entityId"
            ? x.entityType === "user"
              ? "users"
              : "communities"
            : Object.keys(references).find((t) =>
                references[t].split(" ").includes(field),
              );
        assert.ok(table, "Unmapped reference " + field);
        push(
          "reference_edges",
          name,
          key,
          path.join("."),
          table,
          id(obj),
          Number(table === "rewards"),
        );
      } else if (obj && typeof obj === "object")
        for (const [k, v] of Object.entries(obj)) walk(v, [...path, k]);
    }
    walk(x, []);
  }
}
for (const x of raw.users)
  for (const user of x.following) push("follows", id(x._id), id(user));
for (const x of raw.communities)
  for (const m of x.members)
    push("members", id(x._id), id(m.user), m.role, ms(m.joinedAt));
for (const x of raw.issues) {
  const key = id(x._id);
  [x.beforeImage, ...x.afterImages].forEach((v, i) =>
    push(
      "issue_images",
      key,
      i,
      v.url,
      v.publicId,
      ms(v.uploadedAt),
      id(v.uploadedBy),
    ),
  );
  x.taggedCommunities.forEach((v, i) =>
    push("issue_tags", key, i, id(v.community), +v.isAccepted),
  );
  x.statusHistory.forEach((v, i) =>
    push(
      "issue_history",
      key,
      i,
      id(v.changedBy),
      v.status,
      ms(v.changedAt),
      v.note,
    ),
  );
  x.comments.forEach((v, i) =>
    push("issue_comments", key, i, id(v.user), v.text, ms(v.createdAt)),
  );
  x.upvotes.forEach((u) => push("issue_votes", key, id(u)));
}
try {
  const db = await mf.getD1Database("DB");
  for (const sql of readFileSync("0001_local.sql", "utf8")
    .replace(/^--.*$/gm, "")
    .split(";")
    .filter((s) => s.trim()))
    await db.prepare(sql).run();
  let writes = 0,
    reads = 0;
  for (const [name, rows] of Object.entries(expected)) {
    for (let i = 0; i < rows.length; i += 40) {
      const statements = rows
        .slice(i, i + 40)
        .map((row) =>
          db
            .prepare(
              "INSERT INTO " +
                name +
                " VALUES (" +
                row.map(() => "?").join(",") +
                ")",
            )
            .bind(...row),
        );
      for (const { meta } of await db.batch(statements))
        writes += meta.rows_written;
    }
    const result = await db
      .prepare("SELECT * FROM " + name + " ORDER BY rowid")
      .all();
    reads += result.meta.rows_read;
    const actual = result.results.map((x) => Object.values(x));
    assert.ok(isDeepStrictEqual(actual, rows), name + " readback mismatch");
    console.log(name, actual.length, "exact");
  }
  async function count(sql) {
    return (await db.prepare(sql).first()).n;
  }
  const summary = {
    writes,
    reads,
    deleted: await count("SELECT count(*) n FROM issues WHERE deleted=1"),
    media: await count("SELECT count(distinct public_id) n FROM issue_images"),
    hashes: await count(
      "SELECT count(*) n FROM users WHERE password_hash LIKE '$2_%$12$%'",
    ),
    historical: await count(
      "SELECT count(*) n FROM reference_edges WHERE historical=1",
    ),
    fk: (await db.prepare("PRAGMA foreign_key_check").all()).results.length,
  };
  let missing = 0;
  for (const name of Object.keys(raw))
    missing += await count(
      "SELECT count(*) n FROM reference_edges r LEFT JOIN " +
        name +
        " t ON r.target_id=t.id WHERE r.target_table='" +
        name +
        "' AND historical=0 AND t.id IS NULL",
    );
  const equalPairs = (a, b) =>
    isDeepStrictEqual(
      a.map((x) => x.join("/")).sort(),
      b.map((x) => x.join("/")).sort(),
    );
  const memberships = equalPairs(
    expected.members.map((x) => x.slice(0, 2)),
    raw.users.flatMap((u) => u.communities.map((c) => [id(c), id(u._id)])),
  );
  const follows = equalPairs(
    expected.follows,
    raw.users.flatMap((u) => u.followers.map((f) => [id(f), id(u._id)])),
  );
  const reopened = await db
    .prepare("SELECT COUNT(*) n FROM issues WHERE deleted=0")
    .first();
  assert.equal(reopened.n, 17);
  const before = await count("SELECT count(*) n FROM issues WHERE deleted=1");
  await assert.rejects(
    db.batch([
      db.prepare("UPDATE issues SET deleted=0 WHERE deleted=1"),
      db.prepare("INSERT INTO users SELECT * FROM users LIMIT 1"),
    ]),
    /UNIQUE|constraint/i,
  );
  assert.equal(
    await count("SELECT count(*) n FROM issues WHERE deleted=1"),
    before,
  );
  console.log("duplicate rejected, entire batch rolled back");
  const size = (await db.prepare("SELECT 1").run()).meta.size_after;
  console.log({ ...summary, missing, memberships, follows, size });
  assert.ok(!summary.fk && !missing && memberships && follows);
  assert.deepEqual(
    Object.values(raw).map((a) => a.length),
    [10, 2, 45, 38, 418, 11, 0],
  );
  assert.ok(
    summary.deleted === 28 && summary.media === 89 && summary.hashes === 10,
  );
  assert.ok(
    encode(await snapshot()) === encode(raw),
    "Source changed during verification",
  );
  console.log("source stable");
} finally {
  await mf.dispose();
}
