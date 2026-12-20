// Offline validation and approved one-time production import. No plaintext SQL dumps.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { runtime, schema } from "../test/setup.mjs";
import { collections, importSnapshot, exportSnapshot } from "./conversion.mjs";
import { ensure, stable, unpack, documents } from "./snapshot.mjs";
const [mode, path] = process.argv.slice(2);
const target = JSON.parse(readFileSync("production.json")).d1_databases[0];
const id = target.database_id;
let phase = "loading backup",
  writes = 0;
async function remote() {
  const cli = JSON.parse(
    execFileSync(
      process.execPath,
      ["node_modules/wrangler/wrangler-dist/cli.js", "auth", "token", "--json"],
      { windowsHide: true, stdio: ["ignore", "pipe", "ignore"] },
    ),
  );
  const call = async (url, body) => {
    const r = await fetch(
      "https://api.cloudflare.com/client/v4/accounts" + url,
      {
        method: body ? "POST" : "GET",
        headers: {
          Authorization: "Bearer " + (cli.token || cli.oauth_token),
          "Content-Type": "application/json",
        },
        redirect: "error",
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(45000),
      },
    );
    const j = await r.json();
    if (!r.ok || !j.success) {
      console.error(
        "Cloudflare status",
        r.status,
        j.errors?.map((e) => e.code),
      );
      throw Error("API failed");
    }
    return j.result;
  };
  const accounts = await call("");
  ensure(accounts.length === 1, "Ambiguous account");
  const prefix = "/" + accounts[0].id;
  ensure(!(await call(prefix + "/subscriptions")).length, "Require Free plan");
  ensure(
    (await call(prefix + "/workers/subdomain")).subdomain === "aman06052004",
    "Unexpected account",
  );
  const db = prefix + "/d1/database/" + id;
  ensure(
    target.database_name === "disha-db" && (await call(db)).name === "disha-db",
    "Wrong database",
  );
  const batch = async (list) => {
    if (!list.length) return [];
    const rows = await call(
      db + "/query",
      list.length === 1 ? list[0] : { batch: list },
    );
    ensure(
      rows.length === list.length && rows.every((r) => r.success !== false),
      "Query count",
    );
    for (const row of rows) writes += row.meta?.rows_written || 0;
    return rows;
  };
  const query = (sql, params = []) => ({
    sql,
    params,
    async all() {
      return (await batch([{ sql, params }]))[0];
    },
    async first() {
      return (await this.all()).results[0];
    },
    bind(...v) {
      return query(sql, v);
    },
  });
  return { prepare: query, batch };
}
async function compare(binding, source) {
  const result = await exportSnapshot(binding);
  for (const k of collections)
    ensure(
      isDeepStrictEqual(source[k], result[k]),
      "Round trip failed for " + k,
    );
  const fk = await binding.prepare("PRAGMA foreign_key_check").all();
  ensure(fk.results.length === 0, "Foreign key check");
  const refs = await binding
    .prepare(
      `SELECT count(*) AS n FROM notifications n WHERE ${["issue", "user", "community"].map((k, i) => "(json_extract(n.data,'$." + k + "Id') IS NOT NULL AND NOT EXISTS(SELECT 1 FROM " + ["issues", "users", "communities"][i] + " WHERE _id=json_extract(n.data,'$." + k + "Id')))").join(" OR ")}`,
    )
    .first();
  ensure(refs.n === 0, "Notification relationships");
  console.log(
    "Source equality, FKs, notification targets PASS",
    Object.fromEntries(collections.map((k) => [k, result[k].length])),
  );
}
async function main() {
  ensure(
    ["rehearse", "check-empty", "import-approved", "verify"].includes(mode),
    "Command",
  );
  const archive = unpack(path),
    source = documents(archive);
  await stable(archive);
  const media = source.issues.flatMap((i) => [i.beforeImage, ...i.afterImages]);
  ensure(
    media.every(
      (x) => x.publicId && x.url && !x.publicId.includes("stg4155f13_"),
    ) && !source.users.some((u) => u.email.endsWith("@example.invalid")),
    "Staging markers",
  );
  console.log(
    "Deleted",
    source.issues.filter((i) => i.isDeleted).length,
    "images",
    media.length,
    "unique",
    new Set(media.map((x) => x.publicId)).size,
    "cost12",
    source.users.filter((u) => /^\$2[aby]\$12\$/.test(u.password)).length,
  );
  phase = "offline reconstruction";
  const mf = runtime({ d1Databases: ["DB", "REPLAY"] });
  try {
    const db = await mf.getD1Database("DB");
    await schema(db);
    const statements = [];
    const capture = {
      prepare(sql) {
        return {
          bind(...args) {
            return {
              sql,
              args,
              stmt: db.prepare(sql).bind(...args),
              all() {
                return this.stmt.all();
              },
              first() {
                return this.stmt.first();
              },
            };
          },
        };
      },
      batch(ops) {
        statements.push(...ops);
        return db.batch(ops.map((s) => s.stmt));
      },
    };
    await importSnapshot(capture, source, archive.created.slice(0, 7));
    await compare(db, source);
    const tables = (
      await db
        .prepare(
          "SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name",
        )
        .all()
    ).results
      .map((x) => x.name)
      .filter((n) => /^[a-z_]+$/.test(n));
    const counts =
      "SELECT " +
      tables.map((t) => "(SELECT count(*) FROM " + t + ") AS " + t).join(",");
    const expected = await db.prepare(counts).first();
    const groups = [];
    for (const { sql, args } of statements) {
      const match =
        /^(INSERT INTO [a-z_]+ \([A-Za-z_,0-9]+\)) VALUES \([?,]+\)$/.exec(sql);
      ensure(match, "Unexpected write");
      let g = groups.at(-1);
      if (!g || g.prefix !== match[1] || g.rows.length === 40) {
        g = { prefix: match[1], rows: [] };
        groups.push(g);
      }
      g.rows.push(args);
    }
    const ops = groups.map((g) => ({
      sql:
        g.prefix +
        " SELECT " +
        g.rows[0]
          .map((_, i) => "json_extract(value,'$[" + i + "]')")
          .join(",") +
        " FROM json_each(?)",
      params: [JSON.stringify(g.rows)],
    }));
    const batches = [];
    for (let i = 0; i < ops.length; i += 30) batches.push(ops.slice(i, i + 30));
    phase = "parameterized local replay";
    const tmp = await mf.getD1Database("REPLAY");
    await schema(tmp);
    for (const batch of batches)
      await tmp.batch(
        batch.map(({ sql, params }) => tmp.prepare(sql).bind(...params)),
      );
    await compare(tmp, source);
    ensure(
      isDeepStrictEqual(await tmp.prepare(counts).first(), expected),
      "Replay row counts",
    );
    console.log(
      tables.length,
      "tables",
      statements.length,
      "normalized rows",
      batches.length,
      "batches",
    );
    if (mode === "rehearse") return;
    phase = "remote preflight";
    const dest = await remote();
    const [migrations, pre] = await dest.batch([
      { sql: "SELECT count(*) n FROM d1_migrations" },
      { sql: counts },
    ]);
    ensure(migrations.results[0].n === 2, "Wrong migration revision");
    if (mode !== "verify") {
      ensure(
        Object.values(pre.results[0]).every((n) => n === 0),
        "Not empty. Never blindly retry",
      );
      console.log("Production empty, both migrations present");
      if (mode === "check-empty") return;
      await stable(archive);
      for (const [i, batch] of batches.entries()) {
        phase = "writing batch " + (i + 1);
        await dest.batch(batch);
        console.log("Committed batch", i + 1);
      }
    }
    phase = "production readback";
    ensure(
      isDeepStrictEqual(await dest.prepare(counts).first(), expected),
      "All table counts",
    );
    await compare(dest, source);
    await stable(archive);
    console.log(
      "Production verified, normalized counts and source stable. D1 rows written",
      writes,
    );
  } finally {
    await mf.dispose();
  }
}
main().catch((e) => {
  console.error(
    "STOP",
    phase,
    e.name,
    [
      "Not empty. Never blindly retry",
      "MongoDB changed. Stop and take a fresh backup.",
    ].includes(e.message)
      ? e.message
      : "Validation or operation failed",
  );
  process.exitCode = 1;
});
