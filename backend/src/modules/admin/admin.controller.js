'use strict';
const adminService = require('./admin.service');

function sendError(res, err, fallback = 'Request failed') {
  const status = err?.status && err.status >= 400 && err.status < 600 ? err.status : 500;
  if (status >= 500) {
    console.error('[adminController error]', err);
    return res.status(status).json({ error: fallback });
  }
  return res.status(status).json({ error: err.message || fallback });
}

async function getFaculty(req, res) {
  try {
    const list = await adminService.getFacultyList();
    res.json(list);
  } catch (err) {
    sendError(res, err, 'Failed to load faculty list');
  }
}

async function addFaculty(req, res) {
  try {
    const b = req.body || {};
    if (!b.reg_no || !b.name || !b.password) {
      return res.status(400).json({ error: 'Faculty ID, name, and temporary password are required' });
    }
    if (typeof b.password !== 'string' || b.password.length < 8 || b.password.length > 128) {
      return res.status(400).json({ error: 'Temporary password must be between 8 and 128 characters' });
    }
    const created = await adminService.addFaculty(b);
    res.json({ ok: true, id: created.id });
  } catch (err) {
    sendError(res, err, 'Failed to create faculty account');
  }
}

async function updateFaculty(req, res) {
  try {
    const updated = await adminService.updateFaculty(req.params.id, req.body || {});
    res.json({ ok: true, updated });
  } catch (err) {
    sendError(res, err, 'Failed to update faculty account');
  }
}

async function deleteFaculty(req, res) {
  try {
    await adminService.deleteFaculty(req.params.id, req.user.id);
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err, 'Failed to remove faculty account');
  }
}

async function deleteStudent(req, res) {
  try {
    await adminService.deleteStudent(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err, 'Failed to delete student account');
  }
}

module.exports = {
  getFaculty,
  addFaculty,
  updateFaculty,
  deleteFaculty,
  deleteStudent
};
