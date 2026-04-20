const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: {
    type: String,
    enum: [
      'issue_tagged',
      'status_changed',
      'ml_verified',
      'badge_earned',
      'community_invite',
      'rank_updated',
      'new_member',
      'cleanup_assigned',
      'comment_added',
      'system',
    ],
    required: true,
  },
  title: { type: String, required: true },
  message: { type: String, required: true },
  data: {
    issueId: { type: mongoose.Schema.Types.ObjectId, ref: 'Issue' },
    communityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Community' },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    badge: String,
    rank: Number,
  },
  isRead: { type: Boolean, default: false },
  readAt: Date,
}, { timestamps: true });

notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
