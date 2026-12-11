'use strict';
const prisma = require('../../db/prisma');
const facultyService = require('./faculty.service');
const classService = require('./class.service');
const examService = require('../exams/exam.service');
const compiler = require('../compiler/compiler.service');
const { clientIp } = require('../../utils/network');
const { canAccessClass } = require('../../middlewares/role.middleware');

async function getOverview(req, res) {
  try {
    const cls = req.query.class === 'none' ? null : req.query.class;
    if (cls !== null && cls !== undefined && !/^\d+$/.test(cls)) {
      return res.status(400).json({ error: 'Invalid class' });
    }
    const overview = await facultyService.getOverview(cls);
    res.json(overview);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function getStudentAudit(req, res) {
  try {
    const id = req.params.id;
    const [attempts, events] = await Promise.all([
      prisma.attempt.findMany({
        where: { user_id: id },
        orderBy: { created_at: 'desc' },
        take: 100
      }),
      prisma.event.findMany({
        where: { user_id: id },
        orderBy: { created_at: 'desc' },
        take: 200
      })
    ]);
    res.json({
      attempts: attempts.map((a) => ({ ...a, id: Number(a.id) })),
      events: events.map((e) => ({ ...e, id: Number(e.id) }))
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function getQuestions(req, res) {
  try {
    const qs = await facultyService.getFacultyQuestions(req.fac);
    res.json(qs);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function checkQuestion(req, res) {
  try {
    const { solution, tests, lang } = req.body || {};
    if (!tests?.length || typeof solution !== 'string') {
      return res.status(400).json({ error: 'Provide a solution and at least one test' });
    }
    const run = await compiler.runTests(solution, tests, compiler.langOf(lang));
    res.json(run);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function createQuestion(req, res) {
  try {
    const q = await facultyService.createQuestion(req.user.id, req.body || {});
    res.json({ ok: true, id: Number(q.id) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function deleteQuestion(req, res) {
  try {
    await facultyService.deleteQuestion(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function createTopic(req, res) {
  try {
    const topic = await facultyService.createTopic(req.body || {});
    res.json({ ok: true, topic });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
}

async function deleteTopic(req, res) {
  try {
    await facultyService.deleteTopic(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
}

async function getClasses(req, res) {
  try {
    const classes = await classService.getClasses();
    res.json(classes);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function createClass(req, res) {
  try {
    const c = await classService.createClass(req.body || {});
    res.json(c);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function importStudents(req, res) {
  try {
    const csv = req.body?.csv || '';
    const result = await classService.importStudentsCsv(req.params.id, csv);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function getFacultyExams(req, res) {
  try {
    const scope = req.fac.admin ? {} : { class_id: { in: req.fac.classes || [] } };
    const exams = await prisma.exam.findMany({
      where: scope,
      orderBy: { opens_at: 'desc' },
      include: {
        _count: { select: { attempts: true } }
      }
    });
    res.json(exams);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function createFacultyExam(req, res) {
  try {
    const b = req.body || {};
    const e = await prisma.exam.create({
      data: {
        class_id: b.class_id ? Number(b.class_id) : null,
        title: String(b.title).slice(0, 160),
        instructions: String(b.instructions || '').slice(0, 4000),
        opens_at: new Date(b.opens_at),
        closes_at: new Date(b.closes_at),
        duration_min: Number(b.duration_min || 30),
        config: b.config || {},
        created_by: req.user.id
      }
    });
    res.json(e);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function closeFacultyExam(req, res) {
  try {
    const now = new Date();
    const updated = await prisma.exam.update({
      where: { id: Number(req.params.id) },
      data: { closes_at: now }
    });
    await prisma.examAttempt.updateMany({
      where: { exam_id: Number(req.params.id), status: 'in_progress' },
      data: { status: 'submitted', submitted_at: now, message: 'The exam was closed by your faculty.', message_at: now }
    });
    res.json({ ok: true, updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function deleteFacultyExam(req, res) {
  try {
    await prisma.exam.delete({ where: { id: Number(req.params.id) } });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

function getMyIp(req, res) {
  res.json({ ip: clientIp(req) });
}

module.exports = {
  getOverview,
  getStudentAudit,
  getQuestions,
  checkQuestion,
  createQuestion,
  deleteQuestion,
  createTopic,
  deleteTopic,
  getClasses,
  createClass,
  importStudents,
  getFacultyExams,
  createFacultyExam,
  closeFacultyExam,
  deleteFacultyExam,
  getMyIp
};
