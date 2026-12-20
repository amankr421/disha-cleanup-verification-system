// Production only. Never read .private/secrets.json (staging).
import {
  existsSync,
  writeFileSync,
  readFileSync,
  readdirSync,
  unlinkSync,
} from "node:fs";
import { randomBytes } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { parse } from "dotenv";
import { ensure, config, dpapi } from "./snapshot.mjs";
const checkPages = process.argv[2] === "check-pages";
const action = checkPages ? "check" : process.argv[2];
const cli = "node_modules/wrangler/wrangler-dist/cli.js";
const provider = parse(readFileSync(".private/providers.env"));
const settings = JSON.parse(readFileSync("production.json"));
const e = config(),
  key = ".private/production-jwt.dpapi";
ensure(
  execFileSync("git", ["branch", "--show-current"], {
    encoding: "utf8",
  }).trim() === "cloudflare-migration",
  "Wrong branch",
);
ensure(
  settings.name === "disha" &&
    settings.vars.FRONTEND_URL === "https://disha.aman06052004.workers.dev" &&
    !settings.vars.STAGING &&
    settings.d1_databases[0].database_name === "disha-db" &&
    settings.assets.directory === "../frontend/build",
  "Unexpected target",
);
const pages = action === "build-pages";
if (action === "build" || pages) {
  const p = spawnSync("npm.cmd run build", {
    cwd: "../frontend",
    shell: true,
    stdio: "inherit",
    env: {
      ...process.env,
      BUILD_PATH: pages ? "../worker/dist/pages" : "build",
      GENERATE_SOURCEMAP: "false",
      REACT_APP_CLOUDFLARE: "true",
      REACT_APP_API_URL: pages ? settings.vars.FRONTEND_URL + "/api" : "/api",
      REACT_APP_GOOGLE_CLIENT_ID: provider.GOOGLE_CLIENT_ID || "",
      REACT_APP_GOOGLE_MAPS_KEY: "",
    },
  });
  process.exitCode = p.status ?? 1;
  if (pages && p.status === 0) {
    ensure(!existsSync("dist/pages/404.html"), "Pages requires SPA fallback");
    writeFileSync("dist/pages/_headers", `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Content-Security-Policy: frame-ancestors 'none'; object-src 'none'; base-uri 'self'
`);
  }
} else {
  ensure(
    ["check", "launch-approved", "update-approved"].includes(action),
    "Unknown command",
  );
  const secrets = {};
  for (const k of [
    "CLOUDINARY_CLOUD_NAME",
    "CLOUDINARY_API_KEY",
    "CLOUDINARY_API_SECRET",
  ]) {
    ensure(e[k], "Cloudinary setting missing");
    secrets[k] = e[k];
  }
  if (provider.GOOGLE_CLIENT_ID) {
    ensure(
      /^[\w-]+\.apps\.googleusercontent\.com$/.test(provider.GOOGLE_CLIENT_ID),
      "Google client format",
    );
    secrets.GOOGLE_CLIENT_ID = provider.GOOGLE_CLIENT_ID;
  }
  if (provider.SMTP_USER || provider.SMTP_PASS) {
    ensure(
      provider.SMTP_USER &&
        provider.SMTP_PASS &&
        provider.SMTP_HOST &&
        ["465", "587"].includes(provider.SMTP_PORT),
      "Incomplete mail settings",
    );
    for (const k of [
      "SMTP_HOST",
      "SMTP_PORT",
      "SMTP_USER",
      "SMTP_PASS",
      "FROM_EMAIL",
    ])
      secrets[k] = provider[k] || provider.SMTP_USER;
  }
  if (!existsSync(key)) {
    ensure(
      !checkPages && action !== "update-approved",
      "Recover the protected production signing key",
    );
    writeFileSync(key, dpapi(randomBytes(48)), { flag: "wx", mode: 0o600 });
  }
  secrets.JWT_SECRET = dpapi(readFileSync(key), true).toString("hex");
  const assets = checkPages ? "dist/pages/" : "../frontend/build/";
  let foundClient = false;
  for (const path of readdirSync(assets, {
    recursive: true,
    withFileTypes: true,
  })) {
    ensure(!path.isSymbolicLink(), "No symlinks");
    if (!path.isFile()) continue;
    ensure(
      (checkPages && path.name === "_headers") || /\.(css|txt|js|json|html|svg|ico|jpg|png|webp)$/.test(path.name),
      "Unexpected static file",
    );
    const bytes = readFileSync(path.parentPath + "/" + path.name);
    for (const secret of [
      secrets.JWT_SECRET,
      e.ADMIN_PASSWORD,
      e.JWT_SECRET,
      secrets.CLOUDINARY_API_SECRET,
      secrets.CLOUDINARY_API_KEY,
      secrets.SMTP_PASS,
    ])
      if (secret) ensure(!bytes.includes(secret), "Secret detected in build");
    ensure(
      !bytes.includes("test-client.apps.googleusercontent.com") &&
        !bytes.includes("disha-stg-"),
      "Fixture in build",
    );
    if (provider.GOOGLE_CLIENT_ID && bytes.includes(provider.GOOGLE_CLIENT_ID))
      foundClient = true;
  }
  ensure(!provider.GOOGLE_CLIENT_ID || foundClient, "Rebuild frontend");
  const auth = JSON.parse(
    execFileSync(process.execPath, [cli, "auth", "token", "--json"], {
      stdio: ["ignore", "pipe", "ignore"],
    }),
  );
  async function get(url, query) {
    const r = await fetch("https://api.cloudflare.com/client/v4/" + url, {
      method: query ? "POST" : "GET",
      body: query && JSON.stringify({ query }),
      headers: {
        Authorization: "Bearer " + (auth.token || auth.oauth_token),
        "Content-Type": "application/json",
      },
      redirect: "error",
    });
    const body = await r.json();
    ensure(r.ok && !body.errors?.length, "Account check failed");
    return body.result ?? body.data;
  }
  const accounts = await get("accounts");
  ensure(accounts.length === 1, "Ambiguous account");
  const id = accounts[0].id,
    base = "accounts/" + id + "/";
  ensure(
    (await get(base + "workers/subdomain")).subdomain === "aman06052004" &&
      !(await get(base + "subscriptions")).length,
    "Account or plan changed",
  );
  ensure(
    (await get(base + "d1/database/" + settings.d1_databases[0].database_id))
      .name === "disha-db",
    "Wrong DB",
  );
  const deployed = (await get(base + "workers/scripts")).some(
    (x) => x.id === "disha",
  );
  ensure(
    action === "check" || deployed === (action === "update-approved"),
    "Name conflict or unknown update target",
  );
  if (checkPages) {
    const project = await get(base + "pages/projects/disha-cleanup");
    ensure(deployed && "https://" + project.subdomain === settings.vars.PAGES_ORIGIN &&
      project.production_branch === "cloudflare-migration", "Unexpected Pages target");
    const manifest = JSON.parse(readFileSync(assets + "asset-manifest.json"));
    ensure(readFileSync(assets + manifest.files["main.js"]).includes(settings.vars.FRONTEND_URL + "/api"),
      "Wrong API origin");
  }
  const start = new Date().toISOString().slice(0, 10) + "T00:00:00Z";
  const usage = await get(
    "graphql",
    `{viewer{accounts(filter:{accountTag:"${id}"}){aiInferenceAdaptiveGroups(limit:1,filter:{datetime_geq:"${start}"}){sum{totalNeurons}}}}}`,
  );
  const stats = usage.viewer.accounts[0].aiInferenceAdaptiveGroups;
  const used = stats.length ? stats[0].sum.totalNeurons : 0;
  ensure(Number.isFinite(used) && used < 8000, "Verify AI headroom");
  console.log(
    "Free preflight, AI neurons",
    used,
    "existing production",
    deployed,
    "Google configured",
    !!secrets.GOOGLE_CLIENT_ID,
    "SMTP configured",
    !!secrets.SMTP_PASS,
  );
  if (action !== "check") {
    const temp = ".private/deploy-" + randomBytes(12).toString("hex") + ".json";
    writeFileSync(temp, JSON.stringify(secrets), { flag: "wx", mode: 0o600 });
    try {
      const p = spawnSync(
        process.execPath,
        [cli, "deploy", "--config", "production.json", "--secrets-file", temp],
        { encoding: "utf8", windowsHide: true },
      );
      if (p.status !== 0) {
        console.error(
          "Deployment failed",
          p.status,
          (p.stderr || "").match(/code: \d+/g),
        );
        process.exitCode = 1;
      } else
        console.log(
          "Published",
          settings.vars.FRONTEND_URL,
          p.stdout.match(/Current Version ID: [a-f0-9-]+/)?.[0],
        );
    } finally {
      unlinkSync(temp);
    }
  }
}
