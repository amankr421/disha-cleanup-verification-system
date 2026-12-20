// Local provisioning only. Creates synthetic staging credentials, never imports accounts.
import { parse } from "dotenv";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
const random = (bytes = 32) => randomBytes(bytes).toString("hex");
const env = parse(
  readFileSync(process.env.DISHA_ENV || "../../DISHA/backend/.env"),
);
const secrets = { STAGING_KEY: random(), JWT_SECRET: random(48) };
for (const k of [
  "CLOUDINARY_CLOUD_NAME",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
]) {
  if (!env[k]) throw Error("Missing " + k);
  secrets[k] = env[k];
}
const id = random(12),
  date = new Date().toISOString(),
  password = random(18),
  email = "reviewer@example.invalid";
mkdirSync(".private", { recursive: true });
const write = (name, data) =>
  writeFileSync(".private/" + name, data, { flag: "wx", mode: 0o600 });
write("secrets.json", JSON.stringify(secrets));
write(
  "access.json",
  JSON.stringify({ key: secrets.STAGING_KEY, email, password }),
);
write(
  "seed.sql",
  `INSERT INTO users(_id,name,username,email,role,isVerified,password,createdAt,updatedAt) VALUES('${id}','Staging Reviewer','stgadmin','${email}','platform_admin',1,'${bcrypt.hashSync(password, 12)}','${date}','${date}');
INSERT INTO user_stats(user) VALUES('${id}');
INSERT INTO rankings(_id,user,createdAt,updatedAt) VALUES('${random(12)}','${id}','${date}','${date}');`,
);
