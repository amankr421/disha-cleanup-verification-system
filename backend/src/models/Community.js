const mongoose = require('mongoose');

const communitySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, unique: true },
  slug: { type: String, unique: true, lowercase: true },
  description: { type: String, required: true, maxlength: 1000 },
  avatar: { type: String, default: '' },
  coverImage: { type: String, default: '' },
  admin: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  members: [
    {
      user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      role: { type: String, enum: ['member', 'moderator', 'admin'], default: 'member' },
      joinedAt: { type: Date, default: Date.now },
    },
  ],
  type: {
    type: String,
    enum: ['location_based', 'region_independent', 'national', 'ngo_linked'],
    default: 'region_independent',
  },
  regions: [String],
  tags: [String],
  isPublic: { type: Boolean, default: true },
  isVerified: { type: Boolean, default: false },
  linkedNGO: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  stats: {
    totalMembers: { type: Number, default: 0 },
    issuesHandled: { type: Number, default: 0 },
    cleanupsCompleted: { type: Number, default: 0 },
    totalPoints: { type: Number, default: 0 },
    rank: { type: Number, default: 0 },
  },
  badges: [
    {
      type: { type: String, enum: ['bronze', 'silver', 'gold', 'platinum'] },
      name: String,
      awardedAt: { type: Date, default: Date.now },
    },
  ],
  isActive: { type: Boolean, default: true },
}, { timestamps: true });

// Auto-generate slug
communitySchema.pre('save', function (next) {
  if (this.isModified('name') && !this.slug) {
    this.slug = this.name.toLowerCase().replace(/\s+/g, '-').replace(/[^\w-]/g, '');
  }
  next();
});

module.exports = mongoose.model('Community', communitySchema);
