require('dotenv').config();

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Community = require('../models/Community');

const run = async () => {
  await connectDB();

  const communities = await Community.find({ isActive: true })
    .sort({ 'stats.totalPoints': -1 })
    .limit(10)
    .select('name stats.totalPoints stats.cleanupsCompleted');

  for (const community of communities) {
    console.log(`${community.name} | ${community.stats?.totalPoints || 0} | cleanups=${community.stats?.cleanupsCompleted || 0}`);
  }
};

run()
  .catch((err) => {
    console.error('Inspect communities failed:', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await mongoose.connection.close();
    } catch (e) {
      // ignore close errors
    }
  });
