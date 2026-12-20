import { build } from "esbuild";
await build({
  entryPoints: ["src/index.js"],
  outfile: "dist/worker.js",
  bundle: true,
  platform: "node",
  format: "esm",
  external: ["cloudflare:*"],
  target: "es2022",
  banner: {
    js: "import { createRequire as makeRequire } from 'node:module'; const require = makeRequire('/worker.js');",
  },
});
