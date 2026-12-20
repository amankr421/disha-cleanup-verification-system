-- Separate from imported scores, callbacks and the final moderation record.
CREATE TABLE advisory_runs(
 issue TEXT NOT NULL REFERENCES issues ON DELETE CASCADE,
 pos INTEGER NOT NULL CHECK(pos>0), revision INTEGER NOT NULL,
 actor TEXT NOT NULL REFERENCES users, model TEXT NOT NULL, prompt TEXT NOT NULL,
 started TEXT NOT NULL, finished TEXT, beforeHash TEXT, afterHash TEXT,
 observation TEXT NOT NULL DEFAULT 'UNSURE' CHECK(observation IN ('UNSURE','SAME','OTHER','PART','WORSE','CLEAN','BLUR','DUPLICATE')),
 reason TEXT NOT NULL DEFAULT 'Pending or interrupted. Review manually.',
 findings TEXT CHECK(findings IS NULL OR json_valid(findings)),
 latency INTEGER, neurons REAL, PRIMARY KEY(issue,pos)
) WITHOUT ROWID;
CREATE INDEX advisory_reuse ON advisory_runs(afterHash);
CREATE INDEX advisory_before ON advisory_runs(beforeHash);
-- Keep quota reservations independent of deletion of issue data.
CREATE TABLE advisory_usage(
 id TEXT PRIMARY KEY NOT NULL, day TEXT NOT NULL, actor TEXT NOT NULL,
 reserved INTEGER NOT NULL CHECK(reserved>0), neurons REAL CHECK(neurons>=0)
);
CREATE INDEX advisory_daily ON advisory_usage(day,actor,reserved);
CREATE INDEX advisory_actor ON advisory_runs(actor,started);
