const Issue = require('../models/Issue');
const Community = require('../models/Community');
const User = require('../models/User');
const Ranking = require('../models/Ranking');

// @desc   NGO Dashboard summary
// @route  GET /api/ngo/dashboard
const getDashboard = async (req, res, next) => {
  try {
    const [
      totalIssues,
      verifiedIssues,
      pendingIssues,
      totalCommunities,
      totalUsers,
    ] = await Promise.all([
      Issue.countDocuments({ isDeleted: { $ne: true } }),
      Issue.countDocuments({ status: 'verified', isDeleted: { $ne: true } }),
      Issue.countDocuments({ status: 'pending', isDeleted: { $ne: true } }),
      Community.countDocuments({ isActive: true }),
      User.countDocuments({ isActive: true }),
    ]);

    const recentVerified = await Issue.find({ status: 'verified', isDeleted: { $ne: true } })
      .sort({ updatedAt: -1 })
      .limit(10)
      .populate('reporter', 'name')
      .populate('assignedTo', 'name');

    const topCommunities = await Ranking.find({ entityType: 'community' })
      .sort({ globalRank: 1 })
      .limit(5)
      .populate('entityId', 'name stats regions');

    res.json({
      success: true,
      data: {
        stats: { totalIssues, verifiedIssues, pendingIssues, totalCommunities, totalUsers },
        recentVerified,
        topCommunities,
      },
    });
  } catch (err) {
    next(err);
  }
};

// @desc   Regional statistics
// @route  GET /api/ngo/regional-stats
const getRegionalStats = async (req, res, next) => {
  try {
    const stats = await Issue.aggregate([
      { $match: { isDeleted: { $ne: true } } },
      {
        $group: {
          _id: '$location.city',
          total: { $sum: 1 },
          verified: { $sum: { $cond: [{ $eq: ['$status', 'verified'] }, 1, 0] } },
          pending: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } },
          avgConfidence: { $avg: '$mlVerification.confidenceScore' },
        },
      },
      { $sort: { total: -1 } },
      { $limit: 50 },
    ]);

    res.json({ success: true, data: stats });
  } catch (err) {
    next(err);
  }
};

// @desc   Get verified reports for download
// @route  GET /api/ngo/reports
const getVerifiedReports = async (req, res, next) => {
  try {
    const { from, to, region, community } = req.query;
    const query = { status: 'verified', isDeleted: { $ne: true } };

    if (from || to) {
      query.updatedAt = {};
      if (from) query.updatedAt.$gte = new Date(from);
      if (to) query.updatedAt.$lte = new Date(to);
    }
    if (region) query['location.region'] = region;

    const issues = await Issue.find(query)
      .populate('reporter', 'name email')
      .populate('assignedTo', 'name')
      .sort({ updatedAt: -1 })
      .limit(500);

    res.json({ success: true, count: issues.length, data: issues });
  } catch (err) {
    next(err);
  }
};

// @desc   ML confidence monitoring
// @route  GET /api/ngo/ml-stats
const getMLStats = async (req, res, next) => {
  try {
    const stats = await Issue.aggregate([
      { $match: { 'mlVerification.isVerified': true, isDeleted: { $ne: true } } },
      {
        $group: {
          _id: null,
          avgConfidence: { $avg: '$mlVerification.confidenceScore' },
          totalVerified: { $sum: 1 },
          highConfidence: { $sum: { $cond: [{ $gte: ['$mlVerification.confidenceScore', 0.9] }, 1, 0] } },
          lowConfidence: { $sum: { $cond: [{ $lt: ['$mlVerification.confidenceScore', 0.2] }, 1, 0] } },
          manualOverrides: { $sum: { $cond: ['$mlVerification.manualOverride.overridden', 1, 0] } },
        },
      },
    ]);

    res.json({ success: true, data: stats[0] || {} });
  } catch (err) {
    next(err);
  }
};

module.exports = { getDashboard, getRegionalStats, getVerifiedReports, getMLStats };
