const Issue = require('../models/Issue');
const User = require('../models/User');
const Community = require('../models/Community');
const { awardPoints, revokeIssueRewards, restoreIssueRewards } = require('../services/rewardService');
const { recomputeAndBroadcast } = require('./rankingController');
const { POINTS, ISSUE_STATUSES, ROLES } = require('../utils/constants');
const { deleteFromCloudinary } = require('../middleware/upload');

const applyCommunityClawbackForIssue = async (issue, cleanupAwards, actorId) => {
  if (!issue.assignedTo || !cleanupAwards || cleanupAwards <= 0) {
    return { reversedPoints: 0, cleanupAwardsReversed: 0 };
  }

  const reversedPoints = cleanupAwards * POINTS.COMMUNITY_CLEANUP;
  const community = await Community.findByIdAndUpdate(
    issue.assignedTo,
    {
      $inc: {
        'stats.cleanupsCompleted': -cleanupAwards,
        'stats.totalPoints': -reversedPoints,
      },
    },
    { new: true }
  );

  if (community) {
    if (community.stats.cleanupsCompleted < 0) community.stats.cleanupsCompleted = 0;
    if (community.stats.totalPoints < 0) community.stats.totalPoints = 0;
    await community.save({ validateBeforeSave: false });
  }

  issue.communityClawback = {
    applied: true,
    appliedAt: new Date(),
    appliedBy: actorId || null,
    cleanupAwardsReversed: cleanupAwards,
    reversedPoints,
  };

  issue.communityRestore = {
    applied: false,
    appliedAt: undefined,
    appliedBy: undefined,
    cleanupAwardsRestored: 0,
    restoredPoints: 0,
  };

  return { reversedPoints, cleanupAwardsReversed: cleanupAwards };
};

const applyCommunityRestoreForIssue = async (issue, actorId) => {
  if (!issue.assignedTo || !issue.communityClawback?.applied || issue.communityRestore?.applied) {
    return { restoredPoints: 0, cleanupAwardsRestored: 0 };
  }

  const cleanupAwards = issue.communityClawback.cleanupAwardsReversed || 0;
  if (cleanupAwards <= 0) {
    return { restoredPoints: 0, cleanupAwardsRestored: 0 };
  }

  const restoredPoints = cleanupAwards * POINTS.COMMUNITY_CLEANUP;
  await Community.findByIdAndUpdate(issue.assignedTo, {
    $inc: {
      'stats.cleanupsCompleted': cleanupAwards,
      'stats.totalPoints': restoredPoints,
    },
  });

  issue.communityRestore = {
    applied: true,
    appliedAt: new Date(),
    appliedBy: actorId || null,
    cleanupAwardsRestored: cleanupAwards,
    restoredPoints,
  };
  issue.communityClawback = {
    applied: false,
    appliedAt: issue.communityClawback?.appliedAt,
    appliedBy: issue.communityClawback?.appliedBy,
    cleanupAwardsReversed: 0,
    reversedPoints: 0,
  };

  return { restoredPoints, cleanupAwardsRestored: cleanupAwards };
};

const buildPagination = (page = 1, limit = 20) => {
  const safePage = Math.max(parseInt(page, 10) || 1, 1);
  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 100);
  return {
    page: safePage,
    limit: safeLimit,
    skip: (safePage - 1) * safeLimit,
  };
};

const parseBoolean = (value) => {
  if (value === undefined) return undefined;
  if (typeof value === 'boolean') return value;
  return String(value).toLowerCase() === 'true';
};

const buildIssueAdminQuery = ({ status, search, category, includeDeleted, deletedOnly }) => {
  const query = {};
  const wantDeletedOnly = parseBoolean(deletedOnly) === true;
  const wantIncludeDeleted = parseBoolean(includeDeleted) === true;

  if (wantDeletedOnly) {
    query.isDeleted = true;
  } else if (!wantIncludeDeleted) {
    query.isDeleted = { $ne: true };
  }

  if (status) query.status = status;
  if (category) query.category = category;
  if (search) {
    const regex = new RegExp(search, 'i');
    query.$or = [
      { title: regex },
      { description: regex },
      { 'location.city': regex },
      { 'location.region': regex },
    ];
  }

  return query;
};

// @desc   Admin dashboard overview
// @route  GET /api/admin/overview
const getOverview = async (req, res, next) => {
  try {
    const [
      totalIssues,
      pendingIssues,
      underReviewIssues,
      verifiedIssues,
      rejectedIssues,
      deletedIssues,
      totalUsers,
      activeUsers,
      totalCommunities,
      activeCommunities,
    ] = await Promise.all([
      Issue.countDocuments({ isDeleted: { $ne: true } }),
      Issue.countDocuments({ status: 'pending', isDeleted: { $ne: true } }),
      Issue.countDocuments({ status: 'under_review', isDeleted: { $ne: true } }),
      Issue.countDocuments({ status: 'verified', isDeleted: { $ne: true } }),
      Issue.countDocuments({ status: 'rejected', isDeleted: { $ne: true } }),
      Issue.countDocuments({ isDeleted: true }),
      User.countDocuments(),
      User.countDocuments({ isActive: true }),
      Community.countDocuments(),
      Community.countDocuments({ isActive: true }),
    ]);

    const reviewQueue = await Issue.find({ status: 'under_review', isDeleted: { $ne: true } })
      .populate('reporter', 'name email role')
      .populate('assignedTo', 'name slug')
      .sort({ updatedAt: -1 })
      .limit(10)
      .select('title status severity category mlVerification location createdAt updatedAt');

    const recentIssues = await Issue.find({ isDeleted: { $ne: true } })
      .populate('reporter', 'name')
      .sort({ createdAt: -1 })
      .limit(10)
      .select('title status severity category createdAt');

    res.json({
      success: true,
      data: {
        stats: {
          totalIssues,
          pendingIssues,
          underReviewIssues,
          verifiedIssues,
          rejectedIssues,
          deletedIssues,
          totalUsers,
          activeUsers,
          totalCommunities,
          activeCommunities,
        },
        reviewQueue,
        recentIssues,
      },
    });
  } catch (err) {
    next(err);
  }
};

// @desc   Admin list issues
// @route  GET /api/admin/issues
const listIssues = async (req, res, next) => {
  try {
    const { status, search, category, includeDeleted, deletedOnly, page = 1, limit = 20 } = req.query;
    const { page: safePage, limit: safeLimit, skip } = buildPagination(page, limit);

    const query = buildIssueAdminQuery({ status, search, category, includeDeleted, deletedOnly });

    const [total, issues] = await Promise.all([
      Issue.countDocuments(query),
      Issue.find(query)
        .populate('reporter', 'name email role')
        .populate('assignedTo', 'name slug')
        .populate('taggedCommunities.community', 'name slug')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(safeLimit),
    ]);

    res.json({
      success: true,
      total,
      page: safePage,
      pages: Math.ceil(total / safeLimit),
      data: issues,
    });
  } catch (err) {
    next(err);
  }
};

// @desc   Admin list deleted issues
// @route  GET /api/admin/issues/deleted
const listDeletedIssues = async (req, res, next) => {
  try {
    req.query.deletedOnly = true;
    return listIssues(req, res, next);
  } catch (err) {
    next(err);
  }
};

// @desc   Admin soft delete issue (hide from all non-admin users)
// @route  PATCH /api/admin/issues/:id/delete
const softDeleteIssue = async (req, res, next) => {
  try {
    const { reason } = req.body;
    const issue = await Issue.findById(req.params.id);
    if (!issue) return res.status(404).json({ success: false, message: 'Issue not found' });

    if (issue.isDeleted) {
      return res.status(400).json({ success: false, message: 'Issue already deleted' });
    }

    issue.isDeleted = true;
    issue.isPublic = false;
    issue.deletedAt = new Date();
    issue.deletedBy = req.user._id;
    issue.deleteReason = reason || 'Deleted by super admin';

    let clawbackSummary = null;
    let communityClawback = null;
    if (!issue.rewardClawback?.applied) {
      clawbackSummary = await revokeIssueRewards(issue, req.user._id, issue.deleteReason);
      issue.rewardClawback = {
        applied: true,
        appliedAt: new Date(),
        appliedBy: req.user._id,
        reversedPoints: clawbackSummary.reversedPoints,
        reversedRewards: clawbackSummary.reversedRewardIds,
        reversedEntries: clawbackSummary.reversedEntries,
      };

      communityClawback = await applyCommunityClawbackForIssue(
        issue,
        clawbackSummary.resolvedRewardCount,
        req.user._id
      );
    }

    issue.statusHistory.push({
      status: issue.status,
      changedBy: req.user._id,
      note: clawbackSummary?.reversedPoints
        ? `Soft deleted by admin. Reason: ${issue.deleteReason}. Reversed ${clawbackSummary.reversedPoints} user points${communityClawback?.reversedPoints ? ` and ${communityClawback.reversedPoints} community points` : ''}.`
        : `Soft deleted by admin. Reason: ${issue.deleteReason}`,
    });

    await issue.save();
    res.json({
      success: true,
      message: clawbackSummary?.reversedPoints
        ? `Issue deleted and ${clawbackSummary.reversedPoints} points reversed`
        : 'Issue deleted and hidden from users',
      data: issue,
    });
  } catch (err) {
    next(err);
  }
};

// @desc   Admin restore soft-deleted issue
// @route  PATCH /api/admin/issues/:id/restore
const restoreIssue = async (req, res, next) => {
  try {
    const issue = await Issue.findById(req.params.id);
    if (!issue) return res.status(404).json({ success: false, message: 'Issue not found' });
    if (!issue.isDeleted) {
      return res.status(400).json({ success: false, message: 'Issue is not deleted' });
    }

    let restoreSummary = null;
    let communityRestore = null;
    if (issue.rewardClawback?.applied && !issue.rewardRestore?.applied) {
      restoreSummary = await restoreIssueRewards(issue, req.user._id, 'Issue restored by admin');
      issue.rewardRestore = {
        applied: true,
        appliedAt: new Date(),
        appliedBy: req.user._id,
        restoredPoints: restoreSummary.restoredPoints,
        restoredRewards: restoreSummary.restoredRewardIds,
      };
      // Reset clawback state so future delete can claw back again.
      issue.rewardClawback = {
        applied: false,
        appliedAt: issue.rewardClawback?.appliedAt,
        appliedBy: issue.rewardClawback?.appliedBy,
        reversedPoints: 0,
        reversedRewards: [],
        reversedEntries: [],
      };
    }

    communityRestore = await applyCommunityRestoreForIssue(issue, req.user._id);

    issue.isDeleted = false;
    issue.isPublic = true;
    issue.deletedAt = undefined;
    issue.deletedBy = undefined;
    issue.deleteReason = undefined;
    issue.statusHistory.push({
      status: issue.status,
      changedBy: req.user._id,
      note: restoreSummary?.restoredPoints
        ? `Issue restored by admin. Restored ${restoreSummary.restoredPoints} user points${communityRestore?.restoredPoints ? ` and ${communityRestore.restoredPoints} community points` : ''}.`
        : 'Issue restored by admin',
    });

    await issue.save();
    res.json({
      success: true,
      message: restoreSummary?.restoredPoints
        ? `Issue restored and ${restoreSummary.restoredPoints} points reinstated`
        : 'Issue restored',
      data: issue,
    });
  } catch (err) {
    next(err);
  }
};

// @desc   Admin permanently purge issue and images
// @route  DELETE /api/admin/issues/:id/purge
const permanentlyDeleteIssue = async (req, res, next) => {
  try {
    const issue = await Issue.findById(req.params.id);
    if (!issue) return res.status(404).json({ success: false, message: 'Issue not found' });
    if (!issue.isDeleted) {
      return res.status(400).json({ success: false, message: 'Soft delete issue before permanent deletion' });
    }

    if (!issue.rewardClawback?.applied) {
      const clawbackSummary = await revokeIssueRewards(issue, req.user._id, issue.deleteReason || 'Permanent delete');
      issue.rewardClawback = {
        applied: true,
        appliedAt: new Date(),
        appliedBy: req.user._id,
        reversedPoints: clawbackSummary.reversedPoints,
        reversedRewards: clawbackSummary.reversedRewardIds,
        reversedEntries: clawbackSummary.reversedEntries,
      };
      await applyCommunityClawbackForIssue(issue, clawbackSummary.resolvedRewardCount, req.user._id);
      await issue.save();
    }

    const imagePublicIds = [issue.beforeImage?.publicId, ...(issue.afterImages || []).map((img) => img.publicId)]
      .filter(Boolean);

    await Promise.all(imagePublicIds.map((publicId) => deleteFromCloudinary(publicId)));
    await Issue.deleteOne({ _id: issue._id });

    res.json({ success: true, message: 'Issue permanently deleted', purgedImages: imagePublicIds.length });
  } catch (err) {
    next(err);
  }
};

// @desc   Admin manual issue review
// @route  PATCH /api/admin/issues/:id/review
const reviewIssue = async (req, res, next) => {
  try {
    const { status, note, assignedTo } = req.body;

    if (!ISSUE_STATUSES.includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status value' });
    }

    const issue = await Issue.findById(req.params.id);
    if (!issue) {
      return res.status(404).json({ success: false, message: 'Issue not found' });
    }

    if (assignedTo !== undefined) {
      issue.assignedTo = assignedTo || null;
    }

    const previousStatus = issue.status;
    issue.status = status;
    issue.statusHistory.push({
      status,
      changedBy: req.user._id,
      note: note || 'Manual admin review update',
    });

    issue.mlVerification = {
      ...issue.mlVerification,
      manualOverride: {
        overridden: true,
        overriddenBy: req.user._id,
        reason: note || `Status manually set to ${status}`,
        overriddenAt: new Date(),
      },
    };

    if (status === 'verified') {
      issue.moderationOutcome = {
        status: 'verified',
        source: 'admin',
        reason: note || 'Verified by admin',
        actor: req.user._id,
        decidedAt: new Date(),
      };
    } else if (status === 'rejected') {
      issue.moderationOutcome = {
        status: 'rejected',
        source: 'admin',
        reason: note || 'Rejected by admin',
        actor: req.user._id,
        decidedAt: new Date(),
      };
    } else {
      issue.moderationOutcome = undefined;
    }

    if (status === 'verified' && previousStatus !== 'verified') {
      const beneficiary = issue.assignedVolunteer || issue.reporter;

      await User.findByIdAndUpdate(beneficiary, {
        $inc: { 'stats.issuesResolved': 1, 'stats.cleanupsDone': 1 },
      });
      await awardPoints(
        beneficiary,
        POINTS.ISSUE_RESOLVED,
        'issue_resolved',
        `Admin verified issue: ${issue.title}`,
        issue._id
      );

      if (issue.assignedTo) {
        await Community.findByIdAndUpdate(issue.assignedTo, {
          $inc: { 'stats.cleanupsCompleted': 1, 'stats.totalPoints': POINTS.COMMUNITY_CLEANUP },
        });

        await recomputeAndBroadcast('admin_manual_verify');
      }
    }

    await issue.save();

    const populated = await Issue.findById(issue._id)
      .populate('reporter', 'name email role')
      .populate('assignedTo', 'name slug')
      .populate('assignedVolunteer', 'name email role')
      .populate('taggedCommunities.community', 'name slug');

    res.json({ success: true, data: populated });
  } catch (err) {
    next(err);
  }
};

// @desc   Admin list users
// @route  GET /api/admin/users
const listUsers = async (req, res, next) => {
  try {
    const { search, role, isActive, page = 1, limit = 20 } = req.query;
    const { page: safePage, limit: safeLimit, skip } = buildPagination(page, limit);

    const query = {};
    if (search) {
      const regex = new RegExp(search, 'i');
      query.$or = [{ name: regex }, { email: regex }];
    }
    if (role) query.role = role;
    const activeFilter = parseBoolean(isActive);
    if (activeFilter !== undefined) query.isActive = activeFilter;

    const [total, users] = await Promise.all([
      User.countDocuments(query),
      User.find(query)
        .select('-password -verificationToken -resetPasswordToken -resetPasswordExpire')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(safeLimit),
    ]);

    res.json({
      success: true,
      total,
      page: safePage,
      pages: Math.ceil(total / safeLimit),
      data: users,
    });
  } catch (err) {
    next(err);
  }
};

// @desc   Admin update user
// @route  PATCH /api/admin/users/:id
const updateUser = async (req, res, next) => {
  try {
    const updates = {};
    const allowedRoles = [ROLES.USER, ROLES.COMMUNITY_ADMIN, ROLES.PLATFORM_ADMIN, ROLES.NGO];

    if (req.body.role !== undefined) {
      if (!allowedRoles.includes(req.body.role)) {
        return res.status(400).json({ success: false, message: 'Invalid role value' });
      }
      updates.role = req.body.role;
    }

    if (req.body.isActive !== undefined) updates.isActive = parseBoolean(req.body.isActive);
    if (req.body.isVerified !== undefined) updates.isVerified = parseBoolean(req.body.isVerified);

    if (String(req.user._id) === req.params.id && updates.role && updates.role !== ROLES.PLATFORM_ADMIN) {
      return res.status(400).json({ success: false, message: 'You cannot remove your own platform admin role' });
    }

    const user = await User.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true })
      .select('-password -verificationToken -resetPasswordToken -resetPasswordExpire');

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    res.json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
};

// @desc   Admin list communities
// @route  GET /api/admin/communities
const listCommunities = async (req, res, next) => {
  try {
    const { search, type, isActive, isVerified, page = 1, limit = 20 } = req.query;
    const { page: safePage, limit: safeLimit, skip } = buildPagination(page, limit);

    const query = {};
    if (search) query.name = new RegExp(search, 'i');
    if (type) query.type = type;

    const activeFilter = parseBoolean(isActive);
    if (activeFilter !== undefined) query.isActive = activeFilter;

    const verifiedFilter = parseBoolean(isVerified);
    if (verifiedFilter !== undefined) query.isVerified = verifiedFilter;

    const [total, communities] = await Promise.all([
      Community.countDocuments(query),
      Community.find(query)
        .populate('admin', 'name email role')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(safeLimit),
    ]);

    res.json({
      success: true,
      total,
      page: safePage,
      pages: Math.ceil(total / safeLimit),
      data: communities,
    });
  } catch (err) {
    next(err);
  }
};

// @desc   Admin update community
// @route  PATCH /api/admin/communities/:id
const updateCommunity = async (req, res, next) => {
  try {
    const updates = {};
    if (req.body.isActive !== undefined) updates.isActive = parseBoolean(req.body.isActive);
    if (req.body.isVerified !== undefined) updates.isVerified = parseBoolean(req.body.isVerified);

    const community = await Community.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    }).populate('admin', 'name email role');

    if (!community) {
      return res.status(404).json({ success: false, message: 'Community not found' });
    }

    res.json({ success: true, data: community });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getOverview,
  listIssues,
  listDeletedIssues,
  softDeleteIssue,
  restoreIssue,
  permanentlyDeleteIssue,
  reviewIssue,
  listUsers,
  updateUser,
  listCommunities,
  updateCommunity,
};
