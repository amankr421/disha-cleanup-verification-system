import { waitUntil } from "cloudflare:workers";
import { createHash } from "node:crypto";
import { mail } from "./jobs.js";
const digest = (token) => createHash("sha256").update(token).digest("hex");
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { DurableObject } from "cloudflare:workers";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { check, uid, now, text, stamped, omit } from "./repo.js";
const jwks = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);
// Private RPC only. No public hash or room subscription endpoints.
export class Auth extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS rate (kind TEXT PRIMARY KEY,start INTEGER,n INTEGER)",
    );
  }
  allow(kind, max) {
    const start = Math.floor(Date.now() / 900000);
    const [row] = this.sql.exec(
      "INSERT INTO rate VALUES(?,?,1) ON CONFLICT(kind) DO UPDATE SET n=CASE WHEN rate.start=excluded.start THEN rate.n+1 ELSE 1 END,start=excluded.start RETURNING n",
      kind,
      start,
    );
    return row.n <= max;
  }
  compare(password, hash) {
    if (!this.allow("compare", 12)) return null;
    // A missing account must not short-circuit the expensive check.
    if (!hash) {
      bcrypt.hashSync(password, 12);
      return false;
    }
    if (!/^\$2[aby]\$12\$/.test(hash)) return false;
    return bcrypt.compareSync(password, hash);
  }
  hash(password) {
    if (!this.allow("hash", 6)) return null;
    return bcrypt.hashSync(password, 12);
  }
}
export function limited(x) {
  check(x !== null, 429, "Too many attempts. Try again later.");
  return x;
}
export const object = (env, name) => env.AUTH.get(env.AUTH.idFromName(name));
const account = (env, key) => object(env, "account:" + key.toLowerCase());
const secret = (env) => {
  check(env.JWT_SECRET?.length >= 32, 503, "Authentication is not configured");
  return env.JWT_SECRET;
};
export async function actor(db, env, header) {
  check(header?.startsWith("Bearer "), 401, "Not authorized, no token");
  const key = secret(env);
  let payload;
  try {
    payload = jwt.verify(header.slice(7), key, {
      algorithms: ["HS256"],
      issuer: "disha",
      audience: "disha-web",
    });
  } catch {
    check(false, 401, "Token invalid or expired");
  }
  const u = await db.one(
    "SELECT _id,name,username,email,role,sessionVersion FROM users WHERE _id=? AND isActive=1",
    payload.id,
  );
  check(
    u && payload.version === u.sessionVersion,
    401,
    "Inactive account or expired session",
  );
  return u;
}
const validatePassword = (p) => {
  check(
    typeof p === "string" &&
      p.length >= 6 &&
      new TextEncoder().encode(p).length <= 72,
    400,
    "Use at least 6 characters and at most 72 UTF-8 bytes",
  );
  return p;
};
export const normalize = (name) =>
  name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24);
async function createUser(db, fields, requested) {
  const base = normalize(requested || fields.email.split("@")[0]);
  let username = base.length < 3 ? "user_" + uid().slice(-6) : base;
  if (await db.one("SELECT 1 FROM users WHERE username=?", username)) {
    check(!requested, 400, "Username is already taken");
    const taken = new Set(
      (
        await db.rows(
          "SELECT username FROM users WHERE substr(username,1,3)=? LIMIT 500",
          username.slice(0, 3),
        )
      ).map((x) => x.username),
    );
    for (let i = 1; taken.has(username); i++)
      username = base.slice(0, 24 - String(i).length) + i;
  }
  const user = stamped({ ...fields, username });
  await db.batch(
    db.insert("users", user),
    db.insert("user_stats", { user: user._id }),
    db.insert("rankings", stamped({ user: user._id })),
    fields.verificationToken &&
      db.insert("mail_queue", { user: user._id, createdAt: user.createdAt }),
  );
  return user._id;
}
async function session(db, env, id, expected) {
  const row = await db.one(
    "SELECT sessionVersion FROM users WHERE _id=? AND isActive=1",
    id,
  );
  check(
    row && (expected === undefined || expected === row.sessionVersion),
    401,
    "Login failed",
  );
  const token = jwt.sign({ id, version: row.sessionVersion }, secret(env), {
    expiresIn: env.JWT_EXPIRE || "7d",
    issuer: "disha",
    audience: "disha-web",
    algorithm: "HS256",
  });
  const u = await db.user(id);
  return {
    token,
    user: {
      ...omit(u, "followers", "following"),
      followersCount: u.followers.length,
      followingCount: u.following.length,
    },
  };
}
export function authRoutes(add) {
  add("post", "/auth/forgot-password", null, async ({ db, env, body }) => {
    check(
      env.SMTP_HOST && env.SMTP_PASS && env.SMTP_USER,
      503,
      "Password recovery requires configured email delivery.",
    );
    const email = text(body.email, 254).toLowerCase();
    const result = {
      message: "If an eligible account exists, a reset link will be sent.",
    };
    if (!(await account(env, email).allow("recovery", 3))) return result;
    const token = uid() + uid();
    const r = await db
      .update(
        "users",
        {
          resetPasswordToken: digest(token),
          resetPasswordExpire: new Date(Date.now() + 900000).toISOString(),
        },
        "email=? AND isActive=1 AND password IS NOT NULL",
        email,
      )
      .run();
    if (r.meta.changes)
      waitUntil(
        mail(env, email, token, true).catch(() =>
          console.warn("Password reset mail failed"),
        ),
      );
    return result;
  });
  add("post", "/auth/reset-password", null, async ({ db, env, body }) => {
    const hash = digest(text(body.token, 48));
    const where =
      "resetPasswordToken=? AND resetPasswordExpire>? AND isActive=1";
    const u = await db.one(
      "SELECT _id,email FROM users WHERE " + where,
      hash,
      now(),
    );
    check(u, 400, "Invalid or expired reset link");
    const password = limited(
      await account(env, u.email).hash(validatePassword(body.password)),
    );
    await db.batch(
      db.guard(
        db.sql(
          "UPDATE users SET password=?,sessionVersion=sessionVersion+1,resetPasswordToken=NULL,resetPasswordExpire=NULL,updatedAt=? WHERE _id=? AND " +
            where,
          password,
          now(),
          u._id,
          hash,
          now(),
        ),
      ),
    );
    return { message: "Password reset. Sign in again." };
  });
  for (const action of ["login", "register"])
    add("post", "/auth/" + action, null, async ({ db, env, body: b }) => {
      secret(env);
      const email = text(b.email, 254).toLowerCase();
      check(
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
          typeof b.password === "string" &&
          b.password.length <= 1024,
      );
      const u = await db.one(
          "SELECT _id,password,isActive,sessionVersion FROM users WHERE email=?",
          email,
        ),
        auth = account(env, email);
      if (action === "login") {
        check(
          limited(await auth.compare(b.password, u?.password)) && u?.isActive,
          401,
          "Invalid credentials",
        );
        await db
          .sql(
            "UPDATE users SET lastLogin=?,updatedAt=? WHERE _id=?",
            now(),
            now(),
            u._id,
          )
          .run();
        return session(db, env, u._id, u.sessionVersion);
      }
      check(!u, 400, "Email already registered");
      const name = text(b.name, 100),
        password = limited(await auth.hash(validatePassword(b.password)));
      const id = await createUser(
        db,
        { email, name, password, verificationToken: uid() + uid() },
        b.username ? text(b.username, 24) : null,
      );
      return {
        code: 201,
        message: env.SMTP_PASS
          ? "Registration successful. Please verify your email."
          : "Registration successful. Email verification is currently unavailable.",
        ...(await session(db, env, id)),
      };
    });
  add("post", "/auth/google", null, async ({ db, env, body }) => {
    secret(env);
    check(env.GOOGLE_CLIENT_ID, 503, "Google sign-in is not configured");
    let profile;
    try {
      profile = (
        await jwtVerify(body.credential, jwks, {
          audience: env.GOOGLE_CLIENT_ID,
          issuer: ["https://accounts.google.com", "accounts.google.com"],
          algorithms: ["RS256"],
          requiredClaims: ["sub", "exp", "email"],
        })
      ).payload;
    } catch {
      check(false, 401, "Invalid Google credential");
    }
    check(profile.email_verified === true, 401, "Google email not verified");
    const email = text(profile.email, 254).toLowerCase(),
      googleId = text(profile.sub),
      avatar = profile.picture || "";
    const u = await db.one(
      "SELECT _id,googleId,email,isActive,avatar FROM users WHERE googleId=? OR email=? ORDER BY googleId IS NOT NULL DESC LIMIT 1",
      googleId,
      email,
    );
    if (!u)
      return session(
        db,
        env,
        await createUser(db, {
          googleId,
          email,
          name: text(profile.name || email),
          avatar,
          isVerified: true,
        }),
      );
    check(
      u.isActive &&
        u.email === email &&
        (!u.googleId || u.googleId === googleId),
      401,
      "Google account mismatch",
    );
    check(
      u.googleId || email.endsWith("@gmail.com") || profile.hd,
      403,
      "Verified account linking required",
    );
    await db.batch(
      db.guard(
        db.update(
          "users",
          {
            googleId,
            isVerified: 1,
            avatar: u.avatar || avatar,
            lastLogin: now(),
            verificationToken: null,
            updatedAt: now(),
          },
          "_id=? AND (googleId IS NULL OR googleId=?)",
          u._id,
          googleId,
        ),
      ),
      db.sql("DELETE FROM mail_queue WHERE user=?", u._id),
    );
    return session(db, env, u._id);
  });
  add("get", "/auth/verify/:token", null, async ({ db, params }) => {
    const u = await db.one(
      "SELECT _id FROM users WHERE verificationToken=?",
      params.token,
    );
    check(u, 400, "Invalid verification token");
    await db.batch(
      db.guard(
        db.update(
          "users",
          { verificationToken: null, isVerified: true, updatedAt: now() },
          "verificationToken=?",
          params.token,
        ),
      ),
      db.sql("DELETE FROM mail_queue WHERE user=?", u._id),
    );
    return { message: "Email verified successfully" };
  });
  add("get", "/auth/me", true, async ({ db, user }) => ({
    user: await db.user(user._id),
  }));
  add(
    "patch",
    "/auth/change-password",
    true,
    async ({ db, user, env, body }) => {
      const u = await db.one(
          "SELECT password FROM users WHERE _id=?",
          user._id,
        ),
        auth = account(env, user.email);
      check(
        u.password &&
          typeof body.currentPassword === "string" &&
          body.currentPassword.length <= 1024,
        400,
        "Password change unavailable",
      );
      check(
        limited(await auth.compare(body.currentPassword, u.password)),
        401,
        "Current password is incorrect",
      );
      const password = limited(
        await auth.hash(validatePassword(body.newPassword)),
      );
      await db.batch(
        db.guard(
          db.update(
            "users",
            {
              password,
              sessionVersion: user.sessionVersion + 1,
              resetPasswordToken: null,
              resetPasswordExpire: null,
              updatedAt: now(),
            },
            "_id=? AND password=?",
            user._id,
            u.password,
          ),
        ),
      );
      return {
        message: "Password updated successfully",
        ...(await session(db, env, user._id, user.sessionVersion + 1)),
      };
    },
  );
}
