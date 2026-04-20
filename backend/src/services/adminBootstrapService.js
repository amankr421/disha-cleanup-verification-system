const User = require('../models/User');
const { ROLES } = require('../utils/constants');

const ensureDefaultAdmin = async () => {
  const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const adminPassword = (process.env.ADMIN_PASSWORD || '').trim();
  const adminName = (process.env.ADMIN_NAME || 'DISHA Super Admin').trim();

  if (!adminEmail || !adminPassword) {
    return;
  }

  try {
    const existing = await User.findOne({ email: adminEmail });

    if (!existing) {
      await User.create({
        name: adminName,
        email: adminEmail,
        password: adminPassword,
        role: ROLES.PLATFORM_ADMIN,
        isVerified: true,
      });
      console.log(`[admin-bootstrap] Created platform admin: ${adminEmail}`);
      return;
    }

    let changed = false;
    if (existing.role !== ROLES.PLATFORM_ADMIN) {
      existing.role = ROLES.PLATFORM_ADMIN;
      changed = true;
    }
    if (!existing.isVerified) {
      existing.isVerified = true;
      changed = true;
    }

    if (changed) {
      await existing.save({ validateBeforeSave: false });
      console.log(`[admin-bootstrap] Updated user role to platform_admin: ${adminEmail}`);
    }
  } catch (err) {
    console.error('[admin-bootstrap] failed:', err.message);
  }
};

module.exports = { ensureDefaultAdmin };
