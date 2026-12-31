'use strict';
const prisma = require('../../db/prisma');
const { decryptField } = require('../../utils/crypto');

const httpErr = (status, msg) => Object.assign(new Error(msg), { status });

function hasClassAccess(fac, classId) {
  if (!fac?.ok) return false;
  if (fac.admin) return true;
  if (classId === null || classId === undefined || classId === '') return false;
  return Array.isArray(fac.classes) && fac.classes.includes(Number(classId));
}

function validateUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) throw httpErr(400, 'Video URL is required.');
  try {
    const u = new URL(s);
    if (!['http:', 'https:'].includes(u.protocol)) throw new Error('bad');
    return u.toString().slice(0, 500);
  } catch {
    throw httpErr(400, 'Provide a valid http:// or https:// video URL (YouTube, Vimeo, or direct MP4).');
  }
}

// =========================================================================
// 1. VIDEOS & STUDENT WATCH PROGRESS
// =========================================================================
async function listFacultyVideos(fac, filters = {}) {
  const where = { active: true };
  if (filters.course_id && filters.course_id !== 'all') {
    const cid = Number(filters.course_id);
    if (!Number.isInteger(cid) || cid <= 0) throw httpErr(400, 'Invalid course_id');
    where.course_id = cid;
  }
  if (filters.class_id && filters.class_id !== 'all') {
    const clid = Number(filters.class_id);
    if (!Number.isInteger(clid) || clid <= 0) throw httpErr(400, 'Invalid class_id');
    if (!hasClassAccess(fac, clid)) throw httpErr(403, 'You do not have access to this section.');
    where.OR = [{ class_id: clid }, { class_id: null }];
  } else if (!fac.admin) {
    where.class_id = { in: fac.classes || [] };
  }

  const [videos, students] = await Promise.all([
    prisma.videoLesson.findMany({
      where,
      orderBy: { created_at: 'desc' },
      include: {
        class: { select: { id: true, code: true, name: true } },
        course: { select: { id: true, code: true, name: true } },
        progress: true
      }
    }),
    prisma.user.findMany({
      where: {
        role: 'student',
        active: true,
        ...(filters.class_id && filters.class_id !== 'all'
          ? { class_id: Number(filters.class_id) }
          : !fac.admin
            ? { class_id: { in: fac.classes || [] } }
            : {})
      },
      orderBy: { reg_no: 'asc' },
      select: { id: true, reg_no: true, display_name: true, class_id: true }
    })
  ]);

  const formatted = videos.map((v) => {
    const scopedStudents = v.class_id
      ? students.filter((s) => s.class_id === v.class_id)
      : students;
    const progMap = new Map(v.progress.map((p) => [p.user_id, p]));
    const student_progress = scopedStudents.map((s) => {
      const p = progMap.get(s.id);
      return {
        id: s.id,
        reg_no: s.reg_no,
        name: decryptField(s.display_name) || s.reg_no,
        watched_sec: p?.watched_sec || 0,
        pct: p?.pct || 0,
        completed: Boolean(p?.completed),
        last_watched_at: p?.last_watched_at || null
      };
    });
    const watched_count = student_progress.filter((s) => s.pct > 0 || s.watched_sec > 0).length;
    const completed_count = student_progress.filter((s) => s.completed).length;
    const avg_pct = student_progress.length
      ? Math.round(student_progress.reduce((sum, s) => sum + s.pct, 0) / student_progress.length)
      : 0;

    return {
      id: v.id,
      title: v.title,
      description: v.description || '',
      url: v.url,
      duration_sec: v.duration_sec,
      topic: v.topic || '',
      course_id: v.course_id,
      course: v.course,
      class_id: v.class_id,
      class: v.class,
      created_at: v.created_at,
      total_students: student_progress.length,
      watched_count,
      completed_count,
      avg_pct,
      student_progress
    };
  });

  return {
    videos: formatted,
    summary: {
      total_videos: formatted.length,
      total_completions: formatted.reduce((s, v) => s + v.completed_count, 0),
      avg_completion_pct: formatted.length
        ? Math.round(formatted.reduce((s, v) => s + v.avg_pct, 0) / formatted.length)
        : 0
    }
  };
}

async function createVideo(userId, fac, data = {}) {
  const title = String(data.title || '').trim().slice(0, 160);
  if (title.length < 2) throw httpErr(400, 'Video title must be at least 2 characters.');
  const url = validateUrl(data.url);

  let courseId = null;
  let classId = data.class_id !== undefined && data.class_id !== null && data.class_id !== '' ? Number(data.class_id) : null;

  if (data.course_id !== undefined && data.course_id !== null && data.course_id !== '') {
    courseId = Number(data.course_id);
    if (!Number.isInteger(courseId) || courseId <= 0) throw httpErr(400, 'Invalid course_id.');
    const course = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true, class_id: true } });
    if (!course) throw httpErr(404, 'Course not found.');
    if (!hasClassAccess(fac, course.class_id)) throw httpErr(403, 'You do not have access to this course.');
    if (classId === null && course.class_id !== null) classId = course.class_id;
  }

  if (classId !== null) {
    if (!Number.isInteger(classId) || classId <= 0) throw httpErr(400, 'Invalid section id.');
    if (!hasClassAccess(fac, classId)) throw httpErr(403, 'You do not have access to this section.');
  } else if (!fac.admin) {
    throw httpErr(403, 'Co-faculty must select one of their assigned sections or courses.');
  }

  const duration_sec = Math.max(0, Math.min(36000, Math.round(Number(data.duration_sec) || 0)));

  return prisma.videoLesson.create({
    data: {
      title,
      description: data.description ? String(data.description).trim().slice(0, 2000) : null,
      url,
      duration_sec,
      topic: data.topic ? String(data.topic).trim().slice(0, 60) : null,
      course_id: courseId,
      class_id: classId,
      created_by: userId
    },
    include: {
      class: { select: { id: true, code: true, name: true } },
      course: { select: { id: true, code: true, name: true } }
    }
  });
}

async function updateVideo(videoId, fac, data = {}) {
  const id = Number(videoId);
  if (!Number.isInteger(id) || id <= 0) throw httpErr(400, 'Invalid video id.');
  const existing = await prisma.videoLesson.findUnique({ where: { id }, select: { id: true, class_id: true } });
  if (!existing) throw httpErr(404, 'Video lesson not found.');
  if (!hasClassAccess(fac, existing.class_id)) throw httpErr(403, 'You do not have access to this video lesson.');

  const patch = {};
  if (data.title !== undefined) {
    const title = String(data.title || '').trim().slice(0, 160);
    if (title.length < 2) throw httpErr(400, 'Video title must be at least 2 characters.');
    patch.title = title;
  }
  if (data.url !== undefined) {
    patch.url = validateUrl(data.url);
  }
  if (data.topic !== undefined) {
    patch.topic = data.topic ? String(data.topic).trim().slice(0, 60) : null;
  }
  if (data.description !== undefined) {
    patch.description = data.description ? String(data.description).trim().slice(0, 2000) : null;
  }
  if (data.course_id !== undefined) {
    if (data.course_id === null || data.course_id === '') {
      patch.course_id = null;
    } else {
      const courseId = Number(data.course_id);
      if (!Number.isInteger(courseId) || courseId <= 0) throw httpErr(400, 'Invalid course_id.');
      const course = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true, class_id: true } });
      if (!course) throw httpErr(404, 'Course not found.');
      if (!hasClassAccess(fac, course.class_id)) throw httpErr(403, 'You do not have access to this course.');
      patch.course_id = courseId;
    }
  }
  if (data.class_id !== undefined) {
    if (data.class_id === null || data.class_id === '') {
      if (!fac.admin) throw httpErr(403, 'Co-faculty must keep the video assigned to a section.');
      patch.class_id = null;
    } else {
      const classId = Number(data.class_id);
      if (!Number.isInteger(classId) || classId <= 0) throw httpErr(400, 'Invalid section id.');
      if (!hasClassAccess(fac, classId)) throw httpErr(403, 'You do not have access to this section.');
      patch.class_id = classId;
    }
  }

  return prisma.videoLesson.update({
    where: { id },
    data: patch,
    include: {
      class: { select: { id: true, code: true, name: true } },
      course: { select: { id: true, code: true, name: true } }
    }
  });
}

async function deleteVideo(videoId, fac) {
  const id = Number(videoId);
  if (!Number.isInteger(id) || id <= 0) throw httpErr(400, 'Invalid video id.');
  const existing = await prisma.videoLesson.findUnique({ where: { id }, select: { id: true, class_id: true } });
  if (!existing) throw httpErr(404, 'Video lesson not found.');
  if (!hasClassAccess(fac, existing.class_id)) throw httpErr(403, 'You do not have access to this video lesson.');
  await prisma.videoLesson.delete({ where: { id } });
  return { ok: true };
}

async function listStudentVideos(user, courseIdFilter = null) {
  const now = new Date();
  const classScope = user.cls != null
    ? { OR: [{ class_id: null }, { class_id: Number(user.cls) }] }
    : { class_id: null };

  const where = {
    active: true,
    AND: [
      classScope,
      { OR: [{ course_id: null }, { course: { end_date: { gte: now } } }] }
    ]
  };
  if (courseIdFilter) where.course_id = Number(courseIdFilter);

  const videos = await prisma.videoLesson.findMany({
    where,
    orderBy: { created_at: 'desc' },
    include: {
      course: { select: { id: true, code: true, name: true } },
      progress: { where: { user_id: user.id } }
    }
  });

  return videos.map((v) => {
    const p = v.progress[0];
    return {
      id: v.id,
      title: v.title,
      description: v.description || '',
      url: v.url,
      duration_sec: v.duration_sec,
      topic: v.topic || '',
      course_id: v.course_id,
      course: v.course,
      created_at: v.created_at,
      my_progress: {
        watched_sec: p?.watched_sec || 0,
        pct: p?.pct || 0,
        completed: Boolean(p?.completed),
        last_watched_at: p?.last_watched_at || null
      }
    };
  });
}

async function recordStudentVideoProgress(user, videoId, data = {}) {
  const id = Number(videoId);
  if (!Number.isInteger(id) || id <= 0) throw httpErr(400, 'Invalid video id.');
  const now = new Date();
  const video = await prisma.videoLesson.findUnique({
    where: { id },
    include: { course: { select: { end_date: true } } }
  });
  if (!video || !video.active) throw httpErr(404, 'Video lesson not found.');
  if (video.class_id !== null && Number(video.class_id) !== Number(user.cls)) {
    throw httpErr(403, 'You do not have access to this video lesson.');
  }
  if (video.course && new Date(video.course.end_date) < now) {
    throw httpErr(403, 'This course has ended.');
  }

  const existing = await prisma.videoProgress.findUnique({
    where: { video_id_user_id: { video_id: id, user_id: user.id } }
  });

  const reportedDuration = Math.max(0, Math.min(36000, Math.round(Number(data.duration_sec) || 0)));
  const effectiveDuration = reportedDuration > 0 ? reportedDuration : video.duration_sec;

  // Backfill actual video duration reported by the embedded player if not stored yet
  if (reportedDuration > 0 && video.duration_sec === 0) {
    await prisma.videoLesson.update({ where: { id }, data: { duration_sec: reportedDuration } }).catch(() => {});
  }

  let watched_sec = Math.max(0, Math.round(Number(data.watched_sec) || 0));
  if (effectiveDuration > 0) watched_sec = Math.min(effectiveDuration, watched_sec);
  let pct = data.pct !== undefined ? Math.max(0, Math.min(100, Math.round(Number(data.pct) || 0))) : null;
  if (effectiveDuration > 0) {
    pct = Math.min(100, Math.round((watched_sec / effectiveDuration) * 100));
  }
  if (data.completed === true && (effectiveDuration === 0 || watched_sec >= Math.floor(effectiveDuration * 0.85))) {
    pct = 100;
  }

  const finalSec = Math.max(existing?.watched_sec || 0, watched_sec);
  const finalPct = effectiveDuration > 0
    ? Math.max(existing?.pct || 0, Math.min(100, Math.round((finalSec / effectiveDuration) * 100)))
    : Math.max(existing?.pct || 0, pct ?? 0);
  const completed = Boolean(existing?.completed || finalPct >= 85);

  const saved = await prisma.videoProgress.upsert({
    where: { video_id_user_id: { video_id: id, user_id: user.id } },
    create: { video_id: id, user_id: user.id, watched_sec: finalSec, pct: finalPct, completed, last_watched_at: now },
    update: { watched_sec: finalSec, pct: finalPct, completed, last_watched_at: now }
  });

  return {
    video_id: saved.video_id,
    duration_sec: effectiveDuration,
    watched_sec: saved.watched_sec,
    pct: saved.pct,
    completed: saved.completed,
    last_watched_at: saved.last_watched_at
  };
}

// =========================================================================
// 2. COURSE SYLLABUS (MARK TOPICS COVERED, STUDENT VIEW BY COURSE)
// =========================================================================
async function requireCourseForFaculty(courseId, fac) {
  const id = Number(courseId);
  if (!Number.isInteger(id) || id <= 0) throw httpErr(400, 'Invalid course id.');
  const course = await prisma.course.findUnique({
    where: { id },
    include: { class: { select: { id: true, code: true, name: true } } }
  });
  if (!course) throw httpErr(404, 'Course not found.');
  if (!hasClassAccess(fac, course.class_id)) throw httpErr(403, 'You do not have access to this course.');
  return course;
}

function summarizeSyllabus(items) {
  const total = items.length;
  const covered = items.filter((i) => i.covered).length;
  return { total, covered, pct: total ? Math.round((covered / total) * 100) : 0 };
}

async function listFacultySyllabus(fac, filters = {}) {
  const where = {};
  if (filters.class_id && filters.class_id !== 'all') {
    const clid = Number(filters.class_id);
    if (!Number.isInteger(clid) || clid <= 0) throw httpErr(400, 'Invalid class_id');
    if (!hasClassAccess(fac, clid)) throw httpErr(403, 'You do not have access to this section.');
    where.class_id = clid;
  } else if (!fac.admin) {
    where.class_id = { in: fac.classes || [] };
  }

  const courses = await prisma.course.findMany({
    where,
    orderBy: [{ start_date: 'desc' }, { id: 'desc' }],
    include: {
      class: { select: { id: true, code: true, name: true } },
      syllabus_items: { orderBy: [{ order_index: 'asc' }, { id: 'asc' }] }
    }
  });

  return {
    courses: courses.map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      semester: c.semester,
      class: c.class,
      summary: summarizeSyllabus(c.syllabus_items),
      items: c.syllabus_items
    }))
  };
}

async function addSyllabusItem(courseId, fac, data = {}) {
  const course = await requireCourseForFaculty(courseId, fac);
  const existingCount = await prisma.courseSyllabusItem.count({ where: { course_id: course.id } });

  const bulk = Array.isArray(data.items) ? data.items : [data];
  const created = [];
  let idx = existingCount;

  for (const entry of bulk) {
    const title = String(entry?.title || '').trim().slice(0, 160);
    if (title.length < 2) throw httpErr(400, 'Syllabus topic title must be at least 2 characters.');
    const item = await prisma.courseSyllabusItem.create({
      data: {
        course_id: course.id,
        topic_id: entry.topic_id ? String(entry.topic_id).trim().slice(0, 60) : null,
        title,
        unit: String(entry.unit || 'Unit 1').trim().slice(0, 60) || 'Unit 1',
        description: entry.description ? String(entry.description).trim().slice(0, 1000) : null,
        covered: Boolean(entry.covered),
        covered_at: entry.covered ? new Date() : null,
        order_index: idx++
      }
    });
    created.push(item);
  }

  const all = await prisma.courseSyllabusItem.findMany({
    where: { course_id: course.id },
    orderBy: [{ order_index: 'asc' }, { id: 'asc' }]
  });
  return { created, items: all, summary: summarizeSyllabus(all) };
}

async function updateSyllabusItem(courseId, itemId, fac, data = {}) {
  const course = await requireCourseForFaculty(courseId, fac);
  const id = Number(itemId);
  if (!Number.isInteger(id) || id <= 0) throw httpErr(400, 'Invalid syllabus item id.');
  const existing = await prisma.courseSyllabusItem.findFirst({ where: { id, course_id: course.id } });
  if (!existing) throw httpErr(404, 'Syllabus item not found.');

  const patch = {};
  if (data.title !== undefined) {
    const t = String(data.title || '').trim().slice(0, 160);
    if (t.length < 2) throw httpErr(400, 'Title must be at least 2 characters.');
    patch.title = t;
  }
  if (data.unit !== undefined) patch.unit = String(data.unit || 'Unit 1').trim().slice(0, 60) || 'Unit 1';
  if (data.description !== undefined) patch.description = data.description ? String(data.description).trim().slice(0, 1000) : null;
  if (data.topic_id !== undefined) patch.topic_id = data.topic_id ? String(data.topic_id).trim().slice(0, 60) : null;
  if (data.covered !== undefined) {
    patch.covered = Boolean(data.covered);
    patch.covered_at = patch.covered ? (existing.covered_at || new Date()) : null;
  }

  const updated = await prisma.courseSyllabusItem.update({ where: { id }, data: patch });
  const all = await prisma.courseSyllabusItem.findMany({
    where: { course_id: course.id },
    orderBy: [{ order_index: 'asc' }, { id: 'asc' }]
  });
  return { item: updated, items: all, summary: summarizeSyllabus(all) };
}

async function deleteSyllabusItem(courseId, itemId, fac) {
  const course = await requireCourseForFaculty(courseId, fac);
  const id = Number(itemId);
  if (!Number.isInteger(id) || id <= 0) throw httpErr(400, 'Invalid syllabus item id.');
  const existing = await prisma.courseSyllabusItem.findFirst({ where: { id, course_id: course.id } });
  if (!existing) throw httpErr(404, 'Syllabus item not found.');
  await prisma.courseSyllabusItem.delete({ where: { id } });
  return { ok: true };
}

async function getStudentCourseSyllabus(user, courseId) {
  const id = Number(courseId);
  if (!Number.isInteger(id) || id <= 0) throw httpErr(400, 'Invalid course id.');
  const now = new Date();
  const course = await prisma.course.findUnique({
    where: { id },
    include: { syllabus_items: { orderBy: [{ order_index: 'asc' }, { id: 'asc' }] } }
  });
  if (!course) throw httpErr(404, 'Course not found.');
  if (course.class_id !== null && Number(course.class_id) !== Number(user.cls)) {
    throw httpErr(403, 'You do not have access to this course.');
  }
  if (new Date(course.end_date) < now) {
    throw httpErr(403, 'This course has ended.');
  }
  return {
    course: { id: course.id, code: course.code, name: course.name, semester: course.semester },
    items: course.syllabus_items,
    summary: summarizeSyllabus(course.syllabus_items)
  };
}

module.exports = {
  listFacultyVideos,
  createVideo,
  updateVideo,
  deleteVideo,
  listStudentVideos,
  recordStudentVideoProgress,
  listFacultySyllabus,
  addSyllabusItem,
  updateSyllabusItem,
  deleteSyllabusItem,
  getStudentCourseSyllabus,
  summarizeSyllabus
};
