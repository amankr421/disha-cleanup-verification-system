const Reward = require('../models/Reward');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { emitToUser } = require('../config/socket');
const { recomputeAndBroadcast } = require('../controllers/rankingController');
const { POINTS, BADGE_THRESHOLDS } = require('../utils/constants');

const ISSUE_REWARD_TYPES = ['issue_reported', 'issue_resolved', 'ml_verified_cleanup', 'first_report'];
const RESOLUTION_REWARD_TYPES = ['issue_resolved', 'ml_verified_cleanup'];

const getBadgeThreshold = (badgeType) => BADGE_THRESHOLDS[badgeType];

const awardPoints = async (userId, points, type, description, issueId = null) => {
  try {
    const reward = await Reward.create({ user: userId, type, points, description, relatedIssue: issueId });

    const user = await User.findByIdAndUpdate(
      userId,
      { $inc: { 'stats.totalPoints': points } },
      { new: true }
    );

    // Check badge eligibility
    await checkAndAwardBadge(user);

    // Keep ranking docs in sync and notify connected leaderboard clients.
    recomputeAndBroadcast('points_awarded').catch((e) => {
      console.error('ranking broadcast error:', e.message);
    });

    emitToUser(userId.toString(), 'pointsEarned', { points, type, description, total: user.stats.totalPoints });
    return reward;
  } catch (err) {
    console.error('awardPoints error:', err.message);
  }
};

const checkAndAwardBadge = async (user) => {
  const totalPoints = user.stats.totalPoints;
  const existingBadges = user.badges.map(b => b.type);

  for (const [tier, threshold] of Object.entries(BADGE_THRESHOLDS)) {
    if (totalPoints >= threshold && !existingBadges.includes(tier)) {
      user.badges.push({ type: tier, name: `${tier.charAt(0).toUpperCase() + tier.slice(1)} Activist`, description: `Earned ${threshold}+ points` });
      await user.save({ validateBeforeSave: false });

      // Notify
      const notif = await Notification.create({
        recipient: user._id,
        type: 'badge_earned',
        title: 'Badge Earned!',
        message: `Congratulations! You earned the ${tier} badge!`,
        data: { badge: tier },
      });
      emitToUser(user._id.toString(), 'notification', notif);
    }
  }
};

const syncBadgesAfterPointChange = async (user) => {
  const totalPoints = user.stats.totalPoints || 0;
  const thresholdBadges = Object.entries(BADGE_THRESHOLDS)
    .filter(([, threshold]) => totalPoints < threshold)
    .map(([tier]) => tier);

  if (!thresholdBadges.length) return user;

  const originalLength = user.badges.length;
  user.badges = user.badges.filter((badge) => {
    const threshold = getBadgeThreshold(badge.type);
    if (!threshold) return true;
    return totalPoints >= threshold;
  });

  if (user.badges.length !== originalLength) {
    await user.save({ validateBeforeSave: false });
  }

  return user;
};

const getStatsDeltaForRewardType = (type) => {
  if (type === 'issue_reported' || type === 'first_report') {
    return { issuesReported: 1, issuesResolved: 0, cleanupsDone: 0 };
  }
  if (type === 'issue_resolved' || type === 'ml_verified_cleanup') {
    return { issuesReported: 0, issuesResolved: 1, cleanupsDone: 1 };
  }
  return { issuesReported: 0, issuesResolved: 0, cleanupsDone: 0 };
};

const revokeIssueRewards = async (issue, revokedBy = null, reason = 'Issue deleted by admin') => {
  const rewards = await Reward.find({
    relatedIssue: issue._id,
    type: { $in: ISSUE_REWARD_TYPES },
  });

  if (!rewards.length) {
    return { reversedPoints: 0, reversedRewardIds: [], reversedEntries: [], affectedUsers: [], resolvedRewardCount: 0 };
  }

  const byUser = new Map();

  for (const reward of rewards) {
    const userKey = reward.user.toString();
    const current = byUser.get(userKey) || {
      userId: reward.user,
      points: 0,
      issuesReported: 0,
      issuesResolved: 0,
      cleanupsDone: 0,
      rewardIds: [],
    };

    current.points += reward.points || 0;
    current.rewardIds.push(reward._id);

    const delta = getStatsDeltaForRewardType(reward.type);
    current.issuesReported += delta.issuesReported;
    current.issuesResolved += delta.issuesResolved;
    current.cleanupsDone += delta.cleanupsDone;

    byUser.set(userKey, current);
  }

  const affectedUsers = [];
  const allRewardIds = rewards.map((reward) => reward._id);
  const resolvedRewardCount = rewards.filter((reward) => RESOLUTION_REWARD_TYPES.includes(reward.type)).length;
  const reversedEntries = rewards.map((reward) => ({
    user: reward.user,
    rewardType: reward.type,
    points: reward.points,
    description: reward.description,
  }));
  let reversedPoints = 0;

  for (const summary of byUser.values()) {
    reversedPoints += summary.points;

    const user = await User.findByIdAndUpdate(
      summary.userId,
      {
        $inc: {
          'stats.totalPoints': -summary.points,
          'stats.issuesReported': -summary.issuesReported,
          'stats.issuesResolved': -summary.issuesResolved,
          'stats.cleanupsDone': -summary.cleanupsDone,
        },
      },
      { new: true }
    );

    if (user) {
      if (user.stats.totalPoints < 0) {
        user.stats.totalPoints = 0;
      }
      await syncBadgesAfterPointChange(user);

      const notif = await Notification.create({
        recipient: user._id,
        type: 'system',
        title: 'Points Adjusted',
        message: `Points from a deleted report were removed (${summary.points} points).`,
        data: { issueId: issue._id, reason, reversedPoints: summary.points },
      });
      emitToUser(user._id.toString(), 'notification', notif);
      emitToUser(user._id.toString(), 'pointsEarned', {
        points: -summary.points,
        type: 'points_reversed',
        description: `Points removed for deleted issue: ${issue.title}`,
        total: user.stats.totalPoints,
      });
      affectedUsers.push(user._id);
    }
  }

  await Reward.deleteMany({ _id: { $in: allRewardIds } });

  recomputeAndBroadcast('points_revoked').catch((e) => {
    console.error('ranking broadcast error:', e.message);
  });

  return {
    reversedPoints,
    reversedRewardIds: allRewardIds,
    reversedEntries,
    affectedUsers,
    resolvedRewardCount,
  };
};

const restoreIssueRewards = async (issue, restoredBy = null, reason = 'Issue restored by admin') => {
  const entries = issue?.rewardClawback?.reversedEntries || [];
  if (!entries.length) {
    return { restoredPoints: 0, restoredRewardIds: [], affectedUsers: [], restoredEntries: 0 };
  }

  const createdRewards = [];
  const byUser = new Map();

  for (const entry of entries) {
    const rewardType = entry?.rewardType || entry?.type;
    if (!entry?.user || !rewardType || !entry?.points) continue;
    const reward = await Reward.create({
      user: entry.user,
      type: rewardType,
      points: entry.points,
      description: entry.description || `Restored reward for issue: ${issue.title}`,
      relatedIssue: issue._id,
    });
    createdRewards.push(reward);

    const userKey = entry.user.toString();
    const current = byUser.get(userKey) || {
      userId: entry.user,
      points: 0,
      issuesReported: 0,
      issuesResolved: 0,
      cleanupsDone: 0,
    };

    const delta = getStatsDeltaForRewardType(rewardType);
    current.points += entry.points;
    current.issuesReported += delta.issuesReported;
    current.issuesResolved += delta.issuesResolved;
    current.cleanupsDone += delta.cleanupsDone;
    byUser.set(userKey, current);
  }

  let restoredPoints = 0;
  const affectedUsers = [];

  for (const summary of byUser.values()) {
    restoredPoints += summary.points;
    const user = await User.findByIdAndUpdate(
      summary.userId,
      {
        $inc: {
          'stats.totalPoints': summary.points,
          'stats.issuesReported': summary.issuesReported,
          'stats.issuesResolved': summary.issuesResolved,
          'stats.cleanupsDone': summary.cleanupsDone,
        },
      },
      { new: true }
    );

    if (user) {
      await checkAndAwardBadge(user);
      const notif = await Notification.create({
        recipient: user._id,
        type: 'system',
        title: 'Points Restored',
        message: `Points were restored because a deleted report was reinstated (+${summary.points}).`,
        data: { issueId: issue._id, reason, restoredPoints: summary.points },
      });
      emitToUser(user._id.toString(), 'notification', notif);
      emitToUser(user._id.toString(), 'pointsEarned', {
        points: summary.points,
        type: 'points_restored',
        description: `Points restored for issue: ${issue.title}`,
        total: user.stats.totalPoints,
      });
      affectedUsers.push(user._id);
    }
  }

  recomputeAndBroadcast('points_restored').catch((e) => {
    console.error('ranking broadcast error:', e.message);
  });

  return {
    restoredPoints,
    restoredRewardIds: createdRewards.map((reward) => reward._id),
    affectedUsers,
    restoredEntries: createdRewards.length,
  };
};

module.exports = { awardPoints, revokeIssueRewards, restoreIssueRewards };
