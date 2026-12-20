-- Local conversion schema. Canonical Extended JSON retains source types and unprojected fields.
-- Private staging tables, never expose original_ejson to API consumers.
CREATE TABLE users (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=24),
 created_ms INTEGER, updated_ms INTEGER,
 original_ejson TEXT NOT NULL CHECK(json_valid(original_ejson)),
 email TEXT UNIQUE,
 username TEXT UNIQUE,
 password_hash TEXT,
 role TEXT,
 active INTEGER
);
CREATE TABLE communities (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=24),
 created_ms INTEGER, updated_ms INTEGER,
 original_ejson TEXT NOT NULL CHECK(json_valid(original_ejson)),
 name TEXT UNIQUE,
 slug TEXT UNIQUE,
 admin_id TEXT REFERENCES users(id)
);
CREATE TABLE issues (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=24),
 created_ms INTEGER, updated_ms INTEGER,
 original_ejson TEXT NOT NULL CHECK(json_valid(original_ejson)),
 reporter_id TEXT NOT NULL REFERENCES users(id),
 status TEXT NOT NULL,
 deleted INTEGER NOT NULL,
 lat REAL,
 lng REAL,
 volunteer_id TEXT REFERENCES users(id),
 community_id TEXT REFERENCES communities(id)
);
CREATE TABLE rewards (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=24),
 created_ms INTEGER, updated_ms INTEGER,
 original_ejson TEXT NOT NULL CHECK(json_valid(original_ejson)),
 user_id TEXT REFERENCES users(id),
 issue_id TEXT REFERENCES issues(id),
 points INTEGER,
 kind TEXT
);
CREATE TABLE notifications (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=24),
 created_ms INTEGER, updated_ms INTEGER,
 original_ejson TEXT NOT NULL CHECK(json_valid(original_ejson)),
 recipient TEXT REFERENCES users(id),
 is_read INTEGER,
 kind TEXT
);
CREATE TABLE rankings (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=24),
 created_ms INTEGER, updated_ms INTEGER,
 original_ejson TEXT NOT NULL CHECK(json_valid(original_ejson)),
 user_id TEXT REFERENCES users(id),
 community_id TEXT REFERENCES communities(id),
 score REAL,
 CHECK ((user_id IS NULL) <> (community_id IS NULL))
);
CREATE TABLE monthlyawards (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=24),
 created_ms INTEGER, updated_ms INTEGER,
 original_ejson TEXT NOT NULL CHECK(json_valid(original_ejson)),
 user_id TEXT REFERENCES users(id),
 year INTEGER,
 month INTEGER,
 rank INTEGER,
 UNIQUE(year,month,rank)
);
CREATE TABLE follows (follower TEXT REFERENCES users(id), followed TEXT REFERENCES users(id), PRIMARY KEY(follower,followed));
CREATE TABLE members (community TEXT REFERENCES communities(id), user TEXT REFERENCES users(id), role TEXT, joined_ms INTEGER, PRIMARY KEY(community,user));
CREATE TABLE issue_images (issue TEXT REFERENCES issues(id), pos INTEGER, url TEXT NOT NULL, public_id TEXT, uploaded_ms INTEGER, uploader TEXT REFERENCES users(id), PRIMARY KEY(issue,pos));
CREATE TABLE issue_tags (issue TEXT REFERENCES issues(id), pos INTEGER, community TEXT REFERENCES communities(id), accepted INTEGER, PRIMARY KEY(issue,pos));
CREATE TABLE issue_history (issue TEXT REFERENCES issues(id), pos INTEGER, actor TEXT REFERENCES users(id), status TEXT, changed_ms INTEGER, note TEXT, PRIMARY KEY(issue,pos));
CREATE TABLE issue_comments (issue TEXT REFERENCES issues(id), pos INTEGER, user TEXT REFERENCES users(id), body TEXT, created_ms INTEGER, PRIMARY KEY(issue,pos));
CREATE TABLE issue_votes (issue TEXT REFERENCES issues(id), user TEXT REFERENCES users(id), PRIMARY KEY(issue,user));
CREATE TABLE reference_edges (owner_table TEXT, owner_id TEXT, path TEXT, target_table TEXT, target_id TEXT, historical INTEGER, PRIMARY KEY(owner_table,owner_id,path));
CREATE INDEX inbox ON notifications(recipient,is_read,created_ms DESC);
CREATE INDEX public_issues ON issues(deleted,status,created_ms DESC);
CREATE INDEX reporter ON issues(reporter_id,created_ms DESC);
CREATE INDEX rewards_by_user ON rewards(user_id,created_ms DESC);
CREATE INDEX leaderboard ON rankings(score DESC);
CREATE INDEX by_member ON members(user,community);
CREATE INDEX by_tag ON issue_tags(community,issue);
CREATE INDEX image_id ON issue_images(public_id);
