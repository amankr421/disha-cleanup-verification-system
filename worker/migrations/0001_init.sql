-- ISO-8601 UTC dates retain BSON milliseconds. One ID namespace per collection.
-- No raw documents. JSON is restricted to single value objects or event payloads.
CREATE TABLE users(
 _id TEXT PRIMARY KEY NOT NULL CHECK(length(_id)=24),
 name TEXT NOT NULL, username TEXT UNIQUE COLLATE NOCASE, email TEXT UNIQUE NOT NULL COLLATE NOCASE,
 password TEXT, googleId TEXT UNIQUE, avatar TEXT DEFAULT '', role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','community_admin','ngo','platform_admin')),
 isVerified INTEGER NOT NULL DEFAULT 0 CHECK(isVerified IN (0,1)), isActive INTEGER NOT NULL DEFAULT 1 CHECK(isActive IN (0,1)),
 verificationToken TEXT UNIQUE, resetPasswordToken TEXT, resetPasswordExpire TEXT, bio TEXT, location TEXT CHECK(json_valid(location) OR location IS NULL),
 notificationPrefs TEXT DEFAULT '{"email":true,"inApp":true,"tagAlerts":true,"statusAlerts":true}' CHECK(json_valid(notificationPrefs)),
 privacyPrefs TEXT CHECK(privacyPrefs IS NULL OR json_valid(privacyPrefs)), lastLogin TEXT,lastMonthlyReset TEXT,
 sessionVersion INTEGER NOT NULL DEFAULT 0, __v INTEGER DEFAULT 0,createdAt TEXT NOT NULL,updatedAt TEXT NOT NULL);
CREATE TABLE user_stats(
 user TEXT PRIMARY KEY NOT NULL REFERENCES users,issuesReported INTEGER DEFAULT 0,issuesResolved INTEGER DEFAULT 0,cleanupsDone INTEGER DEFAULT 0,
 totalPoints INTEGER DEFAULT 0 CHECK(totalPoints>=0),monthlyPoints INTEGER DEFAULT 0,rank INTEGER DEFAULT 0,monthlyRank INTEGER DEFAULT 0);
CREATE TABLE follows(follower TEXT REFERENCES users, followed TEXT REFERENCES users, outgoing INTEGER, incoming INTEGER,
 CHECK(follower<>followed),PRIMARY KEY(follower,followed)) WITHOUT ROWID;
CREATE INDEX followers ON follows(followed,incoming);
CREATE TABLE user_badges(_id TEXT PRIMARY KEY NOT NULL, user TEXT NOT NULL REFERENCES users, type TEXT NOT NULL, name TEXT,description TEXT,awardedAt TEXT, pos INTEGER);
CREATE UNIQUE INDEX tier_once ON user_badges(user,type) WHERE type IN ('bronze','silver','gold','platinum');
CREATE INDEX badges_by_user ON user_badges(user,pos);
CREATE TABLE communities(
 _id TEXT PRIMARY KEY NOT NULL, name TEXT UNIQUE NOT NULL, slug TEXT UNIQUE,description TEXT NOT NULL,avatar TEXT DEFAULT '',coverImage TEXT DEFAULT '',
 admin TEXT NOT NULL REFERENCES users, type TEXT NOT NULL DEFAULT 'region_independent' CHECK(type IN ('location_based','region_independent','national','ngo_linked')),
 isPublic INTEGER DEFAULT 1 CHECK(isPublic IN(0,1)),isVerified INTEGER DEFAULT 0 CHECK(isVerified IN(0,1)),linkedNGO TEXT REFERENCES users,isActive INTEGER DEFAULT 1 CHECK(isActive IN(0,1)),
 __v INTEGER DEFAULT 0,createdAt TEXT NOT NULL,updatedAt TEXT NOT NULL);
CREATE TABLE community_stats(community TEXT PRIMARY KEY NOT NULL REFERENCES communities,totalMembers INTEGER DEFAULT 0 CHECK(totalMembers>=0),issuesHandled INTEGER DEFAULT 0,cleanupsCompleted INTEGER DEFAULT 0,totalPoints INTEGER DEFAULT 0,rank INTEGER DEFAULT 0);
CREATE TABLE members(_id TEXT UNIQUE NOT NULL,community TEXT REFERENCES communities,user TEXT REFERENCES users,role TEXT CHECK(role IN ('admin','moderator','member')),joinedAt TEXT,pos INTEGER,userPos INTEGER,PRIMARY KEY(community,user)) WITHOUT ROWID;
CREATE INDEX memberships ON members(user,userPos);
CREATE TABLE community_regions(community TEXT REFERENCES communities,pos INTEGER, value TEXT NOT NULL,PRIMARY KEY(community,pos)) WITHOUT ROWID;
CREATE INDEX region_search ON community_regions(value,community);
CREATE TABLE community_tags(community TEXT REFERENCES communities,pos INTEGER,value TEXT NOT NULL,PRIMARY KEY(community,pos)) WITHOUT ROWID;
CREATE TABLE community_badges(_id TEXT PRIMARY KEY NOT NULL,community TEXT NOT NULL REFERENCES communities,type TEXT,name TEXT,awardedAt TEXT,pos INTEGER);
CREATE TABLE issues(
 _id TEXT PRIMARY KEY NOT NULL,title TEXT NOT NULL,description TEXT NOT NULL,reporter TEXT NOT NULL REFERENCES users,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','in_progress','under_review','verified','rejected','closed')),
 severity TEXT NOT NULL DEFAULT 'medium' CHECK(severity IN ('low','medium','high','critical')),
 category TEXT NOT NULL DEFAULT 'garbage' CHECK(category IN ('garbage','water_pollution','air_pollution','deforestation','illegal_dumping','other')),
 address TEXT,city TEXT,district TEXT,region TEXT,postalCode TEXT,lat REAL NOT NULL CHECK(lat BETWEEN -90 AND 90),lng REAL NOT NULL CHECK(lng BETWEEN -180 AND 180),
 assignedTo TEXT REFERENCES communities,assignedVolunteer TEXT REFERENCES users, assignedBy TEXT REFERENCES users,assignedAt TEXT,assignmentMethod TEXT CHECK(assignmentMethod IN('first_claim','admin_assign')),
 pointsAwarded INTEGER DEFAULT 0,isPublic INTEGER NOT NULL DEFAULT 1 CHECK(isPublic IN(0,1)),isDeleted INTEGER DEFAULT 0 CHECK(isDeleted IN(0,1)),deletedAt TEXT,deletedBy TEXT REFERENCES users,deleteReason TEXT,
 revision INTEGER NOT NULL DEFAULT 0,purging INTEGER NOT NULL DEFAULT 0,
 __v INTEGER DEFAULT 0,createdAt TEXT NOT NULL,updatedAt TEXT NOT NULL);
CREATE TABLE evidence(issue TEXT REFERENCES issues ON DELETE CASCADE,pos INTEGER CHECK(pos>=0),_id TEXT UNIQUE,url TEXT NOT NULL,publicId TEXT UNIQUE,uploadedBy TEXT REFERENCES users,uploadedAt TEXT,PRIMARY KEY(issue,pos)) WITHOUT ROWID;
CREATE TABLE issue_tags(issue TEXT REFERENCES issues ON DELETE CASCADE,community TEXT REFERENCES communities,_id TEXT NOT NULL UNIQUE,pos INTEGER,taggedAt TEXT,isAccepted INTEGER DEFAULT 0,acceptedAt TEXT,PRIMARY KEY(issue,community)) WITHOUT ROWID;
CREATE INDEX tagged ON issue_tags(community,issue);
CREATE TABLE issue_history(_id TEXT PRIMARY KEY NOT NULL,issue TEXT NOT NULL REFERENCES issues ON DELETE CASCADE,pos INTEGER,status TEXT,changedBy TEXT REFERENCES users,changedAt TEXT,note TEXT);
CREATE INDEX timeline ON issue_history(issue,pos);
CREATE TABLE comments(_id TEXT PRIMARY KEY NOT NULL,issue TEXT NOT NULL REFERENCES issues ON DELETE CASCADE,pos INTEGER,user TEXT REFERENCES users,text TEXT NOT NULL,createdAt TEXT NOT NULL);
CREATE INDEX discussion ON comments(issue,pos);
CREATE INDEX activity ON comments(user,createdAt DESC);
CREATE TABLE votes(issue TEXT REFERENCES issues ON DELETE CASCADE,user TEXT REFERENCES users,pos INTEGER,PRIMARY KEY(issue,user)) WITHOUT ROWID;
CREATE TABLE verification(issue TEXT PRIMARY KEY NOT NULL REFERENCES issues ON DELETE CASCADE,isVerified INTEGER,confidenceScore REAL CHECK(confidenceScore BETWEEN 0 AND 1),garbageDetected INTEGER,cleanAreaConfirmed INTEGER,verifiedAt TEXT,mlModel TEXT);
CREATE TABLE overrides(issue TEXT PRIMARY KEY NOT NULL REFERENCES issues ON DELETE CASCADE,overridden INTEGER,overriddenBy TEXT REFERENCES users,reason TEXT,overriddenAt TEXT);
CREATE TABLE moderation(issue TEXT PRIMARY KEY NOT NULL REFERENCES issues ON DELETE CASCADE,status TEXT CHECK(status IN ('verified','rejected')),source TEXT CHECK(source IN ('admin','ml')),reason TEXT,actor TEXT REFERENCES users,decidedAt TEXT);
CREATE TABLE adjustments(issue TEXT REFERENCES issues ON DELETE CASCADE,kind TEXT CHECK(kind IN ('rewardClawback','rewardRestore','communityClawback','communityRestore')),applied INTEGER,appliedAt TEXT,appliedBy TEXT REFERENCES users,reversedPoints INTEGER,restoredPoints INTEGER,cleanupAwardsReversed INTEGER,cleanupAwardsRestored INTEGER,PRIMARY KEY(issue,kind)) WITHOUT ROWID;
-- Reversed rewards no longer exist. Preserve their IDs independently.
CREATE TABLE adjustment_rewards(issue TEXT REFERENCES issues ON DELETE CASCADE,kind TEXT,pos INTEGER,reward TEXT,PRIMARY KEY(issue,kind,pos)) WITHOUT ROWID;
CREATE TABLE reversal_entries(issue TEXT REFERENCES issues ON DELETE CASCADE,pos INTEGER,_id TEXT UNIQUE,user TEXT REFERENCES users,rewardType TEXT,points INTEGER,description TEXT,PRIMARY KEY(issue,pos)) WITHOUT ROWID;
CREATE TABLE rewards(_id TEXT PRIMARY KEY NOT NULL,user TEXT NOT NULL REFERENCES users,type TEXT NOT NULL,points INTEGER NOT NULL,description TEXT,relatedIssue TEXT REFERENCES issues ON DELETE SET NULL,relatedCommunity TEXT REFERENCES communities,badge TEXT CHECK(badge IS NULL OR json_valid(badge)),__v INTEGER DEFAULT 0,createdAt TEXT NOT NULL,updatedAt TEXT NOT NULL);
CREATE INDEX earned ON rewards(user,createdAt DESC);
CREATE INDEX related ON rewards(relatedIssue,type);
CREATE TABLE notifications(_id TEXT PRIMARY KEY NOT NULL,recipient TEXT NOT NULL REFERENCES users,type TEXT NOT NULL,title TEXT NOT NULL,message TEXT NOT NULL,data TEXT CHECK(data IS NULL OR json_valid(data)),isRead INTEGER DEFAULT 0 CHECK(isRead IN(0,1)),readAt TEXT,__v INTEGER DEFAULT 0,createdAt TEXT NOT NULL,updatedAt TEXT NOT NULL);
CREATE INDEX inbox ON notifications(recipient,isRead,createdAt DESC);
CREATE INDEX feed ON notifications(recipient,createdAt DESC);
CREATE TABLE rankings(_id TEXT PRIMARY KEY NOT NULL,user TEXT REFERENCES users,community TEXT REFERENCES communities,canonical INTEGER NOT NULL DEFAULT 1 CHECK(canonical IN(0,1)),
 globalRank INTEGER,monthlyRank INTEGER,regionRank INTEGER,region TEXT,lastUpdated TEXT,__v INTEGER DEFAULT 0,createdAt TEXT NOT NULL,updatedAt TEXT NOT NULL,CHECK((user IS NULL)<>(community IS NULL)));
CREATE UNIQUE INDEX rank_user ON rankings(user) WHERE canonical=1;
CREATE UNIQUE INDEX rank_group ON rankings(community) WHERE canonical=1;
CREATE TABLE ranking_scores(ranking TEXT PRIMARY KEY NOT NULL REFERENCES rankings ON DELETE CASCADE,issuesResolved INTEGER,mlVerifiedCleanups INTEGER,participationFrequency INTEGER,communityEngagement INTEGER,rewardPoints INTEGER,totalScore REAL,monthlyScore REAL);
CREATE TABLE ranking_history(ranking TEXT REFERENCES rankings ON DELETE CASCADE,pos INTEGER,_id TEXT,rank INTEGER,score REAL,recordedAt TEXT,PRIMARY KEY(ranking,pos)) WITHOUT ROWID;
CREATE TABLE monthlyawards(_id TEXT PRIMARY KEY NOT NULL,month INTEGER CHECK(month BETWEEN 1 AND 12),year INTEGER,rank INTEGER CHECK(rank BETWEEN 1 AND 3),userId TEXT REFERENCES users,username TEXT,monthlyPoints INTEGER,awardType TEXT CHECK(awardType IN('gold','silver','bronze')),badgeId TEXT REFERENCES user_badges DEFERRABLE INITIALLY DEFERRED,awardDate TEXT,__v INTEGER DEFAULT 0,createdAt TEXT NOT NULL,updatedAt TEXT NOT NULL,UNIQUE(year,month,rank));
CREATE INDEX public_issues ON issues(isDeleted,isPublic,createdAt DESC);
CREATE INDEX status_date ON issues(isDeleted,status,updatedAt DESC);
CREATE INDEX by_reporter ON issues(reporter,createdAt DESC);
CREATE INDEX by_volunteer ON issues(assignedVolunteer,status);
CREATE INDEX near_location ON issues(lat,lng);
CREATE INDEX by_city ON issues(city);
CREATE INDEX user_board ON user_stats(totalPoints DESC,user);
CREATE INDEX monthly_board ON user_stats(monthlyPoints DESC,user);
CREATE INDEX community_board ON community_stats(totalPoints DESC,community);
CREATE INDEX community_listing ON communities(isActive,isPublic,type);
CREATE INDEX roles ON users(isActive,role,createdAt DESC);
CREATE TABLE upload_intents(_id TEXT PRIMARY KEY NOT NULL,owner TEXT NOT NULL REFERENCES users,issue TEXT REFERENCES issues ON DELETE CASCADE,publicId TEXT UNIQUE NOT NULL,expires INTEGER NOT NULL,format TEXT NOT NULL,bytes INTEGER NOT NULL CHECK(bytes BETWEEN 1 AND 10485760),used INTEGER DEFAULT 0);
CREATE INDEX expiry ON upload_intents(expires);
CREATE TABLE purge_assets(issue TEXT REFERENCES issues ON DELETE CASCADE,publicId TEXT,done INTEGER DEFAULT 0,PRIMARY KEY(issue,publicId)) WITHOUT ROWID;
CREATE TABLE mail_queue(user TEXT PRIMARY KEY REFERENCES users,createdAt TEXT,attempts INTEGER DEFAULT 0);
-- Constraint failure rolls back an entire D1 batch on a lost race.
CREATE TABLE write_guard(ok INTEGER NOT NULL CHECK(ok=1));
CREATE TABLE ai_reviews(issue TEXT REFERENCES issues ON DELETE CASCADE,revision INTEGER,model TEXT,observation TEXT,createdAt TEXT,PRIMARY KEY(issue,revision)) WITHOUT ROWID;
CREATE TABLE month_runs(period TEXT PRIMARY KEY NOT NULL,closedAt TEXT NOT NULL);
-- Sparse Mongo shape markers used solely by the pre-cutover rollback verifier.
CREATE TABLE import_shape(collection TEXT,document TEXT,field TEXT,wasNull INTEGER NOT NULL,PRIMARY KEY(collection,document,field)) WITHOUT ROWID;
-- Per-period totals keep a delayed/retried close from erasing next month's grants.
CREATE TABLE period_points(period TEXT,user TEXT REFERENCES users,points INTEGER NOT NULL CHECK(points>=0),PRIMARY KEY(period,user)) WITHOUT ROWID;
CREATE INDEX period_winners ON period_points(period,points DESC,user);
CREATE INDEX created_users ON users(createdAt DESC);
CREATE INDEX issue_category ON issues(category,isDeleted,createdAt DESC);
CREATE INDEX public_members ON members(user,community);
CREATE INDEX comment_lookup ON comments(issue,user);
CREATE INDEX pending_mail ON mail_queue(attempts,createdAt);
