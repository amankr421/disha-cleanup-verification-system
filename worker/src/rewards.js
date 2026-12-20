import constants from "../../backend/src/utils/constants.js";
import {
  uid,
  now,
  stamped,
  notification,
  check,
  decode,
  paging,
  required,
} from "./repo.js";
const { POINTS, BADGE_THRESHOLDS } = constants;
export const resolution = (t) =>
  ["issue_resolved", "ml_verified_cleanup"].includes(t);
export function grant(
  db,
  {
    user,
    type,
    points,
    description,
    relatedIssue = null,
    relatedCommunity = null,
  },
  restore = false,
) {
  const reward = stamped({
    user,
    type,
    points,
    description,
    relatedIssue,
    relatedCommunity,
    badge: { earned: false },
  });
  return {
    id: reward._id,
    ops: [db.insert("rewards", reward), delta(db, user, points, type, restore)],
  };
}
export function delta(db, user, points, type, adjust = false) {
  const n = Math.sign(points),
    solved = resolution(type) ? n : 0,
    reported = ["issue_reported", "first_report"].includes(type) ? n : 0;
  const ops = [
    db.sql(
      "UPDATE user_stats SET totalPoints=max(0,totalPoints+?),issuesReported=max(0,issuesReported+?),cleanupsDone=max(0,cleanupsDone+?),issuesResolved=max(0,issuesResolved+?) WHERE user=?",
      points,
      reported,
      solved,
      solved,
      user,
    ),
    db.update("users", { updatedAt: now() }, "_id=?", user),
  ];
  if (!adjust) {
    const period = now().slice(0, 7);
    ops.push(
      db.sql(
        "INSERT INTO period_points(period,user,points) VALUES(?,?,?) ON CONFLICT(period,user) DO UPDATE SET points=points+excluded.points",
        period,
        user,
        points,
      ),
      db.sql(
        "UPDATE user_stats SET monthlyPoints=(SELECT points FROM period_points WHERE period=? AND user=?) WHERE user=?",
        period,
        user,
        user,
      ),
    );
  }
  if (adjust)
    ops.push(
      notification(
        db,
        user,
        "system",
        "Points adjusted",
        "Your points changed by " + points + " after issue moderation.",
        {},
      ),
    );
  for (const [type, min] of Object.entries(BADGE_THRESHOLDS)) {
    if (points < 0)
      ops.push(
        db.sql(
          "DELETE FROM user_badges WHERE user=? AND type=? AND (SELECT totalPoints FROM user_stats WHERE user=?)<?",
          user,
          type,
          user,
          min,
        ),
      );
    else {
      const id = uid(),
        name = type[0].toUpperCase() + type.slice(1) + " Activist";
      ops.push(
        db.sql(
          "INSERT OR IGNORE INTO user_badges(_id,user,type,name,description,awardedAt,pos) SELECT ?,user,?,?,?,?,? FROM user_stats WHERE user=? AND totalPoints>=?",
          id,
          type,
          name,
          "Earned " + min + " points",
          now(),
          Date.now(),
          user,
          min,
        ),
        db.sql(
          "INSERT INTO notifications(_id,recipient,type,title,message,data,createdAt,updatedAt) SELECT ?,user,'badge_earned','Badge earned',name,?,?,? FROM user_badges WHERE _id=?",
          uid(),
          { badge: name },
          now(),
          now(),
          id,
        ),
      );
    }
  }
  return ops;
}
export function communityPoints(db, community, n) {
  return community && n
    ? db.sql(
        "UPDATE community_stats SET totalPoints=max(0,totalPoints+?),cleanupsCompleted=max(0,cleanupsCompleted+?) WHERE community=?",
        n * POINTS.COMMUNITY_CLEANUP,
        n,
        community,
      )
    : null;
}
// Derive current ranks with indexed scores. Preserve historical ranking IDs and snapshots.
export async function board(
  db,
  q,
  group = false,
  monthly = false,
  target = null,
) {
  const { limit, offset } = paging(q, 50),
    key = group ? "community" : "user",
    table = group ? "communities" : "users";
  const criteria = ["t.isActive=1", group ? "1" : "t.role!='platform_admin'"];
  const args = [];
  if (q.region) {
    criteria.push(
      group
        ? "EXISTS(SELECT 1 FROM community_regions cr WHERE cr.community=t._id AND cr.value=?)"
        : "json_extract(t.location,'$.region')=?",
    );
    args.push(q.region);
  }
  const from =
    table +
    " t JOIN " +
    key +
    "_stats s ON s." +
    key +
    "=t._id LEFT JOIN rankings r ON r." +
    key +
    "=t._id AND r.canonical=1 WHERE " +
    criteria.join(" AND ");
  const projection = group
    ? "t.slug,t.type,t.isVerified"
    : "t.username,t.role,t.location,t.privacyPrefs";
  const sql =
    "SELECT t._id,t.name,t.avatar," +
    (group
      ? "(SELECT count(*) FROM members WHERE community=t._id)"
      : "(SELECT count(*)*5 FROM members WHERE user=t._id)") +
    " communityEngagement," +
    projection +
    ", r._id AS rid,r.region,r.regionRank,r.lastUpdated,r.createdAt,r.updatedAt, row_number() OVER (ORDER BY s.totalPoints DESC,t._id) globalRank" +
    (group
      ? ""
      : ",row_number() OVER (ORDER BY s.monthlyPoints DESC,t._id) monthlyRank") +
    " FROM " +
    from;
  const rows = await db.rows(
    "SELECT * FROM (" +
      sql +
      ") " +
      (target ? "WHERE _id=? " : "") +
      "ORDER BY " +
      (monthly ? "monthlyRank" : "globalRank") +
      " LIMIT ? OFFSET ?",
    ...args,
    ...(target ? [target] : []),
    limit,
    offset,
  );
  const entities = rows.map((r) => decode(r));
  if (group) await db.communities(entities, false);
  else
    await db.related(entities, [
      ["user_stats", "user", "stats", "one"],
      ["user_badges", "user", "badges", null, "pos"],
    ]);
  const data = entities.map((e) => {
    const {
      rid,
      globalRank,
      monthlyRank,
      region,
      regionRank,
      lastUpdated,
      createdAt,
      updatedAt,
      privacyPrefs,
      communityEngagement,
      ...entity
    } = e;
    if (privacyPrefs?.showLocationOnProfile === false) delete entity.location;
    const stats = entity.stats;
    stats.rank = globalRank;
    if (!group) stats.monthlyRank = monthlyRank;
    const scores = {
      communityEngagement,
      issuesResolved: group ? stats.issuesHandled : stats.issuesResolved,
      mlVerifiedCleanups: group ? stats.cleanupsCompleted : stats.cleanupsDone,
      participationFrequency: group
        ? stats.totalMembers
        : Math.min(100, stats.issuesReported),
      rewardPoints: stats.totalPoints,
      totalScore: stats.totalPoints,
      monthlyScore: stats.monthlyPoints || 0,
    };
    if (monthly) return { ...entity, entityId: e._id, monthlyRank, scores };
    return {
      _id: rid || e._id,
      entityId: entity,
      entityType: key,
      entityModel: group ? "Community" : "User",
      globalRank,
      monthlyRank,
      region,
      regionRank,
      lastUpdated,
      createdAt,
      updatedAt,
      scores,
    };
  });
  if (target && data[0])
    await db.related(data, [
      ["ranking_history", "ranking", "history", null, "pos"],
    ]);
  return { data, count: data.length, total: await db.count(from, ...args) };
}
export const admin = ["platform_admin"];
export function rewardRoutes(add) {
  for (const path of ["users", "communities", "monthly"])
    add("get", "/rankings/" + path, null, ({ db, q }) =>
      board(db, q, path === "communities", path === "monthly"),
    );
  add("get", "/rankings/users/:userId", null, async ({ db, params }) => ({
    data: required(
      (await board(db, {}, false, false, params.userId)).data[0],
      "Ranking",
    ),
  }));
  add("get", "/rankings/monthly-winners", null, async ({ db, q }) => {
    const { limit } = paging(q, 12);
    const data = (
      await db.rows(
        "SELECT * FROM monthlyawards WHERE (? IS NULL OR year=?) AND (? IS NULL OR month=?) ORDER BY year DESC,month DESC,rank LIMIT ?",
        q.year,
        q.year,
        q.month,
        q.month,
        3 * limit,
      )
    ).map(decode);
    const people = await db.refs(
        "users",
        data.map((x) => x.userId),
        "name,username,avatar",
      ),
      grouped = {};
    for (const x of data) {
      x.userId = people[x.userId];
      (grouped[x.year + "-" + String(x.month).padStart(2, "0")] ??= []).push(x);
    }
    return { data, count: data.length, grouped };
  });
  add("post", "/rankings/recompute", admin, async ({ db }) => {
    await db.batch(
      ["user", "community"].map((key) => {
        const table = key === "user" ? "users" : "communities",
          eligible = key === "user" ? " AND role!='platform_admin'" : "";
        return [
          db.sql(
            "INSERT OR IGNORE INTO rankings(_id," +
              key +
              ",createdAt,updatedAt) SELECT lower(hex(randomblob(12))),_id,?,? FROM " +
              table +
              " WHERE isActive=1" +
              eligible,
            now(),
            now(),
          ),
          db.sql(
            "WITH ranked AS (SELECT " +
              key +
              " id,row_number() OVER(ORDER BY totalPoints DESC," +
              key +
              ") n" +
              (key === "user"
                ? ",row_number() OVER(ORDER BY monthlyPoints DESC,user) m"
                : "") +
              " FROM " +
              key +
              "_stats JOIN " +
              table +
              " ON _id=" +
              key +
              " WHERE isActive=1" +
              eligible +
              ") UPDATE " +
              key +
              "_stats SET rank=ranked.n" +
              (key === "user" ? ",monthlyRank=ranked.m" : "") +
              " FROM ranked WHERE " +
              key +
              "=ranked.id",
          ),
          db.sql(
            "UPDATE rankings SET globalRank=s.rank," +
              (key === "user" ? "monthlyRank=s.monthlyRank," : "") +
              "lastUpdated=?,updatedAt=? FROM " +
              key +
              "_stats s WHERE rankings." +
              key +
              "=s." +
              key +
              " AND canonical=1",
            now(),
            now(),
          ),
        ];
      }),
    );
    return {
      users: await db.count(
        "users WHERE isActive=1 AND role!='platform_admin'",
      ),
      communities: await db.count("communities WHERE isActive=1"),
      message: "Rankings recomputed",
    };
  });
  add("get", "/rewards/my", true, async ({ db, user }) => ({
    data: (
      await db.rows(
        "SELECT * FROM rewards WHERE user=? ORDER BY createdAt DESC LIMIT 50",
        user._id,
      )
    ).map(decode),
  }));
  add("get", "/notifications", true, async ({ db, user, q }) => {
    const { limit, offset } = paging(q);
    return {
      data: (
        await db.rows(
          "SELECT * FROM notifications WHERE recipient=? ORDER BY createdAt DESC LIMIT ? OFFSET ?",
          user._id,
          limit,
          offset,
        )
      ).map(decode),
      unreadCount: await db.count(
        "notifications WHERE recipient=? AND isRead=0",
        user._id,
      ),
    };
  });
  for (const path of ["/:id/read", "/read-all"])
    add(
      "patch",
      "/notifications" + path,
      true,
      async ({ db, user, params }) => {
        await db
          .sql(
            "UPDATE notifications SET isRead=1,readAt=?,updatedAt=? WHERE recipient=? AND isRead=0 AND (? IS NULL OR _id=?)",
            now(),
            now(),
            user._id,
            params.id,
            params.id,
          )
          .run();
        return {};
      },
    );
}
