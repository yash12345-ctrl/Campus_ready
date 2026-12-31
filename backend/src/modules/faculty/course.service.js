'use strict';
const prisma = require('../../db/prisma');
const { bust } = require('../../db/cache');
const studentService = require('../student/student.service');

const GAME_TYPES = new Set(['robot_maze']);
const PLAN_STATUSES = new Set(['active', 'completed', 'draft']);
const COURSE_INCLUDE = {
  class: { select: { id: true, code: true, name: true } },
  _count: { select: { exams: true, games: true, remedial_plans: true } }
};

const httpErr = (status, msg) => Object.assign(new Error(msg), { status });

function parseDate(val, endOfDay = false) {
  const s = String(val || '').trim();
  if (!s) return null;
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s)
    ? new Date(`${s}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`)
    : new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function rangeStatus(start, end, [before, during, after], now = Date.now()) {
  if (now < new Date(start).getTime()) return before;
  if (now > new Date(end).getTime()) return after;
  return during;
}

const courseStatus = (s, e, now = Date.now()) => rangeStatus(s, e, ['upcoming', 'current', 'finished'], now);
const examStatus = (s, e, now = Date.now()) => rangeStatus(s, e, ['upcoming', 'live', 'closed'], now);

const hasClassAccess = (fac, cid) =>
  Boolean(fac?.ok && (fac.admin || (cid != null && fac.classes?.includes(Number(cid)))));

const hasCourseAccess = (fac, uid, c) =>
  Boolean(fac?.ok && c && (fac.admin || c.created_by === uid || (c.class_id && fac.classes?.includes(Number(c.class_id)))));

async function requireCourse(courseId, fac, userId, include) {
  const course = await prisma.course.findUnique({ where: { id: Number(courseId) }, include });
  if (!course) throw httpErr(404, 'Course not found.');
  if (!hasCourseAccess(fac, userId, course)) throw httpErr(403, 'You do not have access to this course.');
  return course;
}

const formatCourse = (c, now = Date.now()) => ({
  id: c.id,
  code: c.code,
  name: c.name,
  semester: c.semester,
  description: c.description || '',
  start_date: c.start_date,
  end_date: c.end_date,
  status: courseStatus(c.start_date, c.end_date, now),
  class_id: c.class_id,
  class: c.class || null,
  created_by: c.created_by,
  created_at: c.created_at,
  updated_at: c.updated_at,
  counts: {
    tests: c._count?.exams ?? 0,
    games: c._count?.games ?? 0,
    remedial_plans: c._count?.remedial_plans ?? 0
  }
});

function parseActionItems(input) {
  const list = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(/\r?\n/)
      : [];
  return list
    .map((item) =>
      typeof item === 'string'
        ? { text: item.trim().slice(0, 240), done: false }
        : { text: String(item?.text || '').trim().slice(0, 240), done: Boolean(item?.done) }
    )
    .filter((i) => i.text);
}

function resolveTopic(raw, topics) {
  const clean = String(raw || '').trim().toLowerCase();
  if (!clean || !Array.isArray(topics)) return null;
  return (
    topics.find((t) => t.id.toLowerCase() === clean) ||
    topics.find((t) => t.name.toLowerCase() === clean) ||
    topics.find((t) => t.id.toLowerCase().startsWith(clean) || clean.startsWith(t.id.toLowerCase())) ||
    topics.find((t) => t.name.toLowerCase().includes(clean)) ||
    null
  );
}

function calcTopicProgress(completedList, topicItemIds, requiredCount = 5) {
  const available = topicItemIds.length;
  const required = available > 0 ? Math.min(available, Math.max(1, Number(requiredCount) || 1)) : 0;
  const done = new Set(completedList || []);
  let solved = 0;
  for (const id of topicItemIds) if (done.has(id)) solved++;
  const pct = required > 0 ? Math.min(100, Math.round((solved / required) * 100)) : 0;
  const remaining = Math.max(0, required - solved);
  const unlocked = required === 0 || solved >= required;
  const completed = required > 0 && solved >= required;
  return { solved, required, available, remaining, pct, unlocked, completed, met_threshold: completed };
}

function parseMazeLevels(levelRange) {
  const nums = (String(levelRange || '').match(/\d+/g) || [])
    .map(Number)
    .filter((n) => n >= 1 && n <= 10);
  if (nums.length >= 2) {
    const start = Math.min(nums[0], nums[1]);
    const end = Math.max(nums[0], nums[1]);
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  }
  if (nums.length === 1) return [nums[0]];
  return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
}

function calcMazeProgress(completedList, levelRange) {
  const targetLevels = parseMazeLevels(levelRange);
  const done = new Set(completedList || []);
  const cleared_levels = targetLevels.filter((lvl) => done.has(`maze-${lvl}`));
  const cleared = cleared_levels.length;
  const total = targetLevels.length;
  const pct = total ? Math.round((cleared / total) * 100) : 0;
  return { cleared, total, pct, cleared_levels, completed: total > 0 && cleared === total };
}

async function resolveClassId(rawClassId, fac) {
  if (rawClassId === null || rawClassId === '' || rawClassId === undefined) return null;
  const cid = Number(rawClassId);
  if (!Number.isInteger(cid) || cid <= 0) throw httpErr(400, 'Invalid class_id.');
  if (!hasClassAccess(fac, cid)) throw httpErr(403, 'You do not have access to the selected section.');
  const exists = await prisma.class.findUnique({ where: { id: cid }, select: { id: true } });
  if (!exists) throw httpErr(404, 'Selected section does not exist.');
  return cid;
}

async function listCourses(fac, userId, filters = {}) {
  const where = {};
  if (!fac.admin) {
    where.OR = [
      { created_by: userId },
      ...(fac.classes?.length ? [{ class_id: { in: fac.classes } }] : [])
    ];
  }
  if (filters.class_id && filters.class_id !== 'all') {
    const cid = Number(filters.class_id);
    if (Number.isInteger(cid) && cid > 0) where.class_id = cid;
  }
  if (filters.semester && filters.semester !== 'all') where.semester = String(filters.semester).trim();

  const rows = await prisma.course.findMany({
    where,
    orderBy: [{ start_date: 'desc' }, { created_at: 'desc' }],
    include: COURSE_INCLUDE
  });

  const now = Date.now();
  const all = rows.map((c) => formatCourse(c, now));
  const counts = { all: all.length, current: 0, upcoming: 0, finished: 0 };
  for (const c of all) counts[c.status]++;

  const courses = ['current', 'upcoming', 'finished'].includes(filters.status)
    ? all.filter((c) => c.status === filters.status)
    : all;
  return { courses, counts };
}

async function createCourse(userId, fac, data) {
  const code = String(data?.code || '').trim().slice(0, 40);
  const name = String(data?.name || '').trim().slice(0, 140);
  const semester = String(data?.semester || '').trim().slice(0, 60);
  if (!code || !name || !semester) throw httpErr(400, 'Course code, name, and semester are required.');

  const startDate = parseDate(data?.start_date, false);
  const endDate = parseDate(data?.end_date, true);
  if (!startDate || !endDate) throw httpErr(400, 'Valid start_date and end_date are required.');
  if (endDate < startDate) throw httpErr(400, 'Course end_date must be on or after start_date.');

  const created = await prisma.course.create({
    data: {
      code,
      name,
      semester,
      description: data?.description ? String(data.description).trim().slice(0, 2000) : null,
      start_date: startDate,
      end_date: endDate,
      class_id: await resolveClassId(data?.class_id, fac),
      created_by: userId
    },
    include: COURSE_INCLUDE
  });
  return formatCourse(created);
}

async function updateCourse(courseId, fac, userId, data) {
  const existing = await requireCourse(courseId, fac, userId);
  const patch = {};

  for (const [k, max] of [['code', 40], ['name', 140], ['semester', 60]]) {
    if (data[k] !== undefined) {
      const val = String(data[k] || '').trim().slice(0, max);
      if (!val) throw httpErr(400, `Course ${k} cannot be empty.`);
      patch[k] = val;
    }
  }
  if (data.description !== undefined) patch.description = data.description ? String(data.description).trim().slice(0, 2000) : null;

  const startDate = data.start_date !== undefined ? parseDate(data.start_date, false) : existing.start_date;
  const endDate = data.end_date !== undefined ? parseDate(data.end_date, true) : existing.end_date;
  if (!startDate || !endDate) throw httpErr(400, 'Valid start_date and end_date are required.');
  if (endDate < startDate) throw httpErr(400, 'Course end_date must be on or after start_date.');
  if (data.start_date !== undefined) patch.start_date = startDate;
  if (data.end_date !== undefined) patch.end_date = endDate;
  if (data.class_id !== undefined) patch.class_id = await resolveClassId(data.class_id, fac);

  const updated = await prisma.course.update({ where: { id: existing.id }, data: patch, include: COURSE_INCLUDE });
  return formatCourse(updated);
}

async function deleteCourse(courseId, fac, userId) {
  const existing = await requireCourse(courseId, fac, userId);
  await prisma.course.delete({ where: { id: existing.id } });
  return { ok: true };
}

async function getCourseDetail(courseId, fac, userId) {
  const course = await requireCourse(courseId, fac, userId, {
    ...COURSE_INCLUDE,
    exams: {
      orderBy: { opens_at: 'desc' },
      include: {
        _count: { select: { attempts: true } },
        attempts: {
          orderBy: { submitted_at: 'desc' },
          take: 100,
          select: {
            id: true, status: true, score: true, max_score: true, submitted_at: true,
            user: { select: { id: true, reg_no: true, display_name: true } }
          }
        }
      }
    },
    games: { orderBy: { created_at: 'desc' } },
    remedial_plans: { orderBy: { created_at: 'desc' } }
  });

  const now = Date.now();
  const studentWhere = course.class_id
    ? { role: 'student', active: true, class_id: course.class_id }
    : fac.admin ? { role: 'student', active: true } : { role: 'student', active: true, class_id: { in: fac.classes || [] } };

  const [sectionStudents, availableExams, allTopics, bankItems] = await Promise.all([
    prisma.user.findMany({
      where: studentWhere,
      orderBy: { reg_no: 'asc' },
      take: 200,
      select: { id: true, reg_no: true, display_name: true, progress: { select: { xp: true, completed: true } } }
    }),
    prisma.exam.findMany({
      where: {
        course_id: null,
        ...(course.class_id
          ? { OR: [{ class_id: course.class_id }, { class_id: null }] }
          : fac.admin ? {} : { class_id: { in: fac.classes || [] } })
      },
      orderBy: { opens_at: 'desc' },
      take: 50,
      select: { id: true, title: true, opens_at: true, closes_at: true, duration_min: true, _count: { select: { attempts: true } } }
    }),
    studentService.getAllTopics(),
    studentService.summaryItemsForClass(course.class_id ?? 'all')
  ]);

  const completedMap = new Map(sectionStudents.map((s) => [s.id, s.progress?.completed || []]));
  const studentMap = new Map(
    sectionStudents.map((s) => [
      s.id,
      {
        id: s.id,
        reg_no: s.reg_no,
        display_name: s.display_name || s.reg_no,
        xp: s.progress?.xp ?? 0,
        solved: (s.progress?.completed || []).filter((c) => !c.startsWith('daily-')).length
      }
    ])
  );

  const missingIds = [...new Set(course.remedial_plans.flatMap((p) => p.target_student_ids || []))].filter((id) => !studentMap.has(id));
  if (missingIds.length) {
    const extras = await prisma.user.findMany({
      where: { id: { in: missingIds } },
      select: { id: true, reg_no: true, display_name: true, progress: { select: { completed: true } } }
    });
    for (const s of extras) {
      completedMap.set(s.id, s.progress?.completed || []);
      studentMap.set(s.id, { id: s.id, reg_no: s.reg_no, display_name: s.display_name || s.reg_no, xp: 0, solved: 0 });
    }
  }

  const mazeParticipants = sectionStudents.filter((s) => (s.progress?.completed || []).some((k) => /^maze-(10|[1-9])$/.test(k))).length;

  const topicCountMap = new Map();
  for (const it of bankItems) {
    topicCountMap.set(it.topic, (topicCountMap.get(it.topic) || 0) + 1);
  }

  return {
    course: formatCourse(course, now),
    topics: allTopics.map((t) => ({ id: t.id, name: t.name })),
    topics: allTopics.map((t) => ({ id: t.id, name: t.name, question_count: topicCountMap.get(t.id) || 0 })),
    tests: course.exams.map((ex) => ({
      id: ex.id, title: ex.title, instructions: ex.instructions || '', opens_at: ex.opens_at,
      closes_at: ex.closes_at, duration_min: ex.duration_min, config: ex.config || {},
      status: examStatus(ex.opens_at, ex.closes_at, now),
      attempts_count: ex._count?.attempts ?? 0,
      marks: (ex.attempts || []).map((a) => ({
        attempt_id: a.id,
        student_id: a.user?.id,
        reg_no: a.user?.reg_no || '',
        display_name: a.user?.display_name || a.user?.reg_no || '',
        status: a.status,
        score: a.score,
        max_score: a.max_score,
        submitted_at: a.submitted_at
      }))
    })),
    games: course.games.map((g) => {
      const student_progress = sectionStudents.slice(0, 50).map((s) => ({
        id: s.id,
        reg_no: s.reg_no,
        display_name: s.display_name || s.reg_no,
        ...calcMazeProgress(completedMap.get(s.id), g.level_range)
      }));
      const participants = student_progress.filter((sp) => sp.cleared > 0).length;
      const completed_count = student_progress.filter((sp) => sp.completed).length;
      return {
        ...g,
        game_type: 'robot_maze',
        topic: g.topic || '',
        level_range: g.level_range || 'Levels 1–10',
        description: g.description || '',
        participants,
        completed_count,
        total_students: sectionStudents.length,
        student_progress
      };
    }),
    remedial_plans: course.remedial_plans.map((p) => {
      const matchedTopic = resolveTopic(p.target_topic, allTopics);
      const topicItemIds = matchedTopic ? bankItems.filter((it) => it.topic === matchedTopic.id).map((it) => it.id) : [];
      const targetStudents = (p.target_student_ids || []).map((id) => studentMap.get(id)).filter(Boolean);
      const tracked = targetStudents.length ? targetStudents : sectionStudents.slice(0, 25).map((s) => studentMap.get(s.id));

      return {
        ...p,
        target_topic: p.target_topic || '',
        resolved_topic_id: matchedTopic?.id || null,
        resolved_topic_name: matchedTopic?.name || null,
        available_count: topicItemIds.length,
        required_count: p.required_count ?? 5,
        description: p.description || '',
        action_items: parseActionItems(p.action_items),
        target_students: targetStudents,
        student_progress: tracked.map((st) => ({
          id: st.id,
          reg_no: st.reg_no,
          display_name: st.display_name,
          ...calcTopicProgress(completedMap.get(st.id), topicItemIds, p.required_count)
        }))
      };
    }),
    section_students: sectionStudents.map((s) => studentMap.get(s.id)),
    available_exams: availableExams.map((ex) => ({
      id: ex.id, title: ex.title, opens_at: ex.opens_at, closes_at: ex.closes_at,
      duration_min: ex.duration_min, status: examStatus(ex.opens_at, ex.closes_at, now), attempts_count: ex._count?.attempts ?? 0
    }))
  };
}

async function addCourseTest(courseId, userId, fac, data) {
  const course = await requireCourse(courseId, fac, userId);

  if (data?.exam_id != null && data.exam_id !== '') {
    const examId = Number(data.exam_id);
    if (!Number.isInteger(examId) || examId <= 0) throw httpErr(400, 'Invalid exam_id.');
    const exam = await prisma.exam.findUnique({ where: { id: examId } });
    if (!exam) throw httpErr(404, 'Exam not found.');
    if (!fac.admin && exam.class_id && !hasClassAccess(fac, exam.class_id)) throw httpErr(403, 'You do not have access to this exam.');

    const linked = await prisma.exam.update({ where: { id: examId }, data: { course_id: course.id }, include: { _count: { select: { attempts: true } } } });
    bust('exam:' + examId);
    return { ...linked, status: examStatus(linked.opens_at, linked.closes_at), attempts_count: linked._count?.attempts ?? 0 };
  }

  const title = String(data?.title || '').trim().slice(0, 160);
  const opensAt = parseDate(data?.opens_at);
  const closesAt = parseDate(data?.closes_at);
  const durationMin = Number(data?.duration_min || 30);
  if (!title) throw httpErr(400, 'Test title is required.');
  if (!opensAt || !closesAt || closesAt <= opensAt) throw httpErr(400, 'Valid opens_at and closes_at (after opens_at) are required.');
  if (!Number.isInteger(durationMin) || durationMin < 1 || durationMin > 600) throw httpErr(400, 'duration_min must be 1–600.');

  const created = await prisma.exam.create({
    data: {
      course_id: course.id, class_id: course.class_id, title,
      instructions: String(data?.instructions || '').slice(0, 4000),
      opens_at: opensAt, closes_at: closesAt, duration_min: durationMin,
      config: data?.config && typeof data.config === 'object' ? data.config : {},
      created_by: userId
    },
    include: { _count: { select: { attempts: true } } }
  });
  return { ...created, status: examStatus(created.opens_at, created.closes_at), attempts_count: created._count?.attempts ?? 0 };
}

async function updateCourseTest(courseId, examId, fac, userId, data) {
  const course = await requireCourse(courseId, fac, userId);
  const existing = await prisma.exam.findFirst({ where: { id: Number(examId), course_id: course.id } });
  if (!existing) throw httpErr(404, 'Test not found in this course.');

  const patch = {};
  if (data.title !== undefined) {
    const t = String(data.title || '').trim().slice(0, 160);
    if (!t) throw httpErr(400, 'Test title cannot be empty.');
    patch.title = t;
  }
  if (data.instructions !== undefined) patch.instructions = String(data.instructions || '').slice(0, 4000);
  const opensAt = data.opens_at !== undefined ? parseDate(data.opens_at) : existing.opens_at;
  const closesAt = data.closes_at !== undefined ? parseDate(data.closes_at) : existing.closes_at;
  if (!opensAt || !closesAt || closesAt <= opensAt) throw httpErr(400, 'Valid opens_at and closes_at (after opens_at) are required.');
  if (data.opens_at !== undefined) patch.opens_at = opensAt;
  if (data.closes_at !== undefined) patch.closes_at = closesAt;
  if (data.duration_min !== undefined) {
    const dur = Number(data.duration_min);
    if (!Number.isInteger(dur) || dur < 1 || dur > 600) throw httpErr(400, 'duration_min must be 1–600.');
    patch.duration_min = dur;
  }
  if (data.config && typeof data.config === 'object') patch.config = data.config;

  const updated = await prisma.exam.update({
    where: { id: existing.id },
    data: patch,
    include: { _count: { select: { attempts: true } } }
  });
  bust('exam:' + existing.id);
  return { ...updated, status: examStatus(updated.opens_at, updated.closes_at), attempts_count: updated._count?.attempts ?? 0 };
}

async function removeCourseTest(courseId, examId, fac, userId, mode = 'unlink') {
  const course = await requireCourse(courseId, fac, userId);
  const exam = await prisma.exam.findFirst({ where: { id: Number(examId), course_id: course.id }, select: { id: true } });
  if (!exam) throw httpErr(404, 'Test not found in this course.');

  if (mode === 'delete') await prisma.exam.delete({ where: { id: exam.id } });
  else await prisma.exam.update({ where: { id: exam.id }, data: { course_id: null } });
  bust('exam:' + exam.id);
  return { ok: true };
}

async function addCourseGame(courseId, userId, fac, data) {
  const course = await requireCourse(courseId, fac, userId);
  const title = String(data?.title || '').trim().slice(0, 140);
  if (!title) throw httpErr(400, 'Game title is required.');

  return prisma.courseGame.create({
    data: {
      course_id: course.id, title,
      game_type: GAME_TYPES.has(data?.game_type) ? data.game_type : 'robot_maze',
      topic: data?.topic ? String(data.topic).trim().slice(0, 60) : null,
      difficulty: Math.min(3, Math.max(1, Number(data?.difficulty) || 1)),
      level_range: data?.level_range ? String(data.level_range).trim().slice(0, 60) : null,
      description: data?.description ? String(data.description).trim().slice(0, 2000) : null,
      due_date: data?.due_date ? parseDate(data.due_date, true) : null,
      active: data?.active !== undefined ? Boolean(data.active) : true,
      created_by: userId
    }
  });
}

async function updateCourseGame(courseId, gameId, fac, userId, data) {
  const course = await requireCourse(courseId, fac, userId);
  const existing = await prisma.courseGame.findFirst({ where: { id: Number(gameId), course_id: course.id }, select: { id: true } });
  if (!existing) throw httpErr(404, 'Game not found in this course.');

  const patch = {};
  if (data.title !== undefined) {
    const t = String(data.title || '').trim().slice(0, 140);
    if (!t) throw httpErr(400, 'Game title cannot be empty.');
    patch.title = t;
  }
  if (GAME_TYPES.has(data.game_type)) patch.game_type = data.game_type;
  if (data.topic !== undefined) patch.topic = data.topic ? String(data.topic).trim().slice(0, 60) : null;
  if (data.difficulty !== undefined) patch.difficulty = Math.min(3, Math.max(1, Number(data.difficulty) || 1));
  if (data.level_range !== undefined) patch.level_range = data.level_range ? String(data.level_range).trim().slice(0, 60) : null;
  if (data.description !== undefined) patch.description = data.description ? String(data.description).trim().slice(0, 2000) : null;
  if (data.due_date !== undefined) patch.due_date = data.due_date ? parseDate(data.due_date, true) : null;
  if (data.active !== undefined) patch.active = Boolean(data.active);

  return prisma.courseGame.update({ where: { id: existing.id }, data: patch });
}

async function deleteCourseGame(courseId, gameId, fac, userId) {
  const course = await requireCourse(courseId, fac, userId);
  const existing = await prisma.courseGame.findFirst({ where: { id: Number(gameId), course_id: course.id }, select: { id: true } });
  if (!existing) throw httpErr(404, 'Game not found in this course.');
  await prisma.courseGame.delete({ where: { id: existing.id } });
  return { ok: true };
}

async function addRemedialPlan(courseId, userId, fac, data) {
  const course = await requireCourse(courseId, fac, userId);
  const title = String(data?.title || '').trim().slice(0, 140);
  if (!title) throw httpErr(400, 'Remedial plan title is required.');

  const targetTopic = data?.target_topic ? String(data.target_topic).trim().slice(0, 80) : null;
  let requiredCount = Math.max(1, Math.min(500, Number(data?.required_count ?? 5) || 5));

  if (targetTopic) {
    const [allTopics, bankItems] = await Promise.all([
      studentService.getAllTopics(),
      studentService.summaryItemsForClass(course.class_id ?? 'all')
    ]);
    const matched = resolveTopic(targetTopic, allTopics);
    if (matched) {
      const avail = bankItems.filter((it) => it.topic === matched.id).length;
      if (avail > 0 && requiredCount > avail) {
        throw httpErr(400, `Only ${avail} question(s) are available in ${matched.name}. Enter ${avail} or fewer.`);
      }
    }
  }

  return prisma.remedialPlan.create({
    data: {
      course_id: course.id, title,
      target_topic: data?.target_topic ? String(data.target_topic).trim().slice(0, 80) : null,
      target_topic: targetTopic,
      description: data?.description ? String(data.description).trim().slice(0, 2000) : null,
      action_items: parseActionItems(data?.action_items),
      target_student_ids: Array.isArray(data?.target_student_ids) ? [...new Set(data.target_student_ids.map(String).filter(Boolean))] : [],
      required_count: requiredCount,
      threshold_pct: Math.min(100, Math.max(0, Number(data?.threshold_pct ?? 50) || 50)),
      due_date: data?.due_date ? parseDate(data.due_date, true) : null,
      status: PLAN_STATUSES.has(data?.status) ? data.status : 'active',
      created_by: userId
    }
  });
}

async function updateRemedialPlan(courseId, planId, fac, userId, data) {
  const course = await requireCourse(courseId, fac, userId);
  const existing = await prisma.remedialPlan.findFirst({ where: { id: Number(planId), course_id: course.id }, select: { id: true } });
  if (!existing) throw httpErr(404, 'Remedial plan not found in this course.');

  const patch = {};
  if (data.title !== undefined) {
    const t = String(data.title || '').trim().slice(0, 140);
    if (!t) throw httpErr(400, 'Remedial plan title cannot be empty.');
    patch.title = t;
  }
  if (data.target_topic !== undefined) patch.target_topic = data.target_topic ? String(data.target_topic).trim().slice(0, 80) : null;
  if (data.description !== undefined) patch.description = data.description ? String(data.description).trim().slice(0, 2000) : null;
  if (data.action_items !== undefined) patch.action_items = parseActionItems(data.action_items);
  if (Array.isArray(data.target_student_ids)) patch.target_student_ids = [...new Set(data.target_student_ids.map(String).filter(Boolean))];
  if (data.required_count !== undefined) patch.required_count = Math.max(1, Math.min(500, Number(data.required_count) || 1));
  if (data.threshold_pct !== undefined) patch.threshold_pct = Math.min(100, Math.max(0, Number(data.threshold_pct) || 50));
  if (data.due_date !== undefined) patch.due_date = data.due_date ? parseDate(data.due_date, true) : null;
  if (PLAN_STATUSES.has(data.status)) patch.status = data.status;

  return prisma.remedialPlan.update({ where: { id: existing.id }, data: patch });
}

async function deleteRemedialPlan(courseId, planId, fac, userId) {
  const course = await requireCourse(courseId, fac, userId);
  const existing = await prisma.remedialPlan.findFirst({ where: { id: Number(planId), course_id: course.id }, select: { id: true } });
  if (!existing) throw httpErr(404, 'Remedial plan not found in this course.');
  await prisma.remedialPlan.delete({ where: { id: existing.id } });
  return { ok: true };
}

/**
 * Student-facing courses: strictly hides courses after their end_date (Course End rule).
 * Students only see active/upcoming courses' labs, marks, remedial plans, and tests.
 */
async function listStudentCourses(userId, classId) {
  const now = new Date();
  const classScope = classId == null ? { class_id: null } : { OR: [{ class_id: null }, { class_id: Number(classId) }] };

  const [courses, myProgress, allTopics, bankItems] = await Promise.all([
    prisma.course.findMany({
      where: { AND: [classScope, { end_date: { gte: now } }] },
      orderBy: [{ start_date: 'asc' }],
      include: {
        class: { select: { id: true, code: true, name: true } },
        exams: {
          orderBy: { opens_at: 'desc' },
          select: {
            id: true, title: true, opens_at: true, closes_at: true, duration_min: true,
            attempts: {
              where: { user_id: userId },
              select: { status: true, score: true, max_score: true, submitted_at: true }
            }
          }
        },
        games: { where: { active: true }, orderBy: { created_at: 'desc' } },
        remedial_plans: { where: { status: { not: 'draft' } }, orderBy: { created_at: 'desc' } },
        syllabus_items: { orderBy: [{ order_index: 'asc' }, { id: 'asc' }] },
        videos: {
          where: { active: true },
          orderBy: { created_at: 'desc' },
          include: { progress: { where: { user_id: userId } } }
        }
      }
    }),
    prisma.progress.findUnique({ where: { user_id: userId }, select: { completed: true } }),
    studentService.getAllTopics(),
    studentService.summaryItemsForClass(classId ?? null)
  ]);

  const completed = myProgress?.completed || [];
  const ts = now.getTime();
  return courses.map((c) => {
    const visiblePlans = c.remedial_plans.filter(
      (p) => !p.target_student_ids?.length || p.target_student_ids.includes(userId)
    );
    return {
      id: c.id,
      code: c.code,
      name: c.name,
      semester: c.semester,
      description: c.description || '',
      start_date: c.start_date,
      end_date: c.end_date,
      status: courseStatus(c.start_date, c.end_date, ts),
      class: c.class || null,
      tests: c.exams.map((ex) => {
        const a = ex.attempts?.[0];
        return {
          id: ex.id, title: ex.title, opens_at: ex.opens_at, closes_at: ex.closes_at, duration_min: ex.duration_min,
          status: a?.status || examStatus(ex.opens_at, ex.closes_at, ts),
          score: a?.score ?? null, max_score: a?.max_score ?? null, submitted_at: a?.submitted_at ?? null
        };
      }),
      labs: c.games.map((g) => {
        const matched = resolveTopic(g.topic, allTopics);
        const levelRange = g.level_range || 'Levels 1–10';
        return {
          id: g.id, title: g.title, game_type: 'robot_maze', topic: g.topic || '',
          resolved_topic_id: matched?.id || null,
          difficulty: g.difficulty, level_range: levelRange, description: g.description || '', due_date: g.due_date,
          my_progress: calcMazeProgress(completed, levelRange)
        };
      }),
      remedial_plans: visiblePlans.map((p) => {
        const matched = resolveTopic(p.target_topic, allTopics);
        const topicItemIds = matched ? bankItems.filter((it) => it.topic === matched.id).map((it) => it.id) : [];
        return {
          id: p.id, title: p.title, target_topic: p.target_topic || '',
          resolved_topic_id: matched?.id || null, resolved_topic_name: matched?.name || null,
          description: p.description || '', action_items: parseActionItems(p.action_items),
          required_count: p.required_count ?? 5, threshold_pct: p.threshold_pct, due_date: p.due_date, status: p.status,
          my_progress: calcTopicProgress(completed, topicItemIds, p.required_count)
        };
      }),
      syllabus: (c.syllabus_items || []).map((s) => ({
        id: s.id,
        unit: s.unit,
        title: s.title,
        topic_id: s.topic_id || null,
        description: s.description || '',
        covered: Boolean(s.covered),
        covered_at: s.covered_at
      })),
      syllabus_summary: {
        total: (c.syllabus_items || []).length,
        covered: (c.syllabus_items || []).filter((s) => s.covered).length,
        pct: (c.syllabus_items || []).length
          ? Math.round(((c.syllabus_items || []).filter((s) => s.covered).length / c.syllabus_items.length) * 100)
          : 0
      },
      videos: (c.videos || []).map((v) => {
        const p = v.progress?.[0];
        return {
          id: v.id,
          title: v.title,
          description: v.description || '',
          url: v.url,
          duration_sec: v.duration_sec,
          topic: v.topic || '',
          created_at: v.created_at,
          my_progress: {
            watched_sec: p?.watched_sec || 0,
            pct: p?.pct || 0,
            completed: Boolean(p?.completed),
            last_watched_at: p?.last_watched_at || null
          }
        };
      })
    };
  });
}

async function toggleStudentRemedialStep(planId, userId, classId, index, done) {
  const plan = await prisma.remedialPlan.findUnique({
    where: { id: Number(planId) },
    include: { course: { select: { id: true, class_id: true, end_date: true } } }
  });
  if (!plan || plan.status === 'draft') throw httpErr(404, 'Remedial plan not found.');
  if (plan.course.class_id != null && Number(plan.course.class_id) !== Number(classId)) {
    throw httpErr(403, 'You do not have access to this remedial plan.');
  }
  if (Date.now() > new Date(plan.course.end_date).getTime()) {
    throw httpErr(403, 'This course has ended.');
  }
  if (plan.target_student_ids?.length && !plan.target_student_ids.includes(userId)) {
    throw httpErr(403, 'This remedial plan is not assigned to you.');
  }

  // Server-side lock: student must solve required_count problems in target_topic before marking steps
  if (plan.target_topic) {
    const [allTopics, bankItems, myProg] = await Promise.all([
      studentService.getAllTopics(),
      studentService.summaryItemsForClass(classId ?? null),
      prisma.progress.findUnique({ where: { user_id: userId }, select: { completed: true } })
    ]);
    const matched = resolveTopic(plan.target_topic, allTopics);
    if (matched) {
      const topicItemIds = bankItems.filter((it) => it.topic === matched.id).map((it) => it.id);
      const prog = calcTopicProgress(myProg?.completed || [], topicItemIds, plan.required_count);
      if (!prog.unlocked) {
        throw httpErr(
          403,
          `Locked: solve ${prog.remaining} more problem(s) in ${matched.name} first (${prog.solved}/${prog.required} solved).`
        );
      }
    }
  }

  const items = parseActionItems(plan.action_items);
  const idx = Number(index);
  if (!Number.isInteger(idx) || idx < 0 || idx >= items.length) {
    throw httpErr(400, 'Invalid action step index.');
  }
  items[idx] = { ...items[idx], done: Boolean(done) };

  const updated = await prisma.remedialPlan.update({
    where: { id: plan.id },
    data: { action_items: items }
  });
  return { ok: true, id: updated.id, action_items: items, status: updated.status };
}

async function getStudentCourseDetail(courseId, userId, classId) {
  const course = await prisma.course.findUnique({
    where: { id: Number(courseId) },
    select: { id: true, class_id: true, end_date: true }
  });
  if (!course) throw httpErr(404, 'Course not found.');
  if (course.class_id != null && Number(course.class_id) !== Number(classId)) {
    throw httpErr(403, 'You are not enrolled in this course.');
  }
  if (Date.now() > new Date(course.end_date).getTime()) {
    throw httpErr(403, 'This course has ended. Its lab, marks, remedial plans, and finished tests are archived for faculty.');
  }
  const active = await listStudentCourses(userId, classId);
  const found = active.find((c) => c.id === course.id);
  if (!found) throw httpErr(404, 'Course not found.');
  return found;
}

module.exports = {
  listCourses, createCourse, updateCourse, deleteCourse, getCourseDetail,
  addCourseTest, updateCourseTest, removeCourseTest,
  addCourseGame, updateCourseGame, deleteCourseGame,
  addRemedialPlan, updateRemedialPlan, deleteRemedialPlan,
  listStudentCourses, getStudentCourseDetail, toggleStudentRemedialStep
};
