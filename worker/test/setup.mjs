import { readFileSync } from "node:fs";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
export const runtime = (options = {}) =>
  new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script:
        "export default {fetch(){return new Response(null,{status:404})}}",
      d1Databases: ["DB"],
      compatibilityDate: "2026-06-01",
      compatibilityFlags: ["nodejs_compat"],
      ...options,
    }),
  );
export async function schema(db, file) {
  if (!file) {
    await schema(db, "migrations/0001_init.sql");
    return schema(db, "migrations/0002_advisory.sql");
  }
  for (const stmt of readFileSync(file, "utf8")
    .replace(/^--.*$/gm, "")
    .split(";")
    .filter((x) => x.trim()))
    await db.prepare(stmt).run();
}
