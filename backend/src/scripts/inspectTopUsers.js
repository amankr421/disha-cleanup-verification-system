require('dotenv').config();

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');

const run = async () => {
  await connectDB();

  const users = await User.find({ role: { $ne: 'platform_admin' } })
    .sort({ 'stats.totalPoints': -1 })
    .limit(10)
    .select('name stats.totalPoints badges.type');

  for (const user of users) {
    const tiers = (user.badges || []).map((b) => b.type).join(',') || 'none';
    console.log(`${user.name} | ${user.stats?.totalPoints || 0} | ${tiers}`);
  }
};

run()
  .catch((err) => {
    console.error('Inspect failed:', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await mongoose.connection.close();
    } catch (e) {
      // ignore close errors
    }
  });
