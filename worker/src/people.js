import {
  uid,
  now,
  check,
  decode,
  required,
  text,
  pick,
  stamped,
} from "./repo.js";
import { normalize } from "./auth.js";
import { grant, admin } from "./rewards.js";
import constants from "../../backend/src/utils/constants.js";
export function filters(q, fields, search) {
  const clauses = ["1"],
    params = [];
  for (const k of fields.split(" ").filter(Boolean))
    if (q[k] !== undefined && q[k] !== "") {
      clauses.push("t." + k + "=?");
      if (k.startsWith("is")) check(["true", "false"].includes(q[k]));
      params.push(k.startsWith("is") ? q[k] === "true" : q[k]);
    }
  if (q.search) {
    clauses.push(
      "(" +
        search
          .split(" ")
          .map((k) => "instr(lower(t." + k + "),lower(?))>0")
          .join(" OR ") +
        ")",
    );
    for (const k of search.split(" ")) params.push(text(q.search, 100));
  }
  return { clauses, params };
}
async function resolve(db, id) {
  return required(
    await db.one(
      "SELECT _id FROM users WHERE _id=? OR username=? OR (email=? AND json_extract(privacyPrefs,'$.showEmailOnProfile')=1) OR name=? ORDER BY _id=? DESC,username=? DESC LIMIT 1",
      id,
      id,
      id,
      id,
      id,
      id,
    ),
    "User",
  )._id;
}
const people = async (db, ids) => db.refs("users", ids, "name,username,avatar");
function preferences(b) {
  const out = {};
  for (const [k, keys] of Object.entries({
    notificationPrefs: "email inApp tagAlerts statusAlerts",
    privacyPrefs: "showEmailOnProfile showLocationOnProfile",
  })) {
    if (b[k] === undefined) continue;
    check(b[k] && typeof b[k] === "object");
    out[k] = pick(b[k], keys);
    check(Object.values(out[k]).every((v) => typeof v === "boolean"));
  }
  return out;
}
export function peopleRoutes(add) {
  add("get", "/users/search", null, async ({ db, q }) => {
    const term = String(q.username || "")
      .replace(/^@+/, "")
      .trim()
      .slice(0, 100);
    const rows = term
      ? await db.rows(
          "SELECT _id,name,username,avatar,role FROM users JOIN user_stats s ON s.user=_id WHERE isActive=1 AND (instr(lower(username),lower(?))=1 OR instr(lower(name),lower(?)) OR (json_extract(privacyPrefs,'$.showEmailOnProfile')=1 AND instr(lower(email),lower(?)))) ORDER BY totalPoints DESC,createdAt DESC LIMIT 8",
          term,
          term,
          term,
        )
      : [];
    await db.related(rows, [["user_stats", "user", "stats", "one"]]);
    return { data: rows, count: rows.length };
  });
  add(
    "get",
    "/users/:idOrUsername/profile",
    "optional",
    async ({ db, params, user }) => {
      const id = await resolve(db, params.idOrUsername),
        u = await db.user(id);
      const refs = await people(db, [...u.followers, ...u.following]);
      const groups = await db.refs(
        "communities",
        u.communities,
        "name,slug,avatar",
      );
      const data = pick(
        u,
        "_id name username avatar role bio stats badges createdAt privacyPrefs",
      );
      const own = id === user?._id;
      if (own || u.privacyPrefs?.showEmailOnProfile) data.email = u.email;
      if (own || u.privacyPrefs?.showLocationOnProfile !== false)
        data.location = u.location;
      if (own) data.notificationPrefs = u.notificationPrefs;
      const counts = await db.one(
        "SELECT count(*) FILTER(WHERE reporter=?) reportedCount,count(*) FILTER(WHERE status='verified') solvedCount,count(*) FILTER(WHERE status='rejected') rejectedCount FROM issues WHERE isPublic=1 AND isDeleted=0 AND (reporter=? OR assignedVolunteer=?)",
        id,
        id,
        id,
      );
      return {
        data: {
          ...data,
          communities: u.communities.map((k) => groups[k]),
          followers: u.followers.map((k) => refs[k]),
          following: u.following.map((k) => refs[k]),
          statsSummary: {
            ...counts,
            followersCount: u.followers.length,
            followingCount: u.following.length,
          },
        },
      };
    },
  );
  for (const kind of ["issues", "activity"])
    add(
      "get",
      "/users/:idOrUsername/" + kind,
      null,
      async ({ db, params, q }) => {
        const id = await resolve(db, params.idOrUsername);
        const predicate = "isDeleted=0 AND isPublic=1 AND ";
        if (kind === "issues") {
          const status =
            q.type === "solved"
              ? "verified"
              : q.type === "rejected"
                ? "rejected"
                : null;
          const rows = await db.rows(
            "SELECT * FROM issues WHERE " +
              predicate +
              (status
                ? "status=? AND (reporter=? OR assignedVolunteer=?)"
                : "reporter=?") +
              " ORDER BY updatedAt DESC,createdAt DESC LIMIT 40",
            ...(status ? [status, id, id] : [id]),
          );
          return { data: await db.populated(rows.map(decode)) };
        }
        const events = [];
        for (const [type, label] of [
          ["reported", "Reported an issue"],
          ["solved", "Solved issue verified"],
          ["rejected", "Cleanup attempt rejected"],
        ]) {
          const report = type === "reported";
          const rows = await db.rows(
            "SELECT i._id issueId,i.title,i." +
              (report ? "createdAt" : "updatedAt") +
              " AS at,m.source,m.reason FROM issues i LEFT JOIN moderation m ON m.issue=i._id WHERE " +
              predicate +
              (report
                ? "reporter=?"
                : "i.status=? AND (reporter=? OR assignedVolunteer=?)") +
              " ORDER BY at DESC LIMIT 12",
            ...(report
              ? [id]
              : [type === "solved" ? "verified" : "rejected", id, id]),
          );
          events.push(...rows.map((r) => ({ ...r, type, label })));
        }
        const comments = await db.rows(
          "SELECT issue issueId,title,max(c.createdAt) AS at,c.text comment FROM comments c JOIN issues i ON i._id=c.issue WHERE " +
            predicate +
            "c.user=? GROUP BY issue ORDER BY at DESC LIMIT 12",
          id,
        );
        events.push(
          ...comments.map((r) => ({
            ...r,
            type: "comment",
            label: "Commented on an issue",
          })),
        );
        return {
          data: events.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30),
        };
      },
    );
  for (const verb of ["post", "delete"])
    add(
      verb,
      "/users/:idOrUsername/follow",
      true,
      async ({ db, user, params }) => {
        const target = await resolve(db, params.idOrUsername);
        check(user._id !== target, 400, "You cannot follow yourself");
        await db
          .sql(
            verb === "post"
              ? "INSERT OR IGNORE INTO follows VALUES(?,?,?,?)"
              : "DELETE FROM follows WHERE follower=? AND followed=?",
            user._id,
            target,
            ...(verb === "post" ? [Date.now(), Date.now()] : []),
          )
          .run();
        return {
          message: verb === "post" ? "Now following user" : "Unfollowed user",
          data: {
            followersCount: await db.count("follows WHERE followed=?", target),
            followingCount: await db.count("follows WHERE follower=?", target),
          },
        };
      },
    );
  for (const path of ["profile", "settings"])
    add("patch", "/users/" + path, true, async ({ db, user, body: b }) => {
      const updates = preferences(b);
      if (path === "profile") {
        if (b.username !== undefined) {
          updates.username = normalize(text(b.username, 24));
          check(updates.username.length >= 3);
        }
        if (b.name !== undefined) updates.name = text(b.name, 100);
        if (b.bio !== undefined) {
          check(typeof b.bio === "string" && b.bio.length <= 300);
          updates.bio = b.bio;
        }
        if (b.avatar !== undefined) {
          check(typeof b.avatar === "string" && b.avatar.length <= 2048);
          check(b.avatar === "" || /^https:\/\//.test(b.avatar));
          updates.avatar = b.avatar;
        }
        if (b.location !== undefined) {
          check(b.location && typeof b.location === "object");
          updates.location = pick(
            b.location,
            "city district region coordinates",
          );
        }
      }
      check(Object.keys(updates).length);
      await db
        .update("users", { ...updates, updatedAt: now() }, "_id=?", user._id)
        .run();
      const u = await db.user(user._id);
      return path === "profile"
        ? { data: u }
        : {
            message: "Settings updated",
            data: pick(u, "notificationPrefs privacyPrefs"),
          };
    });
  for (const adminMode of [false, true])
    add(
      "get",
      adminMode ? "/admin/communities" : "/communities",
      adminMode ? admin : null,
      async ({ db, q }) => {
        const { clauses, params } = filters(
          q,
          adminMode ? "type isVerified isActive" : "type",
          "name",
        );
        if (!adminMode) clauses.push("isPublic=1 AND isActive=1");
        if (q.region) {
          clauses.push(
            "EXISTS(SELECT 1 FROM community_regions WHERE community=t._id AND value=?)",
          );
          params.push(q.region);
        }
        const p = await db.page(
          "communities t JOIN community_stats s ON s.community=t._id",
          clauses.join(" AND "),
          params,
          adminMode ? "createdAt DESC" : "s.totalPoints DESC,t._id",
          q,
        );
        await db.communities(p.data, adminMode);
        const admins = await db.refs(
          "users",
          p.data.map((x) => x.admin),
          adminMode ? "name,email,role" : "name,avatar",
        );
        for (const x of p.data) x.admin = admins[x.admin];
        return p;
      },
    );
  async function community(db, key, populate = false) {
    const row = required(
      await db.one(
        "SELECT * FROM communities WHERE _id=? OR slug=? ORDER BY _id=? DESC LIMIT 1",
        key,
        key,
        key,
      ),
      "Community",
    );
    const [c] = await db.communities([decode(row)]);
    if (populate) {
      const users = await people(db, [
        c.admin,
        ...c.members.map((m) => m.user),
      ]);
      await db.related(Object.values(users), [
        ["user_stats", "user", "stats", "one"],
      ]);
      c.admin = users[c.admin];
      for (const m of c.members) m.user = users[m.user];
    }
    return c;
  }
  add("get", "/communities/:id", "optional", async ({ db, params, user }) => {
    const c = await community(db, params.id, true);
    check(
      (c.isActive && c.isPublic) ||
        user?.role === "platform_admin" ||
        c.members.some((m) => m.user._id === user?._id),
      404,
      "Community not found",
    );
    return { data: c };
  });
  add("post", "/communities", true, async ({ db, user, body: b }) => {
    const name = text(b.name, 120),
      id = user._id;
    const c = stamped({
      name,
      description: text(b.description, 1000),
      slug:
        name
          .toLowerCase()
          .replace(/\s+/g, "-")
          .replace(/[^\w-]/g, "") || uid(),
      type: b.type || "region_independent",
      isPublic: b.isPublic !== false,
      admin: id,
    });
    const ops = [
      db.insert("communities", c),
      db.insert("community_stats", { community: c._id, totalMembers: 1 }),
      db.insert("members", {
        _id: uid(),
        user: id,
        community: c._id,
        role: "admin",
        joinedAt: now(),
        pos: 0,
        userPos: Date.now(),
      }),
      db.sql(
        "UPDATE users SET role='community_admin',updatedAt=? WHERE _id=? AND role='user'",
        now(),
        id,
      ),
      db.insert("rankings", stamped({ community: c._id })),
    ];
    for (const k of ["regions", "tags"]) {
      const arr = b[k] || [];
      check(Array.isArray(arr) && arr.length <= 50);
      arr.forEach((v, pos) =>
        ops.push(
          db.insert("community_" + k, {
            community: c._id,
            pos,
            value: text(v, 120),
          }),
        ),
      );
    }
    await db.batch(ops);
    return { code: 201, data: await community(db, c._id) };
  });
  for (const op of ["join", "leave"])
    add(
      "post",
      "/communities/:id/" + op,
      true,
      async ({ db, user, params }) => {
        const id = params.id,
          u = user._id,
          c = required(
            await db.one("SELECT * FROM communities WHERE _id=?", id),
            "Community",
          );
        const member = await db.one(
          "SELECT 1 FROM members WHERE community=? AND user=?",
          id,
          u,
        );
        if (op === "join") {
          check(c.isActive && c.isPublic, 403, "Membership unavailable");
          check(!member, 400, "Already a member");
          await db.batch(
            db.insert("members", {
              _id: uid(),
              user: u,
              community: id,
              joinedAt: now(),
              role: "member",
              pos: Date.now(),
              userPos: Date.now(),
            }),
            db.sql(
              "UPDATE community_stats SET totalMembers=totalMembers+1 WHERE community=?",
              id,
            ),
            !(await db.count(
              "rewards WHERE user=? AND relatedCommunity=? AND type='community_join'",
              u,
              id,
            )) &&
              grant(db, {
                user: u,
                type: "community_join",
                points: constants.POINTS.COMMUNITY_JOIN,
                description: "Joined community: " + c.name,
                relatedCommunity: id,
              }).ops,
          );
        } else {
          check(
            c.admin !== u,
            400,
            "Admin cannot leave. Transfer ownership first.",
          );
          check(member, 400, "Not a member");
          await db.batch(
            db.guard(
              db.sql("DELETE FROM members WHERE community=? AND user=?", id, u),
            ),
            db.sql(
              "UPDATE community_stats SET totalMembers=max(0,totalMembers-1) WHERE community=?",
              id,
            ),
          );
        }
        return {
          data: await community(db, id),
          message:
            op === "join"
              ? "Joined community successfully"
              : "Left community successfully",
        };
      },
    );
  add("get", "/admin/users", admin, async ({ db, q }) => {
    const { clauses, params } = filters(q, "role isActive", "name email");
    const p = await db.page(
      "users t",
      clauses.join(" AND "),
      params,
      "createdAt DESC",
      q,
    );
    for (const x of p.data)
      for (const k of [
        "password",
        "verificationToken",
        "resetPasswordToken",
        "resetPasswordExpire",
        "sessionVersion",
        "googleId",
      ])
        delete x[k];
    await db.users(p.data);
    return p;
  });
  for (const table of ["users", "communities"])
    add(
      "patch",
      "/admin/" + table + "/:id",
      admin,
      async ({ db, params, user, body }) => {
        const v = pick(body, "isActive isVerified");
        for (const k in v) {
          check(["true", "false"].includes(String(v[k])));
          v[k] = String(v[k]) === "true";
        }
        if (table === "users" && body.role !== undefined) {
          check(Object.values(constants.ROLES).includes(body.role));
          v.role = body.role;
        }
        if (table === "users" && user._id === params.id)
          check(
            (!v.role || v.role === "platform_admin") && v.isActive !== false,
            400,
            "Cannot remove own admin access",
          );
        check(Object.keys(v).length);
        const update = db.update(
          table,
          { ...v, updatedAt: now() },
          "_id=?",
          params.id,
        );
        const [r] = await db.batch(
          update,
          table === "users" &&
            v.isActive === false &&
            db.sql(
              "UPDATE users SET sessionVersion=sessionVersion+1 WHERE _id=?",
              params.id,
            ),
        );
        check(r.meta.changes, 404, "Record not found");
        return {
          data:
            table === "users"
              ? await db.user(params.id)
              : await community(db, params.id, true),
        };
      },
    );
}
