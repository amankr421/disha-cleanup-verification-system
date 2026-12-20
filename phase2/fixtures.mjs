import sharp from "sharp";
import { writeFileSync } from "node:fs";
const base = ".private/";
const original = await sharp(base + "5-0.jpg")
  .resize(224, 448, { fit: "fill" })
  .jpeg()
  .toBuffer();
const after = await sharp(base + "5-1.jpg")
  .resize(224, 448, { fit: "fill" })
  .jpeg()
  .toBuffer();
const top = await sharp(after)
  .extract({ left: 0, top: 0, width: 224, height: 340 })
  .toBuffer();
const partial = await sharp(original)
  .composite([{ input: top, left: 0, top: 0 }])
  .jpeg()
  .toBuffer();
const blur = await sharp(after).resize(5, 10).png().toBuffer();
const low = await sharp(blur).resize(224, 448).jpeg({ quality: 12 }).toBuffer();
const other = await sharp(base + "1-1.jpg")
  .jpeg()
  .toBuffer();
for (const [name, data] of Object.entries({
  original,
  after,
  partial,
  low,
  other,
}))
  writeFileSync(base + name + ".jpg", data);
await sharp(original)
  .modulate({ brightness: 1.12 })
  .jpeg({ quality: 65 })
  .toFile(base + "reencoded.jpg");
