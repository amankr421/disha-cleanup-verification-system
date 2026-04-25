const mongoose = require('mongoose');

const rankingSchema = new mongoose.Schema({
  entityType: { type: String, enum: ['user', 'community'], required: true },
  entityId: { type: mongoose.Schema.Types.ObjectId, required: true, refPath: 'entityModel' },
  entityModel: { type: String, enum: ['User', 'Community'], required: true },
  globalRank: { type: Number, default: 0 },
  monthlyRank: { type: Number, default: 0 },
  regionRank: { type: Number, default: 0 },
  region: String,
  scores: {
    issuesResolved: { type: Number, default: 0 },
    mlVerifiedCleanups: { type: Number, default: 0 },
    participationFrequency: { type: Number, default: 0 },
    communityEngagement: { type: Number, default: 0 },
    rewardPoints: { type: Number, default: 0 },
    totalScore: { type: Number, default: 0 },
    monthlyScore: { type: Number, default: 0 },
  },
  history: [
    {
      rank: Number,
      score: Number,
      recordedAt: { type: Date, default: Date.now },
    },
  ],
  lastUpdated: { type: Date, default: Date.now },
}, { timestamps: true });

rankingSchema.index({ entityType: 1, globalRank: 1 });
rankingSchema.index({ entityType: 1, region: 1, regionRank: 1 });

module.exports = mongoose.model('Ranking', rankingSchema);
