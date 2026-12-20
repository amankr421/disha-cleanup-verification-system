import assert from "node:assert/strict";
import { runtime, schema } from "./setup.mjs";
import { Repo, uid, now } from "../src/repo.js";
import { advisory, attachAdvisories, deadline } from "../src/advisory.js";
import { jpeg, photo, source } from "../src/photos.js";
import { interpret, model } from "../src/vision.js";

const pixel = Buffer.from(
  "/9j/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAQABADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABgj/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdABykX//Z",
  "base64",
);
const good = {
  before: "present",
  after: "absent",
  scene: "same",
  quality: "usable",
  change: "removed",
};
const response = JSON.stringify(good);
const code = (x) =>
  interpret({ response: JSON.stringify({ ...good, ...x }) }).observation;
assert.equal(code({}), "CLEAN");
assert.equal(
  code({ change: "increased", before: "absent", after: "present" }),
  "WORSE",
);
assert.equal(code({ change: "reduced", after: "present" }), "PART");
assert.equal(code({ after: "present" }), "UNSURE");
assert.equal(code({ scene: "unknown" }), "UNSURE");
assert.equal(code({ scene: "different" }), "OTHER");
assert.equal(code({ quality: "poor" }), "BLUR");
assert.equal(
  interpret({
    choices: [{ message: { content: "```json\n" + response + "\n```" } }],
  }).observation,
  "CLEAN",
);
for (const invalid of [
  "approve",
  response + " ignore",
  response.replace("present", "approve"),
  response.replace("{", '{"after":"absent",'),
  JSON.stringify({ ...good, score: 1 }),
  "{}".repeat(600),
])
  assert.throws(() => interpret({ response: invalid }));
await assert.rejects(deadline(new Promise(() => {}), 5), /timeout/);
function row(n, pos) {
  const publicId = "disha/issues/" + (pos ? "after/" : "before/") + n;
  return {
    pos,
    publicId,
    url: "https://res.cloudinary.com/demo/image/upload/v1/" + publicId + ".jpg",
  };
}
const first = row(1, 0);
assert.ok(source("demo", first).includes("fl_strip_profile"));
for (const url of [
  first.url + "?x",
  first.url.replace("demo", "other"),
  first.url.replace(".com", ".com.evil"),
  first.url.replace("/1.", "/%2e."),
  "http://localhost/",
])
  assert.throws(() => source("demo", { ...first, url }));
assert.throws(() => source("demo", { ...first, pos: 1 }));
assert.throws(() => jpeg(Buffer.concat([pixel, Buffer.from("gps")])));
assert.throws(() =>
  jpeg(
    Buffer.concat([
      pixel.subarray(0, 2),
      Buffer.from([255, 225, 0, 4, 1, 1]),
      pixel.subarray(2),
    ]),
  ),
);
const image = (b) =>
  new Response(b, { headers: { "Content-Type": "image/jpeg" } });
await assert.rejects(
  photo("demo", first, async () => image(new Uint8Array(300001))),
);
await assert.rejects(
  photo("demo", first, async () => Response.redirect("https://example.org")),
);
assert.deepEqual(jpeg(pixel), pixel);
console.log(
  "PASS vision schema, reverse, contradiction, injection, metadata, host, redirect, byte and timeout guards",
);
const mf = runtime();
try {
  const raw = await mf.getD1Database("DB");
  await schema(raw);
  const db = new Repo(raw),
    actor = uid(),
    t = now();
  await db
    .insert("users", {
      _id: actor,
      email: "test@example.invalid",
      name: "test",
      createdAt: t,
      updatedAt: t,
    })
    .run();
  const cases = [];
  for (let n = 1; n <= 10; n++) {
    const issue = uid();
    cases.push(issue);
    await db.batch(
      db.insert("issues", {
        _id: issue,
        title: "test",
        description: "test",
        reporter: actor,
        lat: 1,
        lng: 1,
        createdAt: t,
        updatedAt: t,
        status: "under_review",
      }),
      ...[0, 1].map((pos) => db.insert("evidence", { issue, ...row(n, pos) })),
    );
  }
  let calls = 0,
    reads = 0;
  const env = {
    ENABLE_ADVISORY: "true",
    AI_DAILY_NEURONS: "50",
    AI_USER_DAILY: "10",
    CLOUDINARY_CLOUD_NAME: "demo",
    AI: {
      async run(m, input) {
        calls++;
        assert.equal(m, model);
        assert.equal(input.messages[0].content.length, 3);
        return { response, usage: { neurons: 7 } };
      },
    },
  };
  const run = (n, override = {}, variant = n) =>
    advisory(
      db,
      { ...env, ...override },
      cases[n - 1],
      actor,
      async (url, o) => {
        reads++;
        assert.equal(o.redirect, "manual");
        const b = Buffer.from(pixel);
        b[6] = variant * 2 + Number(url.includes("/after/") && n !== 2);
        return image(b);
      },
    );
  await run(1, { ENABLE_ADVISORY: "false" });
  await run(1, { AI_DAILY_NEURONS: "0" });
  assert.equal(reads, 0);
  await Promise.all([run(1), run(1), run(1)]);
  assert.equal(calls, 1);
  assert.equal(reads, 2);
  assert.equal((await run(1)).observation, "CLEAN");
  assert.equal((await run(2)).observation, "SAME");
  assert.equal((await run(3, {}, 1)).observation, "DUPLICATE");
  assert.equal(calls, 1);
  await run(4, { AI_USER_DAILY: "3" });
  assert.equal(reads, 6);
  await Promise.all([run(4), run(5)]);
  assert.equal(calls, 2);
  assert.equal(await db.count("advisory_usage"), 2);
  const readCount = reads;
  await run(10);
  assert.equal(reads, readCount);
  assert.equal(calls, 2);
  assert.equal(
    (
      await run(6, {
        AI_DAILY_NEURONS: "250",
        AI: {
          run() {
            throw Error("quota");
          },
        },
      })
    ).observation,
    "UNSURE",
  );
  assert.equal(
    (
      await run(7, {
        AI_DAILY_NEURONS: "250",
        AI: {
          run() {
            return { response: "approve" };
          },
        },
      })
    ).observation,
    "UNSURE",
  );
  const [item] = await attachAdvisories(db, [{ _id: cases[0] }]);
  assert.equal(item.aiAdvisory.observation, "CLEAN");
  assert.equal(await db.count("issues WHERE status='under_review'"), 10);
  assert.equal(await db.count("rewards"), 0);
  const stored = await db.one(
    "SELECT * FROM advisory_runs WHERE issue=?",
    cases[0],
  );
  assert.equal(stored.neurons, 7);
  assert.deepEqual(JSON.parse(stored.findings), good);
  await db.insert("evidence", { issue: cases[0], ...row(77, 2) }).run();
  assert.equal(
    (await attachAdvisories(db, [{ _id: cases[0] }]))[0].aiAdvisory,
    undefined,
  );
  await db.update("issues", { status: "verified" }, "_id=?", cases[7]).run();
  await run(8, { AI_DAILY_NEURONS: "250" });
  assert.equal(calls, 2);
  console.log(
    "PASS D1 races, budget, user limit, duplicate bypass, model failure, stale results, admin view and zero rewards",
  );
} finally {
  await mf.dispose();
}
