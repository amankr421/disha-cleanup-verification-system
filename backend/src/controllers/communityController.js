const Community = require('../models/Community');
const User = require('../models/User');
const { awardPoints } = require('../services/rewardService');
const { POINTS } = require('../utils/constants');

// @desc   Create community
// @route  POST /api/communities
const createCommunity = async (req, res, next) => {
  try {
    const { name, description, type, regions, tags, isPublic } = req.body;

    const community = await Community.create({
      name, description, type, regions, tags, isPublic,
      admin: req.user._id,
      members: [{ user: req.user._id, role: 'admin' }],
      stats: { totalMembers: 1 },
    });

    // Add to user's communities
    await User.findByIdAndUpdate(req.user._id, {
      $push: { communities: community._id },
      role: 'community_admin',
    });

    res.status(201).json({ success: true, data: community });
  } catch (err) {
    next(err);
  }
};

// @desc   Get communities (with filters)
// @route  GET /api/communities
const getCommunities = async (req, res, next) => {
  try {
    const { region, type, search, page = 1, limit = 20 } = req.query;
    const query = { isActive: true, isPublic: true };

    if (region) query.regions = { $in: [region] };
    if (type) query.type = type;
    if (search) query.name = new RegExp(search, 'i');

    const total = await Community.countDocuments(query);
    const communities = await Community.find(query)
      .populate('admin', 'name avatar')
      .select('-members')
      .sort({ 'stats.totalPoints': -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    res.json({ success: true, count: communities.length, total, data: communities });
  } catch (err) {
    next(err);
  }
};

// @desc   Get single community
// @route  GET /api/communities/:id
const getCommunity = async (req, res, next) => {
  try {
    const community = await Community.findOne({ $or: [{ _id: req.params.id }, { slug: req.params.id }] })
      .populate('admin', 'name avatar stats')
      .populate('members.user', 'name avatar stats');

    if (!community) return res.status(404).json({ success: false, message: 'Community not found' });
    res.json({ success: true, data: community });
  } catch (err) {
    next(err);
  }
};

// @desc   Join community
// @route  POST /api/communities/:id/join
const joinCommunity = async (req, res, next) => {
  try {
    const community = await Community.findById(req.params.id);
    if (!community) return res.status(404).json({ success: false, message: 'Community not found' });

    const isMember = community.members.some(m => m.user.toString() === req.user._id.toString());
    if (isMember) return res.status(400).json({ success: false, message: 'Already a member' });

    community.members.push({ user: req.user._id, role: 'member' });
    community.stats.totalMembers += 1;
    await community.save();

    await User.findByIdAndUpdate(req.user._id, { $addToSet: { communities: community._id } });
    await awardPoints(req.user._id, POINTS.COMMUNITY_JOIN, 'community_join', `Joined community: ${community.name}`, null);

    res.json({ success: true, message: 'Joined community successfully', data: community });
  } catch (err) {
    next(err);
  }
};

// @desc   Leave community
// @route  POST /api/communities/:id/leave
const leaveCommunity = async (req, res, next) => {
  try {
    const community = await Community.findById(req.params.id);
    if (!community) return res.status(404).json({ success: false, message: 'Community not found' });

    if (community.admin.toString() === req.user._id.toString()) {
      return res.status(400).json({ success: false, message: 'Admin cannot leave. Transfer ownership first.' });
    }

    community.members = community.members.filter(m => m.user.toString() !== req.user._id.toString());
    community.stats.totalMembers = Math.max(0, community.stats.totalMembers - 1);
    await community.save();

    await User.findByIdAndUpdate(req.user._id, { $pull: { communities: community._id } });

    res.json({ success: true, message: 'Left community successfully' });
  } catch (err) {
    next(err);
  }
};

module.exports = { createCommunity, getCommunities, getCommunity, joinCommunity, leaveCommunity };
