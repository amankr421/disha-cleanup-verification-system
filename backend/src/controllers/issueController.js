const Issue = require('../models/Issue');
const User = require('../models/User');
const Community = require('../models/Community');
const Notification = require('../models/Notification');
const { emitToUser, emitToCommunity } = require('../config/socket');
const { awardPoints } = require('../services/rewardService');
const { triggerMLVerification } = require('../services/mlService');
const { POINTS } = require('../utils/constants');

// @desc   Report new issue
// @route  POST /api/issues
const reportIssue = async (req, res, next) => {
  try {
    const {
      title,
      description,
      lat,
      lng,
      address,
      city,
      district,
      region,
      postalCode,
      category,
      severity,
      taggedCommunities,
    } = req.body;

    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Before image is required' });
    }

    const issue = await Issue.create({
      title,
      description,
      reporter: req.user._id,
      category: category || 'garbage',
      severity: severity || 'medium',
      location: {
        address,
        city,
        district,
        region,
        postalCode,
        coordinates: { lat: parseFloat(lat), lng: parseFloat(lng) },
      },
      beforeImage: { url: req.file.path, publicId: req.file.filename },
    });

    // Tag communities
    if (taggedCommunities) {
      const ids = JSON.parse(taggedCommunities);
      for (const cid of ids) {
        const community = await Community.findById(cid);
        if (community) {
          issue.taggedCommunities.push({ community: cid });
          // Notify community members
          community.members.forEach(({ user }) => {
            createNotification(user, 'issue_tagged', 'New Issue Tagged', `A new environmental issue has been tagged to your community: ${title}`, { issueId: issue._id, communityId: cid });
          });
          emitToCommunity(cid.toString(), 'newIssue', { issueId: issue._id, title });
        }
      }
      await issue.save();
    }

    // Update user stats
    await User.findByIdAndUpdate(req.user._id, { $inc: { 'stats.issuesReported': 1 } });

    // Award points
    await awardPoints(req.user._id, POINTS.ISSUE_REPORTED, 'issue_reported', `Reported issue: ${title}`, issue._id);

    const populated = await issue.populate([
      { path: 'reporter', select: 'name username avatar' },
      { path: 'taggedCommunities.community', select: 'name' },
    ]);

    res.status(201).json({ success: true, data: populated });
  } catch (err) {
    next(err);
  }
};

const buildIssueQuery = ({ status, category, city, search, lat, lng, radius = 10 }) => {
  const query = { isPublic: true, isDeleted: { $ne: true } };

  if (status) query.status = status;
  if (category) query.category = category;
  if (city) query['location.city'] = new RegExp(city, 'i');

  if (search) {
    const regex = new RegExp(search, 'i');
    query.$or = [
      { title: regex },
      { description: regex },
      { 'location.city': regex },
      { 'location.region': regex },
      { 'location.address': regex },
    ];
  }

  if (lat && lng) {
    query['location.coordinates'] = {
      $near: {
        $geometry: { type: 'Point', coordinates: [parseFloat(lng), parseFloat(lat)] },
        $maxDistance: parseFloat(radius) * 1000,
      },
    };
  }

  return query;
};

// @desc   Get all issues (with filters)
// @route  GET /api/issues
const getIssues = async (req, res, next) => {
  try {
    const { status, category, city, search, lat, lng, radius = 10, page = 1, limit = 20 } = req.query;
    const query = buildIssueQuery({ status, category, city, search, lat, lng, radius });

    const total = await Issue.countDocuments(query);
    const issues = await Issue.find(query)
      .populate('reporter', 'name username avatar')
      .populate('taggedCommunities.community', 'name slug')
      .populate('assignedVolunteer', 'name username avatar')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    res.json({ success: true, count: issues.length, total, page: parseInt(page, 10), pages: Math.ceil(total / limit), data: issues });
  } catch (err) {
    next(err);
  }
};

// @desc   Get logged-in user's own issues
// @route  GET /api/issues/my
const getMyIssues = async (req, res, next) => {
  try {
    const { status, category, city, search, page = 1, limit = 20 } = req.query;
    const query = buildIssueQuery({ status, category, city, search });
    query.reporter = req.user._id;

    const total = await Issue.countDocuments(query);
    const issues = await Issue.find(query)
      .populate('reporter', 'name username avatar')
      .populate('taggedCommunities.community', 'name slug')
      .populate('assignedVolunteer', 'name username avatar')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    res.json({ success: true, count: issues.length, total, page: parseInt(page, 10), pages: Math.ceil(total / limit), data: issues });
  } catch (err) {
    next(err);
  }
};

// @desc   Get issues tagged to logged-in user's communities
// @route  GET /api/issues/tagged
const getTaggedIssues = async (req, res, next) => {
  try {
    const { status, category, city, search, page = 1, limit = 20 } = req.query;
    const query = buildIssueQuery({ status, category, city, search });

    const communityIds = (req.user.communities || []).map((community) => community.toString());
    if (!communityIds.length) {
      return res.json({
        success: true,
        count: 0,
        total: 0,
        page: parseInt(page, 10),
        pages: 0,
        data: [],
      });
    }

    query['taggedCommunities.community'] = { $in: communityIds };

    const total = await Issue.countDocuments(query);
    const issues = await Issue.find(query)
      .populate('reporter', 'name username avatar')
      .populate('taggedCommunities.community', 'name slug')
      .populate('assignedVolunteer', 'name username avatar')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit, 10));

    res.json({ success: true, count: issues.length, total, page: parseInt(page, 10), pages: Math.ceil(total / limit), data: issues });
  } catch (err) {
    next(err);
  }
};

// @desc   Get single issue
// @route  GET /api/issues/:id
const getIssue = async (req, res, next) => {
  try {
    const issue = await Issue.findById(req.params.id)
      .populate('reporter', 'name username avatar stats')
      .populate('taggedCommunities.community', 'name slug avatar')
      .populate('assignedTo', 'name slug')
      .populate('assignedVolunteer', 'name username avatar role')
      .populate('comments.user', 'name username avatar');

    if (!issue || issue.isDeleted) return res.status(404).json({ success: false, message: 'Issue not found' });
    res.json({ success: true, data: issue });
  } catch (err) {
    next(err);
  }
};

// @desc   Claim an issue as the first community member
// @route  POST /api/issues/:id/claim
const claimIssue = async (req, res, next) => {
  try {
    const issue = await Issue.findById(req.params.id);
    if (!issue) return res.status(404).json({ success: false, message: 'Issue not found' });

    if (['verified', 'rejected', 'closed'].includes(issue.status)) {
      return res.status(400).json({ success: false, message: 'Issue is already finalized' });
    }

    if (!issue.taggedCommunities?.length) {
      return res.status(400).json({ success: false, message: 'Issue was not tagged to any community' });
    }

    const taggedIds = issue.taggedCommunities.map((tc) => tc.community?.toString()).filter(Boolean);

    const matchedCommunity = await Community.findOne({
      _id: { $in: taggedIds },
      'members.user': req.user._id,
    });

    if (!matchedCommunity) {
      return res.status(403).json({ success: false, message: 'Only members of tagged communities can claim this issue' });
    }

    if (issue.assignedVolunteer && issue.assignedVolunteer.toString() === req.user._id.toString()) {
      const alreadyClaimed = await Issue.findById(issue._id)
        .populate('assignedVolunteer', 'name username avatar role')
        .populate('assignedTo', 'name slug')
        .populate('taggedCommunities.community', 'name slug avatar');
      return res.json({ success: true, message: 'Issue already claimed by you', data: alreadyClaimed });
    }

    const claimedAt = new Date();
    const claimed = await Issue.findOneAndUpdate(
      {
        _id: issue._id,
        status: { $in: ['pending', 'in_progress'] },
        $or: [{ assignedVolunteer: { $exists: false } }, { assignedVolunteer: null }],
      },
      {
        $set: {
          assignedVolunteer: req.user._id,
          assignedTo: matchedCommunity._id,
          assignedBy: req.user._id,
          assignedAt: claimedAt,
          assignmentMethod: 'first_claim',
          status: 'in_progress',
          'taggedCommunities.$[target].isAccepted': true,
          'taggedCommunities.$[target].acceptedAt': claimedAt,
        },
        $push: {
          statusHistory: {
            status: 'in_progress',
            changedBy: req.user._id,
            note: `Claimed by ${req.user.name} from ${matchedCommunity.name}`,
          },
        },
      },
      {
        new: true,
        arrayFilters: [{ 'target.community': matchedCommunity._id }],
      }
    )
      .populate('assignedVolunteer', 'name username avatar role')
      .populate('assignedTo', 'name slug')
      .populate('taggedCommunities.community', 'name slug avatar');

    if (!claimed) {
      const current = await Issue.findById(issue._id).populate('assignedVolunteer', 'name username avatar role');
      return res.status(409).json({
        success: false,
        message: current?.assignedVolunteer
          ? `Issue already claimed by ${current.assignedVolunteer.name}`
          : 'Issue can no longer be claimed',
      });
    }

    createNotification(
      issue.reporter,
      'cleanup_assigned',
      'Issue Claimed by Community',
      `${req.user.name} from ${matchedCommunity.name} accepted your issue: ${issue.title}`,
      { issueId: issue._id, communityId: matchedCommunity._id, userId: req.user._id }
    );

    matchedCommunity.members.forEach(({ user }) => {
      createNotification(
        user,
        'cleanup_assigned',
        'Community Cleanup Claimed',
        `${req.user.name} claimed issue "${issue.title}" in ${issue.location?.city || 'your area'}`,
        { issueId: issue._id, communityId: matchedCommunity._id, userId: req.user._id }
      );
    });

    res.json({ success: true, message: 'Issue claimed successfully', data: claimed });
  } catch (err) {
    next(err);
  }
};

// @desc   Release current claim so another member can pick the issue
// @route  POST /api/issues/:id/release
const releaseClaim = async (req, res, next) => {
  try {
    const issue = await Issue.findById(req.params.id)
      .populate('assignedVolunteer', 'name')
      .populate('assignedTo', 'name')
      .populate('taggedCommunities.community', 'name slug avatar');

    if (!issue) return res.status(404).json({ success: false, message: 'Issue not found' });

    if (!issue.assignedVolunteer) {
      return res.status(400).json({ success: false, message: 'Issue is not currently assigned' });
    }

    if (['under_review', 'verified', 'rejected', 'closed'].includes(issue.status)) {
      return res.status(400).json({ success: false, message: `Cannot release claim while issue is ${issue.status}` });
    }

    const isPrivilegedRole = ['platform_admin', 'community_admin', 'ngo'].includes(req.user.role);
    const isAssignedVolunteer = issue.assignedVolunteer && issue.assignedVolunteer._id.toString() === req.user._id.toString();

    if (!isPrivilegedRole && !isAssignedVolunteer) {
      return res.status(403).json({ success: false, message: 'Only assignee or admins can release this claim' });
    }

    const previousVolunteerId = issue.assignedVolunteer._id;
    const previousVolunteerName = issue.assignedVolunteer.name;
    const previousCommunityId = issue.assignedTo?._id;

    issue.assignedVolunteer = null;
    issue.assignedTo = null;
    issue.assignedBy = null;
    issue.assignedAt = null;
    issue.assignmentMethod = null;
    issue.status = 'pending';
    issue.taggedCommunities = issue.taggedCommunities.map((tc) => ({
      ...tc.toObject(),
      isAccepted: false,
      acceptedAt: undefined,
    }));
    issue.statusHistory.push({
      status: 'pending',
      changedBy: req.user._id,
      note: `Claim released by ${req.user.name}. Issue is open for reassignment.`,
    });

    await issue.save();

    createNotification(
      issue.reporter,
      'status_changed',
      'Cleanup Claim Released',
      `Claim by ${previousVolunteerName} was released. Issue is open for another community member to accept.`,
      { issueId: issue._id, communityId: previousCommunityId, userId: previousVolunteerId }
    );

    createNotification(
      previousVolunteerId,
      'status_changed',
      'Cleanup Assignment Released',
      `Your claim for "${issue.title}" was released.`,
      { issueId: issue._id, communityId: previousCommunityId }
    );

    issue.taggedCommunities.forEach((tc) => {
      const communityId = tc.community?._id;
      if (communityId) {
        emitToCommunity(communityId.toString(), 'issueReopened', { issueId: issue._id, title: issue.title });
      }
    });

    const populated = await Issue.findById(issue._id)
      .populate('assignedVolunteer', 'name username avatar role')
      .populate('assignedTo', 'name slug')
      .populate('taggedCommunities.community', 'name slug avatar')
      .populate('reporter', 'name username avatar stats')
      .populate('comments.user', 'name username avatar');

    res.json({ success: true, message: 'Claim released. Issue is now open to claim.', data: populated });
  } catch (err) {
    next(err);
  }
};

// @desc   Upload after image(s) and trigger ML
// @route  POST /api/issues/:id/after-image
const uploadAfterImage = async (req, res, next) => {
  try {
    const issue = await Issue.findById(req.params.id);
    if (!issue) return res.status(404).json({ success: false, message: 'Issue not found' });

    if (issue.status === 'verified' || issue.status === 'rejected') {
      return res.status(400).json({ success: false, message: 'Issue is already finalized' });
    }

    const isPrivilegedRole = ['platform_admin', 'community_admin', 'ngo'].includes(req.user.role);
    const isAssignedVolunteer = issue.assignedVolunteer && issue.assignedVolunteer.toString() === req.user._id.toString();
    const hasTaggedCommunities = issue.taggedCommunities && issue.taggedCommunities.length > 0;
    const fallbackReporterFlow = !hasTaggedCommunities && !issue.assignedVolunteer && issue.reporter.toString() === req.user._id.toString();

    if (!isPrivilegedRole && !isAssignedVolunteer && !fallbackReporterFlow) {
      return res.status(403).json({
        success: false,
        message: 'Only the assigned member or an admin can upload after images for this issue',
      });
    }

    if (!req.file) return res.status(400).json({ success: false, message: 'After image is required' });

    issue.afterImages.push({ url: req.file.path, publicId: req.file.filename, uploadedBy: req.user._id });
    issue.status = 'under_review';
    issue.statusHistory.push({ status: 'under_review', changedBy: req.user._id, note: 'After image uploaded, ML verification triggered' });
    await issue.save();

    // Trigger ML verification asynchronously
    triggerMLVerification(issue._id, issue.beforeImage.url, req.file.path).catch(console.error);

    res.json({ success: true, message: 'After image uploaded. ML verification in progress.', data: issue });
  } catch (err) {
    next(err);
  }
};

// @desc   Update issue status (admin/community admin)
// @route  PATCH /api/issues/:id/status
const updateStatus = async (req, res, next) => {
  try {
    const { status, note } = req.body;
    const issue = await Issue.findById(req.params.id);
    if (!issue) return res.status(404).json({ success: false, message: 'Issue not found' });

    const previousStatus = issue.status;

    issue.status = status;
    issue.statusHistory.push({ status, changedBy: req.user._id, note });

    if (status === 'verified' && previousStatus !== 'verified') {
      issue.mlVerification.manualOverride = { overridden: true, overriddenBy: req.user._id, reason: note, overriddenAt: new Date() };
      issue.moderationOutcome = {
        status: 'verified',
        source: 'admin',
        reason: note || 'Verified by admin',
        actor: req.user._id,
        decidedAt: new Date(),
      };
      await handleVerified(issue);
    }

    if (status === 'rejected') {
      issue.moderationOutcome = {
        status: 'rejected',
        source: 'admin',
        reason: note || 'Rejected by admin',
        actor: req.user._id,
        decidedAt: new Date(),
      };
    }

    if (!['verified', 'rejected'].includes(status)) {
      issue.moderationOutcome = undefined;
    }

    await issue.save();

    // Notify reporter
    createNotification(issue.reporter, 'status_changed', 'Issue Status Updated', `Your issue "${issue.title}" is now ${status}`, { issueId: issue._id });
    emitToUser(issue.reporter.toString(), 'statusChanged', { issueId: issue._id, status });

    res.json({ success: true, data: issue });
  } catch (err) {
    next(err);
  }
};

// @desc   Toggle issue upvote
// @route  POST /api/issues/:id/upvote
const toggleUpvote = async (req, res, next) => {
  try {
    const issue = await Issue.findById(req.params.id);
    if (!issue || issue.isDeleted) return res.status(404).json({ success: false, message: 'Issue not found' });

    const userId = req.user._id.toString();
    const existingIndex = (issue.upvotes || []).findIndex((u) => u.toString() === userId);

    if (existingIndex >= 0) {
      issue.upvotes.splice(existingIndex, 1);
    } else {
      issue.upvotes.push(req.user._id);
    }

    await issue.save();
    res.json({ success: true, liked: existingIndex < 0, upvotes: issue.upvotes.length });
  } catch (err) {
    next(err);
  }
};

// @desc   Add comment
// @route  POST /api/issues/:id/comment
const addComment = async (req, res, next) => {
  try {
    const issue = await Issue.findById(req.params.id);
    if (!issue) return res.status(404).json({ success: false, message: 'Issue not found' });
    issue.comments.push({ user: req.user._id, text: req.body.text });
    await issue.save();
    res.json({ success: true, data: issue.comments });
  } catch (err) {
    next(err);
  }
};

// --- Helpers ---
const handleVerified = async (issue) => {
  const beneficiary = issue.assignedVolunteer || issue.reporter;
  await User.findByIdAndUpdate(beneficiary, { $inc: { 'stats.issuesResolved': 1, 'stats.cleanupsDone': 1 } });
  await awardPoints(beneficiary, POINTS.ISSUE_RESOLVED, 'issue_resolved', `Issue verified: ${issue.title}`, issue._id);

  if (issue.assignedTo) {
    await Community.findByIdAndUpdate(issue.assignedTo, {
      $inc: { 'stats.cleanupsCompleted': 1, 'stats.totalPoints': POINTS.COMMUNITY_CLEANUP },
    });
  }
};

const createNotification = async (userId, type, title, message, data = {}) => {
  try {
    const notif = await Notification.create({ recipient: userId, type, title, message, data });
    emitToUser(userId.toString(), 'notification', notif);
  } catch (e) {}
};

module.exports = { reportIssue, getIssues, getMyIssues, getTaggedIssues, getIssue, claimIssue, releaseClaim, uploadAfterImage, updateStatus, toggleUpvote, addComment };
