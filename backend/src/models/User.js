const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const normalizeUsername = (value = '') =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  username: {
    type: String,
    unique: true,
    sparse: true,
    lowercase: true,
    trim: true,
    minlength: 3,
    maxlength: 24,
    match: [/^[a-z0-9_]+$/, 'Username can only contain lowercase letters, numbers, and underscores'],
  },
  email: { type: String, required: true, unique: true, lowercase: true },
  password: { type: String, minlength: 6 },
  googleId: { type: String },
  avatar: { type: String, default: '' },
  role: {
    type: String,
    enum: ['user', 'community_admin', 'platform_admin', 'ngo'],
    default: 'user',
  },
  isVerified: { type: Boolean, default: false },
  verificationToken: String,
  resetPasswordToken: String,
  resetPasswordExpire: Date,
  bio: { type: String, maxlength: 300 },
  location: {
    city: String,
    district: String,
    region: String,
    coordinates: {
      lat: Number,
      lng: Number,
    },
  },
  communities: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Community' }],
  followers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  following: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  stats: {
    issuesReported: { type: Number, default: 0 },
    issuesResolved: { type: Number, default: 0 },
    cleanupsDone: { type: Number, default: 0 },
    totalPoints: { type: Number, default: 0 },
    monthlyPoints: { type: Number, default: 0 },
    rank: { type: Number, default: 0 },
    monthlyRank: { type: Number, default: 0 },
  },
  lastMonthlyReset: { type: Date, default: null },
  badges: [
    {
      type: { type: String, enum: ['bronze', 'silver', 'gold', 'platinum', 'special'] },
      name: String,
      description: String,
      awardedAt: { type: Date, default: Date.now },
    },
  ],
  notificationPrefs: {
    email: { type: Boolean, default: true },
    inApp: { type: Boolean, default: true },
    tagAlerts: { type: Boolean, default: true },
    statusAlerts: { type: Boolean, default: true },
  },
  privacyPrefs: {
    showEmailOnProfile: { type: Boolean, default: false },
    showLocationOnProfile: { type: Boolean, default: true },
  },
  isActive: { type: Boolean, default: true },
  lastLogin: Date,
}, { timestamps: true });

userSchema.pre('validate', async function (next) {
  if (!this.isModified('username') && this.username) return next();

  const preferred = normalizeUsername(this.username || this.email?.split('@')[0] || this.name || 'user');
  const base = preferred.length >= 3 ? preferred : `user_${String(this._id).slice(-6)}`;

  let candidate = base;
  let suffix = 0;

  // Ensure username uniqueness even when auto-generating for legacy users.
  while (await this.constructor.exists({ username: candidate, _id: { $ne: this._id } })) {
    suffix += 1;
    candidate = `${base.slice(0, Math.max(3, 24 - String(suffix).length))}${suffix}`;
  }

  this.username = candidate;
  next();
});

// Hash password before saving
userSchema.pre('save', async function (next) {
  if (!this.isModified('password') || !this.password) return next();
  const salt = await bcrypt.genSalt(12);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

// Compare passwords
userSchema.methods.matchPassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

// Virtual for full name
userSchema.virtual('displayName').get(function () {
  return this.name;
});

module.exports = mongoose.model('User', userSchema);
