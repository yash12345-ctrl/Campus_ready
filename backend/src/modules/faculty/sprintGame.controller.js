'use strict';
const svc = require('./sprintGame.service');

const wrap = (fn) => async (req, res, next) => {
  try {
    const out = await fn(req, res);
    if (!res.headersSent) res.json(out);
  } catch (e) {
    next(e);
  }
};

const sendFile = (fn) => async (req, res, next) => {
  try {
    const { filename, contentType, body } = await fn(req);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(body);
  } catch (e) {
    next(e);
  }
};

module.exports = {
  listGames: wrap((req) => svc.listGames(req.fac, req.query)),
  createGame: wrap((req) => svc.createGame(req.fac, req.user.id, req.body)),
  getGameDetail: wrap((req) => svc.getGameDetail(req.params.id, req.fac)),
  updateGame: wrap((req) => svc.updateGame(req.params.id, req.fac, req.body)),
  deleteGame: wrap((req) => svc.deleteGame(req.params.id, req.fac)),

  startGame: wrap((req) => svc.startGame(req.params.id, req.fac)),
  endGame: wrap((req) => svc.endGame(req.params.id, req.fac)),
  reopenWindow: wrap((req) => svc.reopenWindow(req.params.id, req.fac, req.body)),
  spinProblems: wrap((req) => svc.spinProblems(req.params.id, req.fac, req.body)),
  advanceLevel: wrap((req) => svc.advanceLevel(req.params.id, req.fac, req.body)),
  stepLiveQuiz: wrap((req) => svc.stepLiveQuiz(req.params.id, req.fac, req.body)),

  createTeam: wrap((req) => svc.createTeam(req.params.id, req.fac, req.body)),
  importTeamsCsv: wrap((req) => svc.importTeamsCsv(req.params.id, req.fac, req.body)),
  deleteTeam: wrap((req) => svc.deleteTeam(req.params.id, req.params.teamId, req.fac)),
  saveTeamMarks: wrap((req) => svc.saveTeamMarks(req.params.id, req.params.teamId, req.fac, req.body)),
  eliminateTeam: wrap((req) => svc.setTeamEliminated(req.params.id, req.params.teamId, req.fac, true)),
  reviveTeam: wrap((req) => svc.setTeamEliminated(req.params.id, req.params.teamId, req.fac, false)),
  grantTeamRetry: wrap((req) => svc.grantTeamRetry(req.params.id, req.params.teamId, req.fac)),

  getReplayDetail: wrap((req) => svc.getReplayDetail(req.params.id, req.params.submissionId, req.fac)),
  forgiveFlag: wrap((req) => svc.forgiveFlag(req.params.id, req.params.submissionId, req.fac, req.body)),
  downloadLabRecordPdf: sendFile((req) => svc.downloadLabRecordPdf(req.params.id, req.params.teamId, req.fac)),

  pairDuels: wrap((req) => svc.pairDuels(req.params.id, req.fac, req.body)),
  decideDuel: wrap((req) => svc.decideDuel(req.params.id, req.params.matchId, req.fac, req.body)),
  deleteDuel: wrap((req) => svc.deleteDuel(req.params.id, req.params.matchId, req.fac)),

  getReport: wrap((req) => svc.buildGameReport(req.params.id, req.fac)),
  exportReportExcel: sendFile((req) => svc.exportReportExcel(req.params.id, req.fac)),
  exportReportPdf: sendFile((req) => svc.exportReportPdf(req.params.id, req.fac)),
  getGamesLog: wrap((req) => svc.getGamesLog(req.fac, req.query)),

  // Student endpoints
  listStudentGames: wrap((req) => svc.listStudentGames(req.user.id)),
  getStudentGameState: wrap((req) => svc.getStudentGameState(req.params.id, req.user.id, req.headers['user-agent'])),
  recordStudentTelemetry: wrap((req) => svc.recordStudentTelemetry(req.params.id, req.user.id, req.body, req.headers['user-agent'])),
  runStudentSprintCode: wrap((req) => svc.runStudentSprintCode(req.params.id, req.user.id, req.body)),
  submitStudentWork: wrap((req) => svc.submitStudentWork(req.params.id, req.user.id, req.body, req.headers['user-agent']))
};
