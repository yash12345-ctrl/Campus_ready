'use strict';
const prisma = require('../../db/prisma');
const { cached } = require('../../db/cache');
const { xpFor } = require('../../config/constants');
const { today } = require('../../utils/validators');
const crypto = require('crypto');
const compiler = require('../compiler/compiler.service');

function formatQuestion(q) {
  const isMcq = q.type === 'mcq';
  const base = {
    id: q.slug || String(q.id),
    db_id: Number(q.id),
    slug: q.slug,
    custom: q.class_id !== null,
    class_id: q.class_id ?? null,
    type: q.type,
    topic: q.topic || 'custom',
    level: Math.min(3, Math.max(1, q.level || 1)),
    title: q.title,
    interview: Boolean(q.interview),
    hint: q.hint || '',
    explain: q.explain || ''
  };

  if (isMcq) {
    return {
      ...base,
      code: q.code || '',
      q: q.question,
      options: q.options || [],
      answer: q.answer !== null && q.answer !== undefined ? Number(q.answer) : null
    };
  }

  return {
    ...base,
    statement: q.question,
    input: '',
    output: '',
    starter: q.code || '#include <stdio.h>\n\nint main(void) {\n    \n    return 0;\n}\n',
    samples: q.samples || [],
    tests: q.tests || [],
    solution: q.solution || '',
    solutionLang: q.lang || 'c',
    langs: Object.keys(compiler.LANGS)
  };
}

async function getAllTracks() {
  return cached('tracks', 60000, async () => {
    return prisma.track.findMany({ orderBy: { id: 'asc' } });
  });
}

async function getAllTopics() {
  return cached('topics', 60000, async () => {
    const topics = await prisma.topic.findMany({ orderBy: { id: 'asc' } });
    return topics.map((t) => ({
      id: t.id,
      track: t.track_id,
      name: t.name,
      icon: t.icon,
      notes: t.notes || []
    }));
  });
}

async function findItem(slugOrId) {
  if (!slugOrId) return null;
  const isNum = /^\d+$/.test(String(slugOrId));
  const where = isNum
    ? { OR: [{ id: BigInt(slugOrId) }, { slug: String(slugOrId) }] }
    : { slug: String(slugOrId) };

  const q = await prisma.question.findFirst({ where: { ...where, active: true } });
  return q ? formatQuestion(q) : null;
}

const visibleTo = (it, cls) => true;

async function itemsForClass(cls) {
  const where = cls === null || cls === undefined || cls === ''
    ? { active: true }
    : { active: true, OR: [{ class_id: null }, { class_id: Number(cls) }] };

  const questions = await prisma.question.findMany({
    where,
    orderBy: { id: 'asc' }
  });
  return questions.map(formatQuestion);
}

async function findItemFor(user, id) {
  const it = await findItem(id);
  return it && (user.role === 'faculty' || visibleTo(it, user.cls)) ? it : null;
}

async function dailyId() {
  const items = await prisma.question.findMany({
    where: { active: true, class_id: null, OR: [{ type: 'code' }, { interview: true }] },
    select: { slug: true },
    orderBy: { slug: 'asc' }
  });
  if (!items.length) return '';
  const pool = items.map((i) => i.slug);
  const h = crypto.createHash('sha256').update('cquest:' + today()).digest().readUInt32BE(0);
  return pool[h % pool.length];
}

function publicItem(it) {
  const { answer, explain, tests, solution, ...rest } = it;
  return { ...rest, xp: xpFor(it), hidden: tests ? tests.length : 0 };
}

async function touch(userId, activity, points, success) {
  const todayDate = new Date();
  todayDate.setHours(0, 0, 0, 0);

  let p = await prisma.progress.findUnique({ where: { user_id: userId } });
  if (!p) {
    p = await prisma.progress.create({
      data: { user_id: userId, xp: 0, completed: [], attempts: 0, streak: 0, best_streak: 0 }
    });
  }

  let awarded = 0;
  let streak = p.streak;
  let bestStreak = p.best_streak;
  const completed = new Set(p.completed);

  if (success && !completed.has(activity)) {
    completed.add(activity);
    awarded += points;
  }

  // Streak logic
  const lastActive = p.last_active_date ? new Date(p.last_active_date) : null;
  if (lastActive) lastActive.setHours(0, 0, 0, 0);

  const diffDays = lastActive ? Math.round((todayDate.getTime() - lastActive.getTime()) / (1000 * 60 * 60 * 24)) : null;
  if (diffDays === null || diffDays > 1) {
    streak = 1;
  } else if (diffDays === 1) {
    streak += 1;
  }
  if (streak > bestStreak) bestStreak = streak;

  const updated = await prisma.progress.update({
    where: { user_id: userId },
    data: {
      xp: { increment: awarded },
      completed: Array.from(completed),
      attempts: { increment: 1 },
      streak,
      best_streak: bestStreak,
      last_active_date: todayDate,
      last_seen: new Date()
    }
  });

  let dailyBonus = 0;
  const currentDaily = await dailyId();
  if (success && activity === currentDaily) {
    const dailyTag = 'daily-' + today();
    if (!completed.has(dailyTag)) {
      completed.add(dailyTag);
      dailyBonus = 10;
      await prisma.progress.update({
        where: { user_id: userId },
        data: {
          xp: { increment: 10 },
          completed: Array.from(completed)
        }
      });
      awarded += 10;
    }
  }

  return { awarded, dailyBonus, progress: updated };
}

async function record(userId, activityId, kind, result, score, extras = {}) {
  return prisma.attempt.create({
    data: {
      user_id: userId,
      activity_id: String(activityId),
      kind,
      result,
      score,
      answer: extras.answer || null,
      source_code: extras.source_code || null,
      stdin: extras.stdin || null,
      stdout: extras.stdout || null,
      stderr: extras.stderr || null,
      paste_count: extras.paste_count || 0,
      lang: extras.lang || null
    }
  });
}

module.exports = {
  getAllTracks,
  getAllTopics,
  findItem,
  itemsForClass,
  findItemFor,
  dailyId,
  publicItem,
  touch,
  record,
  visibleTo
};
