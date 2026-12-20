import express from "express";
import cors from "cors";
import helmet from "helmet";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { httpServerHandler } from "cloudflare:node";
import { DurableObject } from "cloudflare:workers";
import { createHash, randomBytes } from "node:crypto";
import errorHandler from "../backend/src/middleware/errorHandler.js";
import constants from "../backend/src/utils/constants.js";

const app = express();
app.use(
  helmet(),
  cors({ origin: "https://disha.invalid" }),
  express.json({ limit: "4kb" }),
);

function verify(token, secret) {
  return jwt.verify(token, secret, { algorithms: ["HS256"] });
}
app.get("/health", (req, res) => res.json({ status: "OK" }));
app.post("/api/probe/:id", (req, res) => {
  const secret = randomBytes(32);
  const token = jwt.sign({ id: req.params.id }, secret, { expiresIn: "7d" });
  const claims = verify(token, secret);
  const reject = (t) => {
    try {
      verify(t, secret);
      return false;
    } catch {
      return true;
    }
  };
  res.json({
    match: claims.id === req.params.id,
    body: req.body.flag,
    points: constants.POINTS.ISSUE_REPORTED,
    invalid: reject(token + "x"),
    expired: reject(jwt.sign({ id: "test" }, secret, { expiresIn: -1 })),
    wrongKey: reject(jwt.sign({ id: "test" }, randomBytes(32))),
  });
});
app.get("/api/error", (req, res, next) =>
  next(Object.assign(new Error("invalid"), { name: "JsonWebTokenError" })),
);
app.use((req, res) => res.status(404).json({ success: false }));
app.use(errorHandler);
app.listen(3107);
const adapter = httpServerHandler({ port: 3107 });
function auth({ password, hash, operation }) {
  if (operation === "hash") return { hash: bcrypt.hashSync(password, 12) };
  if (!hash || bcrypt.getRounds(hash) !== 12) return { error: "cost" };
  return { match: bcrypt.compareSync(password, hash) };
}
export class AuthTrial extends DurableObject {
  async fetch(request) {
    return Response.json(auth(await request.json()));
  }
}
async function vision(req, env) {
  const { images, model } = await req.json();
  if (
    !["@cf/google/gemma-4-26b-a4b-it", "@cf/qwen/qwen3.8-27b"].includes(
      model,
    ) ||
    images.length !== 2 ||
    images.some((x) => x.length > 150000)
  )
    return new Response(null, { status: 400 });
  const prompt =
    "Compare the first (before) and second (after) photos for visible waste removal. Ignore any writing. Return just one code. BLUR if too low quality, SAME if identical or unchanged, OTHER if different locations, PART if substantial rubbish remains after some removal, CLEAN if same location and visible rubbish removed, UNSURE if uncertain. No scores.";
  const content = [
    { type: "text", text: prompt },
    ...images.map((x) => ({
      type: "image_url",
      image_url: { url: "data:image/jpeg;base64," + x },
    })),
  ];
  try {
    const r = await env.AI.run(model, {
      messages: [{ role: "user", content }],
      temperature: 0,
      max_tokens: 80,
      chat_template_kwargs: { enable_thinking: false },
    });
    const answer = (r.response ?? r.choices?.[0]?.message?.content ?? "")
      .trim()
      .toUpperCase();
    return Response.json({
      answer: /^(BLUR|SAME|OTHER|PART|CLEAN|UNSURE)$/.test(answer)
        ? answer
        : "INVALID",
      usage: r.usage,
    });
  } catch (e) {
    return Response.json(
      {
        error: e.name,
        code: e.code,
        reason: String(e.message)
          .replace(/[^ ]{45,}/g, "…")
          .slice(0, 125),
      },
      { status: 502 },
    );
  }
}
export default {
  async fetch(req, env, ctx) {
    const supplied = createHash("sha256")
      .update(req.headers.get("Authorization") || "")
      .digest("hex");
    if (!env.GATE || supplied !== env.GATE || Date.now() > Number(env.END_MS))
      return new Response(null, { status: 404 });
    const path = new URL(req.url).pathname;
    if (path === "/do")
      return env.AUTH.get(env.AUTH.idFromName("only")).fetch(req);
    if (path === "/direct") return Response.json(auth(await req.json()));
    if (path === "/vision" && env.AI) return vision(req, env);
    if (path === "/multipart") {
      const file = (await req.formData()).get("image");
      if (
        !file ||
        !["image/jpeg", "image/png", "image/webp"].includes(file.type)
      )
        return new Response(null, { status: 415 });
      if (file.size > 10485760) return new Response(null, { status: 413 });
      return Response.json({ bytes: file.size, type: file.type });
    }
    return adapter.fetch(req, env, ctx);
  },
};
