// Local fixtures only. Requires samples.mjs and fixtures.mjs on the authorized snapshot.
import sharp from "sharp";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const get = (name) =>
  readFileSync(new URL("./.private/" + name + ".jpg", import.meta.url));
const dark = await sharp(get("6-1")).linear(0.008, 0).jpeg().toBuffer();
const blur = await sharp(await sharp(get("6-1")).resize(5, 5).png().toBuffer())
  .resize(320, 320)
  .jpeg()
  .toBuffer();
const crop = await sharp(get("6-0"))
  .resize(280, 280)
  .jpeg({ quality: 55 })
  .toBuffer();
const partial = await sharp(get("6-0"))
  .resize(320, 320)
  .composite([
    {
      input: await sharp(get("6-1"))
        .resize(320, 320)
        .extract({ left: 0, top: 0, width: 320, height: 190 })
        .toBuffer(),
      top: 0,
      left: 0,
    },
  ])
  .jpeg()
  .toBuffer();
const fixtures = [
  ["tree", "CLEAN", "original", "after"],
  ["tree reverse", "WORSE", "after", "original"],
  ["bank", "CLEAN", "6-0", "6-1"],
  ["bank reverse", "WORSE", "6-1", "6-0"],
  ["path", "CLEAN", "15-0", "15-1"],
  ["path reverse", "WORSE", "15-1", "15-0"],
  ["tree partial", "PART", "original", "partial"],
  ["bank partial", "PART", "6-0", partial],
  ["tree beach", "OTHER", "original", "other"],
  ["desert desk", "OTHER", "7-0", "4-1"],
  ["bank tree", "OTHER", "6-0", "after"],
  ["desk path", "OTHER", "2-0", "15-1"],
  ["tree reencoded", "SAME", "original", "reencoded"],
  ["bank crop", "SAME", "6-0", crop],
  ["tree blur", "BLUR", "original", "low"],
  ["dark", "BLUR", "6-0", dark],
  ["bank blur", "BLUR", "6-0", blur],
  ["tree identical", "SAME", "original", "original"],
  ["bank identical", "SAME", "6-0", "6-0"],
  ["desk objects", "UNSURE", "4-0", "4-1"],
  ["two beaches", "UNSURE", "6-0", "other"],
  ["field", "UNSURE", "7-0", "7-1"],
  ["field reverse", "UNSURE", "7-1", "7-0"],
  ["desk reverse", "UNSURE", "4-1", "4-0"],
];
export const pairs = [];
for (const [name, expected, ...items] of fixtures) {
  const images = items.map((x) => (typeof x === "string" ? get(x) : x));
  for (const image of images) {
    const m = await sharp(image).metadata();
    if (
      m.exif ||
      m.xmp ||
      m.iptc ||
      m.icc ||
      m.width > 448 ||
      m.height > 448 ||
      m.format !== "jpeg" ||
      image.length > 300000
    )
      throw Error("Invalid fixture");
  }
  pairs.push({
    name,
    expected,
    images,
    identical: images[0].equals(images[1]),
  });
}
if (process.argv[1]?.endsWith("evaluation.mjs"))
  console.log(
    "pairs",
    pairs.length,
    "identical",
    pairs.filter((x) => x.identical).length,
    "unique images",
    new Set(
      pairs.flatMap((x) =>
        x.images.map((y) => createHash("sha256").update(y).digest("hex")),
      ),
    ).size,
  );
