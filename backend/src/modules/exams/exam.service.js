'use strict';
const prisma = require('../../db/prisma');
const { cached, bust } = require('../../db/cache');
const studentService = require('../student/student.service');
const compiler = require('../compiler/compiler.service');
const { ipMatches } = require('../../utils/network');
const crypto = require('crypto');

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

async function buildQuestionPool(cls, cfg) {
  const all = await studentService.itemsForClass(cls);
  const topics = new Set(cfg.topics || []);
  const pool = all.filter((it) => {
    if (topics.size && !topics.has(it.topic)) return false;
    if (cfg.interviewOnly && !it.interview) return false;
    if (cfg.levels && !cfg.levels.includes(it.level)) return false;
    return true;
  });

  const mcqs = shuffle(pool.filter((i) => i.type === 'mcq')).slice(0, Number(cfg.mcqCount || 0));
  const codes = shuffle(pool.filter((i) => i.type === 'code')).slice(0, Number(cfg.codeCount || 0));
  return [...mcqs, ...codes];
}

async function gradeAttempt(a, e) {
  const cfg = e.config || {};
  const mcqMark = Number(cfg.mcqMark ?? 1);
  const codeMark = Number(cfg.codeMark ?? 5);
  let total = 0;

  const questions = Array.isArray(a.questions) ? a.questions : [];
  for (const qid of questions) {
    const it = await studentService.findItem(qid);
    if (!it) continue;

    if (it.type === 'mcq') {
      const ans = (a.answers || {})[qid];
      if (ans !== undefined && Number(ans) === it.answer) {
        total += mcqMark;
      }
    } else if (it.type === 'code') {
      const src = (a.code || {})[qid];
      if (src && src.trim()) {
        const tests = [...(it.samples || []), ...(it.tests || [])];
        if (tests.length) {
          try {
            const run = await compiler.runTests(src, tests, 'c');
            const passCount = run.results.filter((r) => r.pass).length;
            if (passCount === tests.length && !run.compile_output) {
              total += codeMark;
            } else if (passCount > 0 && !run.compile_output) {
              total += Math.round((passCount / tests.length) * codeMark);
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
  gradeAttempt
};
