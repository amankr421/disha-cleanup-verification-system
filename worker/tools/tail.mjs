import { spawn } from "node:child_process";
import { appendFileSync } from "node:fs";
const t = spawn(
  process.execPath,
  [
    "node_modules/wrangler/wrangler-dist/cli.js",
    "tail",
    "disha-stg-4155f13",
    "--format",
    "json",
    "-c",
    "staging.json",
  ],
  { stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
);
let pending = "";
t.stdout.on("data", (chunk) => {
  pending += chunk.toString();
  const parts = pending.split(/\r?\n}\r?\n/);
  pending = parts.pop();
  for (const s of parts) {
    try {
      const x = JSON.parse(s.slice(s.indexOf("{")) + "}");
      const url = x.event?.request?.url;
      const path = url
        ? new URL(url).pathname.replace(/[a-f0-9]{24,}/gi, "ID")
        : null;
      const sample = {
        path,
        scope: x.entrypoint || "worker",
        status: x.event?.response?.status,
        outcome: x.outcome,
        cpu: x.cpuTime,
        wall: x.wallTime,
      };
      appendFileSync(".private/cpu.jsonl", JSON.stringify(sample) + "\n");
    } catch {}
  }
});
t.stderr.on("data", () => {});
const timer = setTimeout(() => t.kill(), 750000);
t.on("exit", () => clearTimeout(timer));
