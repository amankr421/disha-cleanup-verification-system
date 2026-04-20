// routes/auth.js
const express = require('express');
const router = express.Router();
const { register, login, googleAuth, verifyEmail, getMe } = require('../controllers/authController');
const { protect } = require('../middleware/auth');

router.post('/register', register);
router.post('/login', login);
router.post('/google', googleAuth);
router.get('/verify/:token', verifyEmail);
router.get('/me', protect, getMe);

module.exports = router;
