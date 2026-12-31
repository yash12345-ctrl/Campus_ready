'use strict';
const svc = require('./remedialTest.service');

const sendErr = (res, err) => {
  const status = err?.status >= 400 && err?.status < 600 ? err.status : 500;
  if (status >= 500) console.error('[remedialTestController]', err);
  res.status(status).json({ error: status >= 500 ? 'Internal server error' : err.message || 'Request failed' });
};

const json = (fn, code = 200) => async (req, res) => {
  try { res.status(code).json(await fn(req)); } catch (err) { sendErr(res, err); }
};

const download = (fn) => async (req, res) => {
  try {
    const file = await fn(req);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.body);
  } catch (err) {
    sendErr(res, err);
  }
};

module.exports = {
  getCandidates: json((r) => svc.getCandidates(r.fac, r.query)),
  listTests: json((r) => svc.listTests(r.fac, r.query)),
  createTest: json((r) => svc.createTest(r.user.id, r.fac, r.body), 201),
  getTestDetail: json((r) => svc.getDetail(r.params.id, r.fac)),
  updateTest: json((r) => svc.updateTest(r.params.id, r.fac, r.body)),
  deleteTest: json((r) => svc.deleteTest(r.params.id, r.fac)),
  syncStudents: json((r) => svc.syncStudents(r.params.id, r.fac, r.body)),
  reassignPrograms: json((r) => svc.reassignPrograms(r.params.id, r.fac)),
  createTeam: json((r) => svc.createTeam(r.params.id, r.fac, r.body), 201),
  autoGroupTeams: json((r) => svc.autoGroupTeams(r.params.id, r.fac, r.body)),
  deleteTeam: json((r) => svc.deleteTeam(r.params.id, r.params.teamId, r.fac)),
  disqualifyTeam: json((r) => svc.disqualifyTeam(r.params.id, r.params.teamId, r.fac, r.body)),
  grantTeamSecondChance: json((r) => svc.grantTeamSecondChance(r.params.id, r.params.teamId, r.fac, r.body)),
  saveMarking: json((r) => svc.saveMarking(r.params.id, r.params.userId, r.fac, r.body)),
  applyPenalties: json((r) => svc.applyPenalties(r.params.id, r.fac, r.body)),
  downloadReportPdf: download((r) => svc.exportPlanPdf(r.params.id, r.fac)),
  downloadStudentPdf: download((r) => svc.exportStudentPdf(r.params.id, r.params.userId, r.fac)),
  downloadAllPdfsZip: download((r) => svc.exportAllPdfsZip(r.params.id, r.fac)),
  listStudentTests: json(async (r) => ({ tests: await svc.listStudentTests(r.user.id) })),
  startStudentAttempt: json((r) => svc.startStudentAttempt(r.params.id, r.user.id, r.body)),
  runStudentSample: json((r) => svc.runStudentSample(r.params.id, r.params.attemptId, r.user.id, r.body)),
  beatStudentAttempt: json((r) => svc.beatStudentAttempt(r.params.id, r.params.attemptId, r.user.id, r.body)),
  submitStudentAttempt: json((r) => svc.submitStudentAttempt(r.params.id, r.params.attemptId, r.user.id, r.body))
};
