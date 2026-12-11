'use strict';
const express = require('express');
const router = express.Router();
const socialController = require('./social.controller');
const auth = require('../../middlewares/auth.middleware');

router.post('/pulse', auth, socialController.pulse);
router.get('/leaderboard', auth, socialController.getLeaderboard);
router.post('/event', auth, socialController.recordEvent);

module.exports = router;
