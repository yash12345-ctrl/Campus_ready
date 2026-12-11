'use strict';
const adminService = require('./admin.service');

async function getFaculty(req, res) {
  try {
    const list = await adminService.getFacultyList();
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function addFaculty(req, res) {
  try {
    const b = req.body || {};
    if (!b.reg_no || !b.name || !b.password) {
      return res.status(400).json({ error: 'Faculty ID, name, and temporary password are required' });
    }
    const created = await adminService.addFaculty(b);
    res.json({ ok: true, id: created.id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function updateFaculty(req, res) {
  try {
    const updated = await adminService.updateFaculty(req.params.id, req.body || {});
    res.json({ ok: true, updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function deleteStudent(req, res) {
  try {
    await adminService.deleteStudent(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = {
  getFaculty,
  addFaculty,
  updateFaculty,
  deleteStudent
};
