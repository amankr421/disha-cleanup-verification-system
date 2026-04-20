require('dotenv').config();

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const { BADGE_THRESHOLDS } = require('../utils/constants');

const tierOrder = ['bronze', 'silver', 'gold', 'platinum'];

const buildThresholdBadge = (tier) => ({
  type: tier,
  name: `${tier.charAt(0).toUpperCase() + tier.slice(1)} Activist`,
  description: `Earned ${BADGE_THRESHOLDS[tier]}+ points`,
});

const run = async () => {
  await connectDB();

  const users = await User.find({}).select('name badges stats.totalPoints');
  let updated = 0;

  for (const user of users) {
    const totalPoints = user?.stats?.totalPoints || 0;
    const existing = user.badges || [];

    const specialBadges = existing.filter((b) => b.type === 'special');
    const eligibleThresholdBadges = tierOrder
      .filter((tier) => totalPoints >= BADGE_THRESHOLDS[tier])
      .map((tier) => buildThresholdBadge(tier));

    const nextBadges = [...specialBadges, ...eligibleThresholdBadges];

    const normalizedCurrent = JSON.stringify(
      existing
        .filter((b) => b.type === 'special' || tierOrder.includes(b.type))
        .map((b) => ({ type: b.type, name: b.name, description: b.description }))
        .sort((a, b) => a.type.localeCompare(b.type))
    );
    const normalizedNext = JSON.stringify(
      nextBadges
        .map((b) => ({ type: b.type, name: b.name, description: b.description }))
        .sort((a, b) => a.type.localeCompare(b.type))
    );

    if (normalizedCurrent !== normalizedNext) {
      user.badges = nextBadges;
      await user.save({ validateBeforeSave: false });
      updated += 1;
      console.log(`Updated badges for ${user.name} (${user._id}) -> ${nextBadges.map((b) => b.type).join(', ') || 'none'}`);
    }
  }

  console.log(`Badge recalculation complete. Updated users: ${updated}/${users.length}`);
};

run()
  .catch((err) => {
    console.error('Badge recalculation failed:', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await mongoose.connection.close();
    } catch (e) {
      // ignore close errors
    }
  });
