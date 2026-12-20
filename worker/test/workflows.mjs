import { runtime, schema } from "./setup.mjs";
import { createHash, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import bcrypt from "bcryptjs";
const { publicKey, privateKey } = await generateKeyPair("RS256");
const jwk = {
  ...(await exportJWK(publicKey)),
  kid: "test",
  alg: "RS256",
  use: "sig",
};
const cfg = {
  JWT_SECRET: randomBytes(48).toString("hex"),
  PAGES_ORIGIN: "https://disha-cleanup.pages.dev",
  FRONTEND_URL: "http://localhost:3000",
  CLOUDINARY_CLOUD_NAME: "test",
  CLOUDINARY_API_KEY: "dummy",
  CLOUDINARY_API_SECRET: randomBytes(32).toString("hex"),
  CLOUDINARY_UPLOAD_PRESET: "testpreset",
  ENABLE_PURGE: "true",
  GOOGLE_CLIENT_ID: "unit-test",
  ML_CALLBACK_SECRET: randomBytes(32).toString("hex"),
};
const assets = new Map(),
  destroyed = [];
let failDelete = false;
async function mock(req) {
  const u = new URL(req.url);
  if (u.href === "https://www.googleapis.com/oauth2/v3/certs")
    return Response.json({ keys: [jwk] });
  assert.equal(u.origin, "https://api.cloudinary.com");
  if (req.method === "GET") {
    assert.equal(
      req.headers.get("authorization"),
      "Basic " +
        Buffer.from("dummy:" + cfg.CLOUDINARY_API_SECRET).toString("base64"),
    );
    const id = decodeURIComponent(u.pathname.split("/").slice(6).join("/"));
    return assets.has(id)
      ? Response.json(assets.get(id))
      : new Response(null, { status: 404 });
  }
  assert.equal(u.pathname, "/v1_1/test/image/destroy");
  const id = new URLSearchParams(await req.text()).get("public_id");
  if (failDelete) return new Response(null, { status: 503 });
  assert.ok(assets.has(id));
  assets.delete(id);
  destroyed.push(id);
  return Response.json({ result: "ok" });
}
const mf = runtime({
  script: undefined,
  scriptPath: "dist/worker.js",
  bindings: cfg,
  outboundService: mock,
  durableObjects: {
    AUTH: { className: "Auth", useSQLite: true },
    UPDATES: { className: "Updates", useSQLite: true },
  },
});
const dir = "../backend/src/routes/";
const contracts = readdirSync(dir).flatMap((file) =>
  Array.from(
    readFileSync(dir + file, "utf8").matchAll(
      /router\.(get|post|delete|patch)\('([^']+)'/g,
    ),
    (m) =>
      m[1].toUpperCase() +
      " /" +
      file.slice(0, -3) +
      (m[2] === "/" ? "" : m[2]),
  ),
);
const covered = new Set();
let requests = 0;
async function call(method, path, token, body, code = 200, extra = {}) {
  requests++;
  const response = await mf.dispatchFetch("http://localhost/api" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...extra,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const s = await response.text();
  let r;
  try {
    r = JSON.parse(s);
  } catch {
    throw Error(path + " non-JSON " + response.status + " " + s.slice(0, 80));
  }
  if (code)
    assert.equal(
      response.status,
      code,
      method + " " + path + " " + r.message + " received " + response.status,
    );
  assert.equal(r.success, response.status < 400);
  assert.ok(
    !s.includes(cfg.CLOUDINARY_API_SECRET) &&
      !s.includes("verificationToken") &&
      !s.includes("resetPasswordToken") &&
      !s.includes("$2a$12$"),
  );
  const key = method + " " + path.split("?")[0];
  const contract = contracts.find((c) =>
    new RegExp("^" + c.replace(/:\w+/g, "[^/]+") + "$").test(key),
  );
  if (contract && response.ok) covered.add(contract);
  return { ...r, statusCode: response.status };
}
const get = (p, t, c) => call("GET", p, t, null, c),
  post = (p, t, b, c) => call("POST", p, t, b, c),
  patch = (p, t, b, c) => call("PATCH", p, t, b, c);
const accounts = {};
const register = async (name) => {
  const fields = {
    name,
    email: name + "@example.test",
    username: name,
    password: randomBytes(18).toString("hex"),
  };
  accounts[name] = fields;
  return post(
    "/auth/register",
    null,
    { ...fields, role: "platform_admin" },
    201,
  );
};
async function upload(token, issue) {
  const {
    data: { id, params },
  } = await post("/uploads/sign", token, {
    type: "image/png",
    bytes: 1200,
    issue,
  });
  const { signature, api_key, ...fields } = params;
  assert.equal(
    signature,
    createHash("sha256")
      .update(
        Object.keys(fields)
          .sort()
          .map((k) => k + "=" + fields[k])
          .join("&") + cfg.CLOUDINARY_API_SECRET,
      )
      .digest("hex"),
  );
  const pid = fields.public_id;
  assets.set(pid, {
    public_id: pid,
    format: "png",
    resource_type: "image",
    type: "upload",
    width: 300,
    height: 200,
    bytes: 1100,
    secure_url:
      "https://res.cloudinary.com/test/image/upload/v1/" + pid + ".png",
  });
  return id;
}
try {
  const db = await mf.getD1Database("DB");
  await schema(db);
  const sql = (s, ...p) => db.prepare(s).bind(...p);
  const owner = await register("reporter"),
    vol = await register("volunteer"),
    admin = await register("admin"),
    ngo = await register("ngo"),
    other = await register("other");
  assert.equal(owner.user.role, "user");
  await sql(
    "UPDATE users SET role='platform_admin' WHERE _id=?",
    admin.user._id,
  ).run();
  await sql("UPDATE users SET role='ngo' WHERE _id=?", ngo.user._id).run();
  const profile = "/users/reporter/profile",
    adminLogin = await post("/auth/login", null, accounts.admin);
  assert.equal(adminLogin.user.role, "platform_admin");
  const A = adminLogin.token,
    N = ngo.token,
    V = vol.token,
    O = other.token;
  let R = (await post("/auth/login", null, accounts.reporter)).token;
  const row = await sql(
    "SELECT * FROM users WHERE _id=?",
    owner.user._id,
  ).first();
  assert.equal(bcrypt.getRounds(row.password), 12);
  assert.ok(bcrypt.compareSync(accounts.reporter.password, row.password));
  await get("/auth/verify/" + row.verificationToken);
  await get("/auth/verify/" + row.verificationToken, null, 400);
  assert.equal((await get("/auth/me", R)).user.isVerified, true);
  await get("/auth/me", R + "x", 401);
  await get("/admin/overview", V, 403);
  await get("/ngo/dashboard", null, 401);
  await get("/ngo/dashboard", R, 403);
  await post(
    "/auth/login",
    null,
    { ...accounts.reporter, password: "invalid" },
    401,
  );
  await post("/auth/register", null, accounts.reporter, 400);
  const changed = await patch("/auth/change-password", R, {
    currentPassword: accounts.reporter.password,
    newPassword: "changed-0123456",
  });
  await get("/auth/me", R, 401);
  R = changed.token;
  await get("/auth/me", R);
  await post("/auth/login", null, {
    ...accounts.reporter,
    password: "changed-0123456",
  });
  await post("/auth/google", null, { credential: "bad" }, 401);
  const credential = await new SignJWT({
    email: "google@gmail.com",
    email_verified: true,
    name: "Google",
  })
    .setProtectedHeader({ kid: "test", alg: "RS256" })
    .setSubject("google-test")
    .setIssuer("https://accounts.google.com")
    .setAudience(cfg.GOOGLE_CLIENT_ID)
    .setExpirationTime("2h")
    .sign(privateKey);
  const google = await post("/auth/google", null, { credential });
  assert.equal(
    google.user._id,
    (await post("/auth/google", null, { credential })).user._id,
  );
  console.log(
    "PASS registration, login, admin, OAuth fixture, verification, JWT, password change and role gates",
  );
  await patch("/users/profile", R, {
    bio: "Testing",
    role: "platform_admin",
    location: { city: "Delhi" },
  });
  await patch("/users/settings", R, {
    privacyPrefs: { showEmailOnProfile: false, showLocationOnProfile: false },
  });
  assert.ok(
    !(await get(profile)).data.email && !(await get(profile)).data.location,
  );
  assert.equal((await get(profile, R)).data.email, accounts.reporter.email);
  await get("/users/search?username=rep");
  await post("/users/reporter/follow", V);
  assert.equal((await get(profile)).data.followers.length, 1);
  await call("DELETE", "/users/reporter/follow", V);
  for (const method of ["OPTIONS", "GET"]) {
    const response = await mf.dispatchFetch("http://localhost/api/issues", {
      method, headers: { Origin: cfg.PAGES_ORIGIN },
    });
    assert.equal(response.status, method === "OPTIONS" ? 204 : 200);
    assert.equal(response.headers.get("access-control-allow-origin"), cfg.PAGES_ORIGIN);
    assert.equal(response.headers.has("access-control-allow-credentials"), false);
    if (method === "OPTIONS")
      assert.match(response.headers.get("access-control-allow-headers"), /Authorization/i);
  }
  const preview = await mf.dispatchFetch("http://localhost/api/issues", {
    headers: { Origin: "https://preview.disha-cleanup.pages.dev" },
  });
  assert.equal(preview.status, 403);
  const reject = await mf.dispatchFetch("http://localhost/ws", {
    headers: { Origin: "https://evil.invalid", Upgrade: "websocket" },
  });
  assert.equal(reject.status, 403);
  const socket = (
    await mf.dispatchFetch("http://localhost/ws", {
      headers: { Origin: cfg.PAGES_ORIGIN, Upgrade: "websocket" },
    })
  ).webSocket;
  assert.ok(socket);
  socket.accept();
  const message = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("missing event")), 5000);
    socket.addEventListener(
      "message",
      (e) => {
        clearTimeout(timer);
        resolve(e.data);
      },
      { once: true },
    );
  });
  const group = (
    await post(
      "/communities",
      R,
      {
        name: "Test Group",
        description: "Group test",
        regions: ["Delhi"],
        tags: ["cleanup"],
      },
      201,
    )
  ).data;
  assert.equal(await message, "refresh");
  socket.close(1000);
  console.log("PASS WebSocket origin and invalidation");
  const cid = group._id,
    community = "/communities/" + cid;
  assert.equal((await get("/communities?region=Delhi")).total, 1);
  await get(community);
  await post(community + "/join", V);
  await post(community + "/join", V, null, 400);
  await post(community + "/join", O);
  await post(community + "/leave", O);
  const earned = (await get("/auth/me", O)).user.stats.totalPoints;
  await post(community + "/join", O);
  assert.equal((await get("/auth/me", O)).user.stats.totalPoints, earned);
  await post(community + "/leave", O);
  await post(community + "/leave", R, null, 400);
  assert.equal((await get(community)).data.members.length, 2);
  console.log("PASS profiles, privacy, social graph and membership");
  await post("/uploads/sign", V, { bytes: 10485761, type: "image/png" }, 400);
  await post("/uploads/sign", V, { bytes: 12, type: "text/plain" }, 400);
  await post(
    "/issues",
    R,
    {
      title: "Fake",
      description: "Invalid file",
      lat: 1,
      lng: 2,
      beforeImage: { url: "https://example.invalid" },
    },
    400,
  );
  const input = {
    title: "Public park",
    description: "Waste on footpath",
    category: "garbage",
    lat: "28.6",
    lng: "77.2",
    city: "Delhi",
    taggedCommunities: JSON.stringify([cid]),
    uploadId: await upload(R),
  };
  await post("/issues", O, input, 403);
  const meta = assets.values().next().value;
  meta.bytes = 10485761;
  await post("/issues", R, input, 400);
  meta.bytes = 1100;
  meta.format = "exe";
  await post("/issues", R, input, 400);
  meta.format = "png";
  const i = (await post("/issues", R, input, 201)).data,
    id = i._id,
    path = "/issues/" + id,
    manage = "/admin/issues/" + id;
  await post("/issues", R, input, 403);
  assert.equal(i.beforeImage.publicId, meta.public_id);
  assert.equal((await get("/issues?lat=28.6&lng=77.2&radius=2")).total, 1);
  assert.equal((await get("/issues/my", R)).total, 1);
  assert.equal((await get("/issues/tagged", V)).total, 1);
  await post(path + "/comment", V, { text: "Ready" });
  assert.equal((await post(path + "/upvote", V)).liked, true);
  assert.equal((await get(path)).data.comments[0].user.name, "volunteer");
  await post(path + "/claim", O, null, 403);
  await post(path + "/claim", V);
  assert.equal((await get(path)).data.location.coordinates, undefined);
  assert.ok((await get(path, V)).data.location.coordinates);
  await post(path + "/release", O, null, 403);
  await post(path + "/release", V);
  const race = await Promise.all(
    [V, R].map((t) => post(path + "/claim", t, null, 0)),
  );
  assert.deepEqual(race.map((x) => x.statusCode).sort(), [200, 409]);
  if (race[0].statusCode !== 200) {
    await post(path + "/release", R);
    await post(path + "/claim", V);
    assert.equal((await get(path)).data.location.coordinates, undefined);
    assert.ok((await get(path, V)).data.location.coordinates);
  }
  await post(
    "/uploads/sign",
    O,
    { issue: id, bytes: 1200, type: "image/png" },
    403,
  );
  const after = { uploadId: await upload(V, id) };
  await post(path + "/after-image", O, after, 403);
  assert.equal(
    (await post(path + "/after-image", V, after)).data.status,
    "under_review",
  );
  await post(path + "/after-image", V, after, 403);
  await post("/ml/re-verify/" + id, V, null, 403);
  await post("/ml/re-verify/" + id, A);
  await post("/ml/callback", null, { issue_id: id }, 401);
  const revision = (
    await sql("SELECT revision FROM issues WHERE _id=?", id).first()
  ).revision;
  const advisory = {
    issue_id: id,
    revision,
    model_version: "@cf/google/gemma-4-26b-a4b-it",
    observation: "UNSURE",
  };
  await call("POST", "/ml/callback", null, advisory, 200, {
    "x-ml-secret": cfg.ML_CALLBACK_SECRET,
  });
  assert.equal((await get(path)).data.status, "under_review");
  console.log(
    "PASS signed uploads, size, type, authorization, replay, claim race, geographic search and review isolation",
  );
  await patch(path + "/status", V, { status: "verified" }, 403);
  await patch(path + "/status", R, { status: "verified" }, 403);
  await patch(path + "/status", N, { status: "rejected" }, 403);
  await patch(path + "/status", N, { status: "under_review" });
  await patch(manage + "/review", V, { status: "verified" }, 403);
  const verified = (
    await patch(manage + "/review", A, {
      status: "verified",
      note: "Confirmed",
    })
  ).data;
  assert.equal(verified.moderationOutcome.source, "admin");
  await patch(manage + "/review", A, { status: "verified" });
  assert.equal((await get("/auth/me", V)).user.stats.totalPoints, 55);
  assert.equal((await get("/auth/me", V)).user.stats.rank, 1);
  assert.equal((await get(community)).data.stats.totalPoints, 75);
  assert.equal((await get("/rewards/my", V)).data.length, 2);
  await get("/users/reporter/issues?type=solved");
  await get("/users/volunteer/activity");
  await post("/rankings/recompute", A);
  for (const key of [
    "users",
    "users/" + vol.user._id,
    "monthly",
    "monthly-winners",
    "communities",
  ])
    await get("/rankings/" + key);
  assert.equal(
    (await get("/rankings/users")).data[0].entityId._id,
    vol.user._id,
  );
  const inbox = await get("/notifications", V);
  assert.ok(inbox.unreadCount > 0);
  await patch("/notifications/" + inbox.data[0]._id + "/read", O);
  assert.equal((await get("/notifications", V)).unreadCount, inbox.unreadCount);
  await patch("/notifications/" + inbox.data[0]._id + "/read", V);
  await patch("/notifications/read-all", V);
  assert.equal((await get("/notifications", V)).unreadCount, 0);
  for (const key of ["dashboard", "reports", "ml-stats", "regional-stats"])
    await get("/ngo/" + key, N);
  for (const key of ["overview", "users", "communities", "issues"])
    await get("/admin/" + key, A);
  await patch("/admin/users/" + admin.user._id, A, { role: "user" }, 400);
  await patch("/admin/users/" + other.user._id, A, { isActive: false });
  await get("/auth/me", O, 401);
  await patch("/admin/communities/" + cid, A, { isVerified: true });
  console.log(
    "PASS admin, NGO, points, rankings, notification isolation and deactivation",
  );
  await patch(manage + "/delete", A, { reason: "Regression" });
  await get(path, null, 404);
  assert.equal((await get("/admin/issues/deleted", A)).total, 1);
  assert.equal((await get("/auth/me", V)).user.stats.totalPoints, 5);
  assert.equal((await get(community)).data.stats.totalPoints, 0);
  await patch(manage + "/restore", A);
  assert.equal((await get("/auth/me", V)).user.stats.totalPoints, 55);
  assert.equal((await get(community)).data.stats.totalPoints, 75);
  assert.equal(destroyed.length, 0);
  await call("DELETE", manage + "/purge", V, null, 403);
  await patch(manage + "/delete", A, {});
  failDelete = true;
  await call("DELETE", manage + "/purge", A, null, 502);
  assert.equal(assets.size, 2);
  failDelete = false;
  await call("DELETE", manage + "/purge", A);
  assert.equal(destroyed.length, 2);
  assert.equal((await sql("PRAGMA foreign_key_check").all()).results.length, 0);
  console.log("PASS delete, clawback, restore, mock purge retry and integrity");
  const direct = await post("/issues", O, {}, 401);
  assert.equal(direct.statusCode, 401);
  const u = await post(
    "/issues",
    V,
    { ...input, taggedCommunities: [], uploadId: await upload(V) },
    201,
  );
  const fallback = u.data._id;
  await post("/issues/" + fallback + "/after-image", V, {
    uploadId: await upload(V, fallback),
  });
  await patch("/admin/issues/" + fallback + "/review", A, {
    status: "rejected",
    note: "Not enough evidence",
  });
  assert.equal(
    (await get("/issues/" + fallback)).data.moderationOutcome.source,
    "admin",
  );
  assert.equal(
    (await get("/users/volunteer/issues?type=rejected")).data.length,
    1,
  );
  console.log("PASS untagged reporter submission, rejection, disabled session");
  await post(
    "/auth/login",
    null,
    { email: "nobody@example.test", password: "invalid" },
    401,
  );
  const missed = contracts.filter((x) => !covered.has(x));
  console.log(
    "contracts",
    contracts.length,
    "successful",
    covered.size,
    "uncovered",
    missed,
  );
  assert.equal(contracts.length, 57);
  assert.deepEqual(missed, []);
  const worker = await mf.getWorker();
  const today = new Date(),
    month = today.getUTCMonth() + 1,
    year = today.getUTCFullYear();
  const event = { cron: "0 0 1 * *", scheduledTime: Date.UTC(year, month, 1) };
  await sql(
    "INSERT INTO period_points VALUES(?,?,?)",
    new Date(event.scheduledTime).toISOString().slice(0, 7),
    other.user._id,
    4,
  ).run();
  for (let n = 0; n < 2; n++)
    assert.equal((await worker.scheduled(event)).outcome, "ok");
  const winners = await get(
    "/rankings/monthly-winners?year=" + year + "&month=" + month,
  );
  assert.equal(winners.count, 3);
  assert.equal(
    (
      await sql(
        "SELECT monthlyPoints FROM user_stats WHERE user=?",
        other.user._id,
      ).first()
    ).monthlyPoints,
    4,
  );
  assert.equal((await get("/auth/me", V)).user.stats.monthlyPoints, 0);
  let denied = false;
  for (let j = 0; j < 210 && !denied; j++)
    denied = (await get("/users/search", null, 0)).statusCode === 429;
  assert.ok(denied);
  console.log(
    "PASS month rollover, duplicate cron, rate limiting. Requests",
    requests,
  );
} finally {
  await mf.dispose();
}
