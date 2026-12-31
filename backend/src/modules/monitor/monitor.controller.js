'use strict';
const prisma = require('../../db/prisma');
const examService = require('../exams/exam.service');
const monitorService = require('./monitor.service');

const ALLOWED_ACTIONS = new Set(['warn', 'extend', 'end', 'reopen']);

function hasClassAccess(fac, classId) {
  if (!fac?.ok) return false;
  if (fac.admin) return true;
  if (classId === null || classId === undefined || classId === '') return false;
  const num = Number(classId);
  return Number.isInteger(num) && Array.isArray(fac.classes) && fac.classes.includes(num);
}

async function getMonitor(req, res) {
  try {
    const examId = Number(req.params.id);
    if (!Number.isInteger(examId) || examId <= 0) {
      return res.status(400).json({ error: 'Invalid exam id' });
    }
    const exam = await examService.getExamById(examId);
    if (!exam) return res.status(404).json({ error: 'Exam not found' });
    if (!hasClassAccess(req.fac, exam.class_id)) {
      return res.status(403).json({ error: 'You do not have access to monitor this exam.' });
    }

    const data = await monitorService.getLiveMonitorData(examId, req.query.since);
    if (!data) return res.status(404).json({ error: 'Exam not found' });
    res.json(data);
  } catch (err) {
    console.error('[monitorController error]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

async function getAttempt(req, res) {
  try {
    const attemptId = Number(req.params.aid);
    if (!Number.isInteger(attemptId) || attemptId <= 0) {
      return res.status(400).json({ error: 'Invalid attempt id' });
    }
    const scope = await prisma.examAttempt.findUnique({
      where: { id: attemptId },
      select: { id: true, exam: { select: { id: true, class_id: true } } }
    });
    if (!scope) return res.status(404).json({ error: 'Attempt not found' });
    if (!hasClassAccess(req.fac, scope.exam?.class_id)) {
      return res.status(403).json({ error: 'You do not have access to this exam attempt.' });
    }

    const att = await monitorService.getAttemptDetails(attemptId);
    if (!att) return res.status(404).json({ error: 'Attempt not found' });
    res.json(att);
  } catch (err) {
    console.error('[monitorController error]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

async function handleAction(req, res) {
  try {
    const attemptId = Number(req.params.aid);
    if (!Number.isInteger(attemptId) || attemptId <= 0) {
      return res.status(400).json({ error: 'Invalid attempt id' });
    }
    const { action, ...params } = req.body || {};
    if (!ALLOWED_ACTIONS.has(action)) {
      return res.status(400).json({ error: 'Invalid monitor action' });
    }

    const scope = await prisma.examAttempt.findUnique({
      where: { id: attemptId },
      select: { id: true, exam: { select: { id: true, class_id: true } } }
    });
    if (!scope) return res.status(404).json({ error: 'Attempt not found' });
    if (!hasClassAccess(req.fac, scope.exam?.class_id)) {
      return res.status(403).json({ error: 'You do not have permission to act on this exam attempt.' });
    }

    const updated = await monitorService.takeAction(attemptId, action, params);
    if (!updated) return res.status(404).json({ error: 'Attempt not found' });
    res.json({ ok: true, updated });
  } catch (err) {
    console.error('[monitorController error]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

module.exports = {
  getMonitor,
  getAttempt,
  handleAction
};
