import { MongoClient, BSON } from "mongodb";
import { readFileSync } from "node:fs";
import { parse } from "dotenv";
export function config() {
  return parse(
    readFileSync(process.env.DISHA_ENV || "../../DISHA/backend/.env"),
  );
}
export async function snapshot() {
  const uri = config().MONGO_URI;
  if (!/^mongodb:\/\/(localhost|127\.0\.0\.1)(:27017)?\//.test(uri))
    throw Error("Only local MongoDB permitted");
  const m = new MongoClient(uri, { serverSelectionTimeoutMS: 4000 });
  try {
    const db = m.db();
    const rows = {};
    for (const name of [
      "users",
      "communities",
      "issues",
      "rewards",
      "notifications",
      "rankings",
      "monthlyawards",
    ]) {
      rows[name] = await db
        .collection(name)
        .find({})
        .sort({ _id: 1 })
        .toArray();
    }
    return rows;
  } finally {
    await m.close();
  }
}
export const encode = (doc) => BSON.EJSON.stringify(doc, { relaxed: false });
