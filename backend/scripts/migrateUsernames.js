/**
 * Migration script to ensure all existing users have usernames
 * Run: node scripts/migrateUsernames.js
 */
require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../src/models/User');

const normalizeUsername = (value = '') =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);

async function migrateUsernames() {
  try {
    console.log('🔌 Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/disha', {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });
    console.log('✅ MongoDB connected');

    console.log('📊 Checking users without usernames...');
    const usersWithoutUsername = await User.find({
      $or: [{ username: { $exists: false } }, { username: null }, { username: '' }],
    });

    console.log(`⏳ Found ${usersWithoutUsername.length} users without usernames`);

    let updated = 0;
    let failed = 0;

    for (const user of usersWithoutUsername) {
      try {
        const preferred = normalizeUsername(user.email?.split('@')[0] || user.name || 'user');
        const base = preferred.length >= 3 ? preferred : `user_${String(user._id).slice(-6)}`;

        let candidate = base;
        let suffix = 0;

        // Ensure uniqueness
        while (await User.exists({ username: candidate, _id: { $ne: user._id } })) {
          suffix += 1;
          candidate = `${base.slice(0, Math.max(3, 24 - String(suffix).length))}${suffix}`;
        }

        user.username = candidate;
        await user.save();
        console.log(`✅ User ${user.name} → @${candidate}`);
        updated++;
      } catch (err) {
        console.log(`❌ Failed to migrate ${user.name}: ${err.message}`);
        failed++;
      }
    }

    console.log(`\n📈 Migration complete: ${updated} updated, ${failed} failed`);
    process.exit(0);
  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    process.exit(1);
  }
}

migrateUsernames();
