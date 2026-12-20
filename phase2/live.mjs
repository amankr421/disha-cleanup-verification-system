import { readFileSync } from "node:fs";
import { client, api, password, hash, multipart } from "./client.mjs";
const url = readFileSync(".private/url", "utf8").trim();
if (!/^https:\/\/disha-p2-984c4e7\.[a-z0-9-]+\.workers\.dev$/.test(url))
  throw Error("invalid origin");
const call = client(
  (path, opts) =>
    fetch(url + path, {
      ...opts,
      redirect: "error",
      signal: AbortSignal.timeout(45000),
    }),
  readFileSync(".private/gate", "utf8"),
);
const mode = process.argv[2];
if (mode === "cpu") {
  await api(call);
  const png = await import("sharp").then(({ default: s }) =>
    s({ create: { width: 16, height: 16, channels: 3, background: "green" } })
      .png()
      .toBuffer(),
  );
  console.log("multipart", await call("/multipart", multipart(png)));
  for (const path of ["/direct", "/do"])
    for (const [i, p] of [password, password + "wrong", password].entries()) {
      const r = await call(path, { password: p, hash });
      console.log(path, i, r.status, r.ms, r.data.match);
      if (r.status >= 500) break;
    }
}
if (mode === "gemma" || mode === "qwen") {
  const model =
    mode === "gemma" ? "@cf/google/gemma-4-26b-a4b-it" : "@cf/qwen/qwen3.8-27b";
  for (const name of process.argv.slice(3)) {
    if (
      ![
        "original",
        "after",
        "other",
        "partial",
        "low",
        "beach",
        "mismatch",
        "unchanged",
        "reverse",
      ].includes(name)
    )
      throw Error();
    const images = (
      {
        beach: ["6-0", "6-1"],
        mismatch: ["6-0", "other"],
        unchanged: ["original", "reencoded"],
        reverse: ["after", "original"],
      }[name] || ["original", name]
    ).map((n) => readFileSync(".private/" + n + ".jpg").toString("base64"));
    const r = await call("/vision", { images, model });
    console.log(mode, name, r.status, r.ms, r.data);
    if (r.status !== 200 || r.data.answer === "INVALID") break;
  }
}
