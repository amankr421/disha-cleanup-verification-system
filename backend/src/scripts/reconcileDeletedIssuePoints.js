require('dotenv').config();

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Issue = require('../models/Issue');
const Reward = require('../models/Reward');
const { revokeIssueRewards } = require('../services/rewardService');

const args = process.argv.slice(2);
const hasFlag = (flag) => args.includes(flag);
const getArgValue = (key) => {
  const found = args.find((arg) => arg.startsWith(`${key}=`));
  if (!found) return undefined;
  return found.slice(key.length + 1);
};

const APPLY = hasFlag('--apply');
const ONLY_FAKE = hasFlag('--only-fake');
const ISSUE_IDS = getArgValue('--issueIds');

const FAKE_REASON_REGEX = /(fake|fraud|spam|invalid|abuse)/i;

const parseIssueIds = () => {
  if (!ISSUE_IDS) return [];
  return ISSUE_IDS
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)
    .filter((id) => mongoose.Types.ObjectId.isValid(id));
};

const buildQuery = () => {
  const query = {
    isDeleted: true,
    'rewardClawback.applied': { $ne: true },
  };

  const issueIds = parseIssueIds();
  if (issueIds.length) {
    query._id = { $in: issueIds };
  }

  if (ONLY_FAKE) {
    query.deleteReason = FAKE_REASON_REGEX;
  }

  return query;
};

const summarizeIssueRewards = async (issueId) => {
  const rewards = await Reward.find({
    relatedIssue: issueId,
    type: { $in: ['issue_reported', 'issue_resolved', 'ml_verified_cleanup', 'first_report'] },
  }).select('user points type');

  const totalPoints = rewards.reduce((sum, reward) => sum + (reward.points || 0), 0);
  return {
    totalPoints,
    rewardCount: rewards.length,
  };
};

const run = async () => {
  await connectDB();

  const query = buildQuery();
  const issues = await Issue.find(query).select('_id title status deleteReason rewardClawback');

  if (!issues.length) {
    console.log('No deleted issues found for reconciliation.');
    return;
  }

  console.log(`Found ${issues.length} deleted issue(s) eligible for reconciliation.`);
  console.log(APPLY ? 'Mode: APPLY (will update DB)' : 'Mode: DRY RUN (no DB writes)');

  let scanned = 0;
  let totalPointsToReverse = 0;
  let issuesWithRewards = 0;

  for (const issue of issues) {
    scanned += 1;

    if (!APPLY) {
      const summary = await summarizeIssueRewards(issue._id);
      if (summary.rewardCount > 0) {
        issuesWithRewards += 1;
        totalPointsToReverse += summary.totalPoints;
      }

      console.log(
        `[DRY] ${issue._id} | ${issue.title} | rewards=${summary.rewardCount} | points=${summary.totalPoints}`
      );
      continue;
    }

    const result = await revokeIssueRewards(
      issue,
      null,
      'Backfill reconciliation for previously deleted issue'
    );

    issue.rewardClawback = {
      applied: true,
      appliedAt: new Date(),
      appliedBy: null,
      reversedPoints: result.reversedPoints,
      reversedRewards: result.reversedRewardIds,
      reversedEntries: result.reversedEntries,
    };
    await issue.save();

    if (result.reversedPoints > 0) {
      issuesWithRewards += 1;
      totalPointsToReverse += result.reversedPoints;
    }

    console.log(
      `[APPLY] ${issue._id} | ${issue.title} | reversedRewards=${result.reversedRewardIds.length} | reversedPoints=${result.reversedPoints}`
    );
  }

  console.log('--- Reconciliation Summary ---');
  console.log(`Scanned issues: ${scanned}`);
  console.log(`Issues with reversible rewards: ${issuesWithRewards}`);
  console.log(`Total points ${APPLY ? 'reversed' : 'to reverse'}: ${totalPointsToReverse}`);
};

run()
  .catch((err) => {
    console.error('Reconciliation failed:', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await mongoose.connection.close();
    } catch (e) {
      // ignore close errors
    }
  });
