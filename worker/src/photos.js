import { Buffer } from "node:buffer";
const cap = 300000;
function requireImage(ok) {
  if (!ok) throw Error("image");
}
// Only Cloudinary-derived JPEGs. Reject extra metadata or appended bytes, including between scans.
export function jpeg(bytes) {
  const b = Buffer.from(bytes);
  requireImage(b.length <= cap && b.length > 4 && b.readUInt16BE(0) === 0xffd8);
  let frame = false,
    scan = false,
    p = 2;
  while (p < b.length) {
    requireImage(b[p++] === 255);
    while (b[p] === 255) p++;
    const m = b[p++];
    if (m === 217) {
      requireImage(frame && scan && p === b.length);
      return b;
    }
    const n = b.readUInt16BE(p);
    requireImage(n >= 2 && p + n <= b.length);
    if (m === 224)
      requireImage(n === 16 && b.toString("latin1", p + 2, p + 7) === "JFIF\0");
    else if (m === 192 || m === 194) {
      requireImage(!frame && n >= 8);
      for (const dim of [b.readUInt16BE(p + 3), b.readUInt16BE(p + 5)])
        requireImage(dim > 0 && dim <= 448);
      frame = true;
    } else requireImage([196, 218, 219, 221].includes(m));
    p += n;
    if (m === 218) {
      requireImage(frame);
      scan = true;
      while (true) {
        p = b.indexOf(255, p);
        requireImage(p >= 0);
        if (b[p + 1] !== 0 && !(b[p + 1] >= 208 && b[p + 1] <= 215)) break;
        p += 2;
      }
    }
  }
  throw Error("image");
}
export function source(cloud, { url, publicId, pos }) {
  requireImage(typeof cloud === "string" && /^[a-z0-9_-]{1,64}$/i.test(cloud));
  const root = "https://res.cloudinary.com/" + cloud + "/image/upload/";
  requireImage(
    typeof url === "string" && url.startsWith(root) && url.length <= 512,
  );
  const path = url.slice(root.length);
  const match =
    /^v[0-9]+\/(disha\/issues\/(before|after)\/[\w-]+)\.(?:png|jpe?g|webp)$/i.exec(
      path,
    );
  requireImage(
    match &&
      match[0] === path &&
      match[1] === publicId &&
      match[2] === (pos === 0 ? "before" : "after"),
  );
  return root + "c_limit,w_448,h_448,f_jpg,q_82,fl_strip_profile/" + path;
}
export async function photo(cloud, row, request = fetch) {
  const path = source(cloud, row);
  const fetchOnce = () =>
    request(path, {
      redirect: "manual",
      signal: AbortSignal.timeout(5500),
    });
  let r = await fetchOnce();
  if ([404, 420, 423, 503].includes(r.status)) {
    await r.body?.cancel();
    await new Promise((resolve) => setTimeout(resolve, 500));
    r = await fetchOnce();
  }
  if (r.status !== 200) throw Error("http-" + r.status);
  requireImage(
    r.status === 200 &&
      r.headers.get("content-type")?.split(";")[0] === "image/jpeg" &&
      Number(r.headers.get("content-length")) <= cap,
  );
  let total = 0;
  const parts = [];
  for await (const chunk of r.body) {
    total += chunk.byteLength;
    requireImage(total <= cap);
    parts.push(chunk);
  }
  return jpeg(Buffer.concat(parts));
}
