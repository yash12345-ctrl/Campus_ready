'use strict';
const express = require('express');
const router = express.Router();
const examController = require('./exam.controller');
const auth = require('../../middlewares/auth.middleware');

router.get('/exams', auth, examController.getStudentExams);
router.post('/exams/:id/start', auth, examController.startExam);
router.post('/exams/:id/answer', auth, examController.answerExam);
router.post('/exams/:id/code', auth, examController.codeExam);
router.post('/exams/:id/beat', auth, examController.beatExam);
router.post('/exams/:id/snapshot', auth, examController.snapshotExam);
router.post('/exams/:id/submit', auth, examController.submitExam);
router.get('/exams/:id/result', auth, examController.resultExam);

module.exports = router;
