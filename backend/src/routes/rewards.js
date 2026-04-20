// rewards.js
const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const Reward = require('../models/Reward');

router.use(protect);
router.get('/my', async (req, res, next) => {
  try {
    const rewards = await Reward.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(50);
    res.json({ success: true, data: rewards });
  } catch (err) { next(err); }
});

module.exports = router;
