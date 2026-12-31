'use strict';
const fs = require('fs');
const svc = require('./examManage.service');

function handleErr(res, err, fallback) {
  if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
  console.error(fallback, err);
  return res.status(500).json({ error: fallback });
}

async function listExams(req, res) {
  try { res.json(await svc.listFacultyExams(req.fac, req.query)); }
  catch (e) { handleErr(res, e, 'Failed to load exams'); }
}

async function createExam(req, res) {
  try { res.status(201).json(await svc.createFacultyExam(req.user.id, req.fac, req.body || {})); }
  catch (e) { handleErr(res, e, 'Failed to create exam'); }
}

async function getExamDetail(req, res) {
  try { res.json(await svc.getFacultyExamDetail(req.params.id, req.fac)); }
  catch (e) { handleErr(res, e, 'Failed to load exam detail'); }
}

async function updateExam(req, res) {
  try { res.json(await svc.updateFacultyExam(req.params.id, req.fac, req.body || {})); }
  catch (e) { handleErr(res, e, 'Failed to update exam'); }
}

async function publishExam(req, res) {
  try { res.json(await svc.publishFacultyExam(req.params.id, req.fac, req.body || {})); }
  catch (e) { handleErr(res, e, 'Failed to publish exam'); }
}

async function closeExam(req, res) {
  try { res.json(await svc.closeFacultyExam(req.params.id, req.fac)); }
  catch (e) { handleErr(res, e, 'Failed to close exam'); }
}

async function retestExam(req, res) {
  try { res.status(201).json(await svc.retestFacultyExam(req.params.id, req.user.id, req.fac, req.body || {})); }
  catch (e) { handleErr(res, e, 'Failed to create retest'); }
}

async function deleteExam(req, res) {
  try { res.json(await svc.deleteFacultyExam(req.params.id, req.fac)); }
  catch (e) { handleErr(res, e, 'Failed to delete exam'); }
}

async function getMonitor(req, res) {
  try { res.json(await svc.getLiveMonitor(req.params.id, req.fac)); }
  catch (e) { handleErr(res, e, 'Failed to load live monitor'); }
}

async function attemptAction(req, res) {
  try { res.json(await svc.performAttemptAction(req.params.attemptId, req.fac, req.body || {})); }
  catch (e) { handleErr(res, e, 'Failed to apply attempt action'); }
}

async function streamRecording(req, res) {
  try {
    const info = await svc.getAttemptRecordingFile(req.params.attemptId, req.fac);
    const total = info.size;
    res.setHeader('Content-Type', info.mime);
    res.setHeader('Accept-Ranges', 'bytes');
    if (req.query.download === '1') {
      res.setHeader('Content-Disposition', `attachment; filename="${info.filename}"`);
    }

    const range = req.headers.range;
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
      if (m) {
        const start = m[1] ? Number(m[1]) : 0;
        const end = m[2] ? Math.min(total - 1, Number(m[2])) : total - 1;
        if (start >= total || start > end) {
          res.setHeader('Content-Range', `bytes */${total}`);
          return res.status(416).end();
        }
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        res.setHeader('Content-Length', end - start + 1);
        return fs.createReadStream(info.filePath, { start, end }).pipe(res);
      }
    }

    res.setHeader('Content-Length', total);
    return fs.createReadStream(info.filePath).pipe(res);
  } catch (e) {
    handleErr(res, e, 'Failed to stream exam recording');
  }
}

async function getResults(req, res) {
  try { res.json(await svc.getExamResults(req.params.id, req.fac)); }
  catch (e) { handleErr(res, e, 'Failed to load exam results'); }
}

async function overrideMark(req, res) {
  try { res.json(await svc.overrideAttemptMark(req.params.attemptId, req.fac, req.body || {})); }
  catch (e) { handleErr(res, e, 'Failed to override mark'); }
}

async function downloadScriptPdf(req, res) {
  try {
    const out = await svc.exportSingleAnswerScriptPdf(req.params.id, req.params.attemptId, req.fac);
    res.setHeader('Content-Type', out.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
    res.send(out.body);
  } catch (e) { handleErr(res, e, 'Failed to generate answer script PDF'); }
}

async function downloadScriptsZip(req, res) {
  try {
    const out = await svc.exportAllAnswerScriptsZip(req.params.id, req.fac);
    res.setHeader('Content-Type', out.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
    res.send(out.body);
  } catch (e) { handleErr(res, e, 'Failed to export scripts ZIP'); }
}

async function getAttention(req, res) {
  try { res.json(await svc.getExamAttention(req.params.id, req.fac)); }
  catch (e) { handleErr(res, e, 'Failed to load attention analytics'); }
}

async function importDebugSet(req, res) {
  try { res.json(await svc.importDebugSet(req.params.id, req.fac, req.body || {})); }
  catch (e) { handleErr(res, e, 'Failed to import buggy-program set'); }
}

async function saveDebugViva(req, res) {
  try { res.json(await svc.saveDebugViva(req.params.attemptId, req.fac, req.body || {})); }
  catch (e) { handleErr(res, e, 'Failed to save viva & grace'); }
}

async function exportGraceExcel(req, res) {
  try {
    const out = await svc.exportGraceListExcel(req.params.id, req.fac);
    res.setHeader('Content-Type', out.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
    res.send(out.body);
  } catch (e) { handleErr(res, e, 'Failed to export grace list Excel'); }
}

async function listSessions(req, res) {
  try { res.json(await svc.listLoginSessions(req.fac, req.query)); }
  catch (e) { handleErr(res, e, 'Failed to load login history'); }
}

async function revokeSession(req, res) {
  try { res.json(await svc.revokeUserSession(req.params.sessionId, req.user.id, req.fac)); }
  catch (e) { handleErr(res, e, 'Failed to end session'); }
}

async function revokeAllSessions(req, res) {
  try { res.json(await svc.revokeAllForUser(req.params.userId, req.user.id, req.fac)); }
  catch (e) { handleErr(res, e, 'Failed to end user sessions'); }
}

async function getNetworkPolicy(req, res) {
  try { res.json(await svc.getLabNetworkPolicy(req.fac, req.query.class_id || null)); }
  catch (e) { handleErr(res, e, 'Failed to load lab network policy'); }
}

async function saveNetworkPolicy(req, res) {
  try { res.json(await svc.saveLabNetworkPolicy(req.user.id, req.fac, req.body || {})); }
  catch (e) { handleErr(res, e, 'Failed to save lab network policy'); }
}

module.exports = {
  listExams,
  createExam,
  getExamDetail,
  updateExam,
  publishExam,
  closeExam,
  retestExam,
  deleteExam,
  getMonitor,
  attemptAction,
  streamRecording,
  getResults,
  overrideMark,
  downloadScriptPdf,
  downloadScriptsZip,
  getAttention,
  importDebugSet,
  saveDebugViva,
  exportGraceExcel,
  listSessions,
  revokeSession,
  revokeAllSessions,
  getNetworkPolicy,
  saveNetworkPolicy
};
