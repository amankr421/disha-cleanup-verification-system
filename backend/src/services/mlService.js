const axios = require('axios');
const Issue = require('../models/Issue');
const User = require('../models/User');
const Community = require('../models/Community');
const Notification = require('../models/Notification');
const { emitToUser } = require('../config/socket');
const { awardPoints } = require('./rewardService');
const { POINTS } = require('../utils/constants');

const ML_URL = process.env.ML_SERVICE_URL || 'http://localhost:8000';
const VERIFIED_THRESHOLD = parseFloat(process.env.CONFIDENCE_THRESHOLD || '0.40');
const REVIEW_THRESHOLD = parseFloat(process.env.ML_REVIEW_THRESHOLD || '0.20');

const buildMlCandidates = () => {
  const configured = (process.env.ML_SERVICE_URL || ML_URL).replace(/\/$/, '');
  const fallback = configured.includes(':8001')
    ? 'http://localhost:8000'
    : 'http://localhost:8001';
  return [configured, fallback];
};

/**
 * Calls the Python ML microservice to compare before/after images.
 * Updates issue status based on confidence score.
 */
const triggerMLVerification = async (issueId, beforeImageUrl, afterImageUrl) => {
  try {
    let response = null;
    let lastError = null;

    for (const baseUrl of buildMlCandidates()) {
      try {
        response = await axios.post(`${baseUrl}/verify`, {
          before_url: beforeImageUrl,
          after_url: afterImageUrl,
          issue_id: issueId.toString(),
        }, { timeout: 60000 });
        break;
      } catch (e) {
        lastError = e;
      }
    }

    if (!response) {
      throw lastError || new Error('No ML response received');
    }

    const {
      confidence_score,
      garbage_detected,
      clean_area_confirmed,
      model_version,
      verdict,
      cleanup_percent,
      detections_before,
      detections_after,
    } = response.data;

    const issue = await Issue.findById(issueId);
    if (!issue) return;

    issue.mlVerification = {
      isVerified: confidence_score >= VERIFIED_THRESHOLD && clean_area_confirmed,
      confidenceScore: confidence_score,
      garbageDetected: garbage_detected,
      cleanAreaConfirmed: clean_area_confirmed,
      verifiedAt: new Date(),
      mlModel: model_version,
    };

    const normalizedVerdict = typeof verdict === 'string' ? verdict.toUpperCase() : null;
    const isApproved = confidence_score >= VERIFIED_THRESHOLD && clean_area_confirmed;
    const isUnderReview = confidence_score >= REVIEW_THRESHOLD;
    const newStatus = isApproved ? 'verified' : isUnderReview ? 'under_review' : 'rejected';

    issue.status = newStatus;
    issue.statusHistory.push({
      status: newStatus,
      note:
        cleanup_percent !== undefined && cleanup_percent !== null
          ? `ML verification: score=${confidence_score.toFixed(2)}, clean=${clean_area_confirmed}, verdict=${normalizedVerdict || 'N/A'}, cleanup=${Number(cleanup_percent).toFixed(1)}%, before=${detections_before ?? 'N/A'}, after=${detections_after ?? 'N/A'}`
          : `ML verification: score=${confidence_score.toFixed(2)}, clean=${clean_area_confirmed}, verdict=${normalizedVerdict || 'N/A'}`,
    });

    if (newStatus === 'verified' || newStatus === 'rejected') {
      issue.moderationOutcome = {
        status: newStatus,
        source: 'ml',
        reason: newStatus === 'rejected'
          ? `ML score ${(confidence_score * 100).toFixed(1)}% is below required threshold`
          : `ML score ${(confidence_score * 100).toFixed(1)}% passed verification`,
        decidedAt: new Date(),
      };
    }

    if (newStatus === 'verified') {
      issue.pointsAwarded = POINTS.ML_VERIFIED_CLEANUP;
      await handleMLVerified(issue);
    }

    await issue.save();

    // Notify reporter
    const notif = await Notification.create({
      recipient: issue.reporter,
      type: 'ml_verified',
      title: newStatus === 'verified' ? 'Cleanup Verified! ✅' : 'Verification Update',
      message: newStatus === 'verified'
        ? `Your cleanup for "${issue.title}" was verified with ${(confidence_score * 100).toFixed(1)}% confidence!`
        : newStatus === 'under_review'
          ? `ML check score: ${(confidence_score * 100).toFixed(1)}%. An admin will review shortly.`
          : `ML check score: ${(confidence_score * 100).toFixed(1)}%. The submission was rejected, but an admin can still approve it.`,
      data: { issueId: issue._id },
    });
    emitToUser(issue.reporter.toString(), 'notification', notif);
    emitToUser(issue.reporter.toString(), 'mlResult', {
      issueId,
      status: newStatus,
      confidence_score,
      verdict: normalizedVerdict,
      cleanup_percent,
      detections_before,
      detections_after,
    });

  } catch (err) {
    console.error('ML verification error:', err.message);
    // Mark for manual review on ML failure
    await Issue.findByIdAndUpdate(issueId, {
      status: 'under_review',
      $push: { statusHistory: { status: 'under_review', note: 'ML service unavailable — manual review required' } },
    });
  }
};

const handleMLVerified = async (issue) => {
  const beneficiary = issue.assignedVolunteer || issue.reporter;

  // Award cleanup performer (assigned volunteer), fallback to reporter for legacy issues
  await User.findByIdAndUpdate(beneficiary, {
    $inc: { 'stats.issuesResolved': 1, 'stats.cleanupsDone': 1 },
  });
  await awardPoints(beneficiary, POINTS.ML_VERIFIED_CLEANUP, 'ml_verified_cleanup', `ML verified cleanup: ${issue.title}`, issue._id);

  // Award assigned community
  if (issue.assignedTo) {
    await Community.findByIdAndUpdate(issue.assignedTo, {
      $inc: { 'stats.cleanupsCompleted': 1, 'stats.totalPoints': POINTS.COMMUNITY_CLEANUP },
    });
  }
};

module.exports = { triggerMLVerification };
