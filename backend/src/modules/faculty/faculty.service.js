'use strict';
const prisma = require('../../db/prisma');
const studentService = require('../student/student.service');
const socialService = require('../social/social.service');
const { bust } = require('../../db/cache');

async function getOverview(cls) {
  const [rows, comp, questions, topics, tracks] = await Promise.all([
    socialService.getClassBoard(cls),
    prisma.progress.findMany({ select: { user_id: true, completed: true } }),
    studentService.itemsForClass(cls),
    studentService.getAllTopics(),
    studentService.getAllTracks()
  ]);

  const solveCount = {};
  const studentsSet = new Set(rows.map((r) => r.user_id));
  for (const p of comp) {
    if (studentsSet.has(p.user_id)) {
      for (const id of p.completed || []) {
        solveCount[id] = (solveCount[id] || 0) + 1;
      }
    }
  }

  const perStudent = Object.fromEntries(comp.map((p) => [p.user_id, (p.completed || []).filter((c) => !c.startsWith('daily-'))]));

  return {
    students: rows.map((r) => ({
      id: r.user_id,
      reg_no: r.reg_no,
      name: r.display_name,
      class_id: r.class_id,
      xp: r.xp,
      solved: r.solved,
      attempts: r.attempts,
      streak: r.streak,
      best_streak: r.best_streak,
      lastSeen: r.last_seen,
      lastActive: r.last_active_date,
      online: r.online,
      rank: r.rank,
      completed: perStudent[r.user_id] || []
    })),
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
  return { ok: true };
}

module.exports = {
  getOverview,
  getFacultyQuestions,
  createQuestion,
  deleteQuestion,
  createTopic,
  deleteTopic
};
