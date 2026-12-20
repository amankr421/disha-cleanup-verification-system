import { connect } from "cloudflare:sockets";
import { Buffer } from "node:buffer";
import { Repo, now, check } from "./repo.js";
// Existing SMTP provider. No authentication or message data before verified TLS.
export async function mail(env, recipient, token, reset = false) {
  const from = env.FROM_EMAIL || env.SMTP_USER;
  for (const address of [from, recipient])
    check(/^[^\s<>@]+@[^\s<>@]+$/.test(address));
  const origin = new URL(env.FRONTEND_URL);
  check(origin.protocol === "https:");
  const link = new URL(
    (reset ? "/reset-password#" : "/api/auth/verify/") +
      encodeURIComponent(token),
    reset && env.PAGES_ORIGIN ? env.PAGES_ORIGIN : origin,
  );
  check(link.protocol === "https:");
  const port = Number(env.SMTP_PORT || 587);
  check([465, 587].includes(port));
  let socket = connect(
    { hostname: env.SMTP_HOST, port },
    { secureTransport: port === 465 ? "on" : "starttls" },
  );
  const timer = setTimeout(() => socket.close().catch(() => {}), 12000);
  let pending = "";
  async function exchange(command, expected) {
    if (command) {
      const w = socket.writable.getWriter();
      try {
        await w.write(new TextEncoder().encode(command + "\r\n"));
      } finally {
        w.releaseLock();
      }
    }
    const r = socket.readable.getReader();
    try {
      for (;;) {
        while (!pending.includes("\r\n")) {
          const { value, done } = await r.read();
          check(!done);
          pending += new TextDecoder().decode(value);
          check(pending.length < 8192);
        }
        const idx = pending.indexOf("\r\n"),
          line = pending.slice(0, idx);
        pending = pending.slice(idx + 2);
        check(line.slice(0, 3) === String(expected));
        if (line[3] === " ") return;
      }
    } finally {
      r.releaseLock();
    }
  }
  try {
    await exchange("", 220);
    await exchange("EHLO " + origin.hostname, 250);
    if (port === 587) {
      await exchange("STARTTLS", 220);
      pending = "";
      socket = socket.startTls();
      await exchange("EHLO " + origin.hostname, 250);
    }
    const credentials = Buffer.from(
      ["", env.SMTP_USER, env.SMTP_PASS].join("\0"),
    ).toString("base64");
    await exchange("AUTH PLAIN " + credentials, 235);
    await exchange("MAIL FROM:<" + from + ">", 250);
    await exchange("RCPT TO:<" + recipient + ">", 250);
    await exchange("DATA", 354);
    await exchange(
      [
        "From: DISHA <" + from + ">",
        "To: " + recipient,
        reset
          ? "Subject: Reset your DISHA password"
          : "Subject: Verify your DISHA account",
        "Date: " + new Date().toUTCString(),
        "",
        (reset
          ? "Reset your password within 15 minutes at "
          : "Verify your email at ") + link.href,
        ".",
      ].join("\r\n"),
      250,
    );
  } finally {
    clearTimeout(timer);
    await socket.close().catch(() => {});
  }
}
export async function runJobs(event, env, refresh) {
  const db = new Repo(env.DB);
  if (event.cron === "0 0 1 * *") {
    const end = new Date(event.scheduledTime),
      next = end.toISOString().slice(0, 7);
    end.setUTCDate(0);
    const month = end.getUTCMonth() + 1,
      year = end.getUTCFullYear(),
      period = end.toISOString().slice(0, 7),
      at = now();
    if (await db.one("SELECT 1 FROM month_runs WHERE period=?", period)) return;
    await db.batch(
      db.insert("month_runs", { period, closedAt: at }),
      db.sql(
        `INSERT INTO monthlyawards(_id,month,year,rank,userId,username,monthlyPoints,awardType,badgeId,awardDate,createdAt,updatedAt)
 SELECT lower(hex(randomblob(12))),?,?,n,user,username,monthlyPoints,CASE n WHEN 1 THEN 'gold' WHEN 2 THEN 'silver' ELSE 'bronze' END,lower(hex(randomblob(12))),?,?,?
 FROM (SELECT user,username,points AS monthlyPoints,row_number() OVER (ORDER BY points DESC,user) n FROM period_points JOIN users ON user=_id WHERE period=? AND points>0) WHERE n<=3`,
        month,
        year,
        at,
        at,
        at,
        period,
      ),
      db.sql(
        "INSERT INTO user_badges(_id,user,type,name,description,awardedAt,pos) SELECT badgeId,userId,'monthly_award',CASE rank WHEN 1 THEN 'Monthly Champion' WHEN 2 THEN 'Monthly Runner-up' ELSE 'Monthly Third Place' END,?,awardDate,? FROM monthlyawards WHERE month=? AND year=?",
        period,
        Date.now(),
        month,
        year,
      ),
      db.sql(
        "INSERT INTO notifications(_id,recipient,type,title,message,data,createdAt,updatedAt) SELECT lower(hex(randomblob(12))),userId,'award_earned','Monthly winner',awardType,json_object('rank',rank,'award',_id,'awardType',awardType),?,? FROM monthlyawards WHERE month=? AND year=?",
        at,
        at,
        month,
        year,
      ),
      db.sql(
        "UPDATE user_stats SET monthlyPoints=coalesce((SELECT points FROM period_points p WHERE p.user=user_stats.user AND p.period=?),0),monthlyRank=0",
        next,
      ),
      db.sql("UPDATE users SET lastMonthlyReset=?", at),
    );
    await refresh();
  } else {
    await db
      .sql(
        "DELETE FROM upload_intents WHERE _id IN (SELECT _id FROM upload_intents WHERE expires<? LIMIT 100)",
        Date.now() - 3600000,
      )
      .run();
    if (!env.SMTP_HOST || !env.SMTP_PASS) return;
    const rows = await db.rows(
      "SELECT u.email,u.verificationToken,m.user FROM mail_queue m JOIN users u ON u._id=m.user WHERE attempts<5 AND u.verificationToken IS NOT NULL ORDER BY attempts, m.createdAt LIMIT 3",
    );
    for (const r of rows) {
      try {
        await mail(env, r.email, r.verificationToken);
        await db.sql("DELETE FROM mail_queue WHERE user=?", r.user).run();
      } catch {
        await db
          .sql("UPDATE mail_queue SET attempts=attempts+1 WHERE user=?", r.user)
          .run();
      }
    }
  }
}
