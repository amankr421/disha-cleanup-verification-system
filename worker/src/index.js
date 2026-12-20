import { gate } from "./gate.js";
import { env, DurableObject } from "cloudflare:workers";
import { httpServerHandler } from "cloudflare:node";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { Repo, check } from "./repo.js";
import { object, actor, authRoutes } from "./auth.js";
import { peopleRoutes } from "./people.js";
import { issueRoutes } from "./issues.js";
import { reportRoutes } from "./reports.js";
import { rewardRoutes } from "./rewards.js";
import { runJobs } from "./jobs.js";
import { Auth as AuthBase } from "./auth.js";
// Express and D1 orchestration share the existing SQLite DO binding, separate from auth/rate keys.
export class Auth extends AuthBase {
  fetch(request) {
    return http.fetch(request, this.env, this.ctx);
  }
}

// Anonymous invalidations carry no private payload. Clients fetch their own protected inbox.
export class Updates extends DurableObject {
  fetch() {
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  invalidate() {
    for (const ws of this.ctx.getWebSockets())
      try {
        ws.send("refresh");
      } catch {
        ws.close(1011, "Retry");
      }
  }
  webSocketMessage(ws) {
    ws.close(1008, "Receive only");
  }
  webSocketClose(ws, code) {
    ws.close(code === 1000 ? 1000 : 1001);
  }
}
const hub = (e) => e.UPDATES.get(e.UPDATES.idFromName("disha"));
const app = express();
app.disable("x-powered-by");
app.set("query parser", "simple");
app.use(
  helmet(),
  cors((req, done) =>
    done(null, { origin: [env.FRONTEND_URL, env.PAGES_ORIGIN].filter(Boolean) }),
  ),
  express.json({ limit: "64kb" }),
);
app.get("/health", (req, res) =>
  res.json({ status: "OK", timestamp: new Date() }),
);
function add(verb, path, roles, fn) {
  app[verb]("/api" + path, async (req, res, next) => {
    try {
      const db = new Repo(env.DB);
      const authorization = req.get("authorization");
      const user =
        roles && (roles !== "optional" || authorization)
          ? await actor(db, env, authorization)
          : null;
      db.viewer = user;
      if (Array.isArray(roles))
        check(roles.includes(user.role), 403, "Role not authorized");
      check(
        Object.values(req.query).every(
          (x) => typeof x === "string" && x.length < 512,
        ),
      );
      const result = await fn({
        req,
        env,
        db,
        user,
        q: req.query,
        params: req.params,
        body: req.body || {},
      });
      const { code = 200, ...payload } = result;
      if (verb !== "get" && /^\/(issues|communities|admin|rankings)/.test(path))
        await hub(env)
          .invalidate()
          .catch(() => {});
      res
        .set("Cache-Control", "private, no-store")
        .status(code)
        .json({ success: true, ...payload });
    } catch (e) {
      next(e);
    }
  });
}
for (const register of [
  authRoutes,
  peopleRoutes,
  issueRoutes,
  reportRoutes,
  rewardRoutes,
])
  register(add);
app.use((req, res) =>
  res.status(404).json({ success: false, message: "Resource not found" }),
);
app.use((err, req, res, next) => {
  const conflict = /UNIQUE constraint|CHECK constraint failed: ok/.test(
    err.message,
  );
  const invalid =
    /constraint failed/.test(err.message) || err.type === "entity.parse.failed";
  const code =
    err.publicStatus ||
    (conflict ? 409 : invalid ? 400 : err.status === 413 ? 413 : 500);
  const message = err.publicStatus
    ? err.message
    : conflict
      ? "Record changed or already exists"
      : invalid
        ? "Invalid input"
        : code === 413
          ? "Payload too large"
          : "Server Error";
  res.status(code).json({ success: false, message });
});
app.listen(3107);
const http = httpServerHandler({ port: 3107 });
export default {
  async fetch(req, bindings, ctx) {
    const path = new URL(req.url).pathname;
    if (bindings.STAGING === "true") {
      const denied = await gate(req, bindings);
      if (denied) return denied;
    }
    if (bindings.ASSETS && !/^\/(api(?:\/|$)|ws$|health$)/i.test(path)) {
      const asset = await bindings.ASSETS.fetch(req);
      const headers = new Headers(asset.headers);
      headers.set("X-Content-Type-Options", "nosniff");
      headers.set("Referrer-Policy", "no-referrer");
      headers.set(
        "Content-Security-Policy",
        "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
      );
      if (bindings.STAGING === "true") {
        headers.set("Cache-Control", "private, no-store");
        headers.set("X-Robots-Tag", "noindex");
      }
      return new Response(asset.body, { status: asset.status, headers });
    }
    if (path !== "/health") {
      const origin = req.headers.get("Origin");
      if (
        origin &&
        origin !== bindings.FRONTEND_URL &&
        origin !== bindings.PAGES_ORIGIN &&
        origin !== new URL(req.url).origin
      )
        return Response.json(
          { success: false, message: "Origin denied" },
          { status: 403 },
        );
      // Preflights carry no token. Keep them out of the API and auth quotas.
      const corsHeaders = origin && origin === bindings.PAGES_ORIGIN
        ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" }
        : {};
      if (req.method === "OPTIONS" && origin && origin === bindings.PAGES_ORIGIN && path.startsWith("/api/"))
        return new Response(null, {
          status: 204,
          headers: {
            ...corsHeaders,
            "Access-Control-Allow-Headers": "Authorization, Content-Type",
            "Access-Control-Allow-Methods": "GET, HEAD, POST, PUT, PATCH, DELETE",
            "Access-Control-Max-Age": "600",
          },
        });
      const ip = req.headers.get("CF-Connecting-IP") || "local";
      const guard = object(bindings, "ip:" + ip);
      const sensitive =
        /^\/api\/(auth\/(login|register|change-password|forgot-password|reset-password|google)|uploads\/sign)/i.test(
          path,
        );
      if (
        !(await guard.allow("api", 200)) ||
        (sensitive && !(await guard.allow("auth", 30)))
      )
        return Response.json(
          { success: false, message: "Too many requests" },
          { status: 429, headers: corsHeaders },
        );
      if (path === "/ws") {
        if (
          !origin ||
          req.headers.get("Upgrade")?.toLowerCase() !== "websocket"
        )
          return new Response(null, { status: 400 });
        return hub(bindings).fetch(req);
      }
    }
    if (path === "/health")
      return Response.json({ status: "OK", timestamp: new Date() });
    // Spread API work across lanes without using a public object ID.
    const lane = crypto.getRandomValues(new Uint8Array(1))[0] % 16;
    return object(bindings, "api-lane:" + lane).fetch(req);
  },
  async scheduled(event, bindings) {
    await runJobs(event, bindings, () => hub(bindings).invalidate());
  },
};
