import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { config } from "./source.mjs";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import assert from "node:assert/strict";
// Only a fresh, randomly named asset can be signed by this local-only fixture.
const cfg = config(),
  public_id = "disha/phase2-test/" + randomUUID();
const signer = new Miniflare(
  convertV4MiniflareOptions({
    modules: true,
    compatibilityDate: "2026-06-01",
    bindings: {
      SECRET: cfg.CLOUDINARY_API_SECRET,
      ID: public_id,
      KEY: randomUUID(),
    },
    script: `export default {async fetch(r,env){
if(r.headers.get('Authorization')!==env.KEY)return new Response(null,{status:403})
const params={public_id:env.ID,timestamp:Math.floor(Date.now()/1000)}
if(new URL(r.url).pathname==='/upload')Object.assign(params,{overwrite:'false',transformation:'c_limit,h_900,q_auto,w_1200',allowed_formats:'jpg,jpeg,png,webp'})
const msg=Object.keys(params).sort().map(k=>k+'='+params[k]).join('&')+env.SECRET
const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(msg))
return Response.json({...params,signature:Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')})
}}`,
  }),
);
const key = (await signer.getBindings()).KEY;
async function post(op, file) {
  const r = await signer.dispatchFetch("http://localhost/" + op, {
    headers: { Authorization: key },
  });
  const params = await r.json();
  assert.equal(params.public_id, public_id);
  const f = new FormData();
  for (const [k, v] of Object.entries(params)) f.set(k, v);
  f.set("api_key", cfg.CLOUDINARY_API_KEY);
  if (file) f.set("file", new Blob([file], { type: "image/png" }), "probe.png");
  const res = await fetch(
    "https://api.cloudinary.com/v1_1/" +
      cfg.CLOUDINARY_CLOUD_NAME +
      "/image/" +
      op,
    {
      method: "POST",
      body: f,
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    },
  );
  const body = await res.json();
  console.log(
    op,
    res.status,
    body.result || body.format,
    body.width,
    body.height,
    body.bytes,
  );
  if (!res.ok) throw Error("Cloudinary " + op + " failed: " + res.status);
  return body;
}
try {
  const png = await sharp({
    create: { width: 1600, height: 1200, channels: 3, background: "#009960" },
  })
    .png()
    .toBuffer();
  const uploaded = await post("upload", png);
  assert.ok(
    uploaded.public_id === public_id && !uploaded.existing && uploaded.asset_id,
  );
  try {
    assert.ok(
      uploaded.secure_url.startsWith("https://res.cloudinary.com/") &&
        uploaded.width === 1200 &&
        uploaded.height === 900,
    );
  } finally {
    for (let n = 1; n <= 3; n++) {
      try {
        const result = await post("destroy");
        assert.ok(
          result.result === "ok" || (n > 1 && result.result === "not found"),
        );
        break;
      } catch (e) {
        if (n === 3) {
          console.log("cleanup required", public_id);
          throw e;
        }
      }
    }
  }
} finally {
  await signer.dispose();
}
