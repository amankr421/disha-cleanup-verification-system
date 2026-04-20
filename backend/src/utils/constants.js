const POINTS = {
  ISSUE_REPORTED: 10,
  ISSUE_RESOLVED: 50,
  ML_VERIFIED_CLEANUP: 100,
  COMMUNITY_JOIN: 5,
  NGO_RECOGNITION: 200,
  FIRST_REPORT_BONUS: 25,
  STREAK_BONUS: 30,
  COMMUNITY_CLEANUP: 75,
};

const BADGE_THRESHOLDS = {
  bronze: 1000,
  silver: 5000,
  gold: 15000,
  platinum: 50000,
};

const ISSUE_STATUSES = ['pending', 'in_progress', 'under_review', 'verified', 'rejected', 'closed'];

const ROLES = {
  USER: 'user',
  COMMUNITY_ADMIN: 'community_admin',
  PLATFORM_ADMIN: 'platform_admin',
  NGO: 'ngo',
};

module.exports = { POINTS, BADGE_THRESHOLDS, ISSUE_STATUSES, ROLES };
