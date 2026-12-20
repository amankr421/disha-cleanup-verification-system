// All identifiers below come from module constants, never from request fields.
export const uid = () => crypto.randomUUID().replaceAll("-", "").slice(0, 24);
export const now = () => new Date().toISOString();
export const check = (ok, status = 400, message = "Invalid input") => {
  if (!ok) throw Object.assign(new Error(message), { publicStatus: status });
};
export const required = (x, label = "Record") => {
  check(x, 404, label + " not found");
  return x;
};
export const text = (x, max = 200) => {
  check(typeof x === "string" && x.trim() && x.length <= max);
  return x.trim();
};
export const pick = (x, keys) =>
  Object.fromEntries(
    keys
      .split(" ")
      .filter((k) => x?.[k] !== undefined)
      .map((k) => [k, x[k]]),
  );
export const omit = (x, ...keys) =>
  Object.fromEntries(
    Object.entries(x).filter(([k, v]) => !keys.includes(k) && v != null),
  );
export const paging = (q, def = 20) => {
  const limit = Math.min(100, Math.max(1, parseInt(q.limit) || def)),
    page = Math.max(1, Math.min(1000000, parseInt(q.page) || 1));
  return { page, limit, offset: (page - 1) * limit };
};
export const pageResult = (data, total, { page, limit }) => ({
  data,
  total,
  count: data.length,
  page,
  pages: Math.ceil(total / limit),
});
export const stamped = (fields, date = now()) => ({
  _id: uid(),
  createdAt: date,
  updatedAt: date,
  ...fields,
});
const encode = (x) =>
  x == null
    ? null
    : typeof x === "boolean"
      ? +x
      : typeof x === "object"
        ? JSON.stringify(x)
        : x;
const flags = new Set(
  "isVerified isActive isRead isDeleted isPublic isAccepted overridden applied garbageDetected cleanAreaConfirmed".split(
    " ",
  ),
);
const json = new Set(
  "notificationPrefs privacyPrefs location data badge".split(" "),
);
export function decode(row) {
  return Object.fromEntries(
    Object.entries(row)
      .filter(([, x]) => x != null)
      .map(([k, x]) => [
        k,
        json.has(k) ? JSON.parse(x) : flags.has(k) ? !!x : x,
      ]),
  );
}
export class Repo {
  constructor(db) {
    this.db = db;
  }
  sql(s, ...p) {
    return this.db.prepare(s).bind(...p.map(encode));
  }
  one(s, ...p) {
    return this.sql(s, ...p).first();
  }
  async rows(s, ...p) {
    return (await this.sql(s, ...p).all()).results;
  }
  async count(s, ...p) {
    return (await this.one("SELECT count(*) n FROM " + s, ...p)).n;
  }
  insert(table, obj, mode = "INSERT") {
    const keys = Object.keys(obj);
    return this.sql(
      mode +
        " INTO " +
        table +
        " (" +
        keys.join(",") +
        ") VALUES (" +
        keys.map(() => "?") +
        ")",
      ...Object.values(obj),
    );
  }
  update(table, values, where, ...args) {
    const keys = Object.keys(values);
    check(keys.length);
    return this.sql(
      "UPDATE " +
        table +
        " SET " +
        keys.map((k) => k + "=?").join(",") +
        " WHERE " +
        where,
      ...Object.values(values),
      ...args,
    );
  }
  // changes() is connection-local within one transactional D1 batch.
  guard(stmt) {
    return [
      stmt,
      this.sql("INSERT INTO write_guard VALUES(changes())"),
      this.sql("DELETE FROM write_guard"),
    ];
  }
  batch(...stmts) {
    return this.db.batch(stmts.flat(Infinity).filter(Boolean));
  }
  async page(from, where, params, order, q, def) {
    const p = paging(q, def);
    const [a, b] = await this.batch(
      this.sql("SELECT count(*) n FROM " + from + " WHERE " + where, ...params),
      this.sql(
        "SELECT t.* FROM " +
          from +
          " WHERE " +
          where +
          " ORDER BY " +
          order +
          " LIMIT ? OFFSET ?",
        ...params,
        p.limit,
        p.offset,
      ),
    );
    return pageResult(b.results.map(decode), a.results[0].n, p);
  }
  async related(rows, specs) {
    if (!rows.length) return rows;
    const ids = rows.map((r) => r._id);
    const index = new Map(rows.map((r) => [r._id, r]));
    const results = await this.batch(
      specs.map(([table, fk, , , order]) =>
        this.sql(
          "SELECT * FROM " +
            table +
            " WHERE " +
            fk +
            " IN (SELECT value FROM json_each(?))" +
            (order ? " ORDER BY " + order : ""),
          ids,
        ),
      ),
    );
    specs.forEach(([, fk, field, mode], i) => {
      for (const row of rows)
        if (mode !== "one" && mode !== "adjust") row[field] = [];
      for (const child of results[i].results) {
        const parent = index.get(child[fk]),
          v = omit(decode(child), fk, "pos", "userPos");
        if (mode === "one") parent[field] = v;
        else if (mode === "adjust") parent[v.kind] = omit(v, "kind");
        else parent[field].push(typeof mode === "function" ? mode(v) : v);
      }
    });
    return rows;
  }
  async users(rows) {
    return this.related(rows, [
      ["user_stats", "user", "stats", "one"],
      ["user_badges", "user", "badges", null, "pos"],
      ["members", "user", "communities", (v) => v.community, "userPos"],
      ["follows", "followed", "followers", (v) => v.follower, "incoming"],
      ["follows", "follower", "following", (v) => v.followed, "outgoing"],
    ]);
  }
  async communities(rows, withMembers = true) {
    return this.related(rows, [
      ["community_stats", "community", "stats", "one"],
      ["community_badges", "community", "badges", null, "pos"],
      ["community_tags", "community", "tags", (v) => v.value, "pos"],
      ["community_regions", "community", "regions", (v) => v.value, "pos"],
      ...(withMembers
        ? [["members", "community", "members", null, "pos"]]
        : []),
    ]);
  }
  async issues(rows, full = true) {
    await this.related(rows, [
      ["evidence", "issue", "images", null, "pos"],
      ["issue_tags", "issue", "taggedCommunities", null, "pos"],
      ["issue_history", "issue", "statusHistory", null, "pos"],
      ["comments", "issue", "comments", null, "pos"],
      ["votes", "issue", "upvotes", (v) => v.user, "pos"],
      ["verification", "issue", "mlVerification", "one"],
      ["overrides", "issue", "override", "one"],
      ["moderation", "issue", "moderationOutcome", "one"],
      ...(full
        ? [
            ["adjustments", "issue", "adjust", "adjust"],
            ["adjustment_rewards", "issue", "links", null, "pos"],
            ["reversal_entries", "issue", "entries", null, "pos"],
          ]
        : []),
    ]);
    for (const x of rows) {
      x.location = {
        ...pick(x, "address city district region postalCode"),
        coordinates: pick(x, "lat lng"),
      };
      for (const k of [
        "address",
        "city",
        "district",
        "region",
        "postalCode",
        "lat",
        "lng",
        "revision",
        "purging",
      ])
        delete x[k];
      x.beforeImage = x.images.shift();
      x.afterImages = x.images;
      delete x.images;
      if (x.override) {
        (x.mlVerification ??= {}).manualOverride = x.override;
        delete x.override;
      }
      if (full) {
        if (x.rewardClawback)
          Object.assign(x.rewardClawback, {
            reversedEntries: x.entries,
            reversedRewards: x.links
              .filter((l) => l.kind === "rewardClawback")
              .map((l) => l.reward),
          });
        if (x.rewardRestore)
          x.rewardRestore.restoredRewards = x.links
            .filter((l) => l.kind === "rewardRestore")
            .map((l) => l.reward);
        delete x.links;
        delete x.entries;
      }
    }
    return rows;
  }
  async refs(table, ids, columns) {
    const keys = [...new Set(ids.filter(Boolean))];
    if (!keys.length) return {};
    return Object.fromEntries(
      (
        await this.rows(
          "SELECT _id," +
            columns +
            " FROM " +
            table +
            " WHERE _id IN (SELECT value FROM json_each(?))",
          keys,
        )
      ).map((r) => [r._id, decode(r)]),
    );
  }
  async populated(rows, admin = false, detail = false) {
    await this.issues(rows, admin);
    const people = await this.refs(
      "users",
      rows.flatMap((i) => [
        i.reporter,
        i.assignedVolunteer,
        ...i.comments.map((c) => c.user),
      ]),
      "name,username,avatar,role" + (admin ? ",email" : ""),
    );
    const groups = await this.refs(
      "communities",
      rows.flatMap((i) => [
        i.assignedTo,
        ...i.taggedCommunities.map((t) => t.community),
      ]),
      "name,slug,avatar,admin",
    );
    if (detail && rows.length)
      await this.related(Object.values(people), [
        ["user_stats", "user", "stats", "one"],
      ]);
    for (const x of rows) {
      // Match the detail view. Public API clients must not bypass the UI's location policy.
      const viewer = this.viewer;
      if (
        !admin &&
        !(
          viewer &&
          x.assignedVolunteer &&
          (viewer._id === x.reporter ||
            viewer._id === x.assignedVolunteer ||
            ["ngo", "platform_admin"].includes(viewer.role) ||
            (viewer.role === "community_admin" &&
              x.taggedCommunities.some(
                (t) => groups[t.community]?.admin === viewer._id,
              )))
        )
      ) {
        x.location = pick(x.location, "city district region");
      }
      x.reporter = people[x.reporter];
      if (x.assignedVolunteer)
        x.assignedVolunteer = people[x.assignedVolunteer];
      if (x.assignedTo) x.assignedTo = groups[x.assignedTo];
      for (const t of x.taggedCommunities) t.community = groups[t.community];
      for (const c of x.comments) c.user = people[c.user];
    }
    return rows;
  }
  async issue(id, admin = false) {
    const row = required(
      await this.one(
        "SELECT * FROM issues WHERE _id=?" +
          (admin ? "" : " AND isDeleted=0 AND isPublic=1"),
        id,
      ),
      "Issue",
    );
    return (await this.populated([decode(row)], admin, true))[0];
  }
  async user(id) {
    const u = required(
      await this.one("SELECT * FROM users WHERE _id=?", id),
      "User",
    );
    const [record] = await this.users([safeUser(u)]);
    if (u.isActive && u.role !== "platform_admin") {
      const rank = await this.one(
        `SELECT rank,monthlyRank FROM (
 SELECT user,row_number() OVER(ORDER BY totalPoints DESC,user) rank,
 row_number() OVER(ORDER BY monthlyPoints DESC,user) monthlyRank FROM user_stats JOIN users ON user=_id
 WHERE isActive=1 AND role!='platform_admin') WHERE user=?`,
        id,
      );
      Object.assign(record.stats, rank);
    }
    return record;
  }
}
export const safeUser = (u) =>
  omit(
    decode(u),
    "password",
    "verificationToken",
    "resetPasswordToken",
    "resetPasswordExpire",
    "googleId",
    "sessionVersion",
  );
export const notification = (db, recipient, type, title, message, data) =>
  db.insert(
    "notifications",
    stamped({ recipient, type, title, message, data }),
  );
