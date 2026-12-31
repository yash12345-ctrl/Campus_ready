'use strict';
const fs = require('fs');
const path = require('path');
const prisma = require('../../db/prisma');
const examService = require('./exam.service');
const mediaStore = require('./mediaStore.service');
const examManageService = require('../faculty/examManage.service');
const compiler = require('../compiler/compiler.service');
const fnQuestion = require('../faculty/functionQuestion.service');
const { clientIp } = require('../../utils/network');
const crypto = require('crypto');

const RECORDINGS_DIR = mediaStore.RECORDINGS_DIR;
const MAX_RECORDING_BYTES = mediaStore.MAX_RECORDING_BYTES_PER_ATTEMPT;

const SERVER_FLAG_WEIGHTS = {
  'tab-switch': 3,
  'tab-hidden': 3,
  'window-blur': 2,
  'fullscreen-exit': 3,
  'split-screen': 2,
  devtools: 4,
  'multi-tab': 4,
  'multi-monitor': 2,
  'mouse-leave': 1,
  'phone-detected': 3,
  'camera-off': 3,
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

function isChromeOrEdgeUa(ua = '') {
  const s = String(ua || '');
  if (!s) return false;
  if (/Edg\//i.test(s)) return true;
  if (/Chrome\//i.test(s) && !/OPR\/|Opera|Firefox|FxiOS/i.test(s)) return true;
  return false;
}

function effectiveScore(a) {
  if (!a) return undefined;
  return a.override_score !== null && a.override_score !== undefined ? Number(a.override_score) : a.score;
}

async function getStudentExams(req, res) {
  try {
    const now = new Date();
    const classScope =
      req.user.cls === null
        ? { class_id: null }
        : { OR: [{ class_id: null }, { class_id: req.user.cls }] };

    const filter = {
      AND: [
        { published: true },
        classScope,
        { OR: [{ course_id: null }, { course: { end_date: { gte: now } } }] }
      ]
    };

    const [exams, attempts] = await Promise.all([
      prisma.exam.findMany({
        where: filter,
        select: {
          id: true,
          title: true,
          instructions: true,
          opens_at: true,
          closes_at: true,
          duration_min: true,
          published: true,
          config: true,
          course_id: true
        },
        orderBy: { opens_at: 'desc' },
        take: 40
      }),
      prisma.examAttempt.findMany({
        where: { user_id: req.user.id },
        select: { exam_id: true, status: true, deadline: true, score: true, override_score: true, max_score: true, submitted_at: true }
      })
    ]);

    const attMap = new Map(attempts.map((a) => [a.exam_id, a]));
    const visible = exams.filter((e) => {
      const allowed = e.config?.allowedUserIds;
      if (Array.isArray(allowed) && allowed.length > 0) {
        return allowed.map(String).includes(String(req.user.id));
      }
      return true;
    });

    res.json(
      visible.map((e) => {
        const a = attMap.get(e.id);
        const cfg = examManageService.normalizeExamConfig(e.config || {});
        return {
          id: e.id,
          title: e.title,
          instructions: e.instructions,
          opens_at: e.opens_at,
          closes_at: e.closes_at,
          duration_min: e.duration_min,
          mode: cfg.mode,
          languages: cfg.languages,
          hideTestCounts: cfg.hideTestCounts,
          hasAccessCode: Boolean(cfg.accessCode),
          proctoring: {
            camera: cfg.proctoring.camera,
            microphone: cfg.proctoring.microphone,
            requireFullscreen: cfg.proctoring.requireFullscreen,
            blockSecondScreen: cfg.proctoring.blockSecondScreen,
            chromeEdgeOnly: cfg.proctoring.chromeEdgeOnly,
            blockClipboard: cfg.proctoring.blockClipboard
          },
          status: a?.status || (now < new Date(e.opens_at) ? 'upcoming' : now > new Date(e.closes_at) ? 'closed' : 'open'),
          score: a ? effectiveScore(a) : undefined,
          max_score: a?.max_score,
          submitted_at: a?.submitted_at
        };
      })
    );
  } catch (err) {
    console.error('[examController error]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

async function startExam(req, res) {
  try {
    const examId = Number(req.params.id);
    if (!Number.isInteger(examId) || examId <= 0) {
      return res.status(400).json({ error: 'Invalid exam id' });
    }

    const [e, currentUser] = await Promise.all([
      examService.getExamById(examId),
      prisma.user.findUnique({
        where: { id: req.user.id },
        select: { id: true, role: true, active: true, class_id: true }
      })
    ]);
    if (!e) return res.status(404).json({ error: 'Exam not found' });
    if (!e.published) {
      return res.status(403).json({ error: 'This exam is not published yet.' });
    }
    if (e.course_id) {
      const course = await prisma.course.findUnique({ where: { id: e.course_id }, select: { end_date: true } });
      if (course && Date.now() > new Date(course.end_date).getTime()) {
        return res.status(403).json({ error: 'This course has ended. Its tests are archived for faculty.' });
      }
    }
    if (!currentUser || currentUser.active === false) {
      return res.status(403).json({ error: 'This account is disabled.' });
    }
    if (
      e.class_id !== null &&
      e.class_id !== undefined &&
      (currentUser.class_id === null ||
        currentUser.class_id === undefined ||
        Number(e.class_id) !== Number(currentUser.class_id))
    ) {
      return res.status(403).json({ error: 'You are not enrolled in the class assigned to this exam.' });
    }

    const cfg = examManageService.normalizeExamConfig(e.config || {});
    if (Array.isArray(cfg.allowedUserIds) && cfg.allowedUserIds.length > 0) {
      if (!cfg.allowedUserIds.map(String).includes(String(req.user.id))) {
        return res.status(403).json({ error: 'This retest is restricted to selected students.' });
      }
    }

    const now = Date.now();
    if (now < new Date(e.opens_at).getTime()) return res.status(403).json({ error: 'This exam has not opened yet.' });
    if (now > new Date(e.closes_at).getTime()) return res.status(403).json({ error: 'This exam has already closed.' });

    // Login Control: Enforce per-exam allowedIps AND global/class Lab Network Policy
    const ip = clientIp(req);
    const netCheck = await examManageService.checkLabNetworkAllowed(e.class_id ?? currentUser.class_id, cfg.allowedIps, ip);
    if (!netCheck.allowed) {
      return res.status(403).json({ error: netCheck.reason });
    }

    // Proctoring Rule: Chrome/Edge only
    if (cfg.proctoring.chromeEdgeOnly && !isChromeOrEdgeUa(req.headers['user-agent'])) {
      return res.status(403).json({
        error: 'This exam requires Google Chrome or Microsoft Edge. Please reopen in Chrome or Edge.'
      });
    }

    // Proctoring Rule: Camera / Video access required before questions are revealed
    if (cfg.proctoring.camera && !req.body?.cameraVerified) {
      return res.status(403).json({
        error: 'Camera access is required. Please turn on your video before entering the exam.'
      });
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
      const pool = await examService.buildQuestionPool(currentUser.class_id, cfg);
      const mcqMark = Number(cfg.mcqMark ?? 1);
      const codeMark = Number(cfg.codeMark ?? 5);
      const maxScore = pool.reduce((acc, q) => acc + (Number(q.marks) > 0 ? Number(q.marks) : q.type === 'code' ? codeMark : mcqMark), 0);
      const deadline = new Date(Math.min(now + e.duration_min * 60000, new Date(e.closes_at).getTime()));

      // Pre-populate buggy starter code for debug_viva mode
      const initialCode = {};
      const initialLang = {};
      for (const q of pool) {
        if (q.type === 'code') {
          if (q.part === 'debug' && q.code) initialCode[q.id] = q.code;
          initialLang[q.id] = q.lang || cfg.languages[0] || 'c';
        }
      }

      a = await prisma.examAttempt.create({
        data: {
          exam_id: e.id,
          user_id: req.user.id,
          deadline,
          session_id: sid,
          questions: pool.map((q) => q.id),
          code: initialCode,
          code_lang: initialLang,
          max_score: maxScore,
          perms: { camera: Boolean(req.body?.cameraVerified), verified_at: new Date().toISOString() }
        }
      });
      questions = pool;
    } else {
      await prisma.examAttempt.update({
        where: { id: a.id },
        data: { session_id: sid }
      });
      const qids = Array.isArray(a.questions) ? a.questions : [];
      questions = (await Promise.all(qids.map((id) => examService.resolveExamItem(id, cfg)))).filter(Boolean);
      if (cfg.mode === 'company_pattern') {
        questions = questions.map((q) => ({ ...q, part: q.type === 'mcq' ? 'A' : 'B' }));
      }
    }

    const partACount = cfg.mode === 'company_pattern' ? questions.filter((q) => q.part === 'A' || q.type === 'mcq').length : 0;

    res.json({
      title: e.title,
      mode: cfg.mode,
      session_id: sid,
      deadline: a.deadline,
      languages: cfg.languages,
      hideTestCounts: cfg.hideTestCounts,
      part_a_locked: Boolean(a.part_a_locked_at) || (cfg.mode === 'company_pattern' && partACount === 0),
      company_pattern:
        cfg.mode === 'company_pattern'
          ? {
            partATitle: cfg.companyPattern?.partATitle || 'Part A · MCQ Blueprint',
            partBTitle: cfg.companyPattern?.partBTitle || 'Part B · Coding Round',
            strictPartOrder: cfg.companyPattern?.strictPartOrder !== false
          }
          : null,
      questions: questions.map((q) => {
        const totalTests = (Array.isArray(q.samples) ? q.samples.length : 0) + (Array.isArray(q.tests) ? q.tests.length : 0);
        return {
          id: q.id,
          type: q.type,
          part: q.part || (cfg.mode === 'company_pattern' ? (q.type === 'mcq' ? 'A' : 'B') : null),
          title: q.title,
          statement: q.q || q.statement || '',
          code: q.code || '',
          lang: q.lang || cfg.languages[0] || 'c',
          marks: Number(q.marks) > 0 ? Number(q.marks) : q.type === 'code' ? Number(cfg.codeMark ?? 5) : Number(cfg.mcqMark ?? 1),
          options: q.options || (q.type === 'true_false' ? ['True', 'False'] : []),
          samples: q.samples || [],
          testCount: cfg.hideTestCounts ? null : totalTests
        };
      }),
      answers: a.answers || {},
      code: a.code || {},
      code_lang: a.code_lang || {},
      config: {
        camera: cfg.proctoring.camera ? 'on' : 'off',
        microphone: cfg.proctoring.microphone,
        requireFullscreen: cfg.proctoring.requireFullscreen,
        blockSecondScreen: cfg.proctoring.blockSecondScreen,
        chromeEdgeOnly: cfg.proctoring.chromeEdgeOnly,
        mouseLeaveLimit: cfg.proctoring.mouseLeaveLimit,
        phoneLimit: cfg.proctoring.phoneLimit,
        blockClipboard: cfg.proctoring.blockClipboard,
        blurProtection: cfg.proctoring.blurProtection,
        maxViolations: cfg.proctoring.maxViolations
      }
    });
  } catch (err) {
    console.error('[examController error]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

async function answerExam(req, res) {
  try {
    const examId = Number(req.params.id);
    if (!Number.isInteger(examId) || examId <= 0) {
      return res.status(400).json({ error: 'Invalid exam id' });
    }
    const { qid, answer, sid } = req.body || {};
    if (!sid || typeof sid !== 'string') return res.status(403).json({ error: 'Missing exam session' });
    if (typeof qid !== 'string' || !qid || qid === '__proto__' || qid === 'constructor' || qid === 'prototype') {
      return res.status(400).json({ error: 'Invalid question id' });
    }
    const [a, e] = await Promise.all([
      prisma.examAttempt.findFirst({
        where: { exam_id: examId, user_id: req.user.id, session_id: sid, status: 'in_progress' }
      }),
      examService.getExamById(examId)
    ]);
    if (!a || !e) return res.status(403).json({ error: 'Session invalid or exam expired' });

    const cfg = examManageService.normalizeExamConfig(e.config || {});
    if (cfg.mode === 'company_pattern' && cfg.companyPattern?.strictPartOrder !== false && a.part_a_locked_at) {
      return res.status(403).json({ error: 'Part A MCQs are already locked. Continue with Part B coding.' });
    }

    const allowedQuestions = Array.isArray(a.questions) ? a.questions.map(String) : [];
    if (!allowedQuestions.includes(qid)) {
      return res.status(400).json({ error: 'Question is not part of this exam attempt' });
    }

    const qItem = await examService.resolveExamItem(qid, cfg);
    let storedAnswer;
    if (qItem && (qItem.type === 'short_answer' || qItem.type === 'descriptive')) {
      if (typeof answer !== 'string' || answer.length > 10000) {
        return res.status(400).json({ error: 'Invalid text answer payload' });
      }
      storedAnswer = answer;
    } else {
      const numAnswer = Number(answer);
      if (!Number.isInteger(numAnswer) || numAnswer < 0 || numAnswer > 20) {
        return res.status(400).json({ error: 'Invalid answer value' });
      }
      storedAnswer = numAnswer;
    }

    if (examService.expired(a)) {
      const finalScore = await examService.gradeAttempt(a, e);
      await prisma.examAttempt.update({
        where: { id: a.id },
        data: { status: 'submitted', submitted_at: a.deadline, score: finalScore }
      });
      return res.status(403).json({ error: 'Exam deadline has expired.' });
    }

    const answers = Object.assign(Object.create(null), a.answers || {});
    answers[qid] = storedAnswer;
    const codes = a.code && typeof a.code === 'object' ? a.code : {};
    const validAnsweredCount = allowedQuestions.filter(
      (id) =>
        (answers[id] !== undefined && String(answers[id]).trim() !== '') ||
        (typeof codes[id] === 'string' && codes[id].trim().length > 0)
    ).length;
    await prisma.examAttempt.update({
      where: { id: a.id },
      data: { answers: { ...answers }, current_q: qid, answered: validAnsweredCount }
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('answerExam error:', err);
    res.status(500).json({ error: 'Failed to save exam answer' });
  }
}

async function codeExam(req, res) {
  try {
    const examId = Number(req.params.id);
    if (!Number.isInteger(examId) || examId <= 0) {
      return res.status(400).json({ error: 'Invalid exam id' });
    }
    const { qid, code, lang, sid } = req.body || {};
    if (!sid || typeof sid !== 'string') return res.status(403).json({ error: 'Missing exam session' });
    if (typeof qid !== 'string' || !qid || qid === '__proto__' || qid === 'constructor' || qid === 'prototype') {
      return res.status(400).json({ error: 'Invalid question id' });
    }
    if (typeof code !== 'string' || code.length > 20000) {
      return res.status(400).json({ error: 'Invalid source code payload' });
    }

    const [a, e] = await Promise.all([
      prisma.examAttempt.findFirst({
        where: { exam_id: examId, user_id: req.user.id, session_id: sid, status: 'in_progress' }
      }),
      examService.getExamById(examId)
    ]);
    if (!a || !e) return res.status(403).json({ error: 'Session invalid or exam expired' });

    const cfg = examManageService.normalizeExamConfig(e.config || {});
    if (cfg.mode === 'company_pattern' && cfg.companyPattern?.strictPartOrder !== false && !a.part_a_locked_at) {
      return res.status(403).json({ error: 'Complete and lock Part A MCQs before starting Part B coding.' });
    }

    const allowedQuestions = Array.isArray(a.questions) ? a.questions.map(String) : [];
    if (!allowedQuestions.includes(qid)) {
      return res.status(400).json({ error: 'Question is not part of this exam attempt' });
    }

    if (lang && !cfg.languages.includes(String(lang).toLowerCase())) {
      return res.status(400).json({ error: `Language "${lang}" is not allowed in this exam.` });
    }

    if (examService.expired(a)) {
      const finalScore = await examService.gradeAttempt(a, e);
      await prisma.examAttempt.update({
        where: { id: a.id },
        data: { status: 'submitted', submitted_at: a.deadline, score: finalScore }
      });
      return res.status(403).json({ error: 'Exam deadline has expired.' });
    }

    const codes = Object.assign(Object.create(null), a.code || {});
    codes[qid] = code;
    const codeLangs = Object.assign(Object.create(null), a.code_lang || {});
    if (lang) codeLangs[qid] = String(lang).toLowerCase();

    const answers = a.answers && typeof a.answers === 'object' ? a.answers : {};
    const validAnsweredCount = allowedQuestions.filter(
      (id) => answers[id] !== undefined || (typeof codes[id] === 'string' && codes[id].trim().length > 0)
    ).length;

    await prisma.examAttempt.update({
      where: { id: a.id },
      data: { code: { ...codes }, code_lang: { ...codeLangs }, current_q: qid, answered: validAnsweredCount }
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('codeExam error:', err);
    res.status(500).json({ error: 'Failed to save exam code' });
  }
}

async function advanceExamPart(req, res) {
  try {
    const examId = Number(req.params.id);
    const { sid } = req.body || {};
    if (!Number.isInteger(examId) || examId <= 0) return res.status(400).json({ error: 'Invalid exam id' });
    if (!sid || typeof sid !== 'string') return res.status(403).json({ error: 'Missing exam session' });

    const a = await prisma.examAttempt.findFirst({
      where: { exam_id: examId, user_id: req.user.id, session_id: sid, status: 'in_progress' }
    });
    if (!a) return res.status(403).json({ error: 'Session invalid or exam expired' });

    const lockedAt = a.part_a_locked_at || new Date();
    await prisma.examAttempt.update({
      where: { id: a.id },
      data: { part_a_locked_at: lockedAt }
    });
    res.json({ ok: true, part_a_locked: true, part_a_locked_at: lockedAt });
  } catch (err) {
    console.error('advanceExamPart error:', err);
    res.status(500).json({ error: 'Failed to advance to Part B' });
  }
}

async function runExamCode(req, res) {
  try {
    const examId = Number(req.params.id);
    const { qid, code, lang, sid } = req.body || {};
    if (!Number.isInteger(examId) || examId <= 0) return res.status(400).json({ error: 'Invalid exam id' });
    if (!sid || typeof sid !== 'string') return res.status(403).json({ error: 'Missing exam session' });
    if (typeof code !== 'string' || !code.trim()) return res.status(400).json({ error: 'Code is required' });

    const [a, e] = await Promise.all([
      prisma.examAttempt.findFirst({
        where: { exam_id: examId, user_id: req.user.id, session_id: sid, status: 'in_progress' }
      }),
      examService.getExamById(examId)
    ]);
    if (!a || !e) return res.status(403).json({ error: 'Session invalid or exam expired' });

    const cfg = examManageService.normalizeExamConfig(e.config || {});
    const chosenLang = String(lang || cfg.languages[0] || 'c').toLowerCase();
    if (!cfg.languages.includes(chosenLang)) {
      return res.status(400).json({ error: `Language "${chosenLang}" is not permitted in this exam.` });
    }

    const item = await examService.resolveExamItem(String(qid), cfg);
    if (!item || item.type !== 'code') return res.status(404).json({ error: 'Coding question not found' });

    const samples = Array.isArray(item.samples) && item.samples.length ? item.samples : (item.tests || []).slice(0, 1);
    const execSrc = item.fn_spec ? fnQuestion.wrapFunctionSource(code, item.fn_spec, chosenLang) : code;
    const run = await compiler.runTests(execSrc, samples, chosenLang, {
      compareMode: item.compare_mode || 'exact',
      files: item.files || null
    });

    res.json({
      ok: true,
      compile_output: run.compile_output || '',
      all_sample_passed: !run.compile_output && run.results.every((r) => r.pass),
      // Hide exact test counts when faculty enabled hideTestCounts
      results: cfg.hideTestCounts
        ? run.results.slice(0, 1).map((r) => ({ pass: r.pass, actual: r.actual, expected: r.expected }))
        : run.results
    });
  } catch (err) {
    console.error('runExamCode error:', err);
    res.status(500).json({ error: 'Failed to run code' });
  }
}

async function beatExam(req, res) {
  try {
    const { sid, flags = [], active_delta_sec = 0, focused = true, qid = null } = req.body || {};
    if (!sid) return res.status(403).json({ error: 'Missing exam session' });
    const a = await prisma.examAttempt.findFirst({
      where: { exam_id: Number(req.params.id), user_id: req.user.id, session_id: sid }
    });
    if (!a) return res.status(403).json({ error: 'Session invalid or exam expired' });

    if (a.status === 'submitted') {
      return res.json({
        ok: false,
        forceSubmitted: true,
        score: effectiveScore(a),
        message: a.message || 'This exam has been ended and submitted.'
      });
    }

    if (a.status !== 'in_progress') {
      return res.status(403).json({ error: 'Session invalid or exam expired' });
    }

    const e = await examService.getExamById(req.params.id);
    const cfg = examManageService.normalizeExamConfig(e?.config || {});

    // Accumulate faculty-only attention timeline
    const delta = Math.max(0, Math.min(30, Math.round(Number(active_delta_sec) || 0)));
    const nextActiveSec = (a.active_seconds || 0) + (focused !== false ? delta : 0);
    const prevLog = Array.isArray(a.attention_log) ? a.attention_log : [];
    const nextLog = [
      ...prevLog.slice(-239),
      {
        at: new Date().toISOString(),
        focused: focused !== false,
        active_sec: delta,
        qid: qid ? String(qid) : a.current_q || null,
        flags: Array.isArray(flags) ? flags.length : 0
      }
    ];

    if (examService.expired(a)) {
      const finalScore = await examService.gradeAttempt(a, e);
      await prisma.examAttempt.update({
        where: { id: a.id },
        data: {
          status: 'submitted',
          submitted_at: a.deadline,
          score: finalScore,
          active_seconds: nextActiveSec,
          attention_log: nextLog
        }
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

      const [violationCount, mouseLeaveCount, phoneCount] = await Promise.all([
        prisma.examFlag.count({ where: { attempt_id: a.id, weight: { gt: 0 } } }),
        prisma.examFlag.count({ where: { attempt_id: a.id, type: 'mouse-leave' } }),
        prisma.examFlag.count({ where: { attempt_id: a.id, type: 'phone-detected' } })
      ]);

      let terminationMsg = null;
      if (cfg.proctoring.mouseLeaveLimit > 0 && mouseLeaveCount >= cfg.proctoring.mouseLeaveLimit) {
        terminationMsg = `Exam auto-submitted: mouse left the exam window ${mouseLeaveCount}/${cfg.proctoring.mouseLeaveLimit} times.`;
      } else if (cfg.proctoring.phoneLimit > 0 && phoneCount >= cfg.proctoring.phoneLimit) {
        terminationMsg = `Exam auto-submitted: phone limit (${phoneCount}/${cfg.proctoring.phoneLimit}) reached.`;
      } else if (violationCount >= cfg.proctoring.maxViolations) {
        terminationMsg = `Exam auto-submitted after reaching ${cfg.proctoring.maxViolations} security violations.`;
      }

      if (terminationMsg) {
        await prisma.examFlag.create({
          data: {
            attempt_id: a.id,
            type: 'auto-terminated',
            detail: terminationMsg,
            weight: 5
          }
        });
        const finalScore = await examService.gradeAttempt(a, e);
        await prisma.examAttempt.update({
          where: { id: a.id },
          data: {
            status: 'submitted',
            submitted_at: new Date(),
            score: finalScore,
            active_seconds: nextActiveSec,
            attention_log: nextLog,
            last_beat: new Date(),
            message: terminationMsg,
            message_at: new Date()
          }
        });
        mediaStore.clearLiveFrame(a.id);
        mediaStore.enqueueRecordingCompression(a.id);
        return res.json({
          ok: false,
          forceSubmitted: true,
          reason: 'max-violations',
          score: finalScore,
          message: terminationMsg
        });
      }
    }

    await prisma.examAttempt.update({
      where: { id: a.id },
      data: { last_beat: new Date(), active_seconds: nextActiveSec, attention_log: nextLog }
    });
    res.json({ ok: true, deadline: a.deadline, message: a.message });
  } catch (err) {
    console.error('[examController error]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

async function snapshotExam(req, res) {
  try {
    const examId = Number(req.params.id);
    const { sid, image } = req.body || {};
    if (!Number.isInteger(examId) || examId <= 0) return res.status(400).json({ error: 'Invalid exam id' });
    if (!sid || typeof sid !== 'string') return res.status(403).json({ error: 'Missing exam session' });
    if (typeof image !== 'string' || !/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(image) || image.length > 120000) {
      return res.status(400).json({ error: 'Invalid or oversized snapshot image payload' });
    }
    const a = await prisma.examAttempt.findFirst({
      where: { exam_id: examId, user_id: req.user.id, session_id: sid, status: 'in_progress' },
      select: { id: true }
    });
    if (!a) return res.status(403).json({ error: 'Session invalid or exam expired' });

    // Store live frame in bounded RAM (0 DB writes per live frame); only persist to DB once every 60s
    const { shouldPersistDb, at } = mediaStore.setLiveFrame(a.id, image);
    if (shouldPersistDb) {
      await prisma.examAttempt.update({
        where: { id: a.id },
        data: { last_snapshot: image, last_snapshot_at: at }
      });
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('snapshotExam error:', err);
    res.status(500).json({ error: 'Failed to save snapshot' });
  }
}

async function uploadRecordingChunk(req, res) {
  try {
    const examId = Number(req.params.id);
    if (!Number.isInteger(examId) || examId <= 0) return res.status(400).json({ error: 'Invalid exam id' });

    const isRawBinary = Buffer.isBuffer(req.body);
    const sid = isRawBinary ? String(req.query.sid || req.headers['x-exam-sid'] || '') : req.body?.sid;
    const seq = Number(isRawBinary ? req.query.seq ?? 0 : req.body?.seq ?? 0);
    const mimeType = isRawBinary
      ? String(req.query.mimeType || req.headers['x-recording-mime'] || 'video/webm')
      : String(req.body?.mimeType || 'video/webm');

    if (!sid || typeof sid !== 'string') return res.status(403).json({ error: 'Missing exam session' });

    let buf;
    if (isRawBinary) {
      buf = req.body;
      if (!buf.length || buf.length > 2 * 1024 * 1024) {
        return res.status(400).json({ error: 'Invalid binary recording chunk size' });
      }
    } else {
      const chunk = req.body?.chunk;
      if (typeof chunk !== 'string' || chunk.length < 16 || chunk.length > 3_000_000) {
        return res.status(400).json({ error: 'Invalid recording chunk payload' });
      }
      const b64Marker = ';base64,';
      const markerIdx = chunk.indexOf(b64Marker);
      const cleanB64 = markerIdx !== -1
        ? chunk.slice(markerIdx + b64Marker.length)
        : chunk.startsWith('data:')
          ? chunk.slice(chunk.lastIndexOf(',') + 1)
          : chunk;
      buf = Buffer.from(cleanB64.trim(), 'base64');
      if (!buf.length) return res.status(400).json({ error: 'Empty video chunk' });
    }

    const a = await prisma.examAttempt.findFirst({
      where: { exam_id: examId, user_id: req.user.id, session_id: sid }
    });
    if (!a) return res.status(403).json({ error: 'Session invalid or exam expired' });
    if (a.status !== 'in_progress') {
      const subMs = a.submitted_at ? new Date(a.submitted_at).getTime() : 0;
      if (!subMs || Date.now() - subMs > 60_000) {
        return res.status(403).json({ error: 'Recording closed for this attempt' });
      }
    }

    if ((a.recording_bytes || 0) + buf.length > MAX_RECORDING_BYTES) {
      return res.status(413).json({ error: 'Recording size limit reached for this attempt' });
    }

    const safeMime = /^video\/(webm|mp4|ogg)/i.test(mimeType) ? mimeType.split(';')[0].toLowerCase() : 'video/webm';
    const ext = safeMime.includes('mp4') ? 'mp4' : 'webm';
    fs.mkdirSync(RECORDINGS_DIR, { recursive: true });
    const fileName = `exam-${examId}-attempt-${a.id}.${ext}`;
    const fullPath = path.join(RECORDINGS_DIR, fileName);

    if (seq === 0 && (a.recording_chunks || 0) === 0) {
      await fs.promises.writeFile(fullPath, buf);
    } else {
      await fs.promises.appendFile(fullPath, buf);
    }

    const stat = await fs.promises.stat(fullPath);
    const nextChunks = (a.recording_chunks || 0) + 1;
    await prisma.examAttempt.update({
      where: { id: a.id },
      data: {
        recording_path: fileName,
        recording_mime: safeMime,
        recording_bytes: stat.size,
        recording_chunks: nextChunks
      }
    });

    if (nextChunks % 10 === 0) {
      void mediaStore.enforceDiskBudget();
    }

    res.json({ ok: true, bytes: stat.size, chunks: nextChunks });
  } catch (err) {
    console.error('uploadRecordingChunk error:', err);
    res.status(500).json({ error: 'Failed to save recording chunk' });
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
    if (a.session_id !== sid) return res.status(403).json({ error: 'Invalid or stale exam session.' });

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
      data: { status: 'submitted', submitted_at: new Date(), score: finalScore }
    });
    mediaStore.clearLiveFrame(a.id);
    mediaStore.enqueueRecordingCompression(a.id);

    res.json({ ok: true, score: finalScore, reason });
  } catch (err) {
    console.error('[examController error]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

async function resultExam(req, res) {
  try {
    const e = await examService.getExamById(req.params.id);
    if (e?.course_id) {
      const course = await prisma.course.findUnique({ where: { id: e.course_id }, select: { end_date: true } });
      if (course && Date.now() > new Date(course.end_date).getTime()) {
        return res.status(403).json({ error: 'This course has ended. Marks and finished tests are archived for faculty.' });
      }
    }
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
      score: effectiveScore(a),
      max_score: a.max_score,
      answered: a.answered,
      submitted_at: a.submitted_at
    });
  } catch (err) {
    console.error('[examController error]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

module.exports = {
  getStudentExams,
  startExam,
  answerExam,
  codeExam,
  advanceExamPart,
  runExamCode,
  beatExam,
  snapshotExam,
  uploadRecordingChunk,
  submitExam,
  resultExam
};
