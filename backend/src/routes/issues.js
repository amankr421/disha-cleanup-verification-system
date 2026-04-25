const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const {
  reportIssue, getIssues, getMyIssues, getTaggedIssues, getIssue, claimIssue, releaseClaim, uploadAfterImage, updateStatus, toggleUpvote, addComment,
} = require('../controllers/issueController');

router.get('/', getIssues);
router.get('/my', protect, getMyIssues);
router.get('/tagged', protect, getTaggedIssues);
router.get('/:id', getIssue);

router.use(protect);
router.post('/', (req, res, next) => { req.uploadFolder = 'issues/before'; next(); }, upload.single('image'), reportIssue);
router.post('/:id/claim', claimIssue);
router.post('/:id/release', releaseClaim);
router.post('/:id/after-image', (req, res, next) => { req.uploadFolder = 'issues/after'; next(); }, upload.single('image'), uploadAfterImage);
router.patch('/:id/status', authorize('platform_admin', 'community_admin', 'ngo'), updateStatus);
router.post('/:id/upvote', toggleUpvote);
router.post('/:id/comment', addComment);

module.exports = router;
