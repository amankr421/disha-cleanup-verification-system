import { advisory, attachAdvisories } from "./advisory.js";
import {
  check,
  uid,
  now,
  text,
  pick,
  decode,
  stamped,
  required,
  notification,
} from "./repo.js";
import { admin, grant, resolution, delta, communityPoints } from "./rewards.js";
import { filters } from "./people.js";
import { intent, evidence, canUpload, purge } from "./media.js";
import constants from "../../backend/src/utils/constants.js";
const { POINTS, ISSUE_STATUSES } = constants;
const privileged = ["platform_admin", "community_admin", "ngo"];
export const getIssue = async (db, id, deleted = false) =>
  required(
    await db.one(
      "SELECT * FROM issues WHERE _id=? AND purging=0" +
        (deleted ? "" : " AND isDeleted=0 AND isPublic=1"),
      id,
    ),
    "Issue",
  );
function history(db, issue, status, user, note) {
  return db.sql(
    "INSERT INTO issue_history(_id,issue,status,changedBy,changedAt,note,pos) SELECT ?,?,?,?,?,?,coalesce(max(pos),-1)+1 FROM issue_history WHERE issue=?",
    uid(),
    issue,
    status,
    user,
    now(),
    note,
    issue,
  );
}
function change(db, i, patch) {
  return db.guard(
    db.update(
      "issues",
      { ...patch, revision: i.revision + 1, updatedAt: now() },
      "_id=? AND revision=? AND purging=0",
      i._id,
      i.revision,
    ),
  );
}
function fanout(db, issue, type, title, message, group) {
  return db.sql(
    "INSERT INTO notifications(_id,recipient,type,title,message,data,createdAt,updatedAt) SELECT lower(hex(randomblob(12))),user,?,?,?,json_object('issueId',?,'communityId',community),?,? FROM members WHERE " +
      (group
        ? "community=?"
        : "community IN (SELECT community FROM issue_tags WHERE issue=?)"),
    type,
    title,
    message,
    issue,
    now(),
    now(),
    group || issue,
  );
}
async function list({ db, q, user }, mode) {
  const a = mode === "admin" || mode === "deleted";
  const { clauses, params } = filters(
    q,
    "status category",
    a
      ? "title description city region"
      : "title description city region address",
  );
  if (!a) clauses.push("t.isPublic=1 AND t.isDeleted=0");
  else if (mode === "deleted" || q.deletedOnly === "true")
    clauses.push("t.isDeleted=1");
  else if (q.includeDeleted !== "true") clauses.push("t.isDeleted=0");
  if (mode === "my") {
    clauses.push("reporter=?");
    params.push(user._id);
  }
  if (mode === "tagged") {
    clauses.push(
      "t._id IN (SELECT issue FROM issue_tags JOIN members USING(community) WHERE user=?)",
    );
    params.push(user._id);
  }
  if (q.city) {
    clauses.push("instr(lower(city),lower(?))>0");
    params.push(text(q.city));
  }
  if (q.lat !== undefined && q.lng !== undefined) {
    const lat = Number(q.lat),
      lng = Number(q.lng),
      km = Number(q.radius ?? 10);
    check(Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && km > 0 && km <= 20040);
    clauses.push(
      "lat BETWEEN ? AND ? AND sin(radians(lat))*sin(radians(?))+cos(radians(lat))*cos(radians(?))*cos(radians(lng-?))>=cos(?/6371.0088)",
    );
    params.push(lat - km / 110, lat + km / 110, lat, lat, lng, km);
  }
  const p = await db.page(
    "issues t",
    clauses.join(" AND "),
    params,
    "t.createdAt DESC,t._id DESC",
    q,
  );
  await db.populated(p.data, a);
  if (a) await attachAdvisories(db, p.data);
  return p;
}
async function report(ctx) {
  const { db, body: b, user } = ctx;
  const lat = Number(b.lat),
    lng = Number(b.lng);
  check(
    b.lat != null &&
      b.lng != null &&
      b.lat !== "" &&
      b.lng !== "" &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180,
  );
  const row = stamped({
    reporter: user._id,
    title: text(b.title, 250),
    description: text(b.description, 5000),
    lat,
    lng,
    category: b.category || "garbage",
    severity: b.severity || "medium",
  });
  for (const k of ["city", "district", "region", "address", "postalCode"])
    if (b[k]) row[k] = text(b[k], 500);
  let tags = b.taggedCommunities || [];
  if (typeof tags === "string") {
    try {
      tags = JSON.parse(tags);
    } catch {
      check(false);
    }
  }
  check(
    Array.isArray(tags) &&
      tags.length <= 25 &&
      tags.every((t) => typeof t === "string") &&
      new Set(tags).size === tags.length,
  );
  if (tags.length)
    check(
      (await db.count(
        "communities WHERE isActive=1 AND isPublic=1 AND _id IN (SELECT value FROM json_each(?))",
        tags,
      )) === tags.length,
    );
  const { row: img, consume } = await evidence(ctx),
    issue = row._id;
  await db.batch(
    consume,
    db.insert("issues", row),
    db.insert("evidence", { issue, pos: 0, ...img }),
    db.insert("verification", { issue, isVerified: 0 }),
    tags.map((community, pos) =>
      db.insert("issue_tags", {
        issue,
        community,
        pos,
        _id: uid(),
        taggedAt: now(),
      }),
    ),
    tags.length
      ? fanout(
          db,
          issue,
          "issue_tagged",
          "New Issue Tagged",
          "A new issue was tagged to your community: " + row.title,
        )
      : null,
    grant(db, {
      user: user._id,
      points: POINTS.ISSUE_REPORTED,
      type: "issue_reported",
      description: "Reported issue: " + row.title,
      relatedIssue: issue,
    }).ops,
  );
  return { code: 201, data: await db.issue(issue) };
}
async function assignment({ db, user, params }, claim) {
  const issue = params.id,
    i = await getIssue(db, issue),
    actor = user._id;
  check(
    ["pending", "in_progress"].includes(i.status),
    400,
    "Cannot change this claim",
  );
  if (claim) {
    check(
      await db.count("issue_tags WHERE issue=?", issue),
      400,
      "Issue was not tagged to any community",
    );
    const group = await db.one(
      "SELECT community FROM issue_tags t JOIN members m USING(community) JOIN communities c ON c._id=t.community WHERE issue=? AND m.user=? AND c.isActive=1 ORDER BY t.pos LIMIT 1",
      issue,
      actor,
    );
    check(
      group,
      403,
      "Only members of tagged communities can claim this issue",
    );
    if (i.assignedVolunteer === actor)
      return {
        data: await db.issue(issue),
        message: "Issue already claimed by you",
      };
    check(!i.assignedVolunteer, 409, "Issue already claimed");
    await db.batch(
      change(db, i, {
        assignedTo: group.community,
        assignedBy: actor,
        assignedAt: now(),
        assignedVolunteer: actor,
        assignmentMethod: "first_claim",
        status: "in_progress",
      }),
      db.guard(
        db.sql(
          "UPDATE issue_tags SET isAccepted=1,acceptedAt=? WHERE issue=? AND community=? AND EXISTS(SELECT 1 FROM members WHERE community=? AND user=?)",
          now(),
          issue,
          group.community,
          group.community,
          actor,
        ),
      ),
      history(db, issue, "in_progress", actor, "Claimed by " + user.name),
      notification(
        db,
        i.reporter,
        "status_changed",
        "Issue Claimed by Community",
        user.name + " accepted your issue: " + i.title,
        { issueId: issue, communityId: group.community, userId: actor },
      ),
      fanout(
        db,
        issue,
        "cleanup_assigned",
        "Cleanup assigned",
        user.name + " claimed " + i.title,
        group.community,
      ),
    );
  } else {
    check(i.assignedVolunteer, 400, "Issue is not currently assigned");
    check(
      actor === i.assignedVolunteer || privileged.includes(user.role),
      403,
      "Not assigned",
    );
    await db.batch(
      change(db, i, {
        assignedVolunteer: null,
        assignedTo: null,
        assignedBy: null,
        assignedAt: null,
        assignmentMethod: null,
        status: "pending",
      }),
      db.sql(
        "UPDATE issue_tags SET isAccepted=0,acceptedAt=NULL WHERE issue=?",
        issue,
      ),
      history(db, issue, "pending", actor, "Claim released"),
      notification(
        db,
        i.reporter,
        "status_changed",
        "Claim released",
        i.title + " is available again",
        { issueId: issue },
      ),
      notification(
        db,
        i.assignedVolunteer,
        "status_changed",
        "Cleanup Assignment Released",
        "Your claim for " + i.title + " was released.",
        { issueId: issue, communityId: i.assignedTo },
      ),
      fanout(db, issue, "issue_tagged", "Issue reopened", i.title),
    );
  }
  return {
    message: claim
      ? "Issue claimed successfully"
      : "Claim released. Issue is now open to claim.",
    data: await db.issue(issue),
  };
}
async function after(ctx) {
  const { db, user, params } = ctx,
    issue = params.id,
    i = await getIssue(db, issue);
  await canUpload(db, user, i);
  const { consume, row } = await evidence(ctx, issue);
  await db.batch(
    change(db, i, { status: "under_review" }),
    consume,
    db.sql(
      "INSERT INTO evidence(issue,pos,_id,url,publicId,uploadedBy,uploadedAt) SELECT ?,max(pos)+1,?,?,?,?,? FROM evidence WHERE issue=?",
      issue,
      uid(),
      row.url,
      row.publicId,
      user._id,
      row.uploadedAt,
      issue,
    ),
    history(
      db,
      issue,
      "under_review",
      user._id,
      "After image submitted for manual review",
    ),
    db.sql(
      "INSERT INTO notifications(_id,recipient,type,title,message,data,createdAt,updatedAt) SELECT lower(hex(randomblob(12))),_id,'system','Review needed',?,?,?,? FROM users WHERE role='platform_admin' AND isActive=1",
      i.title,
      { issueId: issue },
      now(),
      now(),
    ),
  );
  await advisory(db, ctx.env, issue, user._id);
  return {
    data: await db.issue(issue),
    message: "After image uploaded. Awaiting manual review.",
  };
}
async function review({ db, user, params, body }, platform) {
  const issue = params.id,
    i = await getIssue(db, issue),
    { status } = body;
  check(ISSUE_STATUSES.includes(status), 400, "Invalid status value");
  // Creating a community must never confer permission to finalize or reopen a decision.
  if (user.role !== "platform_admin") {
    check(
      !["verified", "rejected", "closed"].includes(status) &&
        !["verified", "rejected", "closed"].includes(i.status),
      403,
      "Platform review required",
    );
    if (user.role === "community_admin")
      check(
        await db.one(
          "SELECT 1 FROM communities c JOIN issue_tags t ON c._id=t.community WHERE t.issue=? AND c.admin=? AND c.isActive=1",
          issue,
          user._id,
        ),
        403,
        "Community not assigned",
      );
  }
  const actor = user._id,
    reason = body.note
      ? text(body.note, 1000)
      : "Status manually set to " + status;
  const group =
    platform && body.assignedTo !== undefined
      ? body.assignedTo || null
      : i.assignedTo;
  if (group)
    check(await db.one("SELECT 1 FROM communities WHERE _id=?", group));
  const ops = [
    change(db, i, { status, assignedTo: group }),
    history(db, issue, status, actor, reason),
    db.insert(
      "overrides",
      {
        issue,
        overridden: true,
        overriddenBy: actor,
        reason,
        overriddenAt: now(),
      },
      "INSERT OR REPLACE",
    ),
    db.sql("DELETE FROM moderation WHERE issue=?", issue),
    notification(
      db,
      i.reporter,
      "status_changed",
      "Issue Status Updated",
      'Your issue "' + i.title + '" is now ' + status,
      { issueId: issue, status },
    ),
  ];
  if (["verified", "rejected"].includes(status))
    ops.push(
      db.insert("moderation", {
        issue,
        status,
        source: "admin",
        actor,
        reason,
        decidedAt: now(),
      }),
    );
  if (
    status === "verified" &&
    i.status !== "verified" &&
    !(await db.count(
      "rewards WHERE relatedIssue=? AND type IN('issue_resolved','ml_verified_cleanup')",
      issue,
    ))
  ) {
    ops.push(
      grant(db, {
        user: i.assignedVolunteer || i.reporter,
        points: POINTS.ISSUE_RESOLVED,
        type: "issue_resolved",
        description: "Issue verified: " + i.title,
        relatedIssue: issue,
      }).ops,
      communityPoints(db, group, 1),
    );
  }
  await db.batch(ops);
  return { data: await db.issue(issue, platform) };
}
async function moderate({ db, user, params, body }, restore) {
  const issue = params.id,
    i = await getIssue(db, issue, true),
    actor = user._id;
  check(!!i.isDeleted === restore, 400, "Invalid deletion state");
  const reason = restore
    ? "Issue restored"
    : body.reason
      ? text(body.reason, 1000)
      : "Deleted by super admin";
  const ops = [
    change(db, i, {
      isDeleted: !restore,
      isPublic: restore,
      deletedAt: restore ? null : now(),
      deletedBy: restore ? null : actor,
      deleteReason: restore ? null : reason,
    }),
    history(db, issue, i.status, actor, reason),
  ];
  const previous = await db.one(
    "SELECT applied FROM adjustments WHERE issue=? AND kind='rewardClawback'",
    issue,
  );
  const awards = restore
    ? await db.rows(
        "SELECT user,rewardType type,points,description FROM reversal_entries WHERE issue=? ORDER BY pos",
        issue,
      )
    : await db.rows(
        "SELECT * FROM rewards WHERE relatedIssue=? AND type IN ('issue_reported','first_report','issue_resolved','ml_verified_cleanup')",
        issue,
      );
  if (restore && !awards.length && previous?.applied) {
    const total = await db.one(
      "SELECT reversedPoints FROM adjustments WHERE issue=? AND kind='rewardClawback'",
      issue,
    );
    check(
      !total.reversedPoints,
      409,
      "Missing reversal snapshot. Reconcile manually.",
    );
  }
  ops.push(
    ...["adjustments", "adjustment_rewards", "reversal_entries"].map((t) =>
      db.sql("DELETE FROM " + t + " WHERE issue=?", issue),
    ),
  );
  const kind = restore ? "rewardRestore" : "rewardClawback",
    base = { issue, applied: 1, appliedAt: now(), appliedBy: actor };
  let points = 0,
    n = 0;
  for (const [pos, r] of awards.entries()) {
    let id = r._id;
    if (restore) {
      const g = grant(db, { ...r, relatedIssue: issue }, true);
      ops.push(g.ops);
      id = g.id;
    } else {
      ops.push(
        db.insert("reversal_entries", {
          issue,
          _id: uid(),
          pos,
          user: r.user,
          rewardType: r.type,
          points: r.points,
          description: r.description,
        }),
        db.guard(db.sql("DELETE FROM rewards WHERE _id=?", id)),
        delta(db, r.user, -r.points, r.type, true),
      );
    }
    ops.push(db.insert("adjustment_rewards", { issue, kind, pos, reward: id }));
    points += r.points;
    if (resolution(r.type)) n++;
  }
  const direction = restore ? "restoredPoints" : "reversedPoints";
  ops.push(
    db.insert("adjustments", { ...base, kind, [direction]: points }),
    communityPoints(db, i.assignedTo, restore ? n : -n),
  );
  if (i.assignedTo)
    ops.push(
      db.insert("adjustments", {
        ...base,
        kind: restore ? "communityRestore" : "communityClawback",
        [direction]: n * POINTS.COMMUNITY_CLEANUP,
        [restore ? "cleanupAwardsRestored" : "cleanupAwardsReversed"]: n,
      }),
    );
  await db.batch(ops);
  return {
    data: await db.issue(issue, true),
    message: restore ? "Issue restored" : "Issue deleted and hidden from users",
  };
}
export function issueRoutes(add) {
  add("post", "/uploads/sign", true, intent);
  for (const [path, mode, role] of [
    ["/issues", "public", null],
    ["/issues/my", "my", true],
    ["/issues/tagged", "tagged", true],
    ["/admin/issues", "admin", admin],
    ["/admin/issues/deleted", "deleted", admin],
  ])
    add("get", path, role, (c) => list(c, mode));
  add("get", "/issues/:id", "optional", async ({ db, params }) => ({
    data: await db.issue(params.id),
  }));
  add("post", "/issues", true, report);
  for (const op of ["claim", "release"])
    add("post", "/issues/:id/" + op, true, (c) =>
      assignment(c, op === "claim"),
    );
  add("post", "/issues/:id/after-image", true, after);
  add("patch", "/issues/:id/status", privileged, (c) => review(c, false));
  add("patch", "/admin/issues/:id/review", admin, (c) => review(c, true));
  for (const op of ["delete", "restore"])
    add("patch", "/admin/issues/:id/" + op, admin, (c) =>
      moderate(c, op === "restore"),
    );
  add("delete", "/admin/issues/:id/purge", admin, purge);
  add("post", "/issues/:id/upvote", true, async ({ db, user, params }) => {
    const i = await getIssue(db, params.id),
      u = user._id;
    const liked = !(await db.one(
      "SELECT 1 FROM votes WHERE issue=? AND user=?",
      i._id,
      u,
    ));
    await db.batch(
      change(db, i, {}),
      liked
        ? db.insert("votes", { issue: i._id, user: u, pos: Date.now() })
        : db.sql("DELETE FROM votes WHERE issue=? AND user=?", i._id, u),
    );
    return { liked, upvotes: await db.count("votes WHERE issue=?", i._id) };
  });
  add(
    "post",
    "/issues/:id/comment",
    true,
    async ({ db, user, params, body }) => {
      const i = await getIssue(db, params.id),
        issue = i._id;
      await db.batch(
        change(db, i, {}),
        db.insert("comments", {
          _id: uid(),
          issue,
          pos: Date.now(),
          user: user._id,
          text: text(body.text, 2000),
          createdAt: now(),
        }),
      );
      return { data: (await db.issue(issue)).comments };
    },
  );
}
