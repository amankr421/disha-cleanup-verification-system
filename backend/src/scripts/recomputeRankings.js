require('dotenv').config();

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const { recomputeAll } = require('../controllers/rankingController');

const run = async () => {
  await connectDB();
  const result = await recomputeAll();
  console.log(`Rankings recomputed. Users: ${result.users}, Communities: ${result.communities}`);
};

run()
  .catch((err) => {
    console.error('Recompute failed:', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await mongoose.connection.close();
    } catch (e) {
      // ignore close errors
    }
  });
