import { config, ensure } from "./snapshot.mjs";
const e = config(),
  name = "disha_production_signed";
ensure(/^[a-z0-9_-]+$/i.test(e.CLOUDINARY_CLOUD_NAME), "Account");
const base = "https://api.cloudinary.com/v1_1/" + e.CLOUDINARY_CLOUD_NAME + "/";
async function call(path, params) {
  const r = await fetch(base + path, {
    headers: {
      Authorization:
        "Basic " +
        Buffer.from(
          e.CLOUDINARY_API_KEY + ":" + e.CLOUDINARY_API_SECRET,
        ).toString("base64"),
    },
    method: params ? "POST" : "GET",
    body: params && new URLSearchParams(params),
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!params && r.status === 404) return null;
  ensure(r.ok, "Provider returned " + r.status);
  return r.json();
}
const usage = await call("usage");
ensure(usage.plan === "Free", "Check Cloudinary plan");
console.log(
  "Cloudinary Free image maximum bytes",
  usage.limits?.image_max_size_bytes ?? "not supplied by provider",
);
let policy = await call("upload_presets/" + name);
if (!policy && process.argv[2] === "create") {
  await call("upload_presets", {
    name,
    unsigned: "false",
    overwrite: "false",
    use_filename: "false",
    unique_filename: "true",
    allowed_formats: "jpg,jpeg,png,webp",
  });
  policy = await call("upload_presets/" + name);
}
ensure(
  policy?.name === name && policy.unsigned === false,
  "Missing signed preset",
);
const settings = policy.settings;
console.log(
  "signed",
  !policy.unsigned,
  "overwrite",
  settings.overwrite,
  "allowed formats",
  settings.allowed_formats,
);
ensure(
  settings.overwrite === false &&
    String(settings.allowed_formats).split(",").sort().join(",") ===
      "jpeg,jpg,png,webp",
  "Policy mismatch",
);
