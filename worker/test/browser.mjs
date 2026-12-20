import { chromium } from "playwright-core";
import { readFileSync, existsSync, appendFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { runtime, schema } from "./setup.mjs";
import bcrypt from "bcryptjs";
const cloud = process.argv.includes("--staging");
const split = process.argv.includes("--local-pages");
assert(!(split && cloud));
let localPages, server;
if (split) {
  const { createServer } = await import("node:http");
  const live = "https://disha.aman06052004.workers.dev";
  const assets = new Map();
  for (const path of ["/index.html", ...JSON.parse(readFileSync("dist/pages/asset-manifest.json")).entrypoints.map(x => "/" + x)]) {
    const data = readFileSync("dist/pages" + path, "utf8");
    if (path.endsWith(".js")) assert(data.includes(live + "/api"));
    assets.set(path, data);
  }
  server = createServer((req, res) => {
    const path = assets.has(req.url) ? req.url : "/index.html";
    res.setHeader("Content-Type", path.endsWith(".js") ? "text/javascript" :
      path.endsWith(".css") ? "text/css" : "text/html");
    res.end(assets.get(path).replaceAll(live, apiOrigin));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  localPages = "http://127.0.0.1:" + server.address().port;
}
let apiOrigin;
const mobile = process.argv.includes("--mobile");
const rnd = () => randomBytes(5).toString("hex");
let mf,
  browser,
  origin,
  refresh = 0,
  errors = 0,
  uploads = 0;
const profile = mobile ? "mobile" : "desktop",
  run = rnd();
const admin = cloud
  ? JSON.parse(readFileSync(".private/access.json"))
  : { email: "test@example.invalid", password: rnd() };
const provider = new Map();
if (cloud) origin = "https://disha-stg-4155f13.aman06052004.workers.dev";
else {
  mf = runtime({
    script: undefined,
    scriptPath: "dist/worker.js",
    bindings: {
      ...(split ? { PAGES_ORIGIN: localPages } : {}),
      JWT_SECRET: rnd().repeat(5),
      CLOUDINARY_API_KEY: "test",
      CLOUDINARY_API_SECRET: rnd(),
      CLOUDINARY_CLOUD_NAME: "demo",
      CLOUDINARY_UPLOAD_PRESET: "local",
    },
    durableObjects: {
      AUTH: { className: "Auth", useSQLite: true },
      UPDATES: { className: "Updates", useSQLite: true },
    },
    serviceBindings: {
      ASSETS: async (req) => {
        let path = new URL(req.url).pathname;
        if (!/^\/static\/[\w./-]+$/.test(path)) path = "/index.html";
        return new Response(readFileSync("../frontend/build" + path), {
          headers: {
            "content-type": path.endsWith(".js")
              ? "text/javascript"
              : path.endsWith(".css")
                ? "text/css"
                : "text/html",
          },
        });
      },
    },
    outboundService: async (req) => {
      const id = decodeURIComponent(
        new URL(req.url).pathname.split("/").slice(6).join("/"),
      );
      return provider.has(id)
        ? Response.json(provider.get(id))
        : new Response(null, { status: 404 });
    },
  });
  apiOrigin = (await mf.ready).origin;
  origin = split ? localPages : apiOrigin;
  const db = await mf.getD1Database("DB");
  await schema(db);
  await db
    .prepare(
      "INSERT INTO users(_id,name,email,password,role,createdAt,updatedAt) VALUES(?,?,?,?, 'platform_admin',datetime('now'),datetime('now'))",
    )
    .bind(
      "a".repeat(24),
      "Review",
      admin.email,
      bcrypt.hashSync(admin.password, 12),
    )
    .run();
  await db
    .prepare("INSERT INTO user_stats(user) VALUES(?)")
    .bind("a".repeat(24))
    .run();
}
console.log(profile, cloud ? "staging" : "local", run);
const go = (p, path) =>
  p.goto(origin + path, { waitUntil: "domcontentloaded" });
const btn = (p, name) => p.getByRole("button", { name, exact: true });
const submit = (p) => p.locator("[type=submit]").first().click();
const checkWidth = async (p, name) => {
  const delta = await p.evaluate(
    () => document.documentElement.scrollWidth - innerWidth,
  );
  console.log("width overflow", name, delta);
};
async function page() {
  const c = await browser.newContext({
    viewport: mobile
      ? { width: 390, height: 844 }
      : { width: 1440, height: 950 },
    isMobile: mobile,
    hasTouch: mobile,
    geolocation: { latitude: 25.6, longitude: 85.1 },
    permissions: ["geolocation"],
  });
  if (cloud)
    await c.addCookies([
      {
        url: origin,
        name: "__Host-disha_stage",
        value: admin.key,
        secure: true,
        httpOnly: true,
        sameSite: "Strict",
      },
    ]);
  const p = await c.newPage();
  p.setDefaultTimeout(18000);
  p.on("dialog", (d) => d.accept("Synthetic review"));
  p.on("websocket", (s) =>
    s.on("framereceived", (e) => {
      if (e.payload === "refresh") refresh++;
    }),
  );
  p.on("pageerror", (e) => {
    errors++;
    console.log("JS error", e.message.slice(0, 90));
  });
  p.on("response", async (r) => {
    const path = new URL(r.url()).pathname;
    if (
      (path.startsWith("/api/") || path.includes("image/upload")) &&
      r.status() >= 400
    )
      console.log(
        "response",
        path.startsWith("/api/") ? path : "provider",
        r.status(),
        await r
          .json()
          .then((j) => j.message || j.error?.message?.slice(0, 70))
          .catch(() => "non-json"),
      );
  });
  await p.route("**/*", async (route) => {
    const req = route.request(),
      u = new URL(req.url());
    if (split && u.origin === apiOrigin) return route.continue();
    if (u.origin === origin || u.protocol === "blob:") return route.continue();
    if (u.host === "nominatim.openstreetmap.org")
      return route.fulfill({
        json: { address: { city: "Test City" }, display_name: "Staging Park" },
      });
    if (u.host === "api.cloudinary.com") {
      assert(!req.headers().authorization);
      if (req.method === "OPTIONS")
        return route.fulfill({
          headers: {
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Headers": "*",
            "Access-Control-Allow-Methods": "POST",
          },
        });
      uploads++;
      if (cloud) {
        const count = existsSync(".private/uploads.log")
          ? readFileSync(".private/uploads.log", "utf8").trim().split("\n")
              .length
          : 0;
        if (count >= 12) return route.abort();
        appendFileSync(".private/uploads.log", run + "\n");
        return route.continue();
      }
      const form = await new Response(req.postDataBuffer(), {
        headers: { "Content-Type": req.headers()["content-type"] },
      }).formData();
      const id = form.get("public_id");
      const meta = {
        public_id: id,
        secure_url:
          "https://res.cloudinary.com/demo/image/upload/v1/" + id + ".png",
        resource_type: "image",
        type: "upload",
        format: "png",
        bytes: 1800,
        width: 320,
        height: 240,
      };
      provider.set(id, meta);
      return route.fulfill({
        headers: { "Access-Control-Allow-Origin": origin },
        json: meta,
      });
    }
    if (cloud && u.host === "res.cloudinary.com") return route.continue();
    return route.abort();
  });
  return p;
}
async function login(p, creds, role = false) {
  await go(p, role ? "/admin-login" : "/login");
  await p.locator("input[type=email]").fill(creds.email);
  await p.locator("input[type=password]").fill(creds.password);
  await submit(p);
  await p.waitForURL(origin + (role ? "/admin" : "/dashboard"));
}
async function signup(p, kind) {
  const name = kind + run,
    email = name + "@example.invalid",
    password = rnd() + "!9x";
  await go(p, "/register");
  for (const [i, v] of [name, name, email, password, password].entries())
    await p.locator("form input").nth(i).fill(v);
  await submit(p);
  await p.waitForURL(origin + "/dashboard");
  return { email, password, name };
}
async function image(p, after) {
  const data = await p.evaluate(
    ({ after, seed }) => {
      const c = document.createElement("canvas");
      c.width = 400;
      c.height = 300;
      const g = c.getContext("2d");
      g.fillStyle = "skyblue";
      g.fillRect(0, 0, 400, 150);
      g.fillStyle = "green";
      g.fillRect(0, 150, 400, 150);
      g.fillStyle = "#999";
      g.fillRect(50, 170, 300, 120);
      g.fillStyle = "#654321";
      g.fillRect(seed, 55, 20, 130);
      g.fillStyle = "#197533";
      g.beginPath();
      g.arc(seed, 55, 50, 0, 7);
      g.fill();
      if (!after)
        for (let i = 0; i < 35; i++) {
          g.fillStyle = ["#fff", "#ed4", "#c24"][i % 3];
          g.fillRect(50 + ((i * 31) % 270), 177 + ((i * 13) % 95), 15, 9);
        }
      return c.toDataURL();
    },
    { after, seed: 50 + parseInt(run.slice(-2), 16) },
  );
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles({
      name: "fixture.png",
      mimeType: "image/png",
      buffer: Buffer.from(data.split(",")[1], "base64"),
    });
}

let current;
try {
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const a = (current = await page());
  await go(a, "/");
  await a.getByText("Issues reported", { exact: true }).first().waitFor();
  await checkWidth(a, "home");
  const author = await signup(a, "report");
  console.log("registered");
  await a.evaluate(() => localStorage.clear());
  await login(a, author);
  await go(a, "/communities/new");
  const group = "Group " + run;
  await a.getByPlaceholder("Clean Delhi Warriors").fill(group);
  await a.locator("textarea").fill("Synthetic group for isolated testing");
  await submit(a);
  await a.waitForURL(/communities\/[a-f0-9]{24}$/);
  console.log("login and community created");
  const b = (current = await page()),
    member = await signup(b, "helper");
  await go(b, "/admin");
  await b.waitForURL(origin + "/dashboard");
  await b.goto(a.url(), { waitUntil: "domcontentloaded" });
  await btn(b, "Join Community").click();
  await btn(b, "Leave").waitFor();
  console.log("role redirect and membership");
  const c = (current = await page());
  await login(c, admin, true);
  await c.getByText("Manual Review Queue").waitFor();
  await checkWidth(c, "admin");
  console.log("admin dashboard");
  current = a;
  await go(a, "/report");
  await a.getByPlaceholder(/Garbage dumped/).fill("Report " + run);
  await a
    .locator("textarea")
    .fill("Synthetic evidence of litter on a park pathway.");
  await a.getByText(group, { exact: true }).click();
  await btn(a, "Use My Location").click();
  await a
    .getByText(/Location added/)
    .first()
    .waitFor();
  await image(a, false);
  await checkWidth(a, "report");
  await submit(a);
  await a.waitForURL(/issues\/[a-f0-9]{24}$/, { timeout: 30000 });
  console.log("issue created", uploads);
  current = b;
  await b.goto(a.url(), { waitUntil: "domcontentloaded" });
  await btn(b, "Claim This Cleanup").click();
  await btn(b, "Release Claim").waitFor();
  console.log("claimed");
  const sent = b.waitForResponse((r) => r.url().endsWith("/after-image"), {
    timeout: 45000,
  });
  await image(b, true);
  assert.ok((await sent).ok());
  console.log("submitted", uploads);
  await checkWidth(b, "issue");
  current = c;
  await go(c, "/admin");
  await c.getByText("Issue Review", { exact: true }).first().click();
  const row = c
    .getByText("Report " + run, { exact: true })
    .first()
    .locator("../../..");
  await row.getByText("Verify", { exact: true }).waitFor();
  console.log(
    "advisory",
    await row.getByText(/Advisory only/).allTextContents(),
  );
  const reviewed = c.waitForResponse(
    (r) => r.url().endsWith("/review") && r.request().method() === "PATCH",
  );
  await row.getByText(mobile ? "Reject" : "Verify", { exact: true }).click();
  const res = await reviewed;
  assert.ok(res.ok());
  assert.equal(
    (await res.json()).data.status,
    mobile ? "rejected" : "verified",
  );
  console.log("manual", mobile ? "rejected" : "verified");
  current = b;
  await go(b, "/leaderboard");
  await b.getByText(member.name, { exact: true }).first().waitFor();
  await checkWidth(b, "leaderboard");
  const state = await b.evaluate(async (base) => {
    const headers = {
      Authorization: "Bearer " + localStorage.getItem("disha_token"),
    };
    const [u, n, d] = await Promise.all(
      ["auth/me", "notifications", "admin/overview"].map((path) =>
        fetch(base + "/api/" + path, { headers }),
      ),
    );
    return [
      (await u.json()).user.stats.totalPoints,
      (await n.json()).data.length,
      d.status,
    ];
  }, split ? apiOrigin : "");
  console.log(
    "points,notifications,RBAC",
    state,
    "WS",
    refresh,
    "errors",
    errors,
  );
  assert.equal(state[0], mobile ? 5 : 55);
  assert.ok(state[1] > 0 && refresh > 0);
  assert.equal(state[2], 403);
  assert.equal(errors, 0);
  console.log("PASS", profile);
} catch (e) {
  console.log(
    "FAIL",
    e.message.slice(0, 240),
    e.stack?.slice(-115),
    current?.url().split("#")[0],
    await current
      ?.locator("body")
      .innerText({ timeout: 1000 })
      .then((t) => t.slice(0, 390))
      .catch(() => ""),
  );
  process.exitCode = 1;
} finally {
  await browser?.close();
  server?.close();
  await mf?.dispose();
}
