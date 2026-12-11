'use strict';
const prisma = require('../../db/prisma');
const examService = require('../exams/exam.service');

async function getLiveMonitorData(examId, since) {
  const e = await examService.getExamById(examId);
  if (!e) return null;

  const [students, attempts, flags] = await Promise.all([
    prisma.user.findMany({
      where: {
        role: 'student',
        active: true,
        ...(e.class_id ? { class_id: e.class_id } : {})
      },
      select: { id: true, reg_no: true, display_name: true },
      orderBy: { reg_no: 'asc' }
    }),
    prisma.examAttempt.findMany({
      where: { exam_id: Number(examId) },
      select: {
        id: true,
        user_id: true,
        status: true,
        deadline: true,
        score: true,
        answered: true,
        current_q: true,
        last_beat: true,
        last_snapshot: true,
        last_snapshot_at: true,
        submitted_at: true
      }
    }),
    prisma.examFlag.findMany({
      where: {
        attempt: { exam_id: Number(examId) },
        weight: { gt: 0 }
      },
      select: { id: true, attempt_id: true, type: true, detail: true, weight: true, created_at: true },
      orderBy: { created_at: 'desc' },
      take: 60
    })
  ]);

  const now = Date.now();
  const attMap = new Map(attempts.map((a) => [a.user_id, a]));
  const flagMap = new Map();
  for (const f of flags) {
    const arr = flagMap.get(f.attempt_id) || [];
    arr.push(f);
    flagMap.set(f.attempt_id, arr);
  }

  const rows = students.map((u) => {
    const a = attMap.get(u.id);
    const userFlags = a ? flagMap.get(a.id) || [] : [];
    const risk = userFlags.reduce((acc, f) => acc + (f.weight || 1), 0);
    const isOnline = a?.last_beat && now - new Date(a.last_beat).getTime() < 90000;

    return {
      attempt_id: a?.id,
      user_id: u.id,
      reg_no: u.reg_no,
      name: u.display_name,
      status: a?.status || 'not_started',
      score: a?.score ?? 0,
      answered: a?.answered ?? 0,
      current_q: a?.current_q || '-',
      last_beat: a?.last_beat,
      online: isOnline,
      risk,
      flags_count: userFlags.length,
      snapshot: a?.last_snapshot,
      snapshot_at: a?.last_snapshot_at
    };
  });

  return {
    exam: {
      id: e.id,
      title: e.title,
      opens_at: e.opens_at,
      closes_at: e.closes_at
    },
    students: rows,
    flags
  };
}

async function getAttemptDetails(attemptId) {
  const a = await prisma.examAttempt.findUnique({
    where: { id: Number(attemptId) },
    include: {
      user: { select: { reg_no: true, display_name: true } },
      flags: { orderBy: { created_at: 'asc' }, take: 400 }
    }
  });
  return a;
}

async function takeAction(attemptId, action, params = {}) {
  const a = await prisma.examAttempt.findUnique({ where: { id: Number(attemptId) } });
  if (!a) return null;

  if (action === 'warn') {
    return prisma.examAttempt.update({
      where: { id: a.id },
      data: { message: params.message || 'Warning from your invigilator', message_at: new Date() }
    });
  } else if (action === 'extend') {
    const mins = Number(params.minutes || 10);
    const newDeadline = new Date(new Date(a.deadline).getTime() + mins * 60000);
    return prisma.examAttempt.update({
      where: { id: a.id },
      data: { deadline: newDeadline }
    });
  } else if (action === 'end') {
    return prisma.examAttempt.update({
      where: { id: a.id },
      data: { status: 'submitted', submitted_at: new Date() }
    });
  } else if (action === 'reopen') {
    const mins = Number(params.minutes || 15);
    const newDeadline = new Date(Date.now() + mins * 60000);
    return prisma.examAttempt.update({
      where: { id: a.id },
      data: { status: 'in_progress', deadline: newDeadline }
    });
  }
}

module.exports = {
  getLiveMonitorData,
  getAttemptDetails,
  takeAction
};
