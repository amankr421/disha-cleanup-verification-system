import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { runtime, schema } from "./setup.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";

// Replace only the TCP transport in memory. Validate sequence and avoid any external email.
function connect(address, options) {
  let controller;
  const say = (n) =>
    controller.enqueue(new TextEncoder().encode(n + " OK\r\n"));
  const readable = new ReadableStream({
    start(c) {
      controller = c;
      say(220);
    },
  });
  let secure = options.secureTransport === "on";
  const expected = [
    ["EHLO", 250],
    ...(secure
      ? []
      : [
          ["STARTTLS", 220],
          ["EHLO", 250],
        ]),
    ["AUTH PLAIN", 235],
    ["MAIL FROM:", 250],
    ["RCPT TO:", 250],
    ["DATA", 354],
    ["From:", 250],
  ];
  const writable = new WritableStream({
    async write(chunk) {
      const line = new TextDecoder().decode(chunk);
      const [prefix, code] = expected.shift();
      if (!line.startsWith(prefix) || (!secure && prefix.startsWith("AUTH")))
        throw Error("unsafe SMTP");
      if (prefix === "From:")
        await fetch("https://mail.invalid/", { method: "POST", body: line });
      say(code);
    },
  });
  return {
    readable,
    writable,
    startTls() {
      secure = true;
      return this;
    },
    async close() {
      controller.close();
    },
  };
}
const script = readFileSync("dist/worker.js", "utf8").replace(
  'import { connect } from "cloudflare:sockets";',
  () => connect.toString(),
);
assert(!script.includes("cloudflare:sockets"));
const client = "test-client.apps.googleusercontent.com";
const { publicKey, privateKey } = await generateKeyPair("RS256");
const jwk = {
  ...(await exportJWK(publicKey)),
  kid: "test",
  alg: "RS256",
  use: "sig",
};
const credential = await new SignJWT({
  email: "oauth@example.invalid",
  email_verified: true,
  name: "Fixture",
})
  .setProtectedHeader({ alg: "RS256", kid: "test" })
  .setSubject("fixture")
  .setAudience(client)
  .setIssuer("https://accounts.google.com")
  .setExpirationTime("5m")
  .sign(privateKey);
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const mobile of [false, true]) {
    let token;
    const mf = runtime({
      script,
      bindings: {
        JWT_SECRET: randomBytes(40).toString("hex"),
        FRONTEND_URL: "https://test.invalid",
        SMTP_PORT: mobile ? "465" : "587",
        SMTP_HOST: "smtp.invalid",
        SMTP_USER: "sender@example.invalid",
        SMTP_PASS: "test",
        GOOGLE_CLIENT_ID: client,
      },
      durableObjects: {
        AUTH: { className: "Auth", useSQLite: true },
        UPDATES: { className: "Updates", useSQLite: true },
      },
      serviceBindings: {
        ASSETS: async (req) => {
          let path = new URL(req.url).pathname;
          if (!/^\/static\/[\w./-]+$/.test(path)) path = "/index.html";
          return new Response(readFileSync(".private/ui" + path), {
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
        if (req.url === "https://mail.invalid/") {
          token = (await req.text()).match(/reset-password#([a-f0-9]{48})/)[1];
          return new Response("ok");
        }
        assert.equal(req.url, "https://www.googleapis.com/oauth2/v3/certs");
        return Response.json({ keys: [jwk] });
      },
    });
    try {
      const db = await mf.getD1Database("DB");
      await schema(db);
      const origin = (await mf.ready).origin;
      const p = await browser.newPage({
        viewport: mobile
          ? { width: 390, height: 844 }
          : { width: 1440, height: 950 },
        isMobile: mobile,
      });
      p.setDefaultTimeout(15000);
      await p.route("**/*", (r) => {
        const url = r.request().url();
        if (url.startsWith(origin + "/")) return r.continue();
        if (url === "https://accounts.google.com/gsi/client")
          return r.fulfill({
            contentType: "text/javascript",
            body: `window.google={accounts:{id:{initialize(opts){this.opts=opts},renderButton(el){el.innerText='Fixture Google';el.onclick=()=>this.opts.callback({credential:'${credential}'})}}}}`,
          });
        return r.abort();
      });
      const go = (path) =>
        p.goto(origin + path, { waitUntil: "domcontentloaded" });
      const submit = () => p.locator("button[type=submit]").click();
      await go("/login");
      await p.getByText("Fixture Google").click();
      await p.waitForURL(origin + "/dashboard");
      console.log("PASS Google callback with local signed JWKS", mobile);
      await p.evaluate(() => localStorage.clear());
      await go("/register");
      const email = "fixture@example.invalid";
      for (const [i, v] of [
        "Fixture",
        "resettest",
        email,
        "Example0001",
        "Example0001",
      ].entries())
        await p.locator("form input").nth(i).fill(v);
      await submit();
      await p.waitForURL(origin + "/dashboard");
      const old = await p.evaluate(() => {
        const jwt = localStorage.getItem("disha_token");
        localStorage.clear();
        return jwt;
      });
      await go("/login");
      await p.getByText("Forgot password?").click();
      await p.locator("input[type=email]").fill(email);
      await submit();
      await p.getByText(/eligible account/).waitFor();
      for (let i = 0; i < 25 && !token; i++)
        await new Promise((r) => setTimeout(r, 100));
      assert.ok(token, "SMTP message missing");
      await go("/reset-password#" + token);
      await p.locator("input[type=password]").fill("Example0002");
      await submit();
      await p.waitForURL(origin + "/login");
      await p.locator("input[type=email]").fill(email);
      await p.locator("input[type=password]").fill("Example0002");
      await submit();
      await p.waitForURL(origin + "/dashboard");
      assert.equal(
        (
          await mf.dispatchFetch(origin + "/api/auth/me", {
            headers: { Authorization: "Bearer " + old },
          })
        ).status,
        401,
      );
      assert.equal(
        (
          await mf.dispatchFetch(origin + "/api/auth/reset-password", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ token, password: "replay123" }),
          })
        ).status,
        400,
      );
      console.log(
        "PASS recovery, simulated SMTP, prior JWT invalidation, replay",
        mobile ? "465" : "587",
      );
      await p.close();
    } finally {
      await mf.dispose();
    }
  }
} finally {
  await browser.close();
}
