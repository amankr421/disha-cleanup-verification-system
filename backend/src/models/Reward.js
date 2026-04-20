const mongoose = require('mongoose');

const rewardSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: {
    type: String,
    enum: ['issue_reported', 'issue_resolved', 'ml_verified_cleanup', 'community_join',
      'badge_earned', 'ngo_recognition', 'first_report', 'streak_bonus'],
    required: true,
  },
  points: { type: Number, required: true },
  description: String,
  relatedIssue: { type: mongoose.Schema.Types.ObjectId, ref: 'Issue' },
  relatedCommunity: { type: mongoose.Schema.Types.ObjectId, ref: 'Community' },
  badge: {
    earned: { type: Boolean, default: false },
    name: String,
    tier: { type: String, enum: ['bronze', 'silver', 'gold', 'platinum'] },
  },
}, { timestamps: true });

// POINT ALLOCATION LOGIC
// issue_reported:          10 pts
// issue_resolved:          50 pts
// ml_verified_cleanup:     100 pts
// community_join:          5 pts
// ngo_recognition:         200 pts
// first_report:            25 pts (bonus)
// streak_bonus:            30 pts per 7-day streak

rewardSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model('Reward', rewardSchema);
