'use strict';
const prisma = require('../../db/prisma');
const { cached } = require('../../db/cache');
const studentService = require('../student/student.service');
const compiler = require('../compiler/compiler.service');
const fnQuestion = require('../faculty/functionQuestion.service');

async function getExamById(id) {
  return cached('exam:' + id, 10000, async () => {
    return prisma.exam.findUnique({ where: { id: Number(id) } });
  });
}

function expired(a) {
  return a.deadline && Date.now() > new Date(a.deadline).getTime() + 15000;
}

async function findActiveAttempt(examId, userId) {
  const a = await prisma.examAttempt.findFirst({
    where: { exam_id: Number(examId), user_id: userId }
  });
  if (!a) return null;

  if (a.status === 'in_progress' && expired(a)) {
    const updated = await prisma.examAttempt.update({
      where: { id: a.id },
      data: { status: 'submitted', submitted_at: a.deadline }
    });
    return updated;
  }
  return a;
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function formatDebugItem(d) {
  return {
    id: String(d.id),
    type: 'code',
    title: d.title || 'Debug Program',
    q: d.statement || 'Find and fix the bugs in this program.',
    statement: d.statement || 'Find and fix the bugs in this program.',
    code: d.buggy_code || '',
    solutionLang: d.lang || 'c',
    lang: d.lang || 'c',
    samples: Array.isArray(d.samples) ? d.samples : [],
    tests: Array.isArray(d.tests) ? d.tests : [],
    compare_mode: 'exact',
    part: 'debug'
  };
}

async function resolveExamItem(qid, cfg = {}) {
  if (Array.isArray(cfg.customQuestions)) {
    const cq = cfg.customQuestions.find((q) => String(q.id) === String(qid));
    if (cq) return { ...cq, q: cq.statement || cq.title };
  }
  if (Array.isArray(cfg.debugSet)) {
    const dbg = cfg.debugSet.find((d) => String(d.id) === String(qid));
    if (dbg) return formatDebugItem(dbg);
  }
  return studentService.findItem(qid);
}

async function buildQuestionPool(cls, cfg = {}) {
  // Mode 1: Debug + Viva test (private buggy-program set, never in public bank)
  if (cfg.mode === 'debug_viva' && Array.isArray(cfg.debugSet) && cfg.debugSet.length > 0) {
    const count = Math.max(1, Math.min(cfg.debugSet.length, Number(cfg.debugViva?.questionsPerStudent) || cfg.debugSet.length));
    const chosen = cfg.debugSet.length > count ? shuffle(cfg.debugSet).slice(0, count) : cfg.debugSet;
    return chosen.map(formatDebugItem);
  }

  // Mode 2: Company Pattern Test — Part A MCQs by blueprint, then Part B coding
  if (cfg.mode === 'company_pattern' && cfg.companyPattern) {
    const cp = cfg.companyPattern;
    const all = await studentService.itemsForClass(cls);
    const allMcqs = all.filter((i) => i.type === 'mcq');
    const allCodes = all.filter((i) => i.type === 'code');

    const pickedA = [];
    const usedIds = new Set();
    const blueprint = Array.isArray(cp.partABlueprint) ? cp.partABlueprint : [];

    for (const row of blueprint) {
      const need = Math.max(0, Number(row.count) || 0);
      if (!need) continue;
      const matching = shuffle(
        allMcqs.filter((q) => {
          if (usedIds.has(q.id)) return false;
          if (row.topic && row.topic !== 'any' && q.topic !== row.topic) return false;
          if (row.level && Number(q.level) !== Number(row.level)) return false;
          return true;
        })
      ).slice(0, need);
      for (const m of matching) {
        usedIds.add(m.id);
        pickedA.push({ ...m, part: 'A' });
      }
    }

    // Fallback if blueprint had empty rows
    if (!pickedA.length && Number(cfg.mcqCount || 0) > 0) {
      for (const m of shuffle(allMcqs).slice(0, Number(cfg.mcqCount))) {
        usedIds.add(m.id);
        pickedA.push({ ...m, part: 'A' });
      }
    }

    let pickedB = [];
    if (Array.isArray(cp.partBQuestionIds) && cp.partBQuestionIds.length) {
      const resolved = (await Promise.all(cp.partBQuestionIds.map((id) => studentService.findItem(id)))).filter(Boolean);
      pickedB = resolved.map((q) => ({ ...q, part: 'B' }));
    } else {
      const bTopics = new Set(cp.partBTopics || []);
      const bPool = allCodes.filter((q) => !usedIds.has(q.id) && (!bTopics.size || bTopics.has(q.topic)));
      const bCount = Math.max(0, Number(cp.partBCount ?? cfg.codeCount ?? 2));
      pickedB = shuffle(bPool)
        .slice(0, bCount)
        .map((q) => ({ ...q, part: 'B' }));
    }

    return [...pickedA, ...pickedB];
  }

  // Custom Prepared Question Paper (mix of custom MCQ, True/False, Coding, Short Answer, Descriptive + Bank picks)
  const hasCustomPaper =
    cfg.paperMode === 'custom' ||
    (Array.isArray(cfg.paperOrder) && cfg.paperOrder.length > 0) ||
    (Array.isArray(cfg.customQuestions) && cfg.customQuestions.length > 0);
  if (hasCustomPaper) {
    const order = Array.isArray(cfg.paperOrder) && cfg.paperOrder.length > 0
      ? cfg.paperOrder.map(String)
      : [
          ...(Array.isArray(cfg.questionIds) ? cfg.questionIds.map(String) : []),
          ...(Array.isArray(cfg.customQuestions) ? cfg.customQuestions.map((q) => String(q.id)) : [])
        ];
    const resolved = (await Promise.all(order.map((id) => resolveExamItem(id, cfg)))).filter(Boolean);
    if (resolved.length > 0) {
      return cfg.shuffleQuestions ? shuffle(resolved) : resolved;
    }
  }

  // Standard Mode: Exact faculty-prepared question list takes precedence over random auto-pick
  if (Array.isArray(cfg.questionIds) && cfg.questionIds.length > 0) {
    const resolved = (await Promise.all(cfg.questionIds.map((id) => studentService.findItem(id)))).filter(Boolean);
    return cfg.shuffleQuestions ? shuffle(resolved) : resolved;
  }

  const all = await studentService.itemsForClass(cls);
  const topics = new Set(cfg.topics || []);
  const pool = all.filter((it) => {
    if (topics.size && !topics.has(it.topic)) return false;
    if (cfg.interviewOnly && !it.interview) return false;
    if (cfg.levels && cfg.levels.length && !cfg.levels.includes(it.level)) return false;
    return true;
  });

  const mcqs = shuffle(pool.filter((i) => i.type === 'mcq')).slice(0, Number(cfg.mcqCount || 0));
  const codes = shuffle(pool.filter((i) => i.type === 'code')).slice(0, Number(cfg.codeCount || 0));
  return [...mcqs, ...codes];
}

async function gradeAttempt(a, e) {
  const cfg = e?.config || {};
  const mcqMark = Number(cfg.mcqMark ?? 1);
  const codeMark = Number(cfg.codeMark ?? 5);
  let total = 0;

  const questions = Array.isArray(a.questions) ? a.questions : [];
  const langs = a.code_lang && typeof a.code_lang === 'object' ? a.code_lang : {};

  for (const qid of questions) {
    const it = await resolveExamItem(qid, cfg);
    if (!it) continue;

    const itemMark = Number(it.marks) > 0 ? Number(it.marks) : it.type === 'code' ? codeMark : mcqMark;

    if (it.type === 'mcq' || it.type === 'true_false') {
      const ans = (a.answers || {})[qid];
      if (ans !== undefined && ans !== '' && Number(ans) === Number(it.answer)) {
        total += itemMark;
      }
    } else if (it.type === 'short_answer') {
      const rawAns = String((a.answers || {})[qid] ?? '').trim().toLowerCase();
      const accepted = Array.isArray(it.acceptedAnswers)
        ? it.acceptedAnswers.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean)
        : [];
      if (rawAns && accepted.includes(rawAns)) {
        total += itemMark;
      }
    } else if (it.type === 'descriptive') {
      // Descriptive answers are stored for faculty review (graded via Override Mark)
    } else if (it.type === 'code') {
      const src = (a.code || {})[qid];
      if (src && src.trim()) {
        const tests = [...(it.samples || []), ...(it.tests || [])];
        if (tests.length) {
          try {
            const lang = langs[qid] || it.lang || it.solutionLang || 'c';
            const execSrc = it.fn_spec ? fnQuestion.wrapFunctionSource(src, it.fn_spec, lang) : src;
            const run = await compiler.runTests(execSrc, tests, lang, {
              compareMode: it.compare_mode || 'exact',
              files: it.files || null
            });
            const passCount = run.results.filter((r) => r.pass).length;
            if (passCount === tests.length && !run.compile_output) {
              total += itemMark;
            } else if (passCount > 0 && !run.compile_output) {
              total += Math.round((passCount / tests.length) * itemMark);
            }
          } catch (err) {
            console.warn('Exam code grading warning for question', qid, err.message);
          }
        }
      }
    }
  }
  return total;
}

module.exports = {
  getExamById,
  expired,
  findActiveAttempt,
  buildQuestionPool,
  resolveExamItem,
  gradeAttempt
};
