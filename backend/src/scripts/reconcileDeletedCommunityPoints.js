require('dotenv').config();

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Issue = require('../models/Issue');
const Community = require('../models/Community');
const { POINTS } = require('../utils/constants');

const args = process.argv.slice(2);
const APPLY = args.includes('--apply');

const resolvedTypes = new Set(['issue_resolved', 'ml_verified_cleanup']);

const run = async () => {
  await connectDB();

  const issues = await Issue.find({
    isDeleted: true,
    assignedTo: { $exists: true, $ne: null },
    'rewardClawback.applied': true,
    'communityClawback.applied': { $ne: true },
  }).select('_id title assignedTo rewardClawback communityClawback');

  if (!issues.length) {
    console.log('No deleted issues found for community reconciliation.');
    return;
  }

  console.log(`Found ${issues.length} deleted issue(s) eligible for community reconciliation.`);
  console.log(APPLY ? 'Mode: APPLY (will update DB)' : 'Mode: DRY RUN (no DB writes)');

  let totalCommunityPoints = 0;
  let touched = 0;

  for (const issue of issues) {
    const entries = issue.rewardClawback?.reversedEntries || [];
    const cleanupAwards = entries.filter((entry) => resolvedTypes.has(entry.rewardType || entry.type)).length;
    const reversedPoints = cleanupAwards * POINTS.COMMUNITY_CLEANUP;

    if (!APPLY) {
      console.log(`[DRY] ${issue._id} | ${issue.title} | cleanupAwards=${cleanupAwards} | communityPoints=${reversedPoints}`);
      if (reversedPoints > 0) {
        totalCommunityPoints += reversedPoints;
        touched += 1;
      }
      continue;
    }

    if (cleanupAwards > 0) {
      const community = await Community.findByIdAndUpdate(
        issue.assignedTo,
        {
          $inc: {
            'stats.cleanupsCompleted': -cleanupAwards,
            'stats.totalPoints': -reversedPoints,
          },
        },
        { new: true }
      );

      if (community) {
        if (community.stats.cleanupsCompleted < 0) community.stats.cleanupsCompleted = 0;
        if (community.stats.totalPoints < 0) community.stats.totalPoints = 0;
        await community.save({ validateBeforeSave: false });
      }

      totalCommunityPoints += reversedPoints;
      touched += 1;
    }

    issue.communityClawback = {
      applied: true,
      appliedAt: new Date(),
      appliedBy: null,
      cleanupAwardsReversed: cleanupAwards,
      reversedPoints,
    };
    issue.communityRestore = {
      applied: false,
      appliedAt: undefined,
      appliedBy: undefined,
      cleanupAwardsRestored: 0,
      restoredPoints: 0,
    };
    await issue.save();

    console.log(`[APPLY] ${issue._id} | ${issue.title} | cleanupAwards=${cleanupAwards} | communityPoints=${reversedPoints}`);
  }

  console.log('--- Community Reconciliation Summary ---');
  console.log(`Scanned issues: ${issues.length}`);
  console.log(`Issues affecting communities: ${touched}`);
  console.log(`Total community points ${APPLY ? 'reversed' : 'to reverse'}: ${totalCommunityPoints}`);
};

run()
  .catch((err) => {
    console.error('Community reconciliation failed:', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await mongoose.connection.close();
    } catch (e) {
      // ignore close errors
    }
  });
