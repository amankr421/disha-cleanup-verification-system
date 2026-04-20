const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { createCommunity, getCommunities, getCommunity, joinCommunity, leaveCommunity } = require('../controllers/communityController');

router.get('/', getCommunities);
router.get('/:id', getCommunity);

router.use(protect);
router.post('/', createCommunity);
router.post('/:id/join', joinCommunity);
router.post('/:id/leave', leaveCommunity);

module.exports = router;
