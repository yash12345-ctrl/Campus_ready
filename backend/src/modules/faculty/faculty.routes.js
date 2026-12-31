'use strict';
const express = require('express');
const router = express.Router();
const facultyController = require('./faculty.controller');
const courseController = require('./course.controller');
const labController = require('./lab.controller');
const projectController = require('./project.controller');
const marksCertController = require('./marksCert.controller');
const examManageController = require('./examManage.controller');
const remedialTestController = require('./remedialTest.controller');
const sprintGameController = require('./sprintGame.controller');
const auth = require('../../middlewares/auth.middleware');
const { faculty, admin } = require('../../middlewares/role.middleware');

router.get('/overview', auth, faculty, facultyController.getOverview);
router.get('/student/:id', auth, faculty, facultyController.getStudentAudit);
router.patch('/students/:id', auth, faculty, facultyController.updateStudent);
router.post('/students/:id/photo', auth, faculty, facultyController.uploadStudentPhoto);
router.post('/students/:id/reset', auth, faculty, facultyController.resetStudent);
router.delete('/students/:id', auth, faculty, facultyController.deleteStudent);

// Section announcements
router.get('/announcements', auth, faculty, facultyController.listAnnouncements);
router.post('/announcements', auth, faculty, facultyController.createAnnouncement);
router.patch('/announcements/:id', auth, faculty, facultyController.updateAnnouncement);
router.delete('/announcements/:id', auth, faculty, facultyController.deleteAnnouncement);

// Coding profiles (LeetCode, Codeforces, CodeChef, HackerRank + this week + CSV)
router.get('/coding-profiles', auth, faculty, facultyController.listCodingProfiles);
router.get('/coding-profiles/export.csv', auth, faculty, facultyController.exportCodingProfilesCsv);
router.post('/coding-profiles/import', auth, faculty, facultyController.importCodingProfiles);
router.put('/coding-profiles/:studentId', auth, faculty, facultyController.updateCodingProfile);
router.post('/coding-profiles/:studentId/sync', auth, faculty, facultyController.syncCodingProfile);
router.get('/question-bank', auth, faculty, facultyController.getQuestionBank);
router.get('/questions/template-example', auth, faculty, facultyController.getQuestionTemplateExample);
router.post('/questions/import', auth, faculty, facultyController.importQuestionsTemplate);
router.post('/questions/generate-tests', auth, faculty, facultyController.generateFunctionTests);
router.post('/questions/check', auth, faculty, facultyController.checkQuestion);
router.post('/snippet/run', auth, faculty, facultyController.runFacultySnippet);
router.get('/questions', auth, faculty, facultyController.getQuestions);
router.get('/questions/:id', auth, faculty, facultyController.getQuestionDetail);
router.post('/questions/:id/copy', auth, faculty, facultyController.copyQuestion);
router.post('/questions', auth, faculty, facultyController.createQuestion);
router.delete('/questions/:id', auth, faculty, facultyController.deleteQuestion);

// Video lessons & watch progress
router.get('/videos', auth, faculty, facultyController.listVideos);
router.post('/videos', auth, faculty, facultyController.createVideo);
router.patch('/videos/:id', auth, faculty, facultyController.updateVideo);
router.delete('/videos/:id', auth, faculty, facultyController.deleteVideo);

// Course syllabus management
router.get('/syllabus', auth, faculty, facultyController.listSyllabus);
router.post('/courses/:id/syllabus', auth, faculty, facultyController.addSyllabusItem);
router.patch('/courses/:id/syllabus/:itemId', auth, faculty, facultyController.updateSyllabusItem);
router.delete('/courses/:id/syllabus/:itemId', auth, faculty, facultyController.deleteSyllabusItem);

// Practice challenges: CRUD, export/import, submissions & manual accept, copy check, edge cases
router.get('/challenges', auth, faculty, facultyController.listChallenges);
router.post('/challenges', auth, faculty, facultyController.createChallenge);
router.post('/challenges/import-file', auth, faculty, facultyController.importChallengesFromFile);
router.post('/challenges/suggest-edge-cases', auth, faculty, facultyController.suggestEdgeCases);
router.patch('/challenges/:id', auth, faculty, facultyController.updateChallenge);
router.delete('/challenges/:id', auth, faculty, facultyController.deleteChallenge);
router.get('/challenges/:id/export', auth, faculty, facultyController.exportChallenge);
router.get('/challenges/:id/submissions', auth, faculty, facultyController.getChallengeSubmissions);
router.post('/submissions/:attemptId/accept', auth, faculty, facultyController.acceptSubmission);
router.get('/challenges/:id/copy-check', auth, faculty, facultyController.getCopyCheckReport);
router.post('/challenges/:id/copy-check/dismiss', auth, faculty, facultyController.dismissSimilarityPair);
router.delete('/challenges/:id/copy-check/dismiss/:pairKey', auth, faculty, facultyController.undismissSimilarityPair);

// Lab sets, schedule, marks, make-up requests, guided labs & Colab notebooks
router.get('/labs', auth, faculty, labController.listLabs);
router.post('/labs', auth, faculty, labController.createLab);
router.get('/labs/:id', auth, faculty, labController.getLabDetail);
router.patch('/labs/:id', auth, faculty, labController.updateLab);
router.delete('/labs/:id', auth, faculty, labController.deleteLab);
router.post('/labs/:id/generate-sets', auth, faculty, labController.generateSets);
router.get('/labs/:id/sets/export', auth, faculty, labController.exportSets);
router.put('/labs/:id/marks', auth, faculty, labController.saveMarks);
router.post('/labs/:id/marks/import', auth, faculty, labController.importMarks);
router.get('/labs/:id/marks/export', auth, faculty, labController.exportMarks);
router.get('/labs/:id/notebook/starter.ipynb', auth, faculty, labController.downloadFacultyStarterNotebook);
router.get('/makeup-requests', auth, faculty, labController.listMakeupRequests);
router.patch('/makeup-requests/:id', auth, faculty, labController.reviewMakeupRequest);

// Projects, teams, rubric marks (Excel import/export), MCQ import & Viva (3 Qs, hard reopen, late penalty, scripts)
router.get('/projects/templates', auth, faculty, projectController.getTemplates);
router.get('/projects', auth, faculty, projectController.listProjects);
router.post('/projects', auth, faculty, projectController.createProject);
router.get('/projects/:id', auth, faculty, projectController.getProjectDetail);
router.patch('/projects/:id', auth, faculty, projectController.updateProject);
router.delete('/projects/:id', auth, faculty, projectController.deleteProject);
router.post('/projects/:id/teams', auth, faculty, projectController.createTeam);
router.patch('/projects/:id/teams/:teamId', auth, faculty, projectController.updateTeam);
router.delete('/projects/:id/teams/:teamId', auth, faculty, projectController.deleteTeam);
router.post('/projects/:id/teams/import', auth, faculty, projectController.importTeams);
router.put('/projects/:id/teams/:teamId/rubric', auth, faculty, projectController.saveTeamRubric);
router.get('/projects/:id/marks/export.xls', auth, faculty, projectController.exportMarksExcel);
router.post('/projects/:id/marks/import', auth, faculty, projectController.importMarksSheet);
router.post('/projects/:id/mcqs/import', auth, faculty, projectController.importMcqs);
router.post('/projects/:id/viva/:attemptId/reopen', auth, faculty, projectController.reopenViva);
router.get('/projects/:id/viva/:attemptId/script.pdf', auth, faculty, projectController.downloadVivaScriptPdf);
router.get('/projects/:id/viva/scripts.zip', auth, faculty, projectController.downloadAllVivaScriptsZip);

router.post('/topics', auth, faculty, admin, facultyController.createTopic);
router.delete('/topics/:id', auth, faculty, admin, facultyController.deleteTopic);

// Sections (Classes) management & roster import
router.get('/classes', auth, faculty, facultyController.getClasses);
router.post('/classes', auth, faculty, facultyController.createClass);
router.patch('/classes/:id', auth, faculty, facultyController.updateClass);
router.get('/classes/:id/students', auth, faculty, facultyController.getClassStudents);
router.get('/classes/:id/reps', auth, faculty, facultyController.getClassReps);
router.post('/classes/:id/reps', auth, faculty, facultyController.assignClassRep);
router.delete('/classes/:id/reps/:studentId', auth, faculty, facultyController.removeClassRep);
router.post('/classes/:id/import', auth, faculty, facultyController.importStudents);

// Courses per semester + tests, games & remedial plans
router.get('/courses', auth, faculty, courseController.listCourses);
router.post('/courses', auth, faculty, courseController.createCourse);
router.get('/courses/:id', auth, faculty, courseController.getCourseDetail);
router.patch('/courses/:id', auth, faculty, courseController.updateCourse);
router.delete('/courses/:id', auth, faculty, courseController.deleteCourse);

router.post('/courses/:id/tests', auth, faculty, courseController.addCourseTest);
router.patch('/courses/:id/tests/:examId', auth, faculty, courseController.updateCourseTest);
router.delete('/courses/:id/tests/:examId', auth, faculty, courseController.removeCourseTest);

router.post('/courses/:id/games', auth, faculty, courseController.addCourseGame);
router.patch('/courses/:id/games/:gameId', auth, faculty, courseController.updateCourseGame);
router.delete('/courses/:id/games/:gameId', auth, faculty, courseController.deleteCourseGame);

router.post('/courses/:id/remedial-plans', auth, faculty, courseController.addRemedialPlan);
router.patch('/courses/:id/remedial-plans/:planId', auth, faculty, courseController.updateRemedialPlan);
router.delete('/courses/:id/remedial-plans/:planId', auth, faculty, courseController.deleteRemedialPlan);

// Exams & Proctoring (CRUD, publish/close/retest, live monitor, results/PDF/ZIP, attention, company pattern, debug+viva, login control)
router.get('/exams', auth, faculty, examManageController.listExams);
router.post('/exams', auth, faculty, examManageController.createExam);
router.get('/exams/:id', auth, faculty, examManageController.getExamDetail);
router.patch('/exams/:id', auth, faculty, examManageController.updateExam);
router.post('/exams/:id/publish', auth, faculty, examManageController.publishExam);
router.post('/exams/:id/close', auth, faculty, examManageController.closeExam);
router.post('/exams/:id/retest', auth, faculty, examManageController.retestExam);
router.delete('/exams/:id', auth, faculty, examManageController.deleteExam);

router.get('/exams/:id/monitor', auth, faculty, examManageController.getMonitor);
router.post('/attempts/:attemptId/action', auth, faculty, examManageController.attemptAction);
// Allow ?token=<jwt> fallback on read-only recording stream so HTML5 <video src=...> streams natively with HTTP Range support
router.get(
  '/attempts/:attemptId/recording',
  (req, _res, next) => {
    if (!req.headers.authorization && req.query.token) {
      req.headers.authorization = `Bearer ${String(req.query.token).trim()}`;
    }
    next();
  },
  auth,
  faculty,
  examManageController.streamRecording
);

router.get('/exams/:id/results', auth, faculty, examManageController.getResults);
router.patch('/attempts/:attemptId/override', auth, faculty, examManageController.overrideMark);
router.get('/exams/:id/scripts/:attemptId.pdf', auth, faculty, examManageController.downloadScriptPdf);
router.get('/exams/:id/scripts.zip', auth, faculty, examManageController.downloadScriptsZip);

router.get('/exams/:id/attention', auth, faculty, examManageController.getAttention);

router.post('/exams/:id/debug-set/import', auth, faculty, examManageController.importDebugSet);
router.patch('/attempts/:attemptId/viva', auth, faculty, examManageController.saveDebugViva);
router.get('/exams/:id/grace-list.xls', auth, faculty, examManageController.exportGraceExcel);

router.get('/login-control/sessions', auth, faculty, examManageController.listSessions);
router.post('/login-control/sessions/:sessionId/revoke', auth, faculty, examManageController.revokeSession);
router.post('/login-control/users/:userId/revoke-all', auth, faculty, examManageController.revokeAllSessions);
router.get('/login-control/network', auth, faculty, examManageController.getNetworkPolicy);
router.put('/login-control/network', auth, faculty, examManageController.saveNetworkPolicy);

router.get('/my-ip', auth, faculty, facultyController.getMyIp);

// Internal Marks (CA1, CA2, Lab Tests -> CA3 & Total /50; publish)
router.get('/marks/sheets', auth, faculty, marksCertController.listMarkSheets);
router.post('/marks/sheets', auth, faculty, marksCertController.createMarkSheet);
router.get('/marks/sheets/:id', auth, faculty, marksCertController.getMarkSheetDetail);
router.patch('/marks/sheets/:id', auth, faculty, marksCertController.updateMarkSheet);
router.delete('/marks/sheets/:id', auth, faculty, marksCertController.deleteMarkSheet);
router.put('/marks/sheets/:id/rows/:userId', auth, faculty, marksCertController.saveMarkRow);
router.post('/marks/sheets/:id/import', auth, faculty, marksCertController.importMarkSheet);
router.get('/marks/sheets/:id/export.xls', auth, faculty, marksCertController.exportMarkSheetExcel);

// Penalties (Faculty-only; students NEVER see them)
router.get('/penalties', auth, faculty, marksCertController.listPenalties);
router.post('/penalties', auth, faculty, marksCertController.createPenalty);
router.patch('/penalties/:id', auth, faculty, marksCertController.updatePenalty);
router.delete('/penalties/:id', auth, faculty, marksCertController.deletePenalty);

// Semester Certificates (Fill once, preview PDF, release, withdraw, download all PDF or ZIP)
router.get('/certificates/:classId', auth, faculty, marksCertController.getCertificateSectionData);
router.put('/certificates/:classId/config', auth, faculty, marksCertController.saveCertificateConfig);
router.get('/certificates/:classId/preview.pdf', auth, faculty, marksCertController.previewCertificatePdf);
router.post('/certificates/:classId/release', auth, faculty, marksCertController.releaseCertificates);
router.post('/certificates/:classId/withdraw', auth, faculty, marksCertController.withdrawCertificates);
router.get('/certificates/:classId/students/:userId.pdf', auth, faculty, marksCertController.downloadSingleCertificatePdf);
router.get('/certificates/:classId/download-all.pdf', auth, faculty, marksCertController.downloadAllCertificatesPdf);
router.get('/certificates/:classId/download-all.zip', auth, faculty, marksCertController.downloadAllCertificatesZip);

// Remedial Tests
router.get('/remedial-tests/candidates', auth, faculty, remedialTestController.getCandidates);
router.get('/remedial-tests', auth, faculty, remedialTestController.listTests);
router.post('/remedial-tests', auth, faculty, remedialTestController.createTest);
router.get('/remedial-tests/:id', auth, faculty, remedialTestController.getTestDetail);
router.patch('/remedial-tests/:id', auth, faculty, remedialTestController.updateTest);
router.delete('/remedial-tests/:id', auth, faculty, remedialTestController.deleteTest);
router.put('/remedial-tests/:id/students', auth, faculty, remedialTestController.syncStudents);
router.post('/remedial-tests/:id/reassign-programs', auth, faculty, remedialTestController.reassignPrograms);
router.post('/remedial-tests/:id/teams', auth, faculty, remedialTestController.createTeam);
router.post('/remedial-tests/:id/teams/auto-group', auth, faculty, remedialTestController.autoGroupTeams);
router.delete('/remedial-tests/:id/teams/:teamId', auth, faculty, remedialTestController.deleteTeam);
router.post('/remedial-tests/:id/teams/:teamId/disqualify', auth, faculty, remedialTestController.disqualifyTeam);
router.post('/remedial-tests/:id/teams/:teamId/second-chance', auth, faculty, remedialTestController.grantTeamSecondChance);
router.put('/remedial-tests/:id/marking/:userId', auth, faculty, remedialTestController.saveMarking);
router.post('/remedial-tests/:id/apply-penalties', auth, faculty, remedialTestController.applyPenalties);
router.get('/remedial-tests/:id/report.pdf', auth, faculty, remedialTestController.downloadReportPdf);
router.get('/remedial-tests/:id/students/:userId.pdf', auth, faculty, remedialTestController.downloadStudentPdf);
router.get('/remedial-tests/:id/scripts.zip', auth, faculty, remedialTestController.downloadAllPdfsZip);

// Team Sprints & Class Games (Code Sprint, Levels, Anytime, Lab-Record, Strict Typing, Replay, Live Quiz, Duels, Reports, Games Log)
router.get('/sprint-games-log', auth, faculty, sprintGameController.getGamesLog);
router.get('/sprint-games', auth, faculty, sprintGameController.listGames);
router.post('/sprint-games', auth, faculty, sprintGameController.createGame);
router.get('/sprint-games/:id', auth, faculty, sprintGameController.getGameDetail);
router.patch('/sprint-games/:id', auth, faculty, sprintGameController.updateGame);
router.delete('/sprint-games/:id', auth, faculty, sprintGameController.deleteGame);
router.post('/sprint-games/:id/start', auth, faculty, sprintGameController.startGame);
router.post('/sprint-games/:id/end', auth, faculty, sprintGameController.endGame);
router.post('/sprint-games/:id/reopen', auth, faculty, sprintGameController.reopenWindow);
router.post('/sprint-games/:id/spin', auth, faculty, sprintGameController.spinProblems);
router.post('/sprint-games/:id/advance-level', auth, faculty, sprintGameController.advanceLevel);
router.post('/sprint-games/:id/quiz-step', auth, faculty, sprintGameController.stepLiveQuiz);
router.post('/sprint-games/:id/teams', auth, faculty, sprintGameController.createTeam);
router.post('/sprint-games/:id/teams/import', auth, faculty, sprintGameController.importTeamsCsv);
router.delete('/sprint-games/:id/teams/:teamId', auth, faculty, sprintGameController.deleteTeam);
router.patch('/sprint-games/:id/teams/:teamId/marks', auth, faculty, sprintGameController.saveTeamMarks);
router.post('/sprint-games/:id/teams/:teamId/eliminate', auth, faculty, sprintGameController.eliminateTeam);
router.post('/sprint-games/:id/teams/:teamId/revive', auth, faculty, sprintGameController.reviveTeam);
router.post('/sprint-games/:id/teams/:teamId/retry', auth, faculty, sprintGameController.grantTeamRetry);
router.get('/sprint-games/:id/teams/:teamId/lab-record.pdf', auth, faculty, sprintGameController.downloadLabRecordPdf);
router.get('/sprint-games/:id/replay/:submissionId', auth, faculty, sprintGameController.getReplayDetail);
router.post('/sprint-games/:id/submissions/:submissionId/forgive-flag', auth, faculty, sprintGameController.forgiveFlag);
router.post('/sprint-games/:id/duels/pair', auth, faculty, sprintGameController.pairDuels);
router.post('/sprint-games/:id/duels/:matchId/decide', auth, faculty, sprintGameController.decideDuel);
router.delete('/sprint-games/:id/duels/:matchId', auth, faculty, sprintGameController.deleteDuel);
router.get('/sprint-games/:id/report', auth, faculty, sprintGameController.getReport);
router.get('/sprint-games/:id/report.xls', auth, faculty, sprintGameController.exportReportExcel);
router.get('/sprint-games/:id/report.pdf', auth, faculty, sprintGameController.exportReportPdf);

module.exports = router;
