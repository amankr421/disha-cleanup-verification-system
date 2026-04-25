const mongoose = require('mongoose');

const issueSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  description: { type: String, required: true },
  reporter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  status: {
    type: String,
    enum: ['pending', 'in_progress', 'under_review', 'verified', 'rejected', 'closed'],
    default: 'pending',
  },
  severity: {
    type: String,
    enum: ['low', 'medium', 'high', 'critical'],
    default: 'medium',
  },
  category: {
    type: String,
    enum: ['garbage', 'water_pollution', 'air_pollution', 'deforestation', 'illegal_dumping', 'other'],
    default: 'garbage',
  },
  location: {
    address: String,
    city: String,
    district: String,
    region: String,
    postalCode: String,
    coordinates: {
      lat: { type: Number, required: true },
      lng: { type: Number, required: true },
    },
  },
  beforeImage: {
    url: { type: String, required: true },
    publicId: String,
    uploadedAt: { type: Date, default: Date.now },
  },
  afterImages: [
    {
      url: String,
      publicId: String,
      uploadedAt: { type: Date, default: Date.now },
      uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    },
  ],
  taggedCommunities: [
    {
      community: { type: mongoose.Schema.Types.ObjectId, ref: 'Community' },
      taggedAt: { type: Date, default: Date.now },
      acceptedAt: Date,
      isAccepted: { type: Boolean, default: false },
    },
  ],
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'Community' },
  assignedVolunteer: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  assignedAt: Date,
  assignmentMethod: {
    type: String,
    enum: ['first_claim', 'admin_assign'],
  },
  mlVerification: {
    isVerified: { type: Boolean, default: false },
    confidenceScore: { type: Number, default: 0 },
    garbageDetected: Boolean,
    cleanAreaConfirmed: Boolean,
    verifiedAt: Date,
    mlModel: String,
    manualOverride: {
      overridden: { type: Boolean, default: false },
      overriddenBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      reason: String,
      overriddenAt: Date,
    },
  },
  moderationOutcome: {
    status: {
      type: String,
      enum: ['verified', 'rejected'],
    },
    source: {
      type: String,
      enum: ['ml', 'admin'],
    },
    reason: String,
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    decidedAt: Date,
  },
  rewardClawback: {
    applied: { type: Boolean, default: false },
    appliedAt: Date,
    appliedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reversedPoints: { type: Number, default: 0 },
    reversedRewards: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Reward' }],
    reversedEntries: [
      {
        user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        rewardType: String,
        points: Number,
        description: String,
      },
    ],
  },
  rewardRestore: {
    applied: { type: Boolean, default: false },
    appliedAt: Date,
    appliedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    restoredPoints: { type: Number, default: 0 },
    restoredRewards: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Reward' }],
  },
  communityClawback: {
    applied: { type: Boolean, default: false },
    appliedAt: Date,
    appliedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    cleanupAwardsReversed: { type: Number, default: 0 },
    reversedPoints: { type: Number, default: 0 },
  },
  communityRestore: {
    applied: { type: Boolean, default: false },
    appliedAt: Date,
    appliedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    cleanupAwardsRestored: { type: Number, default: 0 },
    restoredPoints: { type: Number, default: 0 },
  },
  statusHistory: [
    {
      status: String,
      changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      changedAt: { type: Date, default: Date.now },
      note: String,
    },
  ],
  upvotes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  comments: [
    {
      user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      text: String,
      createdAt: { type: Date, default: Date.now },
    },
  ],
  pointsAwarded: { type: Number, default: 0 },
  isPublic: { type: Boolean, default: true },
  isDeleted: { type: Boolean, default: false },
  deletedAt: Date,
  deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  deleteReason: String,
}, { timestamps: true });

// Geo index for location-based queries
issueSchema.index({ 'location.coordinates': '2dsphere' });
issueSchema.index({ status: 1, createdAt: -1 });
issueSchema.index({ reporter: 1 });
issueSchema.index({ isDeleted: 1, createdAt: -1 });

module.exports = mongoose.model('Issue', issueSchema);
