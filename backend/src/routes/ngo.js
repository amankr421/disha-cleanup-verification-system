const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const { getDashboard, getRegionalStats, getVerifiedReports, getMLStats } = require('../controllers/ngoController');

router.use(protect, authorize('ngo', 'platform_admin'));
router.get('/dashboard', getDashboard);
router.get('/regional-stats', getRegionalStats);
router.get('/reports', getVerifiedReports);
router.get('/ml-stats', getMLStats);

module.exports = router;
