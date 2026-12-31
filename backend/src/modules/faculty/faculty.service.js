'use strict';
const prisma = require('../../db/prisma');
const studentService = require('../student/student.service');
const socialService = require('../social/social.service');
const { cached, bust, bustPrefix } = require('../../db/cache');
const { decryptField, hashEmail, hashPassword } = require('../../utils/crypto');
const { revokeUserTokens, invalidateUserAuthCache } = require('../../middlewares/auth.middleware');
const { auditLog } = require('../../utils/auditLogger');
const { levelFromXp } = require('./codingProfile.service');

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
  const isSet = Array.isArray(cls);
  const sortedSet = isSet
    ? Array.from(new Set(cls.map(Number).filter((n) => Number.isInteger(n) && n > 0))).sort((a, b) => a - b)
    : null;
  const scopeKey = isSet
    ? `set:${sortedSet.join(',')}`
    : cls === null || cls === undefined
      ? 'none'
      : String(cls);
  const cacheKey = `faculty:overview:${scopeKey}`;

  return cached(cacheKey, FACULTY_OVERVIEW_TTL_MS, async () => {
    const classScope = isSet ? sortedSet : cls === 'all' ? 'all' : cls;
    const rows = await socialService.getClassBoard(isSet ? sortedSet : cls);
    const studentIds = rows.map((r) => r.user_id);

    const userWhere = isSet
      ? { role: 'student', active: true, class_id: { in: sortedSet } }
      : cls === 'all'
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
          avatar_url: true,
          created_at: true,
          last_login_at: true,
          class: { select: { code: true, name: true } },
          class_reps: { select: { class_id: true, label: true } }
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
          avatar_url: prof?.avatar_url || null,
          email: prof?.email || '',
          college: prof?.college || '',
          year: prof?.year || null,
          section: prof?.section || '',
          class_id: r.class_id,
          class_code: prof?.class?.code || '',
          class_name: prof?.class?.name || '',
          is_rep: Boolean(prof?.class_reps?.some((cr) => cr.class_id === r.class_id)),
          rep_label: prof?.class_reps?.find((cr) => cr.class_id === r.class_id)?.label || null,
          xp: r.xp,
          ...levelFromXp(r.xp),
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
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      class: { select: { id: true, code: true, name: true, dept: true, year: true, sec: true } },
      progress: true,
      class_reps: { select: { class_id: true, label: true } }
    }
  });
  if (!user || user.role !== 'student') return null;

  const [attempts, events, examAttempts, topics, allItems] = await Promise.all([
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
    studentService.itemsForClass(user.class_id ?? null)
  ]);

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
      avatar_url: user.avatar_url || null,
      email: user.email ? decryptField(user.email) : '',
      phone: user.phone ? decryptField(user.phone) : '',
      college: user.college || '',
      year: user.year,
      section: user.section || '',
      class_id: user.class_id,
      class_code: user.class?.code || '',
      class_name: user.class?.name || '',
      is_rep: Boolean(user.class_reps?.some((cr) => cr.class_id === user.class_id)),
      rep_label: user.class_reps?.find((cr) => cr.class_id === user.class_id)?.label || null,
      created_at: user.created_at,
      last_login_at: user.last_login_at,
      last_seen: user.progress?.last_seen || null,
      online: isOnline
    },
    stats: {
      xp: user.progress?.xp ?? 0,
      ...levelFromXp(user.progress?.xp ?? 0),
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
    test_only: !!data.test_only,
    compare_mode: data.compare_mode === 'lenient' ? 'lenient' : 'exact',
    files: data.files && typeof data.files === 'object' ? data.files : null,
    fn_spec: data.fn_spec && typeof data.fn_spec === 'object' ? data.fn_spec : null,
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

async function updateStudentDetails(studentId, data, facInfo) {
  const existing = await prisma.user.findUnique({
    where: { id: studentId },
    select: { id: true, role: true, class_id: true }
  });
  if (!existing || existing.role !== 'student') {
    throw Object.assign(new Error('Student not found'), { status: 404 });
  }
  const hasAccess = (cid) => facInfo.admin || (cid != null && facInfo.classes?.includes(Number(cid)));
  if (!hasAccess(existing.class_id)) {
    throw Object.assign(new Error('You do not have access to this student.'), { status: 403 });
  }

  const patch = {};
  if (data.display_name !== undefined || data.name !== undefined) {
    const nm = String(data.display_name ?? data.name ?? '').trim();
    if (nm.length < 2 || nm.length > 80) throw Object.assign(new Error('Name must be 2–80 characters.'), { status: 400 });
    patch.display_name = nm;
  }
  if (data.email !== undefined) {
    const email = data.email ? String(data.email).trim().toLowerCase() : null;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Object.assign(new Error('Invalid email address.'), { status: 400 });
    if (email) {
      const conflict = await prisma.user.findFirst({ where: { email_hash: hashEmail(email), NOT: { id: studentId } }, select: { id: true } });
      if (conflict) throw Object.assign(new Error('Another account already uses this email.'), { status: 409 });
    }
    patch.email = email;
  }
  if (data.phone !== undefined) patch.phone = data.phone ? String(data.phone).trim().slice(0, 30) : null;
  if (data.college !== undefined) patch.college = data.college ? String(data.college).trim().slice(0, 140) : null;
  if (data.section !== undefined) patch.section = data.section ? String(data.section).trim().toUpperCase().slice(0, 20) : null;
  if (data.year !== undefined) {
    if (data.year === null || data.year === '') patch.year = null;
    else {
      const yr = Number(data.year);
      if (!Number.isInteger(yr) || yr < 1 || yr > 6) throw Object.assign(new Error('Year must be 1–6.'), { status: 400 });
      patch.year = yr;
    }
  }
  if (data.class_id !== undefined) {
    if (data.class_id === null || data.class_id === '') {
      if (!facInfo.admin) throw Object.assign(new Error('Only admin can unassign a student from all sections.'), { status: 403 });
      patch.class_id = null;
    } else {
      const cid = Number(data.class_id);
      if (!Number.isInteger(cid) || cid <= 0) throw Object.assign(new Error('Invalid section.'), { status: 400 });
      if (!hasAccess(cid)) throw Object.assign(new Error('You do not have access to the target section.'), { status: 403 });
      patch.class_id = cid;
    }
  }

  await prisma.user.update({ where: { id: studentId }, data: patch });
  if (patch.class_id !== undefined && patch.class_id !== existing.class_id && existing.class_id != null) {
    await prisma.classRep.deleteMany({ where: { class_id: existing.class_id, student_id: studentId } });
  }
  invalidateUserAuthCache(studentId);
  bust('board');
  bustPrefix('faculty:overview:');
  return getStudentFullAudit(studentId);
}

async function resetStudentAccount(studentId, data, facInfo) {
  const existing = await prisma.user.findUnique({
    where: { id: studentId },
    select: { id: true, reg_no: true, role: true, class_id: true }
  });
  if (!existing || existing.role !== 'student') {
    throw Object.assign(new Error('Student not found'), { status: 404 });
  }
  if (!facInfo.admin && !(existing.class_id != null && facInfo.classes?.includes(Number(existing.class_id)))) {
    throw Object.assign(new Error('You do not have access to this student.'), { status: 403 });
  }

  const actions = [];
  if (data.reset_password !== false && (data.new_password || data.reset_password)) {
    const pw = String(data.new_password || existing.reg_no).trim();
    if (pw.length < 4 || pw.length > 128) throw Object.assign(new Error('New password must be 4–128 characters.'), { status: 400 });
    await prisma.user.update({
      where: { id: studentId },
      data: { password_hash: await hashPassword(pw), must_change_password: true }
    });
    revokeUserTokens(studentId, Date.now());
    actions.push('password');
  }

  if (data.reset_progress) {
    await prisma.progress.upsert({
      where: { user_id: studentId },
      update: { xp: 0, completed: [], attempts: 0, streak: 0, best_streak: 0, last_active_date: null },
      create: { user_id: studentId, xp: 0, completed: [], attempts: 0, streak: 0, best_streak: 0 }
    });
    actions.push('progress');
  }

  if (!actions.length) throw Object.assign(new Error('Specify reset_password and/or reset_progress.'), { status: 400 });
  bust('board');
  bustPrefix('faculty:overview:');
  auditLog('faculty_student_reset', { targetUserId: studentId, actions }, 'info');
  return { ok: true, reset: actions };
}

async function removeStudent(studentId, facInfo) {
  const existing = await prisma.user.findFirst({
    where: { id: studentId, role: 'student' },
    select: { id: true, class_id: true }
  });
  if (!existing) throw Object.assign(new Error('Student not found'), { status: 404 });
  if (!facInfo.admin && !(existing.class_id != null && facInfo.classes?.includes(Number(existing.class_id)))) {
    throw Object.assign(new Error('You do not have access to remove this student.'), { status: 403 });
  }
  await prisma.user.delete({ where: { id: studentId } });
  revokeUserTokens(studentId, Date.now());
  bust('board');
  bustPrefix('faculty:overview:');
  auditLog('faculty_student_deleted', { targetUserId: studentId }, 'warn');
  return { ok: true };
}

async function updateStudentPhoto(studentId, avatarUrl, facInfo) {
  const existing = await prisma.user.findUnique({
    where: { id: studentId },
    select: { id: true, role: true, class_id: true }
  });
  if (!existing || existing.role !== 'student') {
    throw Object.assign(new Error('Student not found'), { status: 404 });
  }
  if (!facInfo.admin && !(existing.class_id != null && facInfo.classes?.includes(Number(existing.class_id)))) {
    throw Object.assign(new Error('You do not have access to this student.'), { status: 403 });
  }

  let cleanUrl = null;
  if (avatarUrl !== null && avatarUrl !== undefined && avatarUrl !== '') {
    if (
      typeof avatarUrl !== 'string' ||
      !/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(avatarUrl) ||
      avatarUrl.length > 130000
    ) {
      throw Object.assign(new Error('Photo must be a valid JPEG, PNG, or WebP image under 100 KB.'), { status: 400 });
    }
    cleanUrl = avatarUrl;
  }

  await prisma.user.update({ where: { id: studentId }, data: { avatar_url: cleanUrl } });
  bustPrefix('faculty:overview:');
  return { ok: true, avatar_url: cleanUrl };
}

module.exports = {
  getOverview,
  getStudentFullAudit,
  updateStudentDetails,
  updateStudentPhoto,
  resetStudentAccount,
  removeStudent,
  getFacultyQuestions,
  createQuestion,
  deleteQuestion,
  createTopic,
  deleteTopic
};
