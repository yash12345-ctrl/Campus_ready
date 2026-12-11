'use strict';
const express = require('express');
const router = express.Router();
const monitorController = require('./monitor.controller');
const auth = require('../../middlewares/auth.middleware');
const { faculty } = require('../../middlewares/role.middleware');

router.get('/faculty/exams/:id/monitor', auth, faculty, monitorController.getMonitor);
router.get('/faculty/attempts/:aid', auth, faculty, monitorController.getAttempt);
router.post('/faculty/attempts/:aid/action', auth, faculty, monitorController.handleAction);

module.exports = router;
