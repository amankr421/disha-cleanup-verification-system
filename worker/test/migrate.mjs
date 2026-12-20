import { MongoClient } from "mongodb";
import { parse } from "dotenv";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import {
  collections,
  importSnapshot,
  exportSnapshot,
} from "../tools/conversion.mjs";
import { runtime, schema } from "./setup.mjs";
const uri = parse(
  readFileSync(process.env.DISHA_ENV || "../../DISHA/backend/.env"),
).MONGO_URI;
assert.ok(/^mongodb:\/\/(localhost|127\.0\.0\.1)(:27017)?\//.test(uri));
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 4000 });
async function source() {
  const data = {};
  for (const name of collections)
    data[name] = await client
      .db()
      .collection(name)
      .find({})
      .sort({ _id: 1 })
      .toArray();
  return JSON.parse(JSON.stringify(data));
}
function differences(a, b, path = "", diff = new Set()) {
  if (a === b) return diff;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") {
    diff.add(
      path +
        " (" +
        (a === null ? "null" : typeof a) +
        " -> " +
        (b === null ? "null" : typeof b) +
        ")",
    );
    return diff;
  }
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)]))
    differences(a[k], b[k], path + "." + (/^\d+$/.test(k) ? "*" : k), diff);
  return diff;
}
const mf = runtime({
  script: undefined,
  scriptPath: "dist/worker.js",
  bindings: { JWT_SECRET: "local-isolated-readback-tests-only-xxxxxxxx" },
  durableObjects: {
    AUTH: { className: "Auth", useSQLite: true },
    UPDATES: { className: "Updates", useSQLite: true },
  },
  outboundService: () => new Response(null, { status: 403 }),
});
try {
  const before = await source(),
    db = await mf.getD1Database("DB");
  await schema(db);
  for (let run = 0; run < 2; run++) {
    const writes = await importSnapshot(db, before);
    const after = await exportSnapshot(db);
    console.log(
      "archival rankings",
      await db
        .prepare("SELECT count(*) n FROM rankings WHERE canonical=0")
        .first(),
    );
    console.log(
      "rows written",
      writes,
      "size",
      (await db.prepare("SELECT 1").run()).meta.size_after,
    );
    console.log("differences", [...differences(before, after)].slice(0, 25));
    assert.ok(isDeepStrictEqual(before, after), "record mismatch");
    const read = async (path) => {
      const r = await mf.dispatchFetch("http://localhost/api/" + path);
      const s = await r.text();
      assert.ok(
        r.ok &&
          !s.includes("verificationToken") &&
          !s.includes("resetPasswordToken") &&
          !s.includes("$2a$12$") &&
          !s.includes('"password":'),
        "invalid or unsafe read",
      );
      return JSON.parse(s);
    };
    const issues = await read("issues");
    assert.equal(
      issues.total,
      before.issues.filter((x) => x.isPublic && !x.isDeleted).length,
    );
    assert.ok(
      issues.data.every((i) => i.reporter.name && i.beforeImage.url && i._id),
    );
    const ranks = await read("rankings/users");
    assert.equal(
      ranks.total,
      before.users.filter((x) => x.isActive && x.role !== "platform_admin")
        .length,
    );
    assert.equal(
      new Set(ranks.data.map((r) => r.entityId._id)).size,
      ranks.total,
    );
    const groups = await read("communities");
    console.log(
      "Live-shaped local data",
      issues.total,
      ranks.total,
      groups.total,
    );
    const notificationTargets = await db
      .prepare(
        "SELECT count(*) n FROM notifications n WHERE (json_extract(n.data,'$.issueId') IS NOT NULL AND NOT EXISTS(SELECT 1 FROM issues WHERE _id=json_extract(n.data,'$.issueId'))) OR (json_extract(n.data,'$.userId') IS NOT NULL AND NOT EXISTS(SELECT 1 FROM users WHERE _id=json_extract(n.data,'$.userId'))) OR (json_extract(n.data,'$.communityId') IS NOT NULL AND NOT EXISTS(SELECT 1 FROM communities WHERE _id=json_extract(n.data,'$.communityId')))",
      )
      .first();
    assert.equal(notificationTargets.n, 0);
    assert.equal(
      (await db.prepare("PRAGMA foreign_key_check").all()).results.length,
      0,
    );
    assert.deepEqual(
      collections.map((k) => after[k].length),
      collections.map((k) => before[k].length),
    );
    console.log("deleted", after.issues.filter((x) => x.isDeleted).length);
    const media = after.issues.flatMap((x) => [
      x.beforeImage,
      ...x.afterImages,
    ]);
    assert.ok(media.every((x) => x.url && x.publicId));
    console.log(
      "media",
      media.length,
      "unique",
      new Set(media.map((x) => x.publicId)).size,
    );
    for (const table of [
      "members",
      "follows",
      "comments",
      "issue_history",
      "issue_tags",
      "votes",
    ])
      console.log(
        table,
        (await db.prepare("SELECT count(*) n FROM " + table).first()).n,
      );
    console.log(
      "cost-12",
      after.users.filter((u) => /^\$2[aby]\$12\$/.test(u.password)).length,
    );
    await assert.rejects(
      db.batch([
        db.prepare("UPDATE issues SET isDeleted=0"),
        db.prepare("INSERT INTO users SELECT * FROM users LIMIT 1"),
      ]),
      /constraint|UNIQUE/i,
    );
    assert.ok(isDeepStrictEqual(before, await exportSnapshot(db)));
    console.log(
      "exact",
      Object.fromEntries(collections.map((k) => [k, after[k].length])),
      "FK and failed batch rollback PASS",
    );
    if (!run) {
      await schema(db, "test/rollback.sql");
      assert.equal(
        (
          await db
            .prepare("SELECT count(*) n FROM sqlite_schema WHERE name='users'")
            .first()
        ).n,
        0,
      );
      await schema(db);
    }
  }
  assert.ok(
    isDeepStrictEqual(before, await source()),
    "source changed during rehearsal",
  );
  console.log("down/up and stable source PASS");
} finally {
  await mf.dispose();
  await client.close();
}
