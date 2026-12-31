'use strict';
const svc = require('./project.service');

function handleErr(res, err, fallback) {
  if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
  console.error(fallback, err);
  return res.status(500).json({ error: fallback });
}

function getTemplates(_req, res) {
  res.json({ templates: svc.getTemplates() });
}

async function listProjects(req, res) {
  try { res.json(await svc.listFacultyProjects(req.fac, req.query)); }
  catch (e) { handleErr(res, e, 'Failed to load projects'); }
}

async function createProject(req, res) {
  try { res.status(201).json(await svc.createProject(req.user.id, req.fac, req.body || {})); }
  catch (e) { handleErr(res, e, 'Failed to create project'); }
}

async function getProjectDetail(req, res) {
  try { res.json(await svc.getFacultyProjectDetail(req.params.id, req.fac)); }
  catch (e) { handleErr(res, e, 'Failed to load project detail'); }
}

async function updateProject(req, res) {
  try { res.json(await svc.updateProject(req.params.id, req.fac, req.body || {})); }
  catch (e) { handleErr(res, e, 'Failed to update project'); }
}

async function deleteProject(req, res) {
  try { res.json(await svc.deleteProject(req.params.id, req.fac)); }
  catch (e) { handleErr(res, e, 'Failed to delete project'); }
}

async function createTeam(req, res) {
  try { res.status(201).json(await svc.createTeam(req.params.id, req.fac, req.body || {})); }
  catch (e) { handleErr(res, e, 'Failed to create team'); }
}

async function updateTeam(req, res) {
  try { res.json(await svc.updateTeam(req.params.id, req.params.teamId, req.fac, req.body || {})); }
  catch (e) { handleErr(res, e, 'Failed to update team'); }
}

async function deleteTeam(req, res) {
  try { res.json(await svc.deleteTeam(req.params.id, req.params.teamId, req.fac)); }
  catch (e) { handleErr(res, e, 'Failed to delete team'); }
}

async function importTeams(req, res) {
  try { res.json(await svc.importTeamsFromList(req.params.id, req.fac, req.body || {})); }
  catch (e) { handleErr(res, e, 'Failed to import teams'); }
}

async function saveTeamRubric(req, res) {
  try { res.json(await svc.saveTeamRubricMarks(req.params.id, req.params.teamId, req.fac, req.body || {})); }
  catch (e) { handleErr(res, e, 'Failed to save rubric marks'); }
}

async function exportMarksExcel(req, res) {
  try {
    const out = await svc.exportMarksExcel(req.params.id, req.fac);
    res.setHeader('Content-Type', out.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
    res.send(out.body);
  } catch (e) { handleErr(res, e, 'Failed to export marks Excel'); }
}

async function importMarksSheet(req, res) {
  try { res.json(await svc.importMarksSheet(req.params.id, req.fac, req.body || {})); }
  catch (e) { handleErr(res, e, 'Failed to import marks sheet'); }
}

async function importMcqs(req, res) {
  try { res.json(await svc.importProjectMcqs(req.params.id, req.fac, req.body || {})); }
  catch (e) { handleErr(res, e, 'Failed to import project MCQs'); }
}

async function reopenViva(req, res) {
  try { res.json(await svc.reopenVivaWithHardQuestions(req.params.id, req.params.attemptId, req.fac)); }
  catch (e) { handleErr(res, e, 'Failed to reopen viva with hard questions'); }
}

async function downloadVivaScriptPdf(req, res) {
  try {
    const out = await svc.exportSingleVivaScriptPdf(req.params.id, req.params.attemptId, req.fac);
    res.setHeader('Content-Type', out.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
    res.send(out.body);
  } catch (e) { handleErr(res, e, 'Failed to export viva answer script'); }
}

async function downloadAllVivaScriptsZip(req, res) {
  try {
    const out = await svc.exportAllVivaScriptsZip(req.params.id, req.fac);
    res.setHeader('Content-Type', out.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
    res.send(out.body);
  } catch (e) { handleErr(res, e, 'Failed to export viva scripts ZIP'); }
}

// Student endpoints
async function listStudentProjects(req, res) {
  try { res.json(await svc.listStudentProjects(req.user)); }
  catch (e) { handleErr(res, e, 'Failed to load student projects'); }
}

async function startStudentViva(req, res) {
  try { res.json(await svc.startStudentViva(req.user, req.params.id)); }
  catch (e) { handleErr(res, e, 'Failed to start project viva'); }
}

async function submitStudentViva(req, res) {
  try { res.json(await svc.submitStudentViva(req.user, req.params.id, req.body || {})); }
  catch (e) { handleErr(res, e, 'Failed to submit project viva'); }
}

module.exports = {
  getTemplates,
  listProjects,
  createProject,
  getProjectDetail,
  updateProject,
  deleteProject,
  createTeam,
  updateTeam,
  deleteTeam,
  importTeams,
  saveTeamRubric,
  exportMarksExcel,
  importMarksSheet,
  importMcqs,
  reopenViva,
  downloadVivaScriptPdf,
  downloadAllVivaScriptsZip,
  listStudentProjects,
  startStudentViva,
  submitStudentViva
};
