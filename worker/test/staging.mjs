import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const { key, password, email } = JSON.parse(
  readFileSync(".private/access.json"),
);
const origin = "https://disha-stg-4155f13.aman06052004.workers.dev";
const cookie = "__Host-disha_stage=" + key;
async function check(path, expected, headers = {}, body) {
  const r = await fetch(origin + path, {
    headers: {
      ...headers,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
  console.log(path, r.status, r.headers.get("content-type"));
  assert.equal(r.status, expected);
  return r;
}
await check("/", 403);
await check("/api/issues", 403);
await check("/ws", 403);
await check("/admin", 200, { cookie });
await check("/api/admin/overview", 401, { cookie });
await check("/api/auth/me", 401, { cookie, authorization: "Bearer invalid" });
await check("/api/issues", 403, { cookie, origin: "https://example.invalid" });
await check("/api/auth/google", 503, { cookie }, { credential: "invalid" });
await check("/api/auth/forgot-password", 503, { cookie }, { email });
const r = await check("/api/auth/login", 200, { cookie }, { email, password });
const { token } = await r.json();
await check("/api/admin/overview", 200, {
  cookie,
  authorization: "Bearer " + token,
});
