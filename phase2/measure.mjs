import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { client, password, hash, multipart } from "./client.mjs";
import { setTimeout as sleep } from "node:timers/promises";
const url = readFileSync(".private/url", "utf8").trim();
if (!/^https:\/\/disha-p2-984c4e7\.[a-z0-9-]+\.workers\.dev$/.test(url))
  throw Error("invalid origin");
const call = client(
  (path, opts) =>
    fetch(url + path, {
      ...opts,
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    }),
  readFileSync(".private/gate", "utf8"),
);
const t = spawn(
  process.execPath,
  [
    "node_modules/wrangler/wrangler-dist/cli.js",
    "tail",
    "disha-p2-984c4e7",
    "--format",
    "json",
    "--config",
    "live.jsonc",
  ],
  { stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
);
let big = false;
let pending = "";
t.stdout.on("data", (chunk) => {
  pending += chunk.toString();
  const parts = pending.split(/\r?\n}\r?\n/);
  pending = parts.pop();
  for (let s of parts) {
    try {
      let x = JSON.parse(s.slice(s.indexOf("{")) + "}");
      console.log(
        "tail",
        new URL(x.event.request.url).pathname,
        x.outcome,
        x.cpuTime,
        x.wallTime,
        x.entrypoint,
        Object.keys(x).filter((k) => k.toLowerCase().includes("cpu")),
      );
    } catch {
      console.log("unparsed");
    }
  }
});
t.stderr.on("data", (x) => console.log("tail notice", x.length));
try {
  await sleep(8500);
  if (t.exitCode !== null) throw Error("tail unavailable");
  const paths =
    process.argv[2] === "compare"
      ? [
          "/health",
          "/api/probe/id",
          "/direct",
          "/do",
          "/direct",
          "/do",
          "/do",
          "/do",
          "/do",
        ]
      : [
          "/health",
          ...Array(6).fill("/api/probe/id"),
          "/do",
          "/do",
          "/multipart",
          "/multipart",
        ];
  for (const path of paths) {
    let body;
    if (path === "/do" || path === "/direct")
      body =
        process.argv[2] === "compare"
          ? { password, hash }
          : { password, operation: "hash" };
    if (path.startsWith("/api")) body = { flag: true };
    if (path === "/multipart")
      body = multipart(new Uint8Array(big ? 10485760 : 1024));
    const r = await call(path, body);
    if (path === "/multipart") big = true;
    if (path === "/do" && process.argv[2] !== "compare")
      console.log(
        "generated cost-12",
        r.data.hash?.slice(4, 6) === "12" &&
          (await import("bcryptjs")).default.compareSync(password, r.data.hash),
      );
    console.log("result", path, r.status, r.ms, r.data.match);
  }
  await sleep(3500);
  console.log("remaining", pending.length);
} finally {
  t.kill();
}
