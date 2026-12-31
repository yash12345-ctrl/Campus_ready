'use strict';
const express = require('express');
const router = express.Router();
const socialController = require('./social.controller');
const auth = require('../../middlewares/auth.middleware');
const { faculty } = require('../../middlewares/role.middleware');

router.post('/pulse', auth, socialController.pulse);
router.get('/leaderboard', auth, socialController.getLeaderboard);
router.post('/event', auth, socialController.recordEvent);

// Student & Faculty Discussions
router.get('/discussions', auth, socialController.listDiscussions);
router.get('/discussions/:id', auth, socialController.getDiscussion);
router.post('/discussions', auth, socialController.createDiscussion);
router.post('/discussions/:id/replies', auth, socialController.createReply);
router.post('/discussions/:id/vote', auth, socialController.toggleVote);
router.delete('/discussions/:id', auth, socialController.deleteDiscussion);
router.delete('/discussions/:id/replies/:replyId', auth, socialController.deleteReply);

// Student Contributions & Faculty Review
router.get('/contributions', auth, socialController.listContributions);
router.post('/contributions', auth, socialController.createContribution);
router.patch('/contributions/:id/review', auth, faculty, socialController.reviewContribution);
router.delete('/contributions/:id', auth, socialController.deleteContribution);

module.exports = router;
