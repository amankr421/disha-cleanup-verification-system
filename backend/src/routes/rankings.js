// ---- rankings.js ----
const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const { getTopUsers, getTopCommunities, getUserRanking, recomputeRankings } = require('../controllers/rankingController');

router.get('/users', getTopUsers);
router.get('/communities', getTopCommunities);
router.get('/users/:userId', getUserRanking);
router.post('/recompute', protect, authorize('platform_admin'), recomputeRankings);

module.exports = router;
