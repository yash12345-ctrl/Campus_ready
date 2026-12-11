'use strict';
const express = require('express');
const router = express.Router();
const facultyController = require('./faculty.controller');
const auth = require('../../middlewares/auth.middleware');
const { faculty, admin } = require('../../middlewares/role.middleware');

router.get('/overview', auth, faculty, facultyController.getOverview);
router.get('/student/:id', auth, faculty, facultyController.getStudentAudit);
router.get('/questions', auth, faculty, facultyController.getQuestions);
router.post('/questions/check', auth, faculty, facultyController.checkQuestion);
router.post('/questions', auth, faculty, facultyController.createQuestion);
router.delete('/questions/:id', auth, faculty, facultyController.deleteQuestion);

router.post('/topics', auth, faculty, facultyController.createTopic);
router.delete('/topics/:id', auth, faculty, facultyController.deleteTopic);

router.get('/classes', auth, faculty, facultyController.getClasses);
router.post('/classes', auth, faculty, admin, facultyController.createClass);
router.post('/classes/:id/import', auth, faculty, facultyController.importStudents);

router.get('/exams', auth, faculty, facultyController.getFacultyExams);
router.post('/exams', auth, faculty, facultyController.createFacultyExam);
router.post('/exams/:id/close', auth, faculty, facultyController.closeFacultyExam);
router.delete('/exams/:id', auth, faculty, facultyController.deleteFacultyExam);

router.get('/my-ip', auth, faculty, facultyController.getMyIp);

module.exports = router;
