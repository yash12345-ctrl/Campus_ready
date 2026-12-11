'use strict';
const express = require('express');
const router = express.Router();
const auth = require('../../middlewares/auth.middleware');
const studentController = require('./student.controller');

router.get('/bank', auth, studentController.getBank);
router.get('/progress', auth, studentController.getProgress);
router.post('/quiz', auth, studentController.submitQuiz);
router.get('/solution/:id', auth, studentController.getSolution);

module.exports = router;
