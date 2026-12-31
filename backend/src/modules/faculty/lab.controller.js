'use strict';
const labService = require('./lab.service');
const { clientIp } = require('../../utils/network');

function handleErr(res, err, fallback) {
  if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
  console.error(fallback, err);
  return res.status(500).json({ error: fallback });
}

// Faculty controllers
async function listLabs(req, res) {
  try { res.json(await labService.listFacultyLabs(req.fac, req.query)); }
  catch (e) { handleErr(res, e, 'Failed to load labs'); }
}

async function createLab(req, res) {
  try { res.status(201).json(await labService.createLab(req.user.id, req.fac, req.body || {})); }
  catch (e) { handleErr(res, e, 'Failed to create lab'); }
}

async function getLabDetail(req, res) {
  try { res.json(await labService.getFacultyLabDetail(req.params.id, req.fac)); }
  catch (e) { handleErr(res, e, 'Failed to load lab detail'); }
}

async function updateLab(req, res) {
  try { res.json(await labService.updateLab(req.params.id, req.fac, req.body || {})); }
  catch (e) { handleErr(res, e, 'Failed to update lab'); }
}

async function deleteLab(req, res) {
  try { res.json(await labService.deleteLab(req.params.id, req.fac)); }
  catch (e) { handleErr(res, e, 'Failed to delete lab'); }
}

async function generateSets(req, res) {
  try { res.json(await labService.generateLabSets(req.params.id, req.fac, req.body || {})); }
  catch (e) { handleErr(res, e, 'Failed to generate lab sets'); }
}

async function exportSets(req, res) {
  try {
    const out = await labService.exportLabSets(req.params.id, req.fac, String(req.query.format || 'pdf'));
    res.setHeader('Content-Type', out.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
    res.send(out.body);
  } catch (e) { handleErr(res, e, 'Failed to export lab sets'); }
}

async function saveMarks(req, res) {
  try { res.json(await labService.saveLabMarks(req.params.id, req.fac, req.body?.entries || req.body)); }
  catch (e) { handleErr(res, e, 'Failed to save lab marks'); }
}

async function importMarks(req, res) {
  try { res.json(await labService.importLabMarksCsv(req.params.id, req.fac, req.body?.csv || '')); }
  catch (e) { handleErr(res, e, 'Failed to import lab marks'); }
}

async function exportMarks(req, res) {
  try {
    const out = await labService.exportLabMarks(req.params.id, req.fac, String(req.query.format || 'csv'));
    res.setHeader('Content-Type', out.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
    res.send(out.body);
  } catch (e) { handleErr(res, e, 'Failed to export lab marks'); }
}

async function downloadFacultyStarterNotebook(req, res) {
  try {
    const detail = await labService.getFacultyLabDetail(req.params.id, req.fac);
    const nb = labService.buildStarterNotebook(detail.lab);
    res.setHeader('Content-Type', 'application/x-ipynb+json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="lab-${detail.lab.id}-starter.ipynb"`);
    res.send(JSON.stringify(nb, null, 2));
  } catch (e) { handleErr(res, e, 'Failed to download starter notebook'); }
}

async function listMakeupRequests(req, res) {
  try { res.json(await labService.listMakeupRequests(req.fac, req.query)); }
  catch (e) { handleErr(res, e, 'Failed to load make-up requests'); }
}

async function reviewMakeupRequest(req, res) {
  try { res.json(await labService.reviewMakeupRequest(req.params.id, req.user.id, req.fac, req.body || {})); }
  catch (e) { handleErr(res, e, 'Failed to review make-up request'); }
}

// Student controllers
async function listStudentLabs(req, res) {
  try { res.json(await labService.listStudentLabs(req.user, clientIp(req))); }
  catch (e) { handleErr(res, e, 'Failed to load student labs'); }
}

async function toggleGuidedStep(req, res) {
  try { res.json(await labService.toggleStudentGuidedStep(req.user, req.params.id, clientIp(req), req.body || {})); }
  catch (e) { handleErr(res, e, 'Failed to update guided lab step'); }
}

async function submitColabNotebook(req, res) {
  try { res.json(await labService.submitStudentColabNotebook(req.user, req.params.id, clientIp(req), req.body || {})); }
  catch (e) { handleErr(res, e, 'Failed to evaluate Colab notebook'); }
}

async function downloadStudentStarterNotebook(req, res) {
  try {
    const lab = await labService.requireLabForStudent(req.user, req.params.id);
    const nb = labService.buildStarterNotebook(lab);
    res.setHeader('Content-Type', 'application/x-ipynb+json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="lab-${lab.id}-starter.ipynb"`);
    res.send(JSON.stringify(nb, null, 2));
  } catch (e) { handleErr(res, e, 'Failed to download starter notebook'); }
}

async function requestMakeup(req, res) {
  try { res.status(201).json(await labService.requestMakeupLab(req.user, req.params.id, req.body || {})); }
  catch (e) { handleErr(res, e, 'Failed to request make-up lab'); }
}

module.exports = {
  listLabs,
  createLab,
  getLabDetail,
  updateLab,
  deleteLab,
  generateSets,
  exportSets,
  saveMarks,
  importMarks,
  exportMarks,
  downloadFacultyStarterNotebook,
  listMakeupRequests,
  reviewMakeupRequest,
  listStudentLabs,
  toggleGuidedStep,
  submitColabNotebook,
  downloadStudentStarterNotebook,
  requestMakeup
};
