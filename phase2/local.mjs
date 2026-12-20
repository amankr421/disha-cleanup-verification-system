import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { password, hash, makeGate, client, api, multipart } from "./client.mjs";
import { snapshot } from "./source.mjs";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import sharp from "sharp";
const { key, GATE } = makeGate();
const mf = new Miniflare(
  convertV4MiniflareOptions({
    modules: true,
    scriptPath: "dist/worker.js",
    compatibilityDate: "2026-06-01",
    compatibilityFlags: ["nodejs_compat"],
    bindings: { GATE, END_MS: String(Date.now() + 300000) },
    durableObjects: { AUTH: { className: "AuthTrial", useSQLite: true } },
  }),
);
try {
  const call = client(
    (path, opts) => mf.dispatchFetch("http://localhost" + path, opts),
    key,
  );
  assert.equal((await mf.dispatchFetch("http://localhost/health")).status, 404);
  await api(call);
  const png = await sharp({
    create: { width: 16, height: 16, channels: 3, background: "green" },
  })
    .png()
    .toBuffer();
  for (const [data, type, code] of [
    [png, "image/png", 200],
    [png, "text/plain", 415],
    [new Uint8Array(10485760), "image/png", 200],
    [new Uint8Array(10485761), "image/png", 413],
  ]) {
    const r = await call("/multipart", multipart(data, type));
    console.log(data.length, type, r.status, r.ms);
    assert.equal(r.status, code);
  }
  const { users } = await snapshot();
  for (const path of ["/direct", "/do"]) {
    const h = await call(path, { password, operation: "hash" });
    assert.ok(
      bcrypt.compareSync(password, h.data.hash) &&
        bcrypt.getRounds(h.data.hash) === 12,
    );
    const cases = [hash, h.data.hash, ...users.map((u) => u.password)];
    const times = [];
    for (const [i, digest] of cases.entries()) {
      const r = await call(path, { hash: digest, password });
      assert.ok(r.status === 200 && r.data.match === i < 2);
      times.push(r.ms);
    }
    console.log(path, "hash ms", h.ms, "compare ms", times.join(","));
  }
} finally {
  await mf.dispose();
}
