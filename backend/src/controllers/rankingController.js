const Ranking = require('../models/Ranking');
const User = require('../models/User');
const Community = require('../models/Community');
const MonthlyAward = require('../models/MonthlyAward');
const { emitGlobal } = require('../config/socket');

// RANKING FORMULA:
// totalScore mirrors real reward points so it stays consistent with user profile points.

const computeScore = (scores) => {
  return scores.rewardPoints || 0;
};

// @desc   Get top users by monthly points
// @route  GET /api/rankings/monthly
const getMonthlyTopUsers = async (req, res, next) => {
  try {
    const { limit = 50, page = 1 } = req.query;

    const users = await User.find({ isActive: true, role: { $ne: 'platform_admin' } })
      .select('_id username avatar name stats badges location')
      .sort({ 'stats.monthlyPoints': -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    // Add rank to each user
    const usersWithRank = users.map((user, index) => ({
      _id: user._id,
      entityId: user._id,
      username: user.username,
      avatar: user.avatar,
      name: user.name,
      location: user.location,
      badges: user.badges,
      monthlyRank: (page - 1) * limit + index + 1,
      scores: {
        monthlyScore: user.stats.monthlyPoints,
      },
      stats: user.stats,
    }));

    res.json({ success: true, count: usersWithRank.length, data: usersWithRank });
  } catch (err) {
    next(err);
  }
};

// @desc   Get monthly winners history
// @route  GET /api/rankings/monthly-winners
const getMonthlyWinners = async (req, res, next) => {
  try {
    const { month, year, limit = 12 } = req.query;
    
    let query = {};
    if (month) query.month = parseInt(month);
    if (year) query.year = parseInt(year);

    const winners = await MonthlyAward.find(query)
      .populate('userId', 'name username avatar')
      .sort({ year: -1, month: -1, rank: 1 })
      .limit(parseInt(limit) * 3); // Fetch multiple months worth

    // Group by month/year
    const grouped = {};
    for (const winner of winners) {
      const key = `${winner.year}-${String(winner.month).padStart(2, '0')}`;
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(winner);
    }

    res.json({ success: true, count: winners.length, data: winners, grouped });
  } catch (err) {
    next(err);
  }
};

// @desc   Get top users leaderboard
// @route  GET /api/rankings/users
const getTopUsers = async (req, res, next) => {
  try {
    const { region, limit = 50, page = 1 } = req.query;
    const query = { entityType: 'user' };
    if (region) query.region = region;

    let rankings = await Ranking.find(query)
      .sort({ 'scores.totalScore': -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .populate({
        path: 'entityId',
        select: 'name username avatar stats badges location role',
        match: { role: { $ne: 'platform_admin' } },
      });

    rankings = rankings.filter((r) => r.entityId);

    const needsRefresh = rankings.some((r) => {
      const score = r?.scores?.totalScore || 0;
      const reward = r?.scores?.rewardPoints || 0;
      const actual = r?.entityId?.stats?.totalPoints || 0;
      return score !== reward || reward !== actual;
    });
    if (rankings.length === 0 || needsRefresh) {
      await recomputeAll();
      rankings = await Ranking.find(query)
        .sort({ 'scores.totalScore': -1 })
        .skip((page - 1) * limit)
        .limit(parseInt(limit))
        .populate({
          path: 'entityId',
          select: 'name username avatar stats badges location role',
          match: { role: { $ne: 'platform_admin' } },
        });

      rankings = rankings.filter((r) => r.entityId);
    }

    res.json({ success: true, count: rankings.length, data: rankings });
  } catch (err) {
    next(err);
  }
};

// @desc   Get top communities leaderboard
// @route  GET /api/rankings/communities
const getTopCommunities = async (req, res, next) => {
  try {
    const { region, limit = 50, page = 1 } = req.query;
    const query = { entityType: 'community' };
    if (region) query.region = region;

    let rankings = await Ranking.find(query)
      .sort({ 'scores.totalScore': -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .populate('entityId', 'name slug avatar stats badges regions');

    const needsRefresh = rankings.some((r) => {
      const score = r?.scores?.totalScore || 0;
      const reward = r?.scores?.rewardPoints || 0;
      const actual = r?.entityId?.stats?.totalPoints || 0;
      return score !== reward || reward !== actual;
    });
    if (rankings.length === 0 || needsRefresh) {
      await recomputeAll();
      rankings = await Ranking.find(query)
        .sort({ 'scores.totalScore': -1 })
        .skip((page - 1) * limit)
        .limit(parseInt(limit))
        .populate('entityId', 'name slug avatar stats badges regions');
    }

    res.json({ success: true, count: rankings.length, data: rankings });
  } catch (err) {
    next(err);
  }
};

// @desc   Get ranking for a specific user
// @route  GET /api/rankings/users/:userId
const getUserRanking = async (req, res, next) => {
  try {
    const ranking = await Ranking.findOne({ entityType: 'user', entityId: req.params.userId })
      .populate('entityId', 'name avatar stats badges');
    if (!ranking) return res.status(404).json({ success: false, message: 'Ranking not found' });
    res.json({ success: true, data: ranking });
  } catch (err) {
    next(err);
  }
};

// @desc   Recompute all rankings (cron / admin trigger)
// @route  POST /api/rankings/recompute
const recomputeAll = async () => {
    // --- Users ---
    const users = await User.find({ isActive: true, role: { $ne: 'platform_admin' } });

    // Remove stale user rankings that belong to platform admins.
    const adminUsers = await User.find({ role: 'platform_admin' }).select('_id');
    const adminUserIds = adminUsers.map((u) => u._id);
    if (adminUserIds.length) {
      await Ranking.deleteMany({ entityType: 'user', entityId: { $in: adminUserIds } });
    }
    for (const user of users) {
      const scores = {
        issuesResolved: user.stats.issuesResolved || 0,
        mlVerifiedCleanups: user.stats.cleanupsDone || 0,
        participationFrequency: Math.min(user.stats.issuesReported || 0, 100),
        communityEngagement: user.communities ? user.communities.length * 5 : 0,
        rewardPoints: user.stats.totalPoints || 0,
        monthlyScore: user.stats.monthlyPoints || 0,
      };
      scores.totalScore = computeScore(scores);

      await Ranking.findOneAndUpdate(
        { entityType: 'user', entityId: user._id },
        { entityType: 'user', entityId: user._id, entityModel: 'User', scores, lastUpdated: new Date() },
        { upsert: true, new: true }
      );
    }

    // Apply global rank numbers
    const userRankings = await Ranking.find({ entityType: 'user' }).sort({ 'scores.totalScore': -1 });
    for (let i = 0; i < userRankings.length; i++) {
      userRankings[i].globalRank = i + 1;
      await userRankings[i].save();
      await User.findByIdAndUpdate(userRankings[i].entityId, { 'stats.rank': i + 1 });
    }

    // Apply monthly rank numbers
    const monthlyUserRankings = await Ranking.find({ entityType: 'user' }).sort({ 'scores.monthlyScore': -1 });
    for (let i = 0; i < monthlyUserRankings.length; i++) {
      monthlyUserRankings[i].monthlyRank = i + 1;
      await monthlyUserRankings[i].save();
      await User.findByIdAndUpdate(monthlyUserRankings[i].entityId, { 'stats.monthlyRank': i + 1 });
    }

    // --- Communities ---
    const communities = await Community.find({ isActive: true });
    for (const community of communities) {
      const scores = {
        issuesResolved: community.stats.issuesHandled || 0,
        mlVerifiedCleanups: community.stats.cleanupsCompleted || 0,
        participationFrequency: community.stats.totalMembers || 0,
        communityEngagement: community.members ? community.members.length : 0,
        rewardPoints: community.stats.totalPoints || 0,
      };
      scores.totalScore = computeScore(scores);

      await Ranking.findOneAndUpdate(
        { entityType: 'community', entityId: community._id },
        { entityType: 'community', entityId: community._id, entityModel: 'Community', scores, lastUpdated: new Date() },
        { upsert: true, new: true }
      );
    }

    const commRankings = await Ranking.find({ entityType: 'community' }).sort({ 'scores.totalScore': -1 });
    for (let i = 0; i < commRankings.length; i++) {
      commRankings[i].globalRank = i + 1;
      await commRankings[i].save();
      await Community.findByIdAndUpdate(commRankings[i].entityId, { 'stats.rank': i + 1 });
    }

    return { users: users.length, communities: communities.length };
};

const recomputeAndBroadcast = async (reason = 'rankings_recomputed') => {
  const result = await recomputeAll();
  emitGlobal('leaderboardUpdated', {
    reason,
    at: new Date().toISOString(),
    users: result.users,
    communities: result.communities,
  });
  return result;
};

const recomputeRankings = async (req, res, next) => {
  try {
    const { users, communities } = await recomputeAndBroadcast('admin_recompute');

    res.json({ success: true, message: 'Rankings recomputed', users, communities });
  } catch (err) {
    next(err);
  }
};

module.exports = { getTopUsers, getTopCommunities, getUserRanking, recomputeRankings, recomputeAll, recomputeAndBroadcast, getMonthlyTopUsers, getMonthlyWinners };
