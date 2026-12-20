import { snapshot, config } from "./source.mjs";
import sharp from "sharp";
import { mkdirSync, writeFileSync } from "node:fs";
const root = ".private";
mkdirSync(root, { recursive: true });
const { issues } = await snapshot();
const pairs = issues.filter(
  (x) => !x.isDeleted && x.isPublic && x.afterImages.length,
);
const prefix =
  "https://res.cloudinary.com/" +
  config().CLOUDINARY_CLOUD_NAME +
  "/image/upload/";
const thumbs = [];
for (const [i, x] of pairs.entries()) {
  try {
    for (const [j, img] of [x.beforeImage, x.afterImages.at(-1)].entries()) {
      if (!img.url.startsWith(prefix)) throw Error("wrong host");
      const r = await fetch(img.url, {
        redirect: "error",
        signal: AbortSignal.timeout(12000),
      });
      if (!r.ok) throw Error("http " + r.status);
      const bytes = Buffer.from(await r.arrayBuffer());
      if (bytes.length > 10485760) throw Error("large");
      const photo = sharp(bytes, { limitInputPixels: 16000000 }).rotate();
      await photo
        .clone()
        .resize(448, 448, { fit: "inside" })
        .jpeg({ quality: 88 })
        .toFile(root + "/" + i + "-" + j + ".jpg");
      thumbs.push({
        input: await photo
          .clone()
          .resize(148, 110, { fit: "contain" })
          .jpeg()
          .toBuffer(),
        left: (i % 3) * 310 + j * 150,
        top: Math.floor(i / 3) * 118,
      });
    }
    console.log(i, x.status);
  } catch (e) {
    console.log(i, e.message.slice(0, 18));
  }
}
if (thumbs.length)
  await sharp({
    create: {
      width: 930,
      height: Math.ceil(pairs.length / 3) * 118,
      channels: 3,
      background: "#555",
    },
  })
    .composite(thumbs)
    .jpeg()
    .toFile(root + "/sheet.jpg");
