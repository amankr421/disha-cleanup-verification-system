import { Repo, omit, decode } from "../src/repo.js";
export const collections = [
  "users",
  "communities",
  "issues",
  "rewards",
  "notifications",
  "rankings",
  "monthlyawards",
];
// Input is an offline JSON representation with ObjectIds as hex strings and UTC ISO dates.
// No dynamic column from MongoDB is accepted without matching the installed schema.
export async function importSnapshot(
  binding,
  source,
  period = new Date().toISOString().slice(0, 7),
) {
  const db = new Repo(binding);
  const spec = await db.rows(
    "SELECT name,sql FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
  );
  const columns = new Map();
  for (const { name } of spec) {
    if (!/^[a-z_]+$/.test(name)) continue;
    columns.set(
      name,
      new Set(
        (await db.rows("PRAGMA table_info(" + name + ")")).map((c) => c.name),
      ),
    );
  }
  for (const table of collections)
    if (await db.count(table)) throw Error("Import requires an empty database");
  const ops = [];
  const add = (table, row) => {
    for (const key of Object.keys(row))
      if (!columns.get(table)?.has(key))
        throw Error("Unknown field " + table + "." + key);
    ops.push(db.insert(table, row));
  };
  const many = (table, fields, rows) =>
    rows?.forEach((v, pos) => add(table, { ...fields, pos, ...v }));
  const nullable = {
    users: ["lastMonthlyReset"],
    issues: [
      "rewardClawback.appliedBy",
      "communityClawback.appliedBy",
      "assignedAt",
      "assignedBy",
      "assignedTo",
      "assignedVolunteer",
      "assignmentMethod",
    ],
    rewards: ["relatedIssue"],
  };
  const optional = {
    users: ["stats.monthlyPoints"],
    issues: ["isDeleted", "rewardClawback.reversedEntries"],
  };
  for (const collection of collections)
    for (const doc of source[collection]) {
      for (const field of [
        ...(nullable[collection] || []),
        ...(optional[collection] || []),
      ]) {
        const keys = field.split("."),
          key = keys.pop(),
          parent = keys.reduce((a, b) => a?.[b], doc);
        if (
          parent &&
          (parent[key] === null ||
            (parent[key] === undefined &&
              optional[collection]?.includes(field)))
        )
          add("import_shape", {
            collection,
            document: doc._id,
            field,
            wasNull: parent[key] === null,
          });
      }
    }
  const users = new Map(source.users.map((u) => [u._id, u]));
  for (const u of source.users) {
    const { stats, badges, communities, followers, following, ...base } = u;
    add("users", base);
    add("user_stats", { user: u._id, ...stats });
    if (stats.monthlyPoints > 0)
      add("period_points", {
        period,
        user: u._id,
        points: stats.monthlyPoints,
      });
    many("user_badges", { user: u._id }, badges);
  }
  for (const u of source.users)
    u.following?.forEach((followed, outgoing) => {
      const incoming = users.get(followed)?.followers?.indexOf(u._id);
      if (!(incoming >= 0)) throw Error("Follow mismatch");
      add("follows", { follower: u._id, followed, outgoing, incoming });
    });
  for (const c of source.communities) {
    const { members, stats, badges, regions, tags, ...base } = c,
      community = c._id;
    add("communities", base);
    add("community_stats", { community, ...stats });
    many(
      "members",
      { community },
      members.map((m) => ({
        ...m,
        userPos: users.get(m.user).communities.indexOf(community),
      })),
    );
    many("community_badges", { community }, badges);
    for (const [list, values] of Object.entries({ regions, tags }))
      many(
        "community_" + list,
        { community },
        values.map((value) => ({ value })),
      );
  }
  for (const x of source.issues) {
    const {
      location,
      beforeImage,
      afterImages,
      comments,
      statusHistory,
      taggedCommunities,
      upvotes,
      mlVerification,
      moderationOutcome,
      rewardClawback,
      rewardRestore,
      communityClawback,
      communityRestore,
      ...base
    } = x;
    const issue = x._id;
    add("issues", {
      ...base,
      ...omit(location, "coordinates"),
      ...location.coordinates,
    });
    many("evidence", { issue }, [beforeImage, ...afterImages]);
    many("comments", { issue }, comments);
    many("issue_history", { issue }, statusHistory);
    many("issue_tags", { issue }, taggedCommunities);
    many(
      "votes",
      { issue },
      upvotes.map((user) => ({ user })),
    );
    if (mlVerification) {
      add("verification", { issue, ...omit(mlVerification, "manualOverride") });
      if (mlVerification.manualOverride)
        add("overrides", { issue, ...mlVerification.manualOverride });
    }
    if (moderationOutcome) add("moderation", { issue, ...moderationOutcome });
    for (const [kind, v] of Object.entries({
      rewardClawback,
      rewardRestore,
      communityClawback,
      communityRestore,
    })) {
      if (!v) continue;
      const { reversedRewards, restoredRewards, reversedEntries, ...fields } =
        v;
      add("adjustments", { issue, kind, ...fields });
      many(
        "adjustment_rewards",
        { issue, kind },
        (reversedRewards || restoredRewards || []).map((reward) => ({
          reward,
        })),
      );
      many("reversal_entries", { issue }, reversedEntries);
    }
  }
  for (const t of ["notifications", "rewards", "monthlyawards"])
    for (const row of source[t]) add(t, row);
  const seen = new Set();
  for (const x of [...source.rankings].sort(
    (a, b) =>
      b.updatedAt.localeCompare(a.updatedAt) || b._id.localeCompare(a._id),
  )) {
    const { entityId, entityModel, entityType, scores, history, ...base } = x;
    if (!["user", "community"].includes(entityType))
      throw Error("Unknown ranking type");
    const key = entityType + entityId;
    add("rankings", {
      ...base,
      [entityType]: entityId,
      canonical: !seen.has(key),
    });
    seen.add(key);
    add("ranking_scores", { ranking: x._id, ...scores });
    many("ranking_history", { ranking: x._id }, history);
  }
  // Isolated target only. Do not enable any traffic until all chunks validate.
  let writes = 0;
  for (let i = 0; i < ops.length; i += 40)
    for (const item of await db.batch(ops.slice(i, i + 40)))
      writes += item.meta.rows_written;
  return writes;
}
export async function exportSnapshot(binding) {
  const db = new Repo(binding),
    result = {};
  for (const t of collections)
    result[t] = (await db.rows("SELECT * FROM " + t + " ORDER BY _id")).map(
      decode,
    );
  for (const u of result.users) {
    delete u.sessionVersion;
  }
  await db.users(result.users);
  await db.communities(result.communities);
  await db.issues(result.issues);
  await db.related(result.rankings, [
    ["ranking_scores", "ranking", "scores", "one"],
    ["ranking_history", "ranking", "history", null, "pos"],
  ]);
  for (const r of result.rankings) {
    r.entityType = r.user ? "user" : "community";
    r.entityId = r.user || r.community;
    r.entityModel = r.user ? "User" : "Community";
    delete r.canonical;
    delete r.user;
    delete r.community;
  }
  // Use only on the frozen target. Live changes must supersede legacy shape metadata.
  const lookup = new Map(
    Object.entries(result).flatMap(([k, v]) =>
      v.map((row) => [k + row._id, row]),
    ),
  );
  for (const m of await db.rows("SELECT * FROM import_shape")) {
    const path = m.field.split("."),
      key = path.pop(),
      row = path.reduce((v, k) => v[k], lookup.get(m.collection + m.document));
    if (m.wasNull) row[key] = null;
    else delete row[key];
  }
  return result;
}
