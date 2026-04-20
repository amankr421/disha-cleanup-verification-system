const express = require('express');
const router = express.Router();

const { protect, authorize } = require('../middleware/auth');
const {
  getOverview,
  listIssues,
  listDeletedIssues,
  softDeleteIssue,
  restoreIssue,
  permanentlyDeleteIssue,
  reviewIssue,
  listUsers,
  updateUser,
  listCommunities,
  updateCommunity,
} = require('../controllers/adminController');

router.use(protect, authorize('platform_admin'));

router.get('/overview', getOverview);
router.get('/issues', listIssues);
router.get('/issues/deleted', listDeletedIssues);
router.patch('/issues/:id/delete', softDeleteIssue);
router.patch('/issues/:id/restore', restoreIssue);
router.delete('/issues/:id/purge', permanentlyDeleteIssue);
router.patch('/issues/:id/review', reviewIssue);
router.get('/users', listUsers);
router.patch('/users/:id', updateUser);
router.get('/communities', listCommunities);
router.patch('/communities/:id', updateCommunity);

module.exports = router;
