import { randomBytes, createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import assert from "node:assert/strict";
export const password = randomBytes(18).toString("hex") + "☃";
export const hash = bcrypt.hashSync(password, 12);
export function makeGate() {
  const key = randomBytes(32).toString("hex");
  return { key, GATE: createHash("sha256").update(key).digest("hex") };
}
export function client(send, key) {
  return async (path, body) => {
    const form = body instanceof FormData;
    const start = performance.now();
    const opts = {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: key,
        Origin: "https://disha.invalid",
        ...(form ? {} : { "Content-Type": "application/json" }),
      },
      body: form ? body : JSON.stringify(body),
    };
    if (form) {
      const serial = new Request("http://localhost", { method: "POST", body });
      opts.headers["Content-Type"] = serial.headers.get("content-type");
      opts.body = await serial.arrayBuffer();
    }
    const r = await send(path, opts);
    const text = await r.text();
    let data = {};
    try {
      data = JSON.parse(text);
    } catch {}
    return {
      status: r.status,
      data,
      ms: Math.round(performance.now() - start),
      helmet: r.headers.get("x-content-type-options"),
      cors: r.headers.get("access-control-allow-origin"),
    };
  };
}
export async function api(call) {
  for (const [path, body, code] of [
    ["/health", undefined, 200],
    ["/api/probe/example", { flag: true }, 200],
    ["/api/error", undefined, 401],
    ["/other", undefined, 404],
  ]) {
    const r = await call(path, body);
    console.log(path, r.status, r.ms, r.data);
    assert.equal(r.status, code);
    assert.equal(r.helmet, "nosniff");
    assert.equal(r.cors, "https://disha.invalid");
    if (body)
      assert.deepEqual(r.data, {
        match: true,
        body: true,
        points: 10,
        invalid: true,
        expired: true,
        wrongKey: true,
      });
  }
}
export function multipart(bytes, type = "image/png") {
  const form = new FormData();
  form.set("image", new Blob([bytes], { type }), "probe.png");
  return form;
}
