// Private migration utility, run from worker/ on the owner's Windows account.
import { MongoClient, BSON } from "mongodb";
import { parse } from "dotenv";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { isDeepStrictEqual } from "node:util";
import { gzipSync, gunzipSync } from "node:zlib";
import { collections } from "./conversion.mjs";
export function ensure(ok, message) {
  if (!ok) throw Error(message);
}
export const config = () =>
  parse(readFileSync(process.env.DISHA_ENV || "../../DISHA/backend/.env"));
export function dpapi(data, unseal = false) {
  const command = `$ErrorActionPreference='Stop';$m=[IO.MemoryStream]::new();[Console]::OpenStandardInput().CopyTo($m);$out=[Security.Cryptography.ProtectedData]::${unseal ? "Unprotect" : "Protect"}($m.ToArray(),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser);[Console]::OpenStandardOutput().Write($out,0,$out.Length)`;
  return execFileSync(
    "pwsh",
    ["-NoProfile", "-NonInteractive", "-Command", command],
    {
      input: data,
      maxBuffer: 128 * 1024 * 1024,
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
    },
  );
}
async function snapshot() {
  const uri = config().MONGO_URI;
  ensure(
    /^mongodb:\/\/(localhost|127\.0\.0\.1)(:27017)?\//.test(uri),
    "Local source required",
  );
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  try {
    const db = client.db(),
      names = (await db.listCollections({}, { nameOnly: true }).toArray())
        .map((t) => t.name)
        .sort();
    ensure(
      isDeepStrictEqual(names, [...collections].sort()),
      "Source collection set changed",
    );
    const data = {};
    for (const name of collections) {
      const c = db.collection(name);
      data[name] = (
        await c.find({}, { raw: true }).sort({ _id: 1 }).toArray()
      ).map((b) => Buffer.from(b).toString("base64"));
    }
    return data;
  } finally {
    await client.close();
  }
}
export function unpack(path) {
  const data = JSON.parse(
    gunzipSync(dpapi(readFileSync(path), true)).toString(),
  );
  ensure(data.version === 1, "Unsupported archive");
  return data;
}
export function documents(archive) {
  const source = Object.fromEntries(
    collections.map((k) => [
      k,
      archive.bson[k].map((b) => BSON.deserialize(Buffer.from(b, "base64"))),
    ]),
  );
  return JSON.parse(JSON.stringify(source));
}
export async function stable(archive) {
  ensure(
    isDeepStrictEqual(await snapshot(), archive.bson),
    "MongoDB changed. Stop and take a fresh backup.",
  );
}
export async function backup() {
  const archive = {
    version: 1,
    created: new Date().toISOString(),
    bson: await snapshot(),
  };
  const dir = ".private/backups";
  mkdirSync(dir, { recursive: true });
  const path =
    dir + "/mongo-" + archive.created.replace(/[:.]/g, "-") + ".bson.gz.dpapi";
  writeFileSync(path, dpapi(gzipSync(JSON.stringify(archive))), {
    flag: "wx",
    mode: 0o600,
  });
  const saved = unpack(path);
  ensure(isDeepStrictEqual(archive, saved), "Backup round trip failed");
  await stable(saved);
  const data = documents(saved);
  const counts = Object.fromEntries(
    collections.map((k) => [k, data[k].length]),
  );
  console.log("Encrypted backup and second read match", path, counts);
  return path;
}
