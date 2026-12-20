import { build } from "esbuild";
import assert from "node:assert/strict";

await build({
  stdin: {
    contents:
      "export {default as http} from 'axios'; export {default as api} from './utils/api.jsx'",
    resolveDir: process.cwd() + "/../frontend/src",
    loader: "js",
  },
  define: {
    "process.env.REACT_APP_CLOUDFLARE": '"true"',
    "process.env.REACT_APP_API_URL": '"/api"',
  },
  platform: "browser",
  format: "esm",
  bundle: true,
  outfile: "dist/adapter-test.mjs",
});
const { http, api } = await import("../dist/adapter-test.mjs");
let token = "synthetic";
globalThis.localStorage = {
  getItem: () => token,
  setItem: (_, v) => {
    token = v;
  },
};
const requests = [];
http.defaults.adapter = api.defaults.adapter = async (config) => {
  requests.push(config);
  const data =
    config.url === "/uploads/sign"
      ? {
          data: {
            endpoint: "https://api.cloudinary.com/v1_1/test/image/upload",
            params: { signature: "fixture" },
            id: "local",
          },
        }
      : { token: "rotated" };
  return { config, status: 200, data };
};
for (const url of ["/issues", "/issues/0123456789abcdef01234567/after-image"]) {
  const form = new FormData();
  form.append("image", new Blob(["PNG"], { type: "image/png" }), "test.png");
  form.append("title", "Cleanup");
  await api.post(url, form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  const [intent, provider, complete] = requests.splice(0);
  assert.equal(intent.headers.Authorization, "Bearer synthetic");
  assert.equal(provider.headers.Authorization, undefined);
  assert.equal(provider.data.get("file").size, 3);
  assert.equal(complete.headers.Authorization, "Bearer synthetic");
  assert.equal(complete.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(complete.data), {
    title: "Cleanup",
    uploadId: "local",
  });
}
await api.patch("/auth/change-password", {});
assert.equal(token, "rotated");
console.log(
  "PASS React axios upload, provider token isolation and session rotation",
);
