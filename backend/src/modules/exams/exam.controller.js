'use strict';
const prisma = require('../../db/prisma');
const examService = require('./exam.service');
const studentService = require('../student/student.service');
const compiler = require('../compiler/compiler.service');
const { clientIp, ipMatches } = require('../../utils/network');
const { bust } = require('../../db/cache');
const crypto = require('crypto');

const SERVER_FLAG_WEIGHTS = {
  'tab-switch': 3,
  'tab-hidden': 3,
  'window-blur': 2,
  'fullscreen-exit': 3,
  'split-screen': 2,
  devtools: 4,
  'multi-tab': 4,
  'multi-monitor': 2,
  shortcut: 2,
  clipboard: 1,
  navigation: 2,
  'auto-terminated': 5
};

function resolveServerFlagWeight(type, rawWeight) {
  if (Object.prototype.hasOwnProperty.call(SERVER_FLAG_WEIGHTS, type)) {
    return SERVER_FLAG_WEIGHTS[type];
  }
  const n = Number(rawWeight);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(5, Math.round(n));
}

async function getStudentExams(req, res) {
  try {
    const now = new Date();
    const filter = req.user.cls === null
      ? { class_id: null }
      : { OR: [{ class_id: null }, { class_id: req.user.cls }] };

    const [exams, attempts] = await Promise.all([
      prisma.exam.findMany({
        where: filter,
        select: { id: true, title: true, instructions: true, opens_at: true, closes_at: true, duration_min: true, config: true },
        orderBy: { opens_at: 'desc' },
        take: 30
      }),
      prisma.examAttempt.findMany({
        where: { user_id: req.user.id },
        select: { exam_id: true, status: true, deadline: true, score: true, max_score: true, submitted_at: true }
      })
    ]);

    const attMap = new Map(attempts.map((a) => [a.exam_id, a]));
    res.json(exams.map((e) => {
      const a = attMap.get(e.id);
      return {
        id: e.id,
        title: e.title,
        instructions: e.instructions,
        opens_at: e.opens_at,
        closes_at: e.closes_at,
        duration_min: e.duration_min,
        status: a?.status || (now < new Date(e.opens_at) ? 'upcoming' : now > new Date(e.closes_at) ? 'closed' : 'open'),
        score: a?.score,
        max_score: a?.max_score,
        submitted_at: a?.submitted_at
      };
    }));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function startExam(req, res) {
  try {
    const e = await examService.getExamById(req.params.id);
    if (!e) return res.status(404).json({ error: 'Exam not found' });

    const now = Date.now();
    if (now < new Date(e.opens_at).getTime()) return res.status(403).json({ error: 'This exam has not opened yet.' });
    if (now > new Date(e.closes_at).getTime()) return res.status(403).json({ error: 'This exam has already closed.' });

    const cfg = e.config || {};
    const ip = clientIp(req);
    if (cfg.allowedIps && !ipMatches(ip, cfg.allowedIps)) {
      return res.status(403).json({ error: 'Exams must be taken from the designated campus network.' });
    }

    if (cfg.accessCode && String(req.body?.accessCode || '').trim().toLowerCase() !== String(cfg.accessCode).trim().toLowerCase()) {
      return res.status(403).json({ error: 'Incorrect access code.' });
    }

    let a = await examService.findActiveAttempt(e.id, req.user.id);
    if (a && a.status === 'submitted') {
      return res.status(403).json({ error: 'You have already submitted this exam.' });
    }

    const sid = crypto.randomBytes(16).toString('hex');
    let questions;

    if (!a) {
      const pool = await examService.buildQuestionPool(req.user.cls, cfg);
      const mcqMark = Number(cfg.mcqMark ?? 1);
      const codeMark = Number(cfg.codeMark ?? 5);
      const maxScore = pool.reduce((acc, q) => acc + (q.type === 'code' ? codeMark : mcqMark), 0);
      const deadline = new Date(Math.min(now + e.duration_min * 60000, new Date(e.closes_at).getTime()));

      a = await prisma.examAttempt.create({
        data: {
          exam_id: e.id,
          user_id: req.user.id,
          deadline,
          session_id: sid,
          questions: pool.map((q) => q.id),
          max_score: maxScore,
          perms: {}
        }
      });
      questions = pool;
    } else {
      await prisma.examAttempt.update({
        where: { id: a.id },
        data: { session_id: sid }
      });
      const qids = Array.isArray(a.questions) ? a.questions : [];
      questions = (await Promise.all(qids.map((id) => studentService.findItem(id)))).filter(Boolean);
    }

    res.json({
      title: e.title,
      session_id: sid,
      deadline: a.deadline,
      questions: questions.map((q) => ({
        id: q.id,
        type: q.type,
        title: q.title,
        statement: q.q || q.statement || '',
        code: q.code || '',
        options: q.options || [],
        samples: q.samples || []
      })),
      answers: a.answers || {},
      code: a.code || {},
      config: {
        requireFullscreen: cfg.requireFullscreen !== false,
        blockClipboard: cfg.blockClipboard !== false,
        blurProtection: cfg.blurProtection !== false,
        maxViolations: Math.max(1, Number(cfg.maxViolations ?? 3)),
        camera: cfg.camera || 'off'
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function answerExam(req, res) {
  try {
    const { qid, answer, sid } = req.body || {};
    if (!sid) return res.status(403).json({ error: 'Missing exam session' });
    const a = await prisma.examAttempt.findFirst({
      where: { exam_id: Number(req.params.id), user_id: req.user.id, session_id: sid, status: 'in_progress' }
    });
    if (!a) return res.status(403).json({ error: 'Session invalid or exam expired' });

    if (examService.expired(a)) {
      const e = await examService.getExamById(req.params.id);
      const finalScore = await examService.gradeAttempt(a, e);
      await prisma.examAttempt.update({
        where: { id: a.id },
        data: { status: 'submitted', submitted_at: a.deadline, score: finalScore }
      });
      return res.status(403).json({ error: 'Exam deadline has expired.' });
    }

    const answers = { ...(a.answers || {}), [qid]: answer };
    const answeredCount = Object.keys(answers).length;
    await prisma.examAttempt.update({
      where: { id: a.id },
      data: { answers, current_q: String(qid), answered: answeredCount }
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function codeExam(req, res) {
  try {
    const { qid, code, sid } = req.body || {};
    if (!sid) return res.status(403).json({ error: 'Missing exam session' });
    const a = await prisma.examAttempt.findFirst({
      where: { exam_id: Number(req.params.id), user_id: req.user.id, session_id: sid, status: 'in_progress' }
    });
    if (!a) return res.status(403).json({ error: 'Session invalid or exam expired' });

    if (examService.expired(a)) {
      const e = await examService.getExamById(req.params.id);
      const finalScore = await examService.gradeAttempt(a, e);
      await prisma.examAttempt.update({
        where: { id: a.id },
        data: { status: 'submitted', submitted_at: a.deadline, score: finalScore }
      });
      return res.status(403).json({ error: 'Exam deadline has expired.' });
    }

    const codes = { ...(a.code || {}), [qid]: code };
    await prisma.examAttempt.update({
      where: { id: a.id },
      data: { code: codes, current_q: String(qid) }
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function beatExam(req, res) {
  try {
    const { sid, flags = [] } = req.body || {};
    if (!sid) return res.status(403).json({ error: 'Missing exam session' });
    const a = await prisma.examAttempt.findFirst({
      where: { exam_id: Number(req.params.id), user_id: req.user.id, session_id: sid }
    });
    if (!a) return res.status(403).json({ error: 'Session invalid or exam expired' });

    if (a.status === 'submitted') {
      return res.json({
        ok: false,
        forceSubmitted: true,
        score: a.score,
        message: a.message || 'This exam has been ended and submitted.'
      });
    }

    if (a.status !== 'in_progress') {
      return res.status(403).json({ error: 'Session invalid or exam expired' });
    }

    const e = await examService.getExamById(req.params.id);

    if (examService.expired(a)) {
      const finalScore = await examService.gradeAttempt(a, e);
      await prisma.examAttempt.update({
        where: { id: a.id },
        data: { status: 'submitted', submitted_at: a.deadline, score: finalScore }
      });
      return res.json({
        ok: false,
        forceSubmitted: true,
        reason: 'timeout',
        score: finalScore,
        message: 'Time expired. Your exam has been automatically submitted.'
      });
    }

    if (Array.isArray(flags) && flags.length) {
      await prisma.examFlag.createMany({
        data: flags.slice(0, 20).map((f) => {
          const type = String(f.type || 'flag').slice(0, 50);
          return {
            attempt_id: a.id,
            type,
            detail: String(f.detail || '').slice(0, 200),
            weight: resolveServerFlagWeight(type, f.weight)
          };
        })
      });

      // Server-side enforcement of maxViolations so blocking /submit on the client cannot bypass termination
      const maxViolations = Math.max(1, Number(e?.config?.maxViolations ?? 3));
      const violationCount = await prisma.examFlag.count({
        where: { attempt_id: a.id, weight: { gt: 0 } }
      });

      if (violationCount >= maxViolations) {
        await prisma.examFlag.create({
          data: {
            attempt_id: a.id,
            type: 'auto-terminated',
            detail: `Server auto-submitted after reaching ${violationCount}/${maxViolations} security violations`,
            weight: 5
          }
        });
        const finalScore = await examService.gradeAttempt(a, e);
        const msg = `Exam auto-submitted after reaching ${maxViolations} security violations.`;
        await prisma.examAttempt.update({
          where: { id: a.id },
          data: {
            status: 'submitted',
            submitted_at: new Date(),
            score: finalScore,
            last_beat: new Date(),
            message: msg,
            message_at: new Date()
          }
        });
        return res.json({
          ok: false,
          forceSubmitted: true,
          reason: 'max-violations',
          score: finalScore,
          message: msg
        });
      }
    }

    await prisma.examAttempt.update({
      where: { id: a.id },
      data: { last_beat: new Date() }
    });
    res.json({ ok: true, deadline: a.deadline, message: a.message });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function snapshotExam(req, res) {
  try {
    const { sid, image } = req.body || {};
    await prisma.examAttempt.updateMany({
      where: { exam_id: Number(req.params.id), user_id: req.user.id, session_id: sid },
      data: { last_snapshot: image, last_snapshot_at: new Date() }
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function submitExam(req, res) {
  try {
    const { reason = 'normal', sid } = req.body || {};
    if (!sid) return res.status(403).json({ error: 'Invalid exam session.' });

    const e = await examService.getExamById(req.params.id);
    const a = await prisma.examAttempt.findFirst({
      where: { exam_id: Number(req.params.id), user_id: req.user.id, status: 'in_progress' }
    });
    if (!a) return res.status(400).json({ error: 'No active exam attempt to submit' });
    if (a.session_id !== sid) {
      return res.status(403).json({ error: 'Invalid or stale exam session.' });
    }

    if (reason === 'max-violations') {
      await prisma.examFlag.create({
        data: {
          attempt_id: a.id,
          type: 'auto-terminated',
          detail: 'Exam auto-submitted after exceeding maximum allowed security violations',
          weight: 5
        }
      });
    } else if (reason === 'manual-exit') {
      await prisma.examFlag.create({
        data: {
          attempt_id: a.id,
          type: 'manual-exit',
          detail: 'Student exited protected exam via Exit Exam button',
          weight: 0
        }
      });
    }

    const finalScore = await examService.gradeAttempt(a, e);
    await prisma.examAttempt.update({
      where: { id: a.id },
      data: {
        status: 'submitted',
        submitted_at: new Date(),
        score: finalScore
      }
    });

    res.json({ ok: true, score: finalScore, reason });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function resultExam(req, res) {
  try {
    const e = await examService.getExamById(req.params.id);
    const a = await prisma.examAttempt.findFirst({
      where: { exam_id: Number(req.params.id), user_id: req.user.id }
    });
    if (!a || a.status !== 'submitted') return res.status(404).json({ error: 'Result not ready' });

    const showPolicy = e?.config?.showScore || 'immediately';
    const now = new Date();
    const canShow = showPolicy === 'immediately' || (showPolicy === 'after_close' && now > new Date(e.closes_at));

    if (!canShow) {
      return res.json({ submitted: true, message: 'Your score will be released after the exam officially closes.' });
    }

    res.json({
      submitted: true,
      score: a.score,
      max_score: a.max_score,
      answered: a.answered,
      submitted_at: a.submitted_at
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = {
  getStudentExams,
  startExam,
  answerExam,
  codeExam,
  beatExam,
  snapshotExam,
  submitExam,
  resultExam
};
