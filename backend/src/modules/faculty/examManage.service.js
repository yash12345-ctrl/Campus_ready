'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const prisma = require('../../db/prisma');
const { bust } = require('../../db/cache');
const { decryptField } = require('../../utils/crypto');
const { ipMatches } = require('../../utils/network');
const { revokeSession, revokeUserTokens } = require('../../middlewares/auth.middleware');
const { buildSimplePdf, buildExcelXml, buildZipBuffer } = require('../../utils/pdfExport');
const examService = require('../exams/exam.service');
const mediaStore = require('../exams/mediaStore.service');
const studentService = require('../student/student.service');

const RECORDINGS_DIR = mediaStore.RECORDINGS_DIR;

const httpErr = (status, msg) => Object.assign(new Error(msg), { status });

const VALID_LANGUAGES = ['c', 'cpp', 'java', 'python'];
const VALID_MODES = ['standard', 'company_pattern', 'debug_viva'];
const VALID_PAPER_TYPES = ['mcq', 'true_false', 'code', 'short_answer', 'descriptive'];

function normalizeCustomQuestions(rawList = []) {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .map((item, idx) => {
      const rawType = String(item?.type || 'mcq').trim().toLowerCase();
      const type = VALID_PAPER_TYPES.includes(rawType) ? rawType : 'mcq';
      const title = String(item?.title || item?.question || `Question ${idx + 1}`).trim().slice(0, 180);
      const statement = String(item?.statement ?? item?.q ?? item?.question ?? title).trim().slice(0, 4000);
      if (!title && !statement) return null;

      const marks = Math.max(1, Math.min(100, Math.round(Number(item?.marks) || (type === 'code' || type === 'descriptive' ? 5 : 1))));
      const base = {
        id: String(item?.id || `pq-${idx + 1}-${crypto.randomBytes(3).toString('hex')}`),
        type,
        title: title || statement.slice(0, 80),
        statement: statement || title,
        code: item?.code ? String(item.code) : '',
        marks
      };

      if (type === 'mcq') {
        const opts = Array.isArray(item?.options)
          ? item.options.map((o) => String(o ?? '').trim()).filter(Boolean)
          : ['Option A', 'Option B', 'Option C', 'Option D'];
        const ans = Math.max(0, Math.min(Math.max(0, opts.length - 1), Math.round(Number(item?.answer) || 0)));
        return { ...base, options: opts.length >= 2 ? opts : ['Option A', 'Option B'], answer: ans };
      }

      if (type === 'true_false') {
        const ans = Number(item?.answer) === 1 ? 1 : 0;
        return { ...base, options: ['True', 'False'], answer: ans };
      }

      if (type === 'short_answer') {
        const accepted = Array.isArray(item?.acceptedAnswers)
          ? item.acceptedAnswers.map((s) => String(s || '').trim()).filter(Boolean)
          : String(item?.acceptedAnswers ?? item?.answer ?? '')
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean);
        return { ...base, acceptedAnswers: accepted };
      }

      if (type === 'descriptive') {
        return { ...base, rubric: String(item?.rubric || '').trim().slice(0, 2000) };
      }

      // Coding question
      const langRaw = String(item?.lang || 'c').trim().toLowerCase();
      const lang = VALID_LANGUAGES.includes(langRaw) ? langRaw : 'c';
      const samples = Array.isArray(item?.samples)
        ? item.samples
            .map((t) => ({ in: String(t?.in ?? ''), out: String(t?.out ?? '') }))
            .filter((t) => t.out !== '' || t.in !== '')
        : [];
      const tests = Array.isArray(item?.tests)
        ? item.tests
            .map((t) => ({ in: String(t?.in ?? ''), out: String(t?.out ?? '') }))
            .filter((t) => t.out !== '' || t.in !== '')
        : [];
      return { ...base, lang, samples, tests };
    })
    .filter(Boolean);
}

function hasClassAccess(fac, classId) {
  if (!fac?.ok) return false;
  if (fac.admin) return true;
  if (classId === null || classId === undefined || classId === '') return false;
  return Array.isArray(fac.classes) && fac.classes.includes(Number(classId));
}

function parseIpList(val) {
  if (Array.isArray(val)) return val.map((s) => String(s).trim()).filter(Boolean);
  if (typeof val === 'string') {
    return val
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function normalizeProctoring(raw = {}, legacy = {}) {
  const p = raw && typeof raw === 'object' ? raw : {};
  const camBool =
    p.camera !== undefined
      ? Boolean(p.camera && p.camera !== 'off')
      : legacy.camera !== undefined
        ? Boolean(legacy.camera && legacy.camera !== 'off')
        : true;
  return {
    camera: camBool,
    microphone: Boolean(p.microphone ?? legacy.microphone ?? false),
    requireFullscreen: p.requireFullscreen !== undefined ? Boolean(p.requireFullscreen) : legacy.requireFullscreen !== false,
    blockSecondScreen: p.blockSecondScreen !== undefined ? Boolean(p.blockSecondScreen) : Boolean(legacy.blockSecondScreen ?? true),
    chromeEdgeOnly: Boolean(p.chromeEdgeOnly ?? legacy.chromeEdgeOnly ?? false),
    mouseLeaveLimit: Math.max(0, Math.min(50, Math.round(Number(p.mouseLeaveLimit ?? legacy.mouseLeaveLimit ?? 0) || 0))),
    phoneLimit: Math.max(0, Math.min(20, Math.round(Number(p.phoneLimit ?? legacy.phoneLimit ?? 0) || 0))),
    blockClipboard: p.blockClipboard !== undefined ? Boolean(p.blockClipboard) : legacy.blockClipboard !== false,
    blurProtection: p.blurProtection !== undefined ? Boolean(p.blurProtection) : legacy.blurProtection !== false,
    maxViolations: Math.max(1, Math.min(20, Math.round(Number(p.maxViolations ?? legacy.maxViolations ?? 3) || 3)))
  };
}

function normalizeLanguages(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return ['c', 'cpp', 'java', 'python'];
  const clean = raw
    .map((x) => String(x || '').trim().toLowerCase())
    .filter((x) => VALID_LANGUAGES.includes(x));
  return clean.length ? Array.from(new Set(clean)) : ['c'];
}

function normalizeDebugSet(rawList = []) {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .map((item, idx) => {
      const title = String(item?.title || `Debug Program #${idx + 1}`).trim().slice(0, 140);
      const langRaw = String(item?.lang || item?.language || 'c').trim().toLowerCase();
      const lang = VALID_LANGUAGES.includes(langRaw) ? langRaw : 'c';
      const buggy_code = String(item?.buggy_code ?? item?.code ?? '').trim();
      if (!buggy_code) return null;
      const tests = Array.isArray(item?.tests)
        ? item.tests
            .map((t) => ({ in: String(t?.in ?? ''), out: String(t?.out ?? '') }))
            .filter((t) => t.out !== '' || t.in !== '')
        : [];
      const samples = Array.isArray(item?.samples)
        ? item.samples
            .map((t) => ({ in: String(t?.in ?? ''), out: String(t?.out ?? '') }))
            .filter((t) => t.out !== '' || t.in !== '')
        : tests.slice(0, 1);
      return {
        id: String(item?.id || `dbg-${idx + 1}-${crypto.randomBytes(2).toString('hex')}`),
        title,
        lang,
        statement: String(item?.statement || item?.description || 'Identify and fix the bug(s) in the starter program so all test cases pass.').trim(),
        buggy_code,
        expected_fix_notes: String(item?.expected_fix_notes || item?.bug_hint || '').trim(),
        viva_prompts: Array.isArray(item?.viva_prompts) ? item.viva_prompts.map(String).filter(Boolean) : [],
        samples,
        tests: tests.length ? tests : samples
      };
    })
    .filter(Boolean);
}

/**
 * Parses a private buggy-program set from JSON OR simple delimited text template:
 *   === TITLE: Off-by-one Loop ===
 *   LANG: c
 *   STATEMENT: Fix the loop so it prints 1..N.
 *   BUGGY_CODE:
 *   #include <stdio.h>
 *   ...
 *   TEST_IN: 5
 *   TEST_OUT: 1 2 3 4 5
 *   VIVA: Why did the original loop miss N?
 */
function parseDebugSetPayload(input) {
  if (Array.isArray(input)) return normalizeDebugSet(input);
  if (input && typeof input === 'object' && Array.isArray(input.items)) {
    return normalizeDebugSet(input.items);
  }
  const text = String(input || '').trim();
  if (!text) return [];
  if (text.startsWith('[') || text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text);
      return normalizeDebugSet(Array.isArray(parsed) ? parsed : parsed.items || [parsed]);
    } catch {
      throw httpErr(400, 'Invalid JSON format for buggy-program set.');
    }
  }

  const blocks = text.split(/^===\s*TITLE:\s*/im).filter((b) => b.trim());
  const items = [];
  for (const block of blocks) {
    const lines = block.split(/\r?\n/);
    const title = (lines.shift() || '').replace(/===\s*$/, '').trim() || `Debug Program #${items.length + 1}`;
    let lang = 'c';
    let statement = '';
    let expected_fix_notes = '';
    const viva_prompts = [];
    const tests = [];
    let mode = '';
    let codeLines = [];
    let curIn = null;

    for (const rawLine of lines) {
      const line = rawLine;
      const trimmed = line.trim();
      if (/^LANG:\s*/i.test(trimmed)) {
        lang = trimmed.replace(/^LANG:\s*/i, '').trim().toLowerCase();
        mode = '';
      } else if (/^STATEMENT:\s*/i.test(trimmed)) {
        statement = trimmed.replace(/^STATEMENT:\s*/i, '').trim();
        mode = 'stmt';
      } else if (/^HINT:\s*/i.test(trimmed)) {
        expected_fix_notes = trimmed.replace(/^HINT:\s*/i, '').trim();
        mode = '';
      } else if (/^VIVA:\s*/i.test(trimmed)) {
        viva_prompts.push(trimmed.replace(/^VIVA:\s*/i, '').trim());
        mode = '';
      } else if (/^BUGGY_CODE:\s*$/i.test(trimmed)) {
        mode = 'code';
      } else if (/^TEST_IN:\s*/i.test(trimmed)) {
        curIn = trimmed.replace(/^TEST_IN:\s*/i, '').replace(/\\n/g, '\n');
        mode = '';
      } else if (/^TEST_OUT:\s*/i.test(trimmed)) {
        const out = trimmed.replace(/^TEST_OUT:\s*/i, '').replace(/\\n/g, '\n');
        tests.push({ in: curIn ?? '', out });
        curIn = null;
        mode = '';
      } else if (mode === 'code') {
        codeLines.push(line);
      } else if (mode === 'stmt' && trimmed) {
        statement += ' ' + trimmed;
      }
    }
    items.push({
      title,
      lang,
      statement: statement || 'Find and fix the bugs in the given program.',
      buggy_code: codeLines.join('\n').trim(),
      expected_fix_notes,
      viva_prompts,
      samples: tests.slice(0, 1),
      tests
    });
  }
  return normalizeDebugSet(items);
}

function normalizeExamConfig(raw = {}, prev = {}) {
  const base = prev && typeof prev === 'object' ? { ...prev } : {};
  const src = raw && typeof raw === 'object' ? raw : {};
  const mode = VALID_MODES.includes(src.mode) ? src.mode : VALID_MODES.includes(base.mode) ? base.mode : 'standard';
  const proctoring = normalizeProctoring(src.proctoring || src, base.proctoring || base);
  const languages = src.languages !== undefined ? normalizeLanguages(src.languages) : normalizeLanguages(base.languages);
  const hideTestCounts = src.hideTestCounts !== undefined ? Boolean(src.hideTestCounts) : Boolean(base.hideTestCounts);
  const allowedIpsList =
    src.allowedIps !== undefined
      ? parseIpList(src.allowedIps)
      : parseIpList(base.allowedIps);

  const merged = {
    ...base,
    ...src,
    mode,
    languages,
    hideTestCounts,
    proctoring,
    // Keep top-level mirror keys so legacy code stays 100% compatible
    requireFullscreen: proctoring.requireFullscreen,
    blockClipboard: proctoring.blockClipboard,
    blurProtection: proctoring.blurProtection,
    maxViolations: proctoring.maxViolations,
    camera: proctoring.camera ? 'on' : 'off',
    allowedIps: allowedIpsList.join(', '),
    allowedIpList: allowedIpsList
  };

  if (src.accessCode !== undefined) {
    const clean = String(src.accessCode || '').trim();
    if (clean) merged.accessCode = clean;
    else delete merged.accessCode;
  }

  // Custom prepared Question Paper (MCQ, True/False, Coding, Short Answer, Descriptive + Bank picks)
  if (src.customQuestions !== undefined) {
    merged.customQuestions = normalizeCustomQuestions(src.customQuestions);
  } else if (Array.isArray(base.customQuestions)) {
    merged.customQuestions = normalizeCustomQuestions(base.customQuestions);
  }
  if (src.paperOrder !== undefined) {
    merged.paperOrder = Array.isArray(src.paperOrder) ? src.paperOrder.map(String).filter(Boolean) : [];
  }
  if (src.paperMode !== undefined) {
    merged.paperMode = src.paperMode === 'custom' ? 'custom' : 'random';
  }
  if (src.shuffleQuestions !== undefined) {
    merged.shuffleQuestions = Boolean(src.shuffleQuestions);
  }

  if (mode === 'company_pattern') {
    const cp = src.companyPattern || base.companyPattern || {};
    const bp = Array.isArray(cp.partABlueprint)
      ? cp.partABlueprint
          .map((row) => ({
            topic: String(row?.topic || '').trim(),
            count: Math.max(0, Math.min(50, Math.round(Number(row?.count) || 0))),
            level: row?.level ? Number(row.level) : null
          }))
          .filter((r) => r.count > 0)
      : [];
    merged.companyPattern = {
      partATitle: String(cp.partATitle || 'Part A · MCQ Blueprint').trim(),
      partBTitle: String(cp.partBTitle || 'Part B · Coding Round').trim(),
      partABlueprint: bp,
      partBCount: Math.max(0, Math.min(10, Math.round(Number(cp.partBCount ?? src.codeCount ?? 2) || 0))),
      partBTopics: Array.isArray(cp.partBTopics) ? cp.partBTopics.map(String).filter(Boolean) : [],
      partBQuestionIds: Array.isArray(cp.partBQuestionIds) ? cp.partBQuestionIds.map(String).filter(Boolean) : [],
      strictPartOrder: cp.strictPartOrder !== false
    };
  }

  if (mode === 'debug_viva') {
    const existingSet = Array.isArray(base.debugSet) ? base.debugSet : [];
    const nextSet = src.debugSet !== undefined ? normalizeDebugSet(src.debugSet) : existingSet;
    merged.debugSet = nextSet;
    merged.debugViva = {
      maxVivaMarks: Math.max(0, Math.min(100, Number(src.debugViva?.maxVivaMarks ?? base.debugViva?.maxVivaMarks ?? 10) || 10)),
      questionsPerStudent: Math.max(
        1,
        Math.min(10, Number(src.debugViva?.questionsPerStudent ?? base.debugViva?.questionsPerStudent ?? 2) || 2)
      )
    };
  }

  return merged;
}

async function requireExamForFaculty(examId, fac) {
  const id = Number(examId);
  if (!Number.isInteger(id) || id <= 0) throw httpErr(400, 'Invalid exam id.');
  const exam = await prisma.exam.findUnique({
    where: { id },
    include: {
      class: { select: { id: true, code: true, name: true } },
      course: { select: { id: true, code: true, name: true } }
    }
  });
  if (!exam) throw httpErr(404, 'Exam not found.');
  if (!fac.admin) {
    if (exam.class_id === null || !hasClassAccess(fac, exam.class_id)) {
      throw httpErr(403, 'You do not have access to this exam.');
    }
  }
  return exam;
}

async function getScopedStudents(classId, fac) {
  const where = { role: 'student', active: true };
  if (classId !== null && classId !== undefined) {
    where.class_id = Number(classId);
  } else if (!fac.admin) {
    where.class_id = { in: fac.classes || [] };
  }
  const rows = await prisma.user.findMany({
    where,
    select: { id: true, reg_no: true, display_name: true, class: { select: { code: true } } },
    orderBy: { reg_no: 'asc' }
  });
  return rows.map((u) => ({
    id: u.id,
    reg_no: u.reg_no,
    name: decryptField(u.display_name) || u.reg_no,
    class_code: u.class?.code || ''
  }));
}

function examStatusOf(e) {
  if (!e.published) return 'draft';
  const now = Date.now();
  const opens = new Date(e.opens_at).getTime();
  const closes = new Date(e.closes_at).getTime();
  if (now < opens) return 'scheduled';
  if (now > closes) return 'closed';
  return 'live';
}

function effectiveScore(attempt) {
  if (attempt.override_score !== null && attempt.override_score !== undefined) {
    return Number(attempt.override_score);
  }
  return Number(attempt.score ?? 0);
}

// =========================================================================
// 1. EXAMS CRUD + PUBLISH + CLOSE + RETEST + DELETE
// =========================================================================
async function listFacultyExams(fac, filters = {}) {
  const where = {};
  if (filters.class_id && filters.class_id !== 'all') {
    const cid = Number(filters.class_id);
    if (!Number.isInteger(cid) || cid <= 0) throw httpErr(400, 'Invalid class_id');
    if (!hasClassAccess(fac, cid)) throw httpErr(403, 'You do not have access to this section.');
    where.OR = [{ class_id: cid }, { class_id: null }];
  } else if (!fac.admin) {
    where.class_id = { in: fac.classes || [] };
  }

  const exams = await prisma.exam.findMany({
    where,
    orderBy: [{ opens_at: 'desc' }, { created_at: 'desc' }],
    include: {
      class: { select: { id: true, code: true, name: true } },
      course: { select: { id: true, code: true, name: true } },
      attempts: {
        select: { id: true, status: true, score: true, override_score: true, max_score: true, active_seconds: true }
      }
    }
  });

  const rows = exams
    .map((e) => {
      const cfg = normalizeExamConfig(e.config || {});
      const inProgress = e.attempts.filter((a) => a.status === 'in_progress').length;
      const submitted = e.attempts.filter((a) => a.status === 'submitted').length;
      const avgPct = submitted
        ? Math.round(
            e.attempts
              .filter((a) => a.status === 'submitted' && a.max_score > 0)
              .reduce((acc, a) => acc + (effectiveScore(a) / a.max_score) * 100, 0) /
              Math.max(1, e.attempts.filter((a) => a.status === 'submitted' && a.max_score > 0).length)
          )
        : null;

      return {
        id: e.id,
        title: e.title,
        instructions: e.instructions || '',
        class_id: e.class_id,
        class: e.class,
        course_id: e.course_id,
        course: e.course,
        opens_at: e.opens_at,
        closes_at: e.closes_at,
        duration_min: e.duration_min,
        published: e.published,
        status: examStatusOf(e),
        mode: cfg.mode,
        languages: cfg.languages,
        hideTestCounts: cfg.hideTestCounts,
        hasAccessCode: Boolean(cfg.accessCode),
        accessCode: cfg.accessCode || '',
        proctoring: cfg.proctoring,
        config: cfg,
        counts: {
          total: e.attempts.length,
          in_progress: inProgress,
          submitted
        },
        avg_pct: avgPct,
        created_at: e.created_at
      };
    })
    .filter((row) => (!filters.mode || filters.mode === 'all' ? true : row.mode === filters.mode));

  return {
    exams: rows,
    summary: {
      total: rows.length,
      live: rows.filter((r) => r.status === 'live').length,
      draft: rows.filter((r) => r.status === 'draft').length,
      writing_now: rows.reduce((s, r) => s + r.counts.in_progress, 0)
    }
  };
}

async function createFacultyExam(userId, fac, body = {}) {
  const title = String(body.title || '').trim().slice(0, 160);
  if (title.length < 2) throw httpErr(400, 'Exam title must be at least 2 characters.');

  let classId = body.class_id !== undefined && body.class_id !== null && body.class_id !== '' ? Number(body.class_id) : null;
  let courseId = body.course_id !== undefined && body.course_id !== null && body.course_id !== '' ? Number(body.course_id) : null;

  if (courseId !== null) {
    const course = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true, class_id: true } });
    if (!course) throw httpErr(404, 'Course not found.');
    if (!hasClassAccess(fac, course.class_id)) throw httpErr(403, 'You do not have access to this course.');
    if (classId === null && course.class_id !== null) classId = course.class_id;
  }
  if (classId !== null) {
    if (!Number.isInteger(classId) || classId <= 0) throw httpErr(400, 'Invalid section id.');
    if (!hasClassAccess(fac, classId)) throw httpErr(403, 'You do not have access to this section.');
  } else if (!fac.admin) {
    throw httpErr(403, 'Co-faculty must assign exams to one of their sections.');
  }

  const opensAt = body.opens_at ? new Date(body.opens_at) : new Date();
  const closesAt = body.closes_at ? new Date(body.closes_at) : new Date(Date.now() + 2 * 3600_000);
  if (Number.isNaN(opensAt.getTime()) || Number.isNaN(closesAt.getTime())) {
    throw httpErr(400, 'Invalid exam open/close dates.');
  }
  if (closesAt.getTime() <= opensAt.getTime()) {
    throw httpErr(400, 'Close time must be after open time.');
  }

  const duration_min = Math.max(5, Math.min(360, Math.round(Number(body.duration_min) || 30)));
  const published = body.published !== undefined ? Boolean(body.published) : true;
  const config = normalizeExamConfig(body.config || body);

  const created = await prisma.exam.create({
    data: {
      title,
      instructions: body.instructions ? String(body.instructions).trim().slice(0, 3000) : null,
      class_id: classId,
      course_id: courseId,
      opens_at: opensAt,
      closes_at: closesAt,
      duration_min,
      published,
      config,
      created_by: userId
    }
  });
  bust('exam:' + created.id);
  return getFacultyExamDetail(created.id, fac);
}

async function getFacultyExamDetail(examId, fac) {
  const exam = await requireExamForFaculty(examId, fac);
  const cfg = normalizeExamConfig(exam.config || {});
  const attempts = await prisma.examAttempt.findMany({
    where: { exam_id: exam.id },
    include: {
      user: { select: { id: true, reg_no: true, display_name: true } },
      flags: { orderBy: { created_at: 'desc' } }
    },
    orderBy: { created_at: 'desc' }
  });

  return {
    exam: {
      id: exam.id,
      title: exam.title,
      instructions: exam.instructions || '',
      class_id: exam.class_id,
      class: exam.class,
      course_id: exam.course_id,
      course: exam.course,
      opens_at: exam.opens_at,
      closes_at: exam.closes_at,
      duration_min: exam.duration_min,
      published: exam.published,
      status: examStatusOf(exam),
      mode: cfg.mode,
      languages: cfg.languages,
      hideTestCounts: cfg.hideTestCounts,
      accessCode: cfg.accessCode || '',
      proctoring: cfg.proctoring,
      config: cfg
    },
    attempts_count: attempts.length
  };
}

async function updateFacultyExam(examId, fac, body = {}) {
  const existing = await requireExamForFaculty(examId, fac);
  const patch = {};

  if (body.title !== undefined) {
    const t = String(body.title || '').trim().slice(0, 160);
    if (t.length < 2) throw httpErr(400, 'Exam title must be at least 2 characters.');
    patch.title = t;
  }
  if (body.instructions !== undefined) {
    patch.instructions = body.instructions ? String(body.instructions).trim().slice(0, 3000) : null;
  }
  if (body.duration_min !== undefined) {
    patch.duration_min = Math.max(5, Math.min(360, Math.round(Number(body.duration_min) || 30)));
  }
  if (body.opens_at !== undefined) {
    const d = new Date(body.opens_at);
    if (Number.isNaN(d.getTime())) throw httpErr(400, 'Invalid opens_at date.');
    patch.opens_at = d;
  }
  if (body.closes_at !== undefined) {
    const d = new Date(body.closes_at);
    if (Number.isNaN(d.getTime())) throw httpErr(400, 'Invalid closes_at date.');
    patch.closes_at = d;
  }
  const finalOpens = patch.opens_at || existing.opens_at;
  const finalCloses = patch.closes_at || existing.closes_at;
  if (new Date(finalCloses).getTime() <= new Date(finalOpens).getTime()) {
    throw httpErr(400, 'Close time must be after open time.');
  }

  if (body.published !== undefined) patch.published = Boolean(body.published);
  if (body.class_id !== undefined) {
    const cid = body.class_id === null || body.class_id === '' ? null : Number(body.class_id);
    if (cid !== null && !hasClassAccess(fac, cid)) throw httpErr(403, 'You do not have access to this section.');
    if (cid === null && !fac.admin) throw httpErr(403, 'Co-faculty must keep exam scoped to an assigned section.');
    patch.class_id = cid;
  }

  // Merge config updates (accessCode, languages, hideTestCounts, proctoring, allowedIps, mode, etc.)
  const cfgPatch = {};
  if (body.config && typeof body.config === 'object') Object.assign(cfgPatch, body.config);
  for (const key of ['accessCode', 'languages', 'hideTestCounts', 'proctoring', 'allowedIps', 'mode', 'companyPattern', 'debugSet', 'debugViva', 'mcqCount', 'codeCount', 'questionIds', 'customQuestions', 'paperOrder', 'paperMode', 'shuffleQuestions', 'mcqMark', 'codeMark', 'showScore', 'topics']) {
    if (body[key] !== undefined) cfgPatch[key] = body[key];
  }
  if (Object.keys(cfgPatch).length > 0) {
    patch.config = normalizeExamConfig(cfgPatch, existing.config || {});
  }

  await prisma.exam.update({ where: { id: existing.id }, data: patch });
  bust('exam:' + existing.id);
  return getFacultyExamDetail(existing.id, fac);
}

async function publishFacultyExam(examId, fac, body = {}) {
  const existing = await requireExamForFaculty(examId, fac);
  const now = new Date();
  const patch = { published: true };
  // If exam had already closed, reopen it for a fresh window when publishing
  if (new Date(existing.closes_at).getTime() <= now.getTime()) {
    patch.opens_at = body.opens_at ? new Date(body.opens_at) : now;
    patch.closes_at = body.closes_at
      ? new Date(body.closes_at)
      : new Date(now.getTime() + Math.max(existing.duration_min * 2, 120) * 60000);
  }
  await prisma.exam.update({ where: { id: existing.id }, data: patch });
  bust('exam:' + existing.id);
  return getFacultyExamDetail(existing.id, fac);
}

async function closeFacultyExam(examId, fac) {
  const existing = await requireExamForFaculty(examId, fac);
  const now = new Date();
  await prisma.exam.update({ where: { id: existing.id }, data: { closes_at: now } });

  // Grade & submit any still-open attempts
  const openAttempts = await prisma.examAttempt.findMany({
    where: { exam_id: existing.id, status: 'in_progress' }
  });
  for (const a of openAttempts) {
    const score = await examService.gradeAttempt(a, existing);
    await prisma.examAttempt.update({
      where: { id: a.id },
      data: {
        status: 'submitted',
        submitted_at: now,
        score,
        message: 'This exam has been closed by faculty.'
      }
    });
    mediaStore.clearLiveFrame(a.id);
    mediaStore.enqueueRecordingCompression(a.id);
  }
  bust('exam:' + existing.id);
  return { ok: true, closed_attempts: openAttempts.length };
}

async function retestFacultyExam(examId, userId, fac, body = {}) {
  const orig = await requireExamForFaculty(examId, fac);
  const origCfg = normalizeExamConfig(orig.config || {});
  const now = Date.now();
  const opensAt = body.opens_at ? new Date(body.opens_at) : new Date(now);
  const closesAt = body.closes_at ? new Date(body.closes_at) : new Date(now + Math.max(orig.duration_min * 2, 180) * 60000);
  const duration_min = body.duration_min ? Math.max(5, Math.min(360, Number(body.duration_min))) : orig.duration_min;

  const targetUserIds = Array.isArray(body.allowed_user_ids)
    ? body.allowed_user_ids.map(String).filter(Boolean)
    : [];

  const nextCfg = normalizeExamConfig(
    {
      ...origCfg,
      retestOf: orig.id,
      ...(body.accessCode !== undefined ? { accessCode: body.accessCode } : {}),
      ...(targetUserIds.length ? { allowedUserIds: targetUserIds } : { allowedUserIds: [] })
    },
    origCfg
  );

  const retest = await prisma.exam.create({
    data: {
      title: String(body.title || `${orig.title} (Retest)`).trim().slice(0, 160),
      instructions: orig.instructions,
      class_id: orig.class_id,
      course_id: orig.course_id,
      opens_at: opensAt,
      closes_at: closesAt,
      duration_min,
      published: body.published !== undefined ? Boolean(body.published) : true,
      config: nextCfg,
      created_by: userId
    }
  });
  return getFacultyExamDetail(retest.id, fac);
}

async function deleteFacultyExam(examId, fac) {
  const existing = await requireExamForFaculty(examId, fac);
  await prisma.exam.delete({ where: { id: existing.id } });
  bust('exam:' + existing.id);
  return { ok: true };
}

// =========================================================================
// 2. LIVE MONITOR & INVIGILATOR ACTIONS (end, extend, allow_back, warn, flag_phone)
// =========================================================================
async function getLiveMonitor(examId, fac) {
  const exam = await requireExamForFaculty(examId, fac);
  const cfg = normalizeExamConfig(exam.config || {});
  const [roster, attempts] = await Promise.all([
    getScopedStudents(exam.class_id, fac),
    prisma.examAttempt.findMany({
      where: { exam_id: exam.id },
      include: {
        user: { select: { id: true, reg_no: true, display_name: true, class: { select: { code: true } } } },
        flags: { orderBy: { created_at: 'desc' }, take: 30 }
      }
    })
  ]);

  const attByUser = new Map(attempts.map((a) => [a.user_id, a]));
  const seenIds = new Set();
  const rows = [];

  for (const s of roster) {
    seenIds.add(s.id);
    const a = attByUser.get(s.id);
    const flags = a?.flags || [];
    const risk = flags.reduce((sum, f) => sum + (Number(f.weight) || 0), 0);
    const qList = Array.isArray(a?.questions) ? a.questions : [];
    const liveMem = a ? mediaStore.getLiveFrame(a.id) : null;
    rows.push({
      user_id: s.id,
      reg_no: s.reg_no,
      name: s.name,
      class_code: s.class_code,
      attempt_id: a?.id || null,
      status: a?.status || 'not_started',
      answered: a?.answered || 0,
      total_questions: qList.length,
      current_q: a?.current_q || null,
      deadline: a?.deadline || null,
      last_beat: a?.last_beat || null,
      active_seconds: a?.active_seconds || 0,
      score: a ? effectiveScore(a) : null,
      max_score: a?.max_score ?? null,
      risk,
      flags_count: flags.length,
      phone_flags: flags.filter((f) => f.type === 'phone-detected').length,
      mouse_leave_flags: flags.filter((f) => f.type === 'mouse-leave').length,
      flags: flags.slice(0, 12).map((f) => ({
        id: f.id,
        type: f.type,
        detail: f.detail || '',
        weight: f.weight,
        created_at: f.created_at
      })),
      snapshot: liveMem?.image || a?.last_snapshot || null,
      snapshot_at: liveMem?.at || a?.last_snapshot_at || null,
      has_recording: Boolean(a?.recording_path && (a?.recording_bytes || 0) > 0),
      recording_bytes: a?.recording_bytes || 0,
      recording_chunks: a?.recording_chunks || 0,
      recording_mime: a?.recording_mime || 'video/webm',
      message: a?.message || null
    });
  }

  // Include any student who has an attempt even if moved classes
  for (const a of attempts) {
    if (seenIds.has(a.user_id)) continue;
    const flags = a.flags || [];
    const risk = flags.reduce((sum, f) => sum + (Number(f.weight) || 0), 0);
    rows.push({
      user_id: a.user_id,
      reg_no: a.user?.reg_no || '',
      name: decryptField(a.user?.display_name) || a.user?.reg_no || 'Student',
      class_code: a.user?.class?.code || '',
      attempt_id: a.id,
      status: a.status,
      answered: a.answered || 0,
      total_questions: Array.isArray(a.questions) ? a.questions.length : 0,
      current_q: a.current_q || null,
      deadline: a.deadline,
      last_beat: a.last_beat,
      active_seconds: a.active_seconds || 0,
      score: effectiveScore(a),
      max_score: a.max_score,
      risk,
      flags_count: flags.length,
      phone_flags: flags.filter((f) => f.type === 'phone-detected').length,
      mouse_leave_flags: flags.filter((f) => f.type === 'mouse-leave').length,
      flags: flags.slice(0, 12).map((f) => ({
        id: f.id,
        type: f.type,
        detail: f.detail || '',
        weight: f.weight,
        created_at: f.created_at
      })),
      snapshot: a.last_snapshot || null,
      snapshot_at: a.last_snapshot_at || null,
      has_recording: Boolean(a.recording_path && (a.recording_bytes || 0) > 0),
      recording_bytes: a.recording_bytes || 0,
      recording_chunks: a.recording_chunks || 0,
      recording_mime: a.recording_mime || 'video/webm',
      message: a.message || null
    });
  }

  return {
    exam: {
      id: exam.id,
      title: exam.title,
      status: examStatusOf(exam),
      duration_min: exam.duration_min,
      opens_at: exam.opens_at,
      closes_at: exam.closes_at,
      mode: cfg.mode,
      proctoring: cfg.proctoring
    },
    students: rows
  };
}

async function performAttemptAction(attemptId, fac, body = {}) {
  const id = Number(attemptId);
  if (!Number.isInteger(id) || id <= 0) throw httpErr(400, 'Invalid attempt id.');

  const attempt = await prisma.examAttempt.findUnique({
    where: { id },
    include: { exam: true }
  });
  if (!attempt) throw httpErr(404, 'Exam attempt not found.');
  await requireExamForFaculty(attempt.exam_id, fac);

  const action = String(body.action || '').trim().toLowerCase();
  const cfg = normalizeExamConfig(attempt.exam.config || {});

  if (action === 'warn') {
    const message = String(body.message || 'Please keep your eyes on the exam screen.').trim().slice(0, 300);
    await prisma.examAttempt.update({
      where: { id: attempt.id },
      data: { message, message_at: new Date() }
    });
    return { ok: true, action: 'warn', message };
  }

  if (action === 'extend') {
    const minutes = Math.max(1, Math.min(120, Math.round(Number(body.minutes) || 10)));
    const baseMs = Math.max(Date.now(), new Date(attempt.deadline).getTime());
    const nextDeadline = new Date(baseMs + minutes * 60000);
    const updated = await prisma.examAttempt.update({
      where: { id: attempt.id },
      data: {
        deadline: nextDeadline,
        message: `Faculty granted +${minutes} extra minute(s).`,
        message_at: new Date()
      }
    });
    // Also bump exam closes_at if deadline goes beyond closes_at so heartbeat doesn't block
    if (nextDeadline.getTime() > new Date(attempt.exam.closes_at).getTime()) {
      await prisma.exam.update({ where: { id: attempt.exam_id }, data: { closes_at: nextDeadline } });
      bust('exam:' + attempt.exam_id);
    }
    return { ok: true, action: 'extend', minutes, deadline: updated.deadline };
  }

  if (action === 'allow_back') {
    const minutes = Math.max(5, Math.min(120, Math.round(Number(body.minutes) || 15)));
    const nextDeadline = new Date(Math.max(Date.now() + minutes * 60000, new Date(attempt.deadline).getTime()));
    const updated = await prisma.examAttempt.update({
      where: { id: attempt.id },
      data: {
        status: 'in_progress',
        submitted_at: null,
        deadline: nextDeadline,
        message: String(body.message || `Faculty allowed you back into the exam (+${minutes} min).`).slice(0, 300),
        message_at: new Date()
      }
    });
    // Ensure exam window allows re-entry
    if (nextDeadline.getTime() > new Date(attempt.exam.closes_at).getTime()) {
      await prisma.exam.update({ where: { id: attempt.exam_id }, data: { closes_at: nextDeadline } });
      bust('exam:' + attempt.exam_id);
    }
    // Reset auto-terminated flags weight to 0 so immediate next beat does not re-terminate
    await prisma.examFlag.updateMany({
      where: { attempt_id: attempt.id, type: 'auto-terminated' },
      data: { weight: 0 }
    });
    return { ok: true, action: 'allow_back', status: updated.status, deadline: updated.deadline };
  }

  if (action === 'end') {
    const score = await examService.gradeAttempt(attempt, attempt.exam);
    const updated = await prisma.examAttempt.update({
      where: { id: attempt.id },
      data: {
        status: 'submitted',
        submitted_at: new Date(),
        score,
        message: String(body.message || 'Exam ended and submitted by faculty invigilator.').slice(0, 300),
        message_at: new Date()
      }
    });
    mediaStore.clearLiveFrame(attempt.id);
    mediaStore.enqueueRecordingCompression(attempt.id);
    return { ok: true, action: 'end', status: updated.status, score };
  }

  if (action === 'flag_phone') {
    await prisma.examFlag.create({
      data: {
        attempt_id: attempt.id,
        type: 'phone-detected',
        detail: String(body.detail || 'Phone detected via live camera monitoring').slice(0, 200),
        weight: 3
      }
    });
    const phoneLimit = cfg.proctoring.phoneLimit;
    const phoneCount = await prisma.examFlag.count({
      where: { attempt_id: attempt.id, type: 'phone-detected' }
    });
    let forceEnded = false;
    if (phoneLimit > 0 && phoneCount >= phoneLimit && attempt.status === 'in_progress') {
      const score = await examService.gradeAttempt(attempt, attempt.exam);
      await prisma.examAttempt.update({
        where: { id: attempt.id },
        data: {
          status: 'submitted',
          submitted_at: new Date(),
          score,
          message: `Exam ended: phone limit (${phoneCount}/${phoneLimit}) reached.`,
          message_at: new Date()
        }
      });
      forceEnded = true;
    }
    return { ok: true, action: 'flag_phone', phone_flags: phoneCount, force_ended: forceEnded };
  }

  throw httpErr(400, `Unsupported action "${action}". Use end, extend, allow_back, warn, or flag_phone.`);
}

// =========================================================================
// 3. RESULTS, MARK OVERRIDE & ANSWER SCRIPT PDF / ZIP
// =========================================================================
async function resolveExamQuestionMap(exam, attempts) {
  const cfg = normalizeExamConfig(exam.config || {});
  const qMap = new Map();

  // Include custom prepared question-paper items
  if (Array.isArray(cfg.customQuestions)) {
    for (const q of cfg.customQuestions) {
      qMap.set(String(q.id), { ...q, q: q.statement });
    }
  }

  // Include private debugSet questions if present
  if (Array.isArray(cfg.debugSet)) {
    for (const d of cfg.debugSet) {
      qMap.set(d.id, {
        id: d.id,
        type: 'code',
        title: d.title,
        statement: d.statement,
        code: d.buggy_code,
        lang: d.lang,
        expected_fix_notes: d.expected_fix_notes,
        viva_prompts: d.viva_prompts || []
      });
    }
  }

  const ids = new Set();
  for (const a of attempts) {
    if (Array.isArray(a.questions)) {
      for (const qid of a.questions) ids.add(String(qid));
    }
  }
  for (const qid of ids) {
    if (qMap.has(qid)) continue;
    const item = await studentService.findItem(qid);
    if (item) qMap.set(qid, item);
  }
  return qMap;
}

function buildTailoredDebugViva(attempt, qMap) {
  const prompts = [];
  const qIds = Array.isArray(attempt.questions) ? attempt.questions : [];
  const codes = attempt.code && typeof attempt.code === 'object' ? attempt.code : {};
  for (const qid of qIds) {
    const q = qMap.get(qid);
    if (!q) continue;
    const buggy = String(q.code || '').trim();
    const fixed = String(codes[qid] || '').trim();
    if (Array.isArray(q.viva_prompts) && q.viva_prompts.length) {
      prompts.push(`${q.title}: ${q.viva_prompts[0]}`);
    }
    if (!fixed || fixed === buggy) {
      prompts.push(`${q.title}: You did not modify the buggy starter code. Where do you suspect the bug lies?`);
    } else {
      const buggyLines = buggy.split('\n');
      const fixedLines = fixed.split('\n');
      const changedIdx = fixedLines.findIndex((line, i) => line.trim() !== (buggyLines[i] || '').trim());
      if (changedIdx >= 0) {
        const snippet = fixedLines[changedIdx].trim().slice(0, 80);
        prompts.push(
          `${q.title}: On line ${changedIdx + 1}, you changed the code to "${snippet}". Explain why that bug broke the original program.`
        );
      } else {
        prompts.push(`${q.title}: Walk through the exact change you made and how it handles boundary inputs.`);
      }
    }
  }
  return prompts.slice(0, 6);
}

async function getExamResults(examId, fac) {
  const exam = await requireExamForFaculty(examId, fac);
  const cfg = normalizeExamConfig(exam.config || {});
  const attempts = await prisma.examAttempt.findMany({
    where: { exam_id: exam.id },
    include: {
      user: { select: { id: true, reg_no: true, display_name: true, class: { select: { code: true } } } },
      flags: { select: { id: true, type: true, weight: true } }
    },
    orderBy: [{ submitted_at: 'desc' }, { created_at: 'desc' }]
  });

  const qMap = cfg.mode === 'debug_viva' ? await resolveExamQuestionMap(exam, attempts) : new Map();

  const rows = attempts.map((a) => {
    const eff = effectiveScore(a);
    const pct = a.max_score > 0 ? Math.round((eff / a.max_score) * 100) : 0;
    const risk = a.flags.reduce((s, f) => s + (Number(f.weight) || 0), 0);
    return {
      attempt_id: a.id,
      user_id: a.user_id,
      reg_no: a.user?.reg_no || '',
      name: decryptField(a.user?.display_name) || a.user?.reg_no || 'Student',
      class_code: a.user?.class?.code || '',
      status: a.status,
      auto_score: a.score,
      override_score: a.override_score,
      override_note: a.override_note || '',
      effective_score: eff,
      max_score: a.max_score,
      pct,
      answered: a.answered,
      total_questions: Array.isArray(a.questions) ? a.questions.length : 0,
      flags_count: a.flags.length,
      risk,
      active_seconds: a.active_seconds || 0,
      viva_score: a.viva_score,
      viva_notes: a.viva_notes || '',
      grace_status: a.grace_status || '',
      has_recording: Boolean(a.recording_path && (a.recording_bytes || 0) > 0),
      recording_bytes: a.recording_bytes || 0,
      recording_mime: a.recording_mime || 'video/webm',
      tailored_viva: cfg.mode === 'debug_viva' ? buildTailoredDebugViva(a, qMap) : [],
      submitted_at: a.submitted_at,
      created_at: a.created_at
    };
  });

  const graded = rows.filter((r) => r.status === 'submitted');
  const avgPct = graded.length ? Math.round(graded.reduce((s, r) => s + r.pct, 0) / graded.length) : 0;

  return {
    exam: {
      id: exam.id,
      title: exam.title,
      mode: cfg.mode,
      max_viva: cfg.debugViva?.maxVivaMarks ?? 10,
      duration_min: exam.duration_min
    },
    summary: {
      total_attempts: rows.length,
      submitted: graded.length,
      avg_pct: avgPct,
      overridden: rows.filter((r) => r.override_score !== null).length
    },
    results: rows
  };
}

async function overrideAttemptMark(attemptId, fac, body = {}) {
  const id = Number(attemptId);
  if (!Number.isInteger(id) || id <= 0) throw httpErr(400, 'Invalid attempt id.');
  const attempt = await prisma.examAttempt.findUnique({ where: { id }, include: { exam: true } });
  if (!attempt) throw httpErr(404, 'Attempt not found.');
  await requireExamForFaculty(attempt.exam_id, fac);

  let overrideScore = null;
  if (body.override_score !== null && body.override_score !== undefined && body.override_score !== '') {
    const num = Number(body.override_score);
    if (!Number.isFinite(num) || num < 0 || num > Math.max(attempt.max_score * 2, 500)) {
      throw httpErr(400, 'Override score is out of range.');
    }
    overrideScore = Number(num.toFixed(2));
  }

  const note = body.override_note ? String(body.override_note).trim().slice(0, 300) : null;
  const updated = await prisma.examAttempt.update({
    where: { id: attempt.id },
    data: { override_score: overrideScore, override_note: note }
  });

  return {
    ok: true,
    attempt_id: updated.id,
    auto_score: updated.score,
    override_score: updated.override_score,
    override_note: updated.override_note || '',
    effective_score: effectiveScore(updated)
  };
}

function buildAnswerScriptPdfBuffer(exam, attempt, qMap) {
  const studentName = decryptField(attempt.user?.display_name) || attempt.user?.reg_no || 'Student';
  const regNo = attempt.user?.reg_no || '';
  const eff = effectiveScore(attempt);
  const qIds = Array.isArray(attempt.questions) ? attempt.questions : [];
  const answers = attempt.answers && typeof attempt.answers === 'object' ? attempt.answers : {};
  const codes = attempt.code && typeof attempt.code === 'object' ? attempt.code : {};
  const langs = attempt.code_lang && typeof attempt.code_lang === 'object' ? attempt.code_lang : {};

  const lines = [
    { text: `Student: ${studentName} (${regNo})`, bold: true, size: 11, gap: 3 },
    {
      text: `Status: ${attempt.status.toUpperCase()}  |  Auto Score: ${attempt.score}/${attempt.max_score}  |  Effective Score: ${eff}/${attempt.max_score}`,
      bold: true,
      size: 10,
      gap: 3
    },
    ...(attempt.override_score !== null && attempt.override_score !== undefined
      ? [{ text: `Faculty Override: ${attempt.override_score} (${attempt.override_note || 'Manual adjustment'})`, size: 9.5, gap: 4 }]
      : []),
    ...(attempt.viva_score !== null && attempt.viva_score !== undefined
      ? [{ text: `Viva Score: ${attempt.viva_score}  |  Grace: ${attempt.grace_status || '-'}  |  Notes: ${attempt.viva_notes || '-'}`, size: 9.5, gap: 4 }]
      : []),
    {
      text: `Submitted: ${attempt.submitted_at ? new Date(attempt.submitted_at).toLocaleString() : 'In progress'}  |  Flags: ${(attempt.flags || []).length}  |  Active Time: ${Math.round((attempt.active_seconds || 0) / 60)} min`,
      size: 9,
      gap: 8
    }
  ];

  qIds.forEach((qid, idx) => {
    const q = qMap.get(String(qid));
    const qType = q?.type || 'code';
    const marksTag = q?.marks ? ` (${q.marks}m)` : '';
    lines.push({ text: `Q${idx + 1}. [${qType.replace('_', ' ').toUpperCase()}${marksTag}] ${q?.title || qid}`, bold: true, size: 10.5, gap: 3 });
    if (qType === 'mcq' || qType === 'true_false') {
      const chosen = answers[qid];
      const opts = Array.isArray(q?.options) ? q.options : qType === 'true_false' ? ['True', 'False'] : [];
      const chosenLabel = chosen !== undefined && opts[chosen] !== undefined ? `${String.fromCharCode(65 + Number(chosen))}) ${opts[chosen]}` : 'Not answered';
      const correctLabel = q?.answer !== undefined && opts[q.answer] !== undefined ? `${String.fromCharCode(65 + Number(q.answer))}) ${opts[q.answer]}` : '-';
      const ok = chosen !== undefined && Number(chosen) === Number(q?.answer);
      lines.push({ text: `Student Answer: ${chosenLabel}  [${ok ? 'CORRECT' : 'INCORRECT'}]`, size: 9.5, gap: 2 });
      lines.push({ text: `Correct Answer: ${correctLabel}`, size: 9, gap: 6 });
    } else if (qType === 'short_answer' || qType === 'descriptive') {
      const textAns = String(answers[qid] ?? '').trim();
      lines.push({ text: `Student Answer: ${textAns || '(Not answered)'}`, size: 9.5, gap: 2 });
      if (qType === 'short_answer' && Array.isArray(q?.acceptedAnswers) && q.acceptedAnswers.length) {
        lines.push({ text: `Accepted Answer(s): ${q.acceptedAnswers.join(' | ')}`, size: 9, gap: 6 });
      } else if (q?.rubric) {
        lines.push({ text: `Grading Rubric: ${q.rubric}`, size: 9, gap: 6 });
      } else {
        lines.push({ text: '', size: 8, gap: 4 });
      }
    } else {
      const src = String(codes[qid] || '').trim();
      const lang = langs[qid] || q?.lang || 'c';
      lines.push({ text: `Language: ${String(lang).toUpperCase()}`, size: 9, gap: 2 });
      if (!src) {
        lines.push({ text: '(No code submitted)', size: 9, gap: 6 });
      } else {
        const codeLines = src.split('\n').slice(0, 45);
        for (const cl of codeLines) {
          lines.push({ text: `  ${cl.slice(0, 88)}`, size: 8.5, gap: 1 });
        }
        if (src.split('\n').length > 45) {
          lines.push({ text: '  ... (truncated for PDF view)', size: 8.5, gap: 4 });
        } else {
          lines.push({ text: '', size: 8, gap: 4 });
        }
      }
    }
  });

  if (attempt.flags && attempt.flags.length) {
    lines.push({ text: 'Proctoring Flags Recorded:', bold: true, size: 10, gap: 3 });
    for (const f of attempt.flags.slice(0, 15)) {
      lines.push({
        text: `- ${new Date(f.created_at).toLocaleTimeString()} [${f.type}] (w=${f.weight}) ${f.detail || ''}`,
        size: 8.5,
        gap: 2
      });
    }
  }

  return buildSimplePdf({
    title: `Answer Script · ${exam.title}`,
    subtitle: `Exam #${exam.id} · ${regNo} · Generated ${new Date().toLocaleString()}`,
    lines,
    footerLabel: 'CampusReady Answer Script'
  });
}

async function exportSingleAnswerScriptPdf(examId, attemptId, fac) {
  const exam = await requireExamForFaculty(examId, fac);
  const attempt = await prisma.examAttempt.findFirst({
    where: { id: Number(attemptId), exam_id: exam.id },
    include: {
      user: { select: { id: true, reg_no: true, display_name: true } },
      flags: { orderBy: { created_at: 'asc' } }
    }
  });
  if (!attempt) throw httpErr(404, 'Attempt not found for this exam.');
  const qMap = await resolveExamQuestionMap(exam, [attempt]);
  const pdf = buildAnswerScriptPdfBuffer(exam, attempt, qMap);
  const safeReg = String(attempt.user?.reg_no || attempt.id).replace(/[^\w-]/g, '_');
  return {
    filename: `exam-${exam.id}-${safeReg}-script.pdf`,
    contentType: 'application/pdf',
    body: pdf
  };
}

async function exportAllAnswerScriptsZip(examId, fac) {
  const exam = await requireExamForFaculty(examId, fac);
  const attempts = await prisma.examAttempt.findMany({
    where: { exam_id: exam.id },
    include: {
      user: { select: { id: true, reg_no: true, display_name: true } },
      flags: { orderBy: { created_at: 'asc' } }
    },
    orderBy: { created_at: 'asc' }
  });
  if (!attempts.length) throw httpErr(404, 'No student attempts found to export.');
  const qMap = await resolveExamQuestionMap(exam, attempts);

  const files = attempts.map((a) => {
    const safeReg = String(a.user?.reg_no || a.id).replace(/[^\w-]/g, '_');
    return {
      name: `${safeReg}_attempt_${a.id}.pdf`,
      data: buildAnswerScriptPdfBuffer(exam, a, qMap)
    };
  });
  const zip = buildZipBuffer(files);
  return {
    filename: `exam-${exam.id}-answer-scripts.zip`,
    contentType: 'application/zip',
    body: zip
  };
}

// =========================================================================
// 4. ATTENTION ANALYTICS (FACULTY ONLY)
// =========================================================================
async function getExamAttention(examId, fac) {
  const exam = await requireExamForFaculty(examId, fac);
  const attempts = await prisma.examAttempt.findMany({
    where: { exam_id: exam.id },
    include: {
      user: { select: { id: true, reg_no: true, display_name: true } },
      flags: { orderBy: { created_at: 'asc' } }
    },
    orderBy: { created_at: 'asc' }
  });

  const perStudent = attempts.map((a) => {
    const startMs = new Date(a.created_at).getTime();
    const endMs = a.submitted_at
      ? new Date(a.submitted_at).getTime()
      : a.last_beat
        ? new Date(a.last_beat).getTime()
        : Date.now();
    const elapsedSec = Math.max(10, Math.round((endMs - startMs) / 1000));
    const log = Array.isArray(a.attention_log) ? a.attention_log : [];
    const activeSec = Math.min(elapsedSec, Math.max(0, Number(a.active_seconds || 0)));
    const awaySec = Math.max(0, elapsedSec - activeSec);
    const focusPct = log.length
      ? Math.round((log.filter((p) => p.focused !== false).length / log.length) * 100)
      : Math.min(100, Math.round((activeSec / elapsedSec) * 100));

    return {
      attempt_id: a.id,
      user_id: a.user_id,
      reg_no: a.user?.reg_no || '',
      name: decryptField(a.user?.display_name) || a.user?.reg_no || 'Student',
      status: a.status,
      started_at: a.created_at,
      ended_at: a.submitted_at || a.last_beat,
      elapsed_seconds: elapsedSec,
      active_seconds: activeSec,
      away_seconds: awaySec,
      focus_pct: focusPct,
      flags_count: a.flags.length,
      timeline: log.slice(-120).map((pt) => ({
        at: pt.at,
        focused: pt.focused !== false,
        active_sec: Number(pt.active_sec || 0),
        qid: pt.qid || null,
        flags: Number(pt.flags || 0)
      }))
    };
  });

  const avgFocus = perStudent.length
    ? Math.round(perStudent.reduce((s, r) => s + r.focus_pct, 0) / perStudent.length)
    : 0;
  const avgActiveMin = perStudent.length
    ? Number((perStudent.reduce((s, r) => s + r.active_seconds, 0) / perStudent.length / 60).toFixed(1))
    : 0;

  return {
    exam: { id: exam.id, title: exam.title, duration_min: exam.duration_min },
    summary: {
      tracked_students: perStudent.length,
      avg_focus_pct: avgFocus,
      avg_active_min: avgActiveMin,
      low_focus_count: perStudent.filter((s) => s.focus_pct < 70).length
    },
    students: perStudent
  };
}

// =========================================================================
// 5. DEBUG + VIVA: IMPORT PRIVATE BUGGY SET, GRADE VIVA + GRACE LIST (1/0.5/0), EXCEL
// =========================================================================
async function importDebugSet(examId, fac, body = {}) {
  const exam = await requireExamForFaculty(examId, fac);
  const parsed = parseDebugSetPayload(body.items ?? body.raw ?? body.text ?? body);
  if (!parsed.length) {
    throw httpErr(400, 'No valid buggy programs found. Provide JSON array or === TITLE: ... === template.');
  }
  const existingCfg = normalizeExamConfig(exam.config || {});
  const nextSet = body.replace === false ? [...(existingCfg.debugSet || []), ...parsed] : parsed;
  const nextCfg = normalizeExamConfig({ ...existingCfg, mode: 'debug_viva', debugSet: nextSet }, existingCfg);

  await prisma.exam.update({ where: { id: exam.id }, data: { config: nextCfg } });
  bust('exam:' + exam.id);
  return { ok: true, imported: parsed.length, total: nextSet.length, debugSet: nextSet };
}

async function saveDebugViva(attemptId, fac, body = {}) {
  const id = Number(attemptId);
  if (!Number.isInteger(id) || id <= 0) throw httpErr(400, 'Invalid attempt id.');
  const attempt = await prisma.examAttempt.findUnique({ where: { id }, include: { exam: true } });
  if (!attempt) throw httpErr(404, 'Attempt not found.');
  await requireExamForFaculty(attempt.exam_id, fac);

  const patch = {};
  if (body.viva_score !== undefined) {
    if (body.viva_score === null || body.viva_score === '') patch.viva_score = null;
    else {
      const n = Number(body.viva_score);
      if (!Number.isFinite(n) || n < 0 || n > 200) throw httpErr(400, 'Invalid viva score.');
      patch.viva_score = Number(n.toFixed(2));
    }
  }
  if (body.viva_notes !== undefined) {
    patch.viva_notes = body.viva_notes ? String(body.viva_notes).trim().slice(0, 2000) : null;
  }
  if (body.grace_status !== undefined) {
    const g = body.grace_status === null || body.grace_status === '' ? null : String(body.grace_status).trim();
    if (g !== null && !['1', '0.5', '0'].includes(g)) {
      throw httpErr(400, 'Grace status must be "1", "0.5", or "0".');
    }
    patch.grace_status = g;
  }

  const updated = await prisma.examAttempt.update({ where: { id: attempt.id }, data: patch });
  return {
    ok: true,
    attempt_id: updated.id,
    viva_score: updated.viva_score,
    viva_notes: updated.viva_notes || '',
    grace_status: updated.grace_status || ''
  };
}

async function exportGraceListExcel(examId, fac) {
  const data = await getExamResults(examId, fac);
  const headers = [
    'Reg No',
    'Student Name',
    'Section',
    'Status',
    'Debug Auto Score',
    'Viva Score',
    'Grace (1 / 0.5 / 0)',
    'Effective Total',
    'Max Score',
    'Flags',
    'Viva Notes'
  ];
  const rows = data.results.map((r) => {
    const viva = r.viva_score !== null && r.viva_score !== undefined ? Number(r.viva_score) : 0;
    const graceVal = r.grace_status === '1' ? 1 : r.grace_status === '0.5' ? 0.5 : 0;
    const total = r.override_score !== null && r.override_score !== undefined ? r.override_score : Number((r.auto_score + viva).toFixed(2));
    return [
      r.reg_no,
      r.name,
      r.class_code,
      r.status,
      r.auto_score,
      r.viva_score !== null && r.viva_score !== undefined ? r.viva_score : '',
      r.grace_status || '0',
      Number((total + graceVal).toFixed(2)),
      r.max_score,
      r.flags_count,
      r.viva_notes
    ];
  });
  const xml = buildExcelXml(`GraceList_${data.exam.id}`, headers, rows);
  return {
    filename: `exam-${data.exam.id}-debug-viva-grace.xls`,
    contentType: 'application/vnd.ms-excel; charset=utf-8',
    body: xml
  };
}

// =========================================================================
// 6. LOGIN CONTROL: LOGIN HISTORY, END SESSION, LAB NETWORK POLICY
// =========================================================================
async function listLoginSessions(fac, filters = {}) {
  const userWhere = {};
  if (filters.role && ['student', 'faculty'].includes(filters.role)) {
    userWhere.role = filters.role;
  }
  if (filters.class_id && filters.class_id !== 'all') {
    const cid = Number(filters.class_id);
    if (!Number.isInteger(cid) || cid <= 0) throw httpErr(400, 'Invalid class_id');
    if (!hasClassAccess(fac, cid)) throw httpErr(403, 'No access to this section.');
    userWhere.class_id = cid;
  } else if (!fac.admin) {
    userWhere.class_id = { in: fac.classes || [] };
  }

  const sessions = await prisma.userSession.findMany({
    where: { user: userWhere },
    orderBy: { created_at: 'desc' },
    take: Math.min(200, Math.max(20, Number(filters.limit) || 100)),
    include: {
      user: { select: { id: true, reg_no: true, display_name: true, role: true, class: { select: { code: true } } } }
    }
  });

  const list = sessions.map((s) => ({
    id: s.id,
    user_id: s.user_id,
    reg_no: s.user?.reg_no || '',
    name: decryptField(s.user?.display_name) || s.user?.reg_no || 'User',
    role: s.user?.role || 'student',
    class_code: s.user?.class?.code || '',
    ip: s.ip || '',
    browser: s.browser || 'Unknown',
    user_agent: s.user_agent || '',
    active: !s.revoked_at,
    created_at: s.created_at,
    last_seen_at: s.last_seen_at,
    revoked_at: s.revoked_at
  }));

  return {
    sessions: list,
    summary: {
      total: list.length,
      active: list.filter((s) => s.active).length,
      revoked: list.filter((s) => !s.active).length
    }
  };
}

async function revokeUserSession(sessionId, actorId, fac) {
  const sess = await prisma.userSession.findUnique({
    where: { id: String(sessionId) },
    include: { user: { select: { id: true, class_id: true, role: true } } }
  });
  if (!sess) throw httpErr(404, 'Session not found.');
  if (!fac.admin) {
    if (sess.user?.role !== 'student' || !hasClassAccess(fac, sess.user?.class_id)) {
      throw httpErr(403, 'You do not have permission to end this session.');
    }
  }
  await prisma.userSession.update({
    where: { id: sess.id },
    data: { revoked_at: new Date(), revoked_by: actorId }
  });
  revokeSession(sess.id);
  return { ok: true, session_id: sess.id, revoked: true };
}

async function revokeAllForUser(targetUserId, actorId, fac) {
  const u = await prisma.user.findUnique({ where: { id: String(targetUserId) }, select: { id: true, class_id: true, role: true } });
  if (!u) throw httpErr(404, 'User not found.');
  if (!fac.admin) {
    if (u.role !== 'student' || !hasClassAccess(fac, u.class_id)) {
      throw httpErr(403, 'You do not have permission to sign out this user.');
    }
  }
  const active = await prisma.userSession.findMany({ where: { user_id: u.id, revoked_at: null }, select: { id: true } });
  await prisma.userSession.updateMany({
    where: { user_id: u.id, revoked_at: null },
    data: { revoked_at: new Date(), revoked_by: actorId }
  });
  for (const s of active) revokeSession(s.id);
  revokeUserTokens(u.id, Date.now());
  return { ok: true, revoked_count: active.length };
}

async function getLabNetworkPolicy(fac, classId = null) {
  const scopeKey = classId && classId !== 'all' ? `class:${Number(classId)}` : 'global';
  if (scopeKey !== 'global' && !hasClassAccess(fac, Number(classId))) {
    throw httpErr(403, 'No access to this section.');
  }
  const [scoped, globalPol] = await Promise.all([
    prisma.labNetworkPolicy.findUnique({ where: { scope_key: scopeKey } }),
    scopeKey !== 'global' ? prisma.labNetworkPolicy.findUnique({ where: { scope_key: 'global' } }) : null
  ]);
  const pol = scoped || { scope_key: scopeKey, restrict_to_lab: false, allowed_ips: [], note: '' };
  return {
    scope_key: pol.scope_key,
    restrict_to_lab: Boolean(pol.restrict_to_lab),
    allowed_ips: pol.allowed_ips || [],
    note: pol.note || '',
    global_policy: globalPol
      ? { restrict_to_lab: globalPol.restrict_to_lab, allowed_ips: globalPol.allowed_ips || [] }
      : null
  };
}

async function saveLabNetworkPolicy(actorId, fac, body = {}) {
  const hasClass = body.class_id !== undefined && body.class_id !== null && body.class_id !== '' && body.class_id !== 'all';
  const scopeKey = hasClass ? `class:${Number(body.class_id)}` : 'global';
  if (hasClass) {
    if (!hasClassAccess(fac, Number(body.class_id))) throw httpErr(403, 'No access to this section.');
  } else if (!fac.admin) {
    throw httpErr(403, 'Only primary faculty/admin can update the global lab network policy.');
  }

  const ips = parseIpList(body.allowed_ips);
  const restrict = Boolean(body.restrict_to_lab);
  const note = body.note ? String(body.note).trim().slice(0, 300) : null;

  const saved = await prisma.labNetworkPolicy.upsert({
    where: { scope_key: scopeKey },
    create: { scope_key: scopeKey, restrict_to_lab: restrict, allowed_ips: ips, note, updated_by: actorId },
    update: { restrict_to_lab: restrict, allowed_ips: ips, note, updated_by: actorId }
  });
  return {
    ok: true,
    scope_key: saved.scope_key,
    restrict_to_lab: saved.restrict_to_lab,
    allowed_ips: saved.allowed_ips,
    note: saved.note || ''
  };
}

async function checkLabNetworkAllowed(classId, examAllowedIps, clientIpAddr) {
  const perExam = parseIpList(examAllowedIps);
  if (perExam.length) {
    const ok = perExam.some((pat) => ipMatches(clientIpAddr, pat));
    if (!ok) return { allowed: false, reason: 'This exam is restricted to the designated exam/lab network.' };
  }
  const keys = ['global'];
  if (classId !== null && classId !== undefined) keys.push(`class:${Number(classId)}`);
  const policies = await prisma.labNetworkPolicy.findMany({
    where: { scope_key: { in: keys }, restrict_to_lab: true }
  });
  for (const pol of policies) {
    if (pol.allowed_ips && pol.allowed_ips.length) {
      const ok = pol.allowed_ips.some((pat) => ipMatches(clientIpAddr, pat));
      if (!ok) {
        return {
          allowed: false,
          reason: `Tests are restricted to the campus lab network (${pol.scope_key}). Your IP (${clientIpAddr}) is not permitted.`
        };
      }
    }
  }
  return { allowed: true };
}

async function getAttemptRecordingFile(attemptId, fac) {
  const id = Number(attemptId);
  if (!Number.isInteger(id) || id <= 0) throw httpErr(400, 'Invalid attempt id.');
  const attempt = await prisma.examAttempt.findUnique({
    where: { id },
    include: { user: { select: { reg_no: true } } }
  });
  if (!attempt) throw httpErr(404, 'Exam attempt not found.');
  await requireExamForFaculty(attempt.exam_id, fac);
  if (!attempt.recording_path) throw httpErr(404, 'No recorded video available for this attempt.');

  const safeBase = path.basename(attempt.recording_path);
  const fullPath = path.join(RECORDINGS_DIR, safeBase);
  if (!fs.existsSync(fullPath)) throw httpErr(404, 'Recorded video file not found on server.');
  const stat = fs.statSync(fullPath);
  const safeReg = String(attempt.user?.reg_no || attempt.id).replace(/[^\w-]/g, '_');
  const ext = path.extname(safeBase) || '.webm';
  return {
    filePath: fullPath,
    mime: attempt.recording_mime || 'video/webm',
    size: stat.size,
    filename: `exam-${attempt.exam_id}-${safeReg}-recording${ext}`
  };
}

module.exports = {
  normalizeExamConfig,
  normalizeProctoring,
  parseDebugSetPayload,
  listFacultyExams,
  createFacultyExam,
  getFacultyExamDetail,
  updateFacultyExam,
  publishFacultyExam,
  closeFacultyExam,
  retestFacultyExam,
  deleteFacultyExam,
  getLiveMonitor,
  performAttemptAction,
  getAttemptRecordingFile,
  getExamResults,
  overrideAttemptMark,
  exportSingleAnswerScriptPdf,
  exportAllAnswerScriptsZip,
  getExamAttention,
  importDebugSet,
  saveDebugViva,
  exportGraceListExcel,
  listLoginSessions,
  revokeUserSession,
  revokeAllForUser,
  getLabNetworkPolicy,
  saveLabNetworkPolicy,
  checkLabNetworkAllowed
};
