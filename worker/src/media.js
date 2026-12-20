import { createHash } from "node:crypto";
import { object } from "./auth.js";
import { check, uid, required, now } from "./repo.js";
const types = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/png": "png",
};
const max = 10485760;
function config(env) {
  const {
    CLOUDINARY_CLOUD_NAME: cloud,
    CLOUDINARY_API_KEY: key,
    CLOUDINARY_API_SECRET: secret,
  } = env;
  check(
    cloud && key && secret && /^[a-z0-9_-]+$/i.test(cloud),
    503,
    "Cloudinary is not configured",
  );
  return {
    cloud,
    key,
    secret,
    base: "https://api.cloudinary.com/v1_1/" + cloud,
  };
}
function sign(env, params) {
  const { key, secret } = config(env);
  const input = Object.keys(params)
    .sort()
    .map((k) => k + "=" + params[k])
    .join("&");
  return {
    ...params,
    api_key: key,
    signature: createHash("sha256")
      .update(input + secret)
      .digest("hex"),
  };
}
export async function canUpload(db, user, i) {
  check(
    !i.isDeleted &&
      !i.purging &&
      !["verified", "rejected", "closed"].includes(i.status),
    409,
    "Issue finalized or deleted",
  );
  const fallback =
    !i.assignedVolunteer &&
    i.reporter === user._id &&
    !(await db.count("issue_tags WHERE issue=?", i._id));
  check(
    fallback ||
      user._id === i.assignedVolunteer ||
      ["platform_admin", "ngo"].includes(user.role) ||
      (user.role === "community_admin" &&
        (await db.one(
          "SELECT 1 FROM communities c JOIN issue_tags t ON c._id=t.community WHERE t.issue=? AND c.admin=? AND c.isActive=1",
          i._id,
          user._id,
        ))),
    403,
    "Not authorized to submit evidence",
  );
}
export async function intent({ db, env, user, body }) {
  const { base } = config(env);
  const format = types[body.type],
    issue = body.issue || null;
  check(
    Object.hasOwn(types, body.type) &&
      Number.isInteger(body.bytes) &&
      body.bytes > 0 &&
      body.bytes <= max,
    400,
    "JPG, PNG or WebP up to 10 MiB required",
  );
  if (issue)
    await canUpload(
      db,
      user,
      required(
        await db.one("SELECT * FROM issues WHERE _id=?", issue),
        "Issue",
      ),
    );
  check(
    await object(env, "uploads:" + user._id).allow("upload", 12),
    429,
    "Upload limit reached. Please try later.",
  );
  const _id = uid(),
    publicId =
      "disha/issues/" +
      (issue ? "after/" : "before/") +
      (env.STAGING === "true" ? "stg4155f13_" : "") +
      _id;
  check(
    env.CLOUDINARY_UPLOAD_PRESET &&
      /^[\w-]+$/.test(env.CLOUDINARY_UPLOAD_PRESET),
    503,
    "Restricted upload preset required",
  );
  const params = sign(env, {
    upload_preset: env.CLOUDINARY_UPLOAD_PRESET,
    public_id: publicId,
    timestamp: Math.floor(Date.now() / 1000),
    overwrite: "false",
    allowed_formats: "jpg,jpeg,png,webp",
    transformation: "c_limit,h_900,q_auto,w_1200",
  });
  await db
    .insert("upload_intents", {
      _id,
      owner: user._id,
      issue,
      format,
      bytes: body.bytes,
      publicId,
      expires: Date.now() + 600000,
    })
    .run();
  return { data: { id: _id, endpoint: base + "/image/upload", params } };
}
export async function evidence({ db, user, env, body }, issue = null) {
  check(
    typeof body.uploadId === "string",
    400,
    "Complete the signed image upload first",
  );
  const v = await db.one(
    "SELECT * FROM upload_intents WHERE _id=? AND owner=? AND issue IS ? AND used=0 AND expires>?",
    body.uploadId,
    user._id,
    issue,
    Date.now(),
  );
  check(v, 403, "Invalid, used or expired upload");
  const { cloud, base, key, secret } = config(env);
  // Fetch the authoritative resource directly. No browser URL, public ID or receipt is trusted.
  const r = await fetch(
    base + "/resources/image/upload/" + encodeURIComponent(v.publicId),
    {
      headers: { Authorization: "Basic " + btoa(key + ":" + secret) },
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    },
  );
  check(r.ok, 502, "Could not verify image with Cloudinary");
  const m = await r.json();
  check(
    m.public_id === v.publicId &&
      m.resource_type === "image" &&
      m.type === "upload" &&
      m.format === v.format &&
      m.bytes > 0 &&
      m.bytes <= max &&
      m.width > 0 &&
      m.height > 0 &&
      m.width <= 1200 &&
      m.height <= 900 &&
      m.secure_url?.startsWith(
        "https://res.cloudinary.com/" + cloud + "/image/upload/",
      ),
    400,
    "Invalid Cloudinary evidence",
  );
  return {
    row: { url: m.secure_url, publicId: v.publicId, uploadedAt: now() },
    consume: db.guard(
      db.sql(
        "UPDATE upload_intents SET used=1 WHERE _id=? AND used=0 AND owner=? AND expires>?",
        v._id,
        user._id,
        Date.now(),
      ),
    ),
  };
}
export async function purge({ db, env, params }) {
  check(env.ENABLE_PURGE === "true", 403, "Permanent deletion is disabled");
  const id = params.id,
    i = required(await db.one("SELECT * FROM issues WHERE _id=?", id), "Issue");
  check(i.isDeleted, 400, "Soft delete first");
  check(
    await db.one(
      "SELECT 1 FROM adjustments WHERE issue=? AND kind='rewardClawback' AND applied=1",
      id,
    ),
    409,
    "Reconcile prior rewards before purge",
  );
  const items = await db.rows(
    "SELECT publicId FROM evidence WHERE issue=?",
    id,
  );
  check(
    items.length &&
      items.every((x) =>
        /^disha\/issues\/(before|after)\/[\w.-]+$/.test(x.publicId),
      ),
    409,
    "Unexpected media ownership",
  );
  const { base } = config(env);
  if (!i.purging)
    await db.batch(
      db.guard(
        db.sql(
          "UPDATE issues SET purging=1,revision=revision+1 WHERE _id=? AND revision=? AND isDeleted=1 AND purging=0",
          id,
          i.revision,
        ),
      ),
      db.sql(
        "INSERT INTO purge_assets(issue,publicId) SELECT issue,publicId FROM evidence WHERE issue=?",
        id,
      ),
    );
  for (const { publicId } of await db.rows(
    "SELECT publicId FROM purge_assets WHERE issue=? AND done=0 LIMIT 8",
    id,
  )) {
    const r = await fetch(base + "/image/destroy", {
      method: "POST",
      redirect: "manual",
      body: new URLSearchParams(
        sign(env, {
          public_id: publicId,
          timestamp: Math.floor(Date.now() / 1000),
        }),
      ),
      signal: AbortSignal.timeout(8000),
    });
    check(
      r.ok && ["ok", "not found"].includes((await r.json()).result),
      502,
      "Deletion pending. Retry purge.",
    );
    await db
      .sql(
        "UPDATE purge_assets SET done=1 WHERE issue=? AND publicId=?",
        id,
        publicId,
      )
      .run();
  }
  check(
    !(await db.count("purge_assets WHERE issue=? AND done=0", id)),
    409,
    "Partial purge. Retry to continue.",
  );
  await db.batch(
    db.guard(
      db.sql(
        "DELETE FROM issues WHERE _id=? AND purging=1 AND isDeleted=1",
        id,
      ),
    ),
  );
  return { message: "Issue permanently deleted", purgedImages: items.length };
}
