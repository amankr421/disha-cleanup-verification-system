const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const router = express.Router();
const { protect } = require('../middleware/auth');
const User = require('../models/User');
const Issue = require('../models/Issue');

const USER_SELECT = 'name username email avatar role bio stats badges location communities followers following createdAt notificationPrefs privacyPrefs';

const resolveUserQuery = (idOrUsername) => {
  if (mongoose.Types.ObjectId.isValid(idOrUsername)) {
    return User.findById(idOrUsername);
  }
  // Try username first, then email/name (for backwards compatibility with existing users)
  return User.findOne({
    $or: [
      { username: String(idOrUsername).toLowerCase() },
      { email: String(idOrUsername).toLowerCase() },
      { name: String(idOrUsername) },
    ],
  });
};

const issueProjection = 'title description reporter status severity category location beforeImage afterImages mlVerification moderationOutcome upvotes comments createdAt updatedAt';

// GET /api/users/search?username=abc
router.get('/search', async (req, res, next) => {
  try {
    const term = String(req.query.username || '').trim().toLowerCase().replace(/^@+/, '');
    if (!term) {
      return res.json({ success: true, count: 0, data: [] });
    }

    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const query = {
      isActive: true,
      $or: [
        { username: term },
        { username: { $regex: `^${escaped}`, $options: 'i' } },
        { name: { $regex: escaped, $options: 'i' } },
        { email: { $regex: escaped, $options: 'i' } },
      ],
    };

    const users = await User.find(query)
      .select('name username avatar stats role')
      .sort({
        'stats.totalPoints': -1,
        createdAt: -1,
      })
      .limit(8);

    res.json({ success: true, count: users.length, data: users });
  } catch (err) {
    next(err);
  }
});

// GET /api/users/:idOrUsername/profile
router.get('/:idOrUsername/profile', async (req, res, next) => {
  try {
    const user = await resolveUserQuery(req.params.idOrUsername)
      .select(USER_SELECT)
      .populate('communities', 'name slug avatar')
      .populate('followers', 'name username avatar')
      .populate('following', 'name username avatar');

    if (!user) return res.status(404).json({ success: false, message: 'User not found' });

    const targetUserId = user._id;
    const [reportedCount, solvedCount, rejectedCount] = await Promise.all([
      Issue.countDocuments({ reporter: targetUserId, isPublic: true, isDeleted: { $ne: true } }),
      Issue.countDocuments({ status: 'verified', isPublic: true, isDeleted: { $ne: true }, $or: [{ assignedVolunteer: targetUserId }, { reporter: targetUserId }] }),
      Issue.countDocuments({ status: 'rejected', isPublic: true, isDeleted: { $ne: true }, $or: [{ assignedVolunteer: targetUserId }, { reporter: targetUserId }] }),
    ]);

    let requesterId = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        requesterId = String(decoded.id);
      } catch (e) {}
    }

    const isOwnerView = requesterId && String(user._id) === requesterId;

    const privacyPrefs = user.privacyPrefs || {};
    const publicProfile = {
      ...user.toObject(),
      email: (isOwnerView || privacyPrefs.showEmailOnProfile) ? user.email : undefined,
      location: (isOwnerView || privacyPrefs.showLocationOnProfile) ? user.location : undefined,
      notificationPrefs: isOwnerView ? user.notificationPrefs : undefined,
    };

    res.json({
      success: true,
      data: {
        ...publicProfile,
        statsSummary: {
          reportedCount,
          solvedCount,
          rejectedCount,
          followersCount: user.followers?.length || 0,
          followingCount: user.following?.length || 0,
        },
      },
    });
  } catch (err) { next(err); }
});

// GET /api/users/:idOrUsername/issues?type=reported|solved|rejected
router.get('/:idOrUsername/issues', async (req, res, next) => {
  try {
    const user = await resolveUserQuery(req.params.idOrUsername).select('_id');
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });

    const type = String(req.query.type || 'reported');
    const query = { isPublic: true, isDeleted: { $ne: true } };

    if (type === 'solved') {
      query.status = 'verified';
      query.$or = [{ assignedVolunteer: user._id }, { reporter: user._id }];
    } else if (type === 'rejected') {
      query.status = 'rejected';
      query.$or = [{ assignedVolunteer: user._id }, { reporter: user._id }];
    } else {
      query.reporter = user._id;
    }

    const issues = await Issue.find(query)
      .select(issueProjection)
      .populate('reporter', 'name username avatar stats')
      .populate('assignedVolunteer', 'name username avatar')
      .sort({ updatedAt: -1, createdAt: -1 })
      .limit(40);

    res.json({ success: true, data: issues });
  } catch (err) { next(err); }
});

// GET /api/users/:idOrUsername/activity
router.get('/:idOrUsername/activity', async (req, res, next) => {
  try {
    const user = await resolveUserQuery(req.params.idOrUsername).select('_id name username');
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });

    const [reported, solved, rejected, comments] = await Promise.all([
      Issue.find({ reporter: user._id, isPublic: true, isDeleted: { $ne: true } })
        .select('title createdAt status')
        .sort({ createdAt: -1 })
        .limit(12),
      Issue.find({ status: 'verified', isPublic: true, isDeleted: { $ne: true }, $or: [{ assignedVolunteer: user._id }, { reporter: user._id }] })
        .select('title updatedAt moderationOutcome')
        .sort({ updatedAt: -1 })
        .limit(12),
      Issue.find({ status: 'rejected', isPublic: true, isDeleted: { $ne: true }, $or: [{ assignedVolunteer: user._id }, { reporter: user._id }] })
        .select('title updatedAt moderationOutcome')
        .sort({ updatedAt: -1 })
        .limit(12),
      Issue.find({ 'comments.user': user._id, isPublic: true, isDeleted: { $ne: true } })
        .select('title comments')
        .sort({ updatedAt: -1 })
        .limit(12),
    ]);

    const activity = [
      ...reported.map((i) => ({
        type: 'reported',
        issueId: i._id,
        title: i.title,
        at: i.createdAt,
        label: 'Reported an issue',
      })),
      ...solved.map((i) => ({
        type: 'solved',
        issueId: i._id,
        title: i.title,
        at: i.updatedAt,
        label: 'Solved issue verified',
        source: i.moderationOutcome?.source || 'ml',
      })),
      ...rejected.map((i) => ({
        type: 'rejected',
        issueId: i._id,
        title: i.title,
        at: i.updatedAt,
        label: 'Cleanup attempt rejected',
        source: i.moderationOutcome?.source || 'ml',
        reason: i.moderationOutcome?.reason,
      })),
      ...comments.map((i) => {
        const ownComments = (i.comments || [])
          .filter((c) => c.user?.toString() === user._id.toString())
          .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        if (!ownComments.length) return null;
        return {
          type: 'comment',
          issueId: i._id,
          title: i.title,
          at: ownComments[0].createdAt,
          label: 'Commented on an issue',
          comment: ownComments[0].text,
        };
      }).filter(Boolean),
    ]
      .sort((a, b) => new Date(b.at) - new Date(a.at))
      .slice(0, 30);

    res.json({ success: true, data: activity });
  } catch (err) {
    next(err);
  }
});

// POST /api/users/:idOrUsername/follow
router.post('/:idOrUsername/follow', protect, async (req, res, next) => {
  try {
    const target = await resolveUserQuery(req.params.idOrUsername).select('_id name username followers following');
    if (!target) return res.status(404).json({ success: false, message: 'User not found' });

    if (target._id.toString() === req.user._id.toString()) {
      return res.status(400).json({ success: false, message: 'You cannot follow yourself' });
    }

    await Promise.all([
      User.findByIdAndUpdate(req.user._id, { $addToSet: { following: target._id } }),
      User.findByIdAndUpdate(target._id, { $addToSet: { followers: req.user._id } }),
    ]);

    const refreshed = await User.findById(target._id).select('followers following');
    res.json({
      success: true,
      message: 'Now following user',
      data: {
        followersCount: refreshed?.followers?.length || 0,
        followingCount: refreshed?.following?.length || 0,
      },
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/users/:idOrUsername/follow
router.delete('/:idOrUsername/follow', protect, async (req, res, next) => {
  try {
    const target = await resolveUserQuery(req.params.idOrUsername).select('_id');
    if (!target) return res.status(404).json({ success: false, message: 'User not found' });

    await Promise.all([
      User.findByIdAndUpdate(req.user._id, { $pull: { following: target._id } }),
      User.findByIdAndUpdate(target._id, { $pull: { followers: req.user._id } }),
    ]);

    const refreshed = await User.findById(target._id).select('followers following');
    res.json({
      success: true,
      message: 'Unfollowed user',
      data: {
        followersCount: refreshed?.followers?.length || 0,
        followingCount: refreshed?.following?.length || 0,
      },
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/users/profile — update own profile
router.patch('/profile', protect, async (req, res, next) => {
  try {
    const allowed = ['name', 'username', 'bio', 'location', 'notificationPrefs', 'avatar'];
    const updates = {};
    allowed.forEach(f => { if (req.body[f] !== undefined) updates[f] = req.body[f]; });

    if (updates.username) {
      const existing = await User.findOne({ username: String(updates.username).toLowerCase(), _id: { $ne: req.user._id } });
      if (existing) {
        return res.status(400).json({ success: false, message: 'Username is already taken' });
      }
    }

    const user = await User.findByIdAndUpdate(req.user._id, updates, { new: true, runValidators: true })
      .select('-password -verificationToken -resetPasswordToken -resetPasswordExpire');
    res.json({ success: true, data: user });
  } catch (err) { next(err); }
});

// PATCH /api/users/settings — update own notification/privacy settings
router.patch('/settings', protect, async (req, res, next) => {
  try {
    const updates = {};

    if (req.body.notificationPrefs !== undefined) {
      updates.notificationPrefs = req.body.notificationPrefs;
    }

    if (req.body.privacyPrefs !== undefined) {
      updates.privacyPrefs = req.body.privacyPrefs;
    }

    if (!Object.keys(updates).length) {
      return res.status(400).json({ success: false, message: 'No settings provided' });
    }

    const user = await User.findByIdAndUpdate(req.user._id, updates, { new: true, runValidators: true })
      .select('-password -verificationToken -resetPasswordToken -resetPasswordExpire');

    res.json({
      success: true,
      message: 'Settings updated',
      data: {
        notificationPrefs: user.notificationPrefs,
        privacyPrefs: user.privacyPrefs,
      },
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
