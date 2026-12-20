import { spawn } from "node:child_process";
import { appendFileSync } from "node:fs";
const t = spawn(
  process.execPath,
  [
    "node_modules/wrangler/wrangler-dist/cli.js",
    "tail",
    "disha",
    "--format",
    "json",
    "-c",
    "production.json",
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
        ? new URL(url).pathname
            .split("/")
            .map((k) =>
              /^(api|admin|overview|users|communities|ws|health|issues|register|login|auth|me|notifications|rankings|google|forgot-password|monthly|rewards|verify|uploads|sign|my|current|winners|tagged|)$/.test(
                k,
              )
                ? k
                : "other",
            )
            .join("/")
        : null;
      const sample = {
        path,
        scope: x.entrypoint || "worker",
        status: x.event?.response?.status,
        outcome: x.outcome,
        cpu: x.cpuTime,
        wall: x.wallTime,
      };
      appendFileSync(
        ".private/production-cpu.jsonl",
        JSON.stringify(sample) + "\n",
      );
    } catch {}
  }
});
t.stderr.on("data", () => {});
const timer = setTimeout(() => t.kill(), 150000);
t.on("exit", () => clearTimeout(timer));
