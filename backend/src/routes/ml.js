const express = require('express');
const router = express.Router();
const Issue = require('../models/Issue');
const { triggerMLVerification } = require('../services/mlService');
const { protect, authorize } = require('../middleware/auth');

// Internal webhook from ML service (secured by shared secret in production)
router.post('/callback', async (req, res, next) => {
  try {
    const { issue_id, confidence_score, garbage_detected, clean_area_confirmed, model_version } = req.body;
    const secret = req.headers['x-ml-secret'];
    if (secret !== process.env.ML_CALLBACK_SECRET && process.env.NODE_ENV === 'production') {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    // Update issue directly
    const issue = await Issue.findByIdAndUpdate(issue_id, {
      mlVerification: { isVerified: clean_area_confirmed && confidence_score >= 0.4, confidenceScore: confidence_score, garbageDetected: garbage_detected, cleanAreaConfirmed: clean_area_confirmed, verifiedAt: new Date(), mlModel: model_version },
    }, { new: true });
    res.json({ success: true, issueId: issue_id });
  } catch (err) { next(err); }
});

// Admin: manually re-trigger ML for an issue
router.post('/re-verify/:issueId', protect, authorize('platform_admin'), async (req, res, next) => {
  try {
    const issue = await Issue.findById(req.params.issueId);
    if (!issue || !issue.beforeImage || issue.afterImages.length === 0) {
      return res.status(400).json({ success: false, message: 'Issue not ready for ML verification' });
    }
    const afterUrl = issue.afterImages[issue.afterImages.length - 1].url;
    triggerMLVerification(issue._id, issue.beforeImage.url, afterUrl).catch(console.error);
    res.json({ success: true, message: 'ML re-verification triggered' });
  } catch (err) { next(err); }
});

module.exports = router;
