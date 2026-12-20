// Production smoke checks. No new accounts, evidence, rewards or moderation.
// --admin logs into the configured platform admin account and updates lastLogin.
import { chromium } from "playwright-core";
import { config, ensure } from "../tools/snapshot.mjs";
const root = "https://disha.aman06052004.workers.dev";
const site = process.argv.includes("--pages") ? "https://disha-cleanup.pages.dev" : root;
let step = "public API";
async function api(path, code, init = {}) {
  const r = await fetch(root + path, {
    ...init,
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  console.log(path, r.status);
  ensure(r.status === code, "Unexpected HTTP response");
  return r.json();
}
async function run() {
  ensure((await api("/health", 200)).status === "OK", "health");
  const totals = [];
  for (const k of ["issues", "communities", "rankings/users"]) {
    const r = await api("/api/" + k + "?limit=1", 200);
    ensure(typeof r.total === "number" && r.data?.length === 1, "list");
    totals.push(r.total);
  }
  console.log("Public counts", totals);
  const issues = await api("/api/issues?limit=100", 200);
  ensure(
    !issues.data.some(
      (i) =>
        i.isDeleted ||
        i.location?.coordinates ||
        i.reporter?.email ||
        i.beforeImage?.publicId.includes("stg4155f13_"),
    ),
    "privacy",
  );
  const sample = issues.data.find((i) => i.afterImages.length > 0);
  ensure(sample, "No public pair");
  for (const p of [sample.beforeImage, sample.afterImages.at(-1)]) {
    ensure(
      new URL(p.url).origin === "https://res.cloudinary.com",
      "Media host",
    );
    const res = await fetch(p.url, {
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    ensure(
      res.ok && res.headers.get("content-type")?.startsWith("image/"),
      "image",
    );
    console.log(
      "Cloudinary public media",
      res.status,
      (await res.arrayBuffer()).byteLength,
    );
  }
  await api("/api/admin/overview", 401);
  await api("/api/auth/me", 401, {
    headers: { authorization: "Bearer invalid" },
  });
  await api("/api/issues", 403, {
    headers: { origin: "https://example.invalid" },
  });
  const post = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  };
  for (const p of ["/api/uploads/sign", "/api/issues", "/api/communities"])
    await api(p, 401, post);
  await api("/api/auth/register", 400, post);
  await api("/api/auth/login", 400, post);
  if (process.argv.includes("--limited")) {
    await api("/api/auth/google", 503, post);
    await api("/api/auth/forgot-password", 503, post);
  }
  step = "Chrome";
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    for (const mobile of [false, true]) {
      const p = await browser.newPage({
        viewport: mobile
          ? { width: 390, height: 844 }
          : { width: 1440, height: 950 },
        isMobile: mobile,
        hasTouch: mobile,
      });
      p.setDefaultTimeout(25000);
      let errors = 0,
        ws = 0;
      p.on("pageerror", () => errors++);
      p.on("websocket", (s) => {
        if (s.url() === "wss://disha.aman06052004.workers.dev/ws") ws++;
      });
      await p.route("**/*", (route) => {
        const u = new URL(route.request().url());
        if (
          u.origin === root || u.origin === site ||
          (u.origin === "https://res.cloudinary.com" &&
            route.request().resourceType() === "image")
        )
          return route.continue();
        return route.abort();
      });
      async function go(path, label) {
        step = (mobile ? "mobile " : "desktop ") + label;
        const r = await p.goto(site + path, { waitUntil: "domcontentloaded" });
        ensure(r.status() === 200, "navigation");
      }
      async function width() {
        console.log(
          step,
          "overflow px",
          await p.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth,
          ),
        );
      }
      await go("/", "home");
      for (const [i, k] of [
        "Issues reported",
        "Communities active",
        "Leaderboard users",
      ].entries())
        await p
          .getByText(k, { exact: true })
          .locator("..")
          .getByText(String(totals[i]), { exact: true })
          .waitFor();
      await width();
      if (site !== root && !mobile) {
        const code = await p.evaluate((origin) => new Promise((resolve) => {
          const socket = new WebSocket(origin.replace(/^https:/, "wss:") + "/ws");
          socket.onopen = () => socket.send("invalid client payload");
          socket.onclose = (event) => resolve(event.code);
          setTimeout(() => resolve(0), 12000);
        }), root);
        console.log("WebSocket client write rejected", code);
        ensure(code === 1008, "WebSocket policy");
      }
      await go("/register", "registration");
      await p.getByText("Create Account", { exact: true }).waitFor();
      await width();
      await go("/login", "login");
      await p.locator("input[type=email]").waitFor();
      await go("/issues/" + sample._id, "issue detail");
      await p.getByText(sample.title, { exact: true }).first().waitFor();
      await width();
      await go("/communities", "community listing");
      await p.getByPlaceholder(/Search communities/).waitFor();
      await width();
      await go("/leaderboard", "rankings");
      await p
        .getByText(/Lifetime Ranking/)
        .first()
        .waitFor();
      await width();
      await go("/admin", "unauthorized");
      await p.waitForURL(site + "/login");
      if (process.argv.includes("--admin")) {
        step = "admin sign in";
        await go("/admin-login", "admin login");
        const e = config();
        ensure(p.url() === site + "/admin-login", "Unexpected origin");
        await p.locator("input[type=email]").fill(e.ADMIN_EMAIL);
        await p.locator("input[type=password]").fill(e.ADMIN_PASSWORD);
        const socket = p.waitForEvent("websocket");
        await p.locator("button[type=submit]").click();
        await p.waitForURL(site + "/admin");
        await socket;
        await p.getByText("Manual Review Queue").waitFor();
        await width();
        const state = await p.evaluate(async (apiOrigin) => {
          const headers = {
            Authorization: "Bearer " + localStorage.getItem("disha_token"),
          };
          const values = [];
          for (const name of [
            "auth/me",
            "admin/overview",
            "notifications",
            "rewards/my",
            "admin/issues/deleted",
          ]) {
            const r = await fetch(apiOrigin + "/api/" + name, { headers });
            const j = await r.json();
            if (
              !r.ok ||
              !j.success ||
              JSON.stringify(j).match(
                /"password":|"resetPasswordToken":|"verificationToken":/,
              )
            )
              throw Error("Unexpected response");
            values.push(
              name === "auth/me"
                ? j.user.role
                : name === "admin/overview"
                  ? j.data.stats.totalIssues
                  : (j.total ?? j.data.length),
            );
          }
          return values;
        }, root);
        ensure(state[0] === "platform_admin" && ws > 0, "admin");
        console.log("Admin role, issues, inbox, rewards, deleted", state);
        await go("/report", "report form");
        await p
          .getByText("Report Environmental Issue", { exact: true })
          .waitFor();
        await width();
      }
      ensure(errors === 0, "Page exception");
      console.log(
        "PASS",
        mobile ? "mobile" : "desktop",
        "page errors",
        errors,
        "socket attempts",
        ws,
      );
      await p.close();
    }
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error("STOP", step, e.name);
  process.exitCode = 1;
});
