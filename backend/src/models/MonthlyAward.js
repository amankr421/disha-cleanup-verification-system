const mongoose = require('mongoose');

const monthlyAwardSchema = new mongoose.Schema({
  month: { type: Number, required: true, min: 1, max: 12 },
  year: { type: Number, required: true },
  rank: { type: Number, required: true, enum: [1, 2, 3] },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  username: { type: String, required: true },
  monthlyPoints: { type: Number, required: true },
  awardType: { type: String, enum: ['gold', 'silver', 'bronze'], required: true },
  badgeId: { type: mongoose.Schema.Types.ObjectId },
  awardDate: { type: Date, default: Date.now },
}, { timestamps: true });

// Index for faster queries
monthlyAwardSchema.index({ month: 1, year: 1 });
monthlyAwardSchema.index({ userId: 1 });
monthlyAwardSchema.index({ month: 1, year: 1, rank: 1 });

module.exports = mongoose.model('MonthlyAward', monthlyAwardSchema);
