'use strict';
const prisma = require('../../db/prisma');
const { cached, bustPrefix } = require('../../db/cache');
const { xpFor } = require('../../config/constants');
const { APP_TIMEZONE } = require('../../config/env');
const { today } = require('../../utils/validators');
const crypto = require('crypto');
const { facultyInfo } = require('../../middlewares/role.middleware');
const compiler = require('../compiler/compiler.service');

const DAILY_BONUS_XP = 15;
const TRACK_TOPIC_TTL_MS = 15 * 60 * 1000; // 15 min (busted on writes)
const ITEMS_TTL_MS = 10 * 60 * 1000;       // 10 min (busted on writes)
const DAILY_ASSIGN_TTL_MS = 10 * 60 * 1000; // 10 min per user/day

function makePreview(text, maxLen = 180) {
  if (!text) return '';
  const compact = String(text).replace(/\s+/g, ' ').trim();
  if (compact.length <= maxLen) return compact;
  return compact.slice(0, maxLen - 1).trimEnd() + '…';
}

function dateInTz(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return d.toLocaleDateString('en-CA', { timeZone: APP_TIMEZONE });
}

function shortWeekday(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
}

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
    test_only: Boolean(q.test_only),
    compare_mode: q.compare_mode === 'lenient' ? 'lenient' : 'exact',
    files: q.files || null,
    fn_spec: q.fn_spec || null,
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
  return cached('tracks', TRACK_TOPIC_TTL_MS, async () => {
    return prisma.track.findMany({ orderBy: { id: 'asc' } });
  });
}

async function getAllTopics() {
  return cached('topics', TRACK_TOPIC_TTL_MS, async () => {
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
  const key = String(slugOrId);
  const index = await cached('items:index', ITEMS_TTL_MS, async () => {
    const all = await itemsForClass('all');
    const byKey = new Map();
    for (const it of all) {
      if (it.slug) byKey.set(String(it.slug), it);
      byKey.set(String(it.id), it);
      byKey.set(String(it.db_id), it);
    }
    return byKey;
  });

  const cachedHit = index.get(key);
  if (cachedHit) return cachedHit;

  const isNum = /^\d+$/.test(key);
  const where = isNum
    ? { OR: [{ id: BigInt(key) }, { slug: key }] }
    : { slug: key };

  const q = await prisma.question.findFirst({ where: { ...where, active: true } });
  return q ? formatQuestion(q) : null;
}

const visibleTo = (it, cls) =>
  it.class_id === null ||
  (cls !== null && cls !== undefined && cls !== '' && Number(it.class_id) === Number(cls));

async function itemsForClass(cls) {
  if (cls === 'all') {
    return cached('items:all', ITEMS_TTL_MS, async () => {
      const questions = await prisma.question.findMany({
        where: { active: true },
        orderBy: { id: 'asc' }
      });
      return questions.map(formatQuestion);
    });
  }

  if (Array.isArray(cls)) {
    const ids = Array.from(new Set(cls.map(Number).filter((n) => Number.isInteger(n) && n > 0))).sort((a, b) => a - b);
    const cacheKey = `items:set:${ids.join(',')}`;
    return cached(cacheKey, ITEMS_TTL_MS, async () => {
      const where = ids.length
        ? { active: true, OR: [{ class_id: null }, { class_id: { in: ids } }] }
        : { active: true, class_id: null };
      const questions = await prisma.question.findMany({
        where,
        orderBy: { id: 'asc' }
      });
      return questions.map(formatQuestion);
    });
  }

  const isGlobalOnly = cls === null || cls === undefined || cls === '';
  const cacheKey = isGlobalOnly ? 'items:global' : `items:cls:${Number(cls)}`;

  return cached(cacheKey, ITEMS_TTL_MS, async () => {
    const where = isGlobalOnly
      ? { active: true, class_id: null }
      : { active: true, OR: [{ class_id: null }, { class_id: Number(cls) }] };

    const questions = await prisma.question.findMany({
      where,
      orderBy: { id: 'asc' }
    });
    return questions.map(formatQuestion);
  });
}

async function publicItemsForClass(cls, { includeTestOnly = false } = {}) {
  const suffix = includeTestOnly ? ':withTest' : '';
  const cacheKey =
    (cls === 'all'
      ? 'publicItems:all'
      : cls === null || cls === undefined || cls === ''
        ? 'publicItems:global'
        : `publicItems:cls:${Number(cls)}`) + suffix;

  return cached(cacheKey, ITEMS_TTL_MS, async () => {
    const items = await itemsForClass(cls);
    return (includeTestOnly ? items : items.filter((i) => !i.test_only)).map(publicItem);
  });
}

function summaryItem(it) {
  return {
    id: it.id,
    db_id: it.db_id,
    slug: it.slug,
    custom: it.custom,
    class_id: it.class_id,
    type: it.type,
    topic: it.topic,
    level: it.level,
    title: it.title,
    interview: it.interview,
    test_only: Boolean(it.test_only),
    compare_mode: it.compare_mode || 'exact',
    has_files: Boolean(it.files?.input_files?.length || it.files?.output_file),
    is_function_only: Boolean(it.fn_spec),
    lang: it.solutionLang || null,
    xp: xpFor(it),
    hidden: it.tests ? it.tests.length : 0,
    preview: makePreview(it.type === 'mcq' ? it.q : it.statement)
  };
}

async function summaryItemsForClass(cls, { includeTestOnly = false } = {}) {
  const suffix = includeTestOnly ? ':withTest' : '';
  const cacheKey =
    (cls === 'all'
      ? 'summaryItems:all'
      : Array.isArray(cls)
        ? `summaryItems:set:${Array.from(new Set(cls.map(Number).filter((n) => Number.isInteger(n) && n > 0))).sort((a, b) => a - b).join(',')}`
        : cls === null || cls === undefined || cls === ''
          ? 'summaryItems:global'
          : `summaryItems:cls:${Number(cls)}`) + suffix;

  return cached(cacheKey, ITEMS_TTL_MS, async () => {
    const items = await itemsForClass(cls);
    return (includeTestOnly ? items : items.filter((i) => !i.test_only)).map(summaryItem);
  });
}

async function findPublicItemFor(user, id) {
  const it = await findItemFor(user, id);
  return it ? publicItem(it) : null;
}

async function findItemFor(user, id) {
  const it = await findItem(id);
  if (!it || !user) return null;
  if (user.role === 'faculty') {
    const fac = await facultyInfo(user.id);
    if (!fac.ok) return null;
    if (fac.admin || it.class_id === null) return it;
    return fac.classes.includes(Number(it.class_id)) ? it : null;
  }
  if (it.test_only) return null;
  return visibleTo(it, user.cls) ? it : null;
}

async function dailyId(userId = null, cls = null) {
  const info = await getDailyChallengeForUser(userId, cls);
  return info.questionId || '';
}

async function resolveDailySlugForUser(userId, cls, todayStr, completedSet) {
  const scopeKey = cls === null || cls === undefined || cls === '' ? 'all' : String(Number(cls));
  const cacheKey = `dailyAssign:${userId || 'global'}:${scopeKey}:${todayStr}`;

  return cached(cacheKey, DAILY_ASSIGN_TTL_MS, async () => {
    const [classItems, recentAssigned] = await Promise.all([
      itemsForClass(cls),
      userId
        ? prisma.event.findMany({
            where: { user_id: userId, type: 'daily-assigned' },
            orderBy: { created_at: 'desc' },
            take: 20,
            select: { activity_id: true, metadata: true }
          })
        : Promise.resolve([])
    ]);

    const allItems = (
      cls === null || cls === undefined || cls === ''
        ? classItems.filter((i) => i.class_id === null && i.slug)
        : classItems.filter((i) => i.slug)
    ).filter((i) => !i.test_only);

    const activeSet = new Set(allItems.map((i) => i.slug));

    // 1. Reuse today's already-locked assignment if still active
    const lockedToday = recentAssigned.find(
      (ev) =>
        ev.metadata &&
        typeof ev.metadata === 'object' &&
        ev.metadata.date === todayStr &&
        ev.activity_id &&
        activeSet.has(ev.activity_id)
    );
    if (lockedToday) {
      return lockedToday.activity_id;
    }

    if (allItems.length === 0) return '';

    // 2. Build personalized candidate pool: prefer unsolved & not assigned in last 14 days
    const recentSlugs = new Set(recentAssigned.slice(0, 14).map((ev) => ev.activity_id).filter(Boolean));
    const tier1 = allItems.filter((i) => !completedSet.has(i.slug) && !recentSlugs.has(i.slug));
    const tier2 = allItems.filter((i) => !recentSlugs.has(i.slug));
    const pool = tier1.length > 0 ? tier1 : tier2.length > 0 ? tier2 : allItems;

    // 3. Deterministic per-(user, date) pseudo-random pick via SHA-256
    const seed = `campusready:daily:${userId || 'global'}:${todayStr}`;
    const hash = crypto.createHash('sha256').update(seed).digest().readUInt32BE(0);
    const chosenSlug = pool[hash % pool.length].slug;

    if (userId && chosenSlug) {
      await prisma.event
        .create({
          data: {
            user_id: userId,
            type: 'daily-assigned',
            activity_id: chosenSlug,
            metadata: { date: todayStr }
          }
        })
        .catch(() => {});
    }

    return chosenSlug;
  });
}

async function getDailyChallengeForUser(userId, cls = null, existingProgress = undefined) {
  const todayStr = today(APP_TIMEZONE);
  const yesterdayStr = dateInTz(-1);

  const progress =
    existingProgress !== undefined
      ? existingProgress
      : userId
        ? await prisma.progress.findUnique({
            where: { user_id: userId },
            select: { completed: true, streak: true, best_streak: true, last_active_date: true }
          })
        : null;

  const completedList = progress?.completed || [];
  const completedSet = new Set(completedList);
  const chosenSlug = await resolveDailySlugForUser(userId, cls, todayStr, completedSet);

  const dailyTagToday = `daily-${todayStr}`;
  const dailyTagYesterday = `daily-${yesterdayStr}`;
  const completedToday = completedSet.has(dailyTagToday);

  // Compute effective streak: active if completed today or yesterday (or last_active_date is today/yesterday)
  let effectiveStreak = progress?.streak || 0;
  if (!completedToday && !completedSet.has(dailyTagYesterday) && progress?.last_active_date) {
    const lastStr = new Date(progress.last_active_date).toISOString().slice(0, 10);
    if (lastStr !== todayStr && lastStr !== yesterdayStr) {
      effectiveStreak = 0;
    }
  }

  // Build 7-day rolling streak strip
  const weekHistory = [];
  for (let i = 6; i >= 0; i--) {
    const dStr = dateInTz(-i);
    weekHistory.push({
      date: dStr,
      label: shortWeekday(dStr).slice(0, 2),
      completed: completedSet.has(`daily-${dStr}`),
      isToday: i === 0
    });
  }

  return {
    date: todayStr,
    questionId: chosenSlug,
    completedToday,
    bonusXp: DAILY_BONUS_XP,
    streak: effectiveStreak,
    bestStreak: progress?.best_streak || 0,
    weekHistory
  };
}

function publicItem(it) {
  const { answer, explain, tests, solution, ...rest } = it;
  return { ...rest, xp: xpFor(it), hidden: tests ? tests.length : 0 };
}

async function touch(userId, activity, points, success) {
  const todayStr = today(APP_TIMEZONE);
  const yesterdayStr = dateInTz(-1);
  const todayDate = new Date(`${todayStr}T00:00:00.000Z`);

  let p = await prisma.progress.findUnique({ where: { user_id: userId } });
  if (!p) {
    p = await prisma.progress.create({
      data: { user_id: userId, xp: 0, completed: [], attempts: 0, streak: 0, best_streak: 0 }
    });
  }

  let awarded = 0;
  let dailyBonus = 0;
  let streak = p.streak || 0;
  let bestStreak = p.best_streak || 0;
  let lastActiveDate = p.last_active_date;
  const completed = new Set(p.completed || []);

  if (success && !completed.has(activity)) {
    completed.add(activity);
    awarded += points;
  }

  // Check if this submission solved today's assigned daily streak challenge
  if (success) {
    const dailyInfo = await getDailyChallengeForUser(userId, null, p);
    const dailyTagToday = `daily-${todayStr}`;
    const dailyTagYesterday = `daily-${yesterdayStr}`;

    if (dailyInfo.questionId && activity === dailyInfo.questionId && !completed.has(dailyTagToday)) {
      completed.add(dailyTagToday);
      dailyBonus = DAILY_BONUS_XP;
      awarded += dailyBonus;

      const lastStr = p.last_active_date ? new Date(p.last_active_date).toISOString().slice(0, 10) : null;
      const continuedFromYesterday = completed.has(dailyTagYesterday) || lastStr === yesterdayStr;

      if (continuedFromYesterday) {
        streak = Math.max(1, streak + 1);
      } else if (lastStr === todayStr && streak > 0) {
        streak = Math.max(1, streak);
      } else {
        streak = 1;
      }

      if (streak > bestStreak) bestStreak = streak;
      lastActiveDate = todayDate;
    }
  }

  const updated = await prisma.progress.update({
    where: { user_id: userId },
    data: {
      xp: { increment: awarded },
      completed: Array.from(completed),
      attempts: { increment: 1 },
      streak,
      best_streak: bestStreak,
      last_active_date: lastActiveDate,
      last_seen: new Date()
    }
  });

  bustPrefix('faculty:overview:');
  return { awarded, dailyBonus, progress: updated };
}

async function warmCaches() {
  await Promise.all([
    getAllTracks(),
    getAllTopics(),
    itemsForClass('all'),
    itemsForClass(null),
    publicItemsForClass(null),
    summaryItemsForClass('all'),
    summaryItemsForClass(null)
  ]);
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
  publicItemsForClass,
  summaryItem,
  summaryItemsForClass,
  findItemFor,
  findPublicItemFor,
  dailyId,
  getDailyChallengeForUser,
  publicItem,
  touch,
  record,
  visibleTo,
  warmCaches
};
