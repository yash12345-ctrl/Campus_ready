'use strict';
const prisma = require('../../db/prisma');
const studentService = require('../student/student.service');
const socialService = require('../social/social.service');
const { cached, bust, bustPrefix } = require('../../db/cache');
const { decryptField } = require('../../utils/crypto');

const FACULTY_OVERVIEW_TTL_MS = 20000;

const SECURITY_EVENT_TYPES = new Set([
  'paste',
  'copy-blocked',
  'clipboard',
  'fullscreen-exit',
  'tab-hidden',
  'tab-switch',
  'window-blur',
  'split-screen',
  'devtools',
  'multi-tab',
  'multi-monitor',
  'shortcut',
  'navigation'
]);

async function getOverview(cls) {
  const scopeKey = cls === null || cls === undefined ? 'none' : String(cls);
  const cacheKey = `faculty:overview:${scopeKey}`;

  return cached(cacheKey, FACULTY_OVERVIEW_TTL_MS, async () => {
    const classScope = cls === 'all' ? null : cls;
    const rows = await socialService.getClassBoard(cls);
    const studentIds = rows.map((r) => r.user_id);

    const userWhere =
      cls === 'all'
        ? { role: 'student', active: true }
        : cls === null || cls === undefined
          ? { role: 'student', active: true, class_id: null }
          : { role: 'student', active: true, class_id: Number(cls) };

    const [
      comp,
      questions,
      topics,
      tracks,
      userProfiles,
      examAttemptAgg,
      examFlagAgg,
      secEventAgg
    ] = await Promise.all([
      studentIds.length
        ? prisma.progress.findMany({
            where: { user_id: { in: studentIds } },
            select: { user_id: true, completed: true }
          })
        : Promise.resolve([]),
      studentService.summaryItemsForClass(classScope),
      studentService.getAllTopics(),
      studentService.getAllTracks(),
      prisma.user.findMany({
        where: userWhere,
        select: {
          id: true,
          email: true,
          college: true,
          year: true,
          section: true,
          created_at: true,
          last_login_at: true,
          class: { select: { code: true, name: true } }
        }
      }),
      studentIds.length
        ? prisma.$queryRaw`
            SELECT
              ea.user_id,
              COUNT(*)::int AS count,
              COUNT(*) FILTER (WHERE ea.status = 'submitted')::int AS submitted,
              COALESCE(SUM(ea.score) FILTER (WHERE ea.status = 'submitted'), 0)::int AS total_score,
              COALESCE(SUM(ea.max_score) FILTER (WHERE ea.status = 'submitted'), 0)::int AS total_max
            FROM cq_exam_attempts ea
            GROUP BY ea.user_id
          `
        : Promise.resolve([]),
      studentIds.length
        ? prisma.$queryRaw`
            SELECT
              ea.user_id,
              COUNT(*)::int AS exam_flags,
              COALESCE(SUM(ef.weight), 0)::int AS risk
            FROM cq_exam_flags ef
            JOIN cq_exam_attempts ea ON ea.id = ef.attempt_id
            WHERE ef.weight > 0
            GROUP BY ea.user_id
          `
        : Promise.resolve([]),
      studentIds.length
        ? prisma.event.groupBy({
            by: ['user_id'],
            where: {
              user_id: { in: studentIds },
              type: { in: Array.from(SECURITY_EVENT_TYPES) }
            },
            _count: { _all: true }
          })
        : Promise.resolve([])
    ]);

    const solveCount = {};
    const studentsSet = new Set(studentIds);
    for (const p of comp) {
      if (studentsSet.has(p.user_id)) {
        for (const id of p.completed || []) {
          solveCount[id] = (solveCount[id] || 0) + 1;
        }
      }
    }

    const perStudent = Object.fromEntries(
      comp.map((p) => [p.user_id, (p.completed || []).filter((c) => !c.startsWith('daily-'))])
    );
    const profileMap = new Map(userProfiles.map((u) => [u.id, u]));

    const examStatsMap = new Map();
    for (const row of examAttemptAgg) {
      examStatsMap.set(row.user_id, {
        count: Number(row.count || 0),
        submitted: Number(row.submitted || 0),
        totalScore: Number(row.total_score || 0),
        totalMax: Number(row.total_max || 0),
        examFlags: 0,
        risk: 0
      });
    }
    for (const row of examFlagAgg) {
      const cur = examStatsMap.get(row.user_id) || {
        count: 0,
        submitted: 0,
        totalScore: 0,
        totalMax: 0,
        examFlags: 0,
        risk: 0
      };
      cur.examFlags = Number(row.exam_flags || 0);
      cur.risk = Number(row.risk || 0);
      examStatsMap.set(row.user_id, cur);
    }

    const secEventMap = new Map();
    for (const ev of secEventAgg) {
      secEventMap.set(ev.user_id, Number(ev._count?._all || 0));
    }

    return {
      students: rows.map((r) => {
        const prof = profileMap.get(r.user_id);
        const ex = examStatsMap.get(r.user_id) || {
          count: 0,
          submitted: 0,
          totalScore: 0,
          totalMax: 0,
          examFlags: 0,
          risk: 0
        };
        const practiceFlags = secEventMap.get(r.user_id) || 0;
        const totalCheatingFlags = ex.examFlags + practiceFlags;
        const avgExamPct = ex.totalMax > 0 ? Math.round((ex.totalScore / ex.totalMax) * 100) : null;

        return {
          id: r.user_id,
          reg_no: r.reg_no,
          name: r.display_name,
          email: prof?.email || '',
          college: prof?.college || '',
          year: prof?.year || null,
          section: prof?.section || '',
          class_id: r.class_id,
          class_code: prof?.class?.code || '',
          class_name: prof?.class?.name || '',
          xp: r.xp,
          solved: r.solved,
          attempts: r.attempts,
          streak: r.streak,
          best_streak: r.best_streak,
          lastSeen: r.last_seen,
          lastActive: r.last_active_date,
          lastLogin: prof?.last_login_at || null,
          createdAt: prof?.created_at || null,
          online: r.online,
          rank: r.rank,
          completed: perStudent[r.user_id] || [],
          exam_count: ex.count,
          exam_submitted: ex.submitted,
          avg_exam_pct: avgExamPct,
          exam_flags: ex.examFlags,
          practice_flags: practiceFlags,
          cheating_flags: totalCheatingFlags,
          risk_score: ex.risk + practiceFlags
        };
      }),
      solveCount,
      topics,
      items: questions.map((i) => ({
        id: i.id,
        title: i.title,
        topic: i.topic,
        type: i.type,
        level: i.level,
        interview: !!i.interview,
        custom: !!i.custom
      })),
      tracks,
      updated: new Date().toISOString()
    };
  });
}

async function getStudentFullAudit(userId) {
  const [user, attempts, events, examAttempts, topics, allItems] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      include: {
        class: { select: { id: true, code: true, name: true, dept: true, year: true, sec: true } },
        progress: true
      }
    }),
    prisma.attempt.findMany({
      where: { user_id: userId },
      orderBy: { created_at: 'desc' },
      take: 150
    }),
    prisma.event.findMany({
      where: { user_id: userId },
      orderBy: { created_at: 'desc' },
      take: 250
    }),
    prisma.examAttempt.findMany({
      where: { user_id: userId },
      include: {
        exam: { select: { id: true, title: true, duration_min: true, opens_at: true, closes_at: true } },
        flags: { orderBy: { created_at: 'asc' } }
      },
      orderBy: { created_at: 'desc' }
    }),
    studentService.getAllTopics(),
    studentService.itemsForClass(null)
  ]);

  if (!user) return null;

  const itemMap = new Map(allItems.map((it) => [String(it.id), it]));
  const completedSet = new Set((user.progress?.completed || []).filter((c) => !c.startsWith('daily-')));

  // Topic-wise progress breakdown
  const topicBreakdown = topics.map((t) => {
    const tItems = allItems.filter((it) => it.topic === t.id);
    const solvedInTopic = tItems.filter((it) => completedSet.has(String(it.id))).length;
    const pct = tItems.length > 0 ? Math.round((solvedInTopic / tItems.length) * 100) : 0;
    return {
      id: t.id,
      name: t.name,
      solved: solvedInTopic,
      total: tItems.length,
      pct
    };
  });

  // Enrich practice attempts
  const formattedAttempts = attempts.map((a) => {
    const item = itemMap.get(String(a.activity_id));
    return {
      id: Number(a.id),
      activity_id: a.activity_id,
      title: item?.title || a.activity_id,
      topic: item?.topic || '',
      kind: a.kind,
      result: a.result,
      score: a.score,
      paste_count: a.paste_count,
      lang: a.lang || '',
      source_code: a.source_code || '',
      stdout: a.stdout || '',
      stderr: a.stderr || '',
      created_at: a.created_at
    };
  });

  // Format proctored exam attempts & build unified cheating log
  const cheatingTimeline = [];

  const formattedExams = examAttempts.map((ea) => {
    const weightedFlags = (ea.flags || []).filter((f) => (f.weight || 0) > 0);
    const risk = weightedFlags.reduce((acc, f) => acc + (f.weight || 1), 0);
    const pct = ea.max_score > 0 ? Math.round((ea.score / ea.max_score) * 100) : 0;

    for (const f of ea.flags || []) {
      if ((f.weight || 0) > 0) {
        cheatingTimeline.push({
          id: `exam-flag-${f.id}`,
          source: 'exam',
          context: ea.exam?.title || `Exam #${ea.exam_id}`,
          type: f.type,
          detail: f.detail || f.type,
          weight: f.weight || 1,
          created_at: f.created_at
        });
      }
    }

    return {
      id: ea.id,
      exam_id: ea.exam_id,
      title: ea.exam?.title || `Exam #${ea.exam_id}`,
      duration_min: ea.exam?.duration_min || 30,
      status: ea.status,
      score: ea.score,
      max_score: ea.max_score,
      pct,
      answered: ea.answered,
      total_questions: Array.isArray(ea.questions) ? ea.questions.length : 0,
      started_at: ea.created_at,
      submitted_at: ea.submitted_at,
      message: ea.message || null,
      risk_score: risk,
      flags_count: weightedFlags.length,
      flags: ea.flags.map((f) => ({
        id: f.id,
        type: f.type,
        detail: f.detail || '',
        weight: f.weight,
        created_at: f.created_at
      }))
    };
  });

  // Add practice/portal security events to cheating timeline
  for (const ev of events) {
    if (SECURITY_EVENT_TYPES.has(ev.type)) {
      const item = ev.activity_id ? itemMap.get(String(ev.activity_id)) : null;
      cheatingTimeline.push({
        id: `event-${Number(ev.id)}`,
        source: 'practice',
        context: item?.title || ev.activity_id || 'Practice / Assessment',
        type: ev.type,
        detail: (ev.metadata && ev.metadata.detail) || ev.type,
        weight: ev.type === 'devtools' || ev.type === 'multi-tab' ? 4 : ev.type === 'tab-switch' || ev.type === 'fullscreen-exit' ? 3 : 2,
        created_at: ev.created_at
      });
    }
  }

  // Add code attempts with paste_count > 0
  for (const att of formattedAttempts) {
    if (att.paste_count > 0) {
      cheatingTimeline.push({
        id: `paste-att-${att.id}`,
        source: 'code-attempt',
        context: att.title,
        type: 'code-paste',
        detail: `Detected ${att.paste_count} paste event(s) during coding submission`,
        weight: Math.min(4, att.paste_count),
        created_at: att.created_at
      });
    }
  }

  cheatingTimeline.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  const now = Date.now();
  const isOnline = Boolean(user.progress?.last_seen && now - new Date(user.progress.last_seen).getTime() < 120000);
  const passedAttempts = formattedAttempts.filter((a) => ['pass', 'passed', 'correct', 'ok', 'solved'].includes(String(a.result).toLowerCase())).length;
  const accuracyPct = formattedAttempts.length > 0 ? Math.round((passedAttempts / formattedAttempts.length) * 100) : 0;
  const totalRiskScore = cheatingTimeline.reduce((acc, c) => acc + (c.weight || 1), 0);

  return {
    student: {
      id: user.id,
      reg_no: user.reg_no,
      name: decryptField(user.display_name) || user.reg_no,
      email: user.email ? decryptField(user.email) : '',
      phone: user.phone ? decryptField(user.phone) : '',
      college: user.college || '',
      year: user.year,
      section: user.section || '',
      class_code: user.class?.code || '',
      class_name: user.class?.name || '',
      created_at: user.created_at,
      last_login_at: user.last_login_at,
      last_seen: user.progress?.last_seen || null,
      online: isOnline
    },
    stats: {
      xp: user.progress?.xp ?? 0,
      solved: completedSet.size,
      total_questions: allItems.length,
      attempts: user.progress?.attempts ?? formattedAttempts.length,
      accuracy_pct: accuracyPct,
      streak: user.progress?.streak ?? 0,
      best_streak: user.progress?.best_streak ?? 0,
      exams_taken: formattedExams.length,
      cheating_count: cheatingTimeline.length,
      risk_score: totalRiskScore
    },
    topicBreakdown,
    examAttempts: formattedExams,
    cheatingTimeline,
    attempts: formattedAttempts,
    events: events.map((e) => ({ ...e, id: Number(e.id) }))
  };
}

async function getFacultyQuestions(facInfo) {
  const scope = facInfo.admin ? {} : { class_id: { in: facInfo.classes || [] } };
  const questions = await prisma.question.findMany({
    where: { active: true, class_id: { not: null }, ...scope },
    select: { id: true, slug: true, title: true, type: true, topic: true, level: true, interview: true, class_id: true, created_by: true, created_at: true },
    orderBy: { created_at: 'desc' }
  });
  return questions.map((q) => ({
    ...q,
    id: q.slug || Number(q.id),
    section: q.class_id ? `Section ${q.class_id}` : 'All sections'
  }));
}

async function createQuestion(userId, data) {
  const type = data.type === 'code' ? 'code' : 'mcq';
  const autoSlug = 'q-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);

  const row = {
    slug: data.slug || autoSlug,
    title: String(data.title).slice(0, 160),
    type,
    question: String(data.question).slice(0, 5000),
    code: String(data.code || '').slice(0, 10000),
    hint: String(data.hint || '').slice(0, 2000),
    explain: String(data.explain || '').slice(0, 2000),
    topic: String(data.topic || 'custom').slice(0, 40),
    level: Math.min(3, Math.max(1, Number(data.level) || 1)),
    interview: !!data.interview,
    active: true,
    class_id: data.class_id ? Number(data.class_id) : null,
    created_by: userId
  };

  if (type === 'mcq') {
    row.options = data.options || [];
    row.answer = String(data.answer);
  } else {
    row.samples = data.samples || [];
    row.tests = data.tests || [];
    row.solution = String(data.solution || '').slice(0, 20000);
    row.lang = data.lang || 'c';
  }

  const created = await prisma.question.create({ data: row });
  bust('topics', 'tracks');
  bustPrefix('items:', 'publicItems:', 'summaryItems:', 'faculty:overview:');
  return created;
}

async function deleteQuestion(questionId) {
  const isNum = /^\d+$/.test(String(questionId));
  const where = isNum
    ? { id: BigInt(questionId) }
    : { slug: String(questionId) };

  const res = await prisma.question.update({
    where,
    data: { active: false }
  });
  bust('topics', 'tracks');
  bustPrefix('items:', 'publicItems:', 'summaryItems:', 'faculty:overview:');
  return res;
}

async function createTopic(data) {
  const name = String(data.name || '').trim().slice(0, 80);
  if (!name) throw new Error('Field name is required');

  const baseSlug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32) || 'topic';

  const existing = await prisma.topic.findUnique({ where: { id: baseSlug } });
  const id = existing ? `${baseSlug}-${Date.now().toString(36).slice(-4)}` : baseSlug;

  const trackId = String(data.track_id || 'programming');
  const trackExists = await prisma.track.findUnique({ where: { id: trackId } });
  if (!trackExists) {
    await prisma.track.create({ data: { id: trackId, name: trackId, icon: '💻' } });
  }

  const notes = Array.isArray(data.notes)
    ? data.notes.map((n) => String(n).trim()).filter(Boolean)
    : String(data.notes || '')
        .split('\n')
        .map((n) => n.trim())
        .filter(Boolean);

  const created = await prisma.topic.create({
    data: {
      id,
      track_id: trackId,
      name,
      icon: String(data.icon || '📘').slice(0, 12),
      notes
    }
  });
  bust('topics', 'tracks');
  bustPrefix('items:', 'publicItems:', 'summaryItems:', 'faculty:overview:');
  return created;
}

async function deleteTopic(topicId) {
  const id = String(topicId || '').trim();
  if (!id) throw new Error('Invalid topic id');

  await prisma.question.updateMany({
    where: { topic: id },
    data: { active: false }
  });

  await prisma.topic.delete({ where: { id } });
  bust('topics', 'tracks');
  bustPrefix('items:', 'publicItems:', 'summaryItems:', 'faculty:overview:');
  return { ok: true };
}

module.exports = {
  getOverview,
  getStudentFullAudit,
  getFacultyQuestions,
  createQuestion,
  deleteQuestion,
  createTopic,
  deleteTopic
};
