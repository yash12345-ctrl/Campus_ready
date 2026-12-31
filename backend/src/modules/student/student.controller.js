'use strict';
const crypto = require('crypto');
const prisma = require('../../db/prisma');
const { xpFor } = require('../../config/constants');
const { today } = require('../../utils/validators');
const { bust } = require('../../db/cache');
const studentService = require('./student.service');
const authService = require('../auth/auth.service');
const socialService = require('../social/social.service');
const compiler = require('../compiler/compiler.service');
const courseService = require('../faculty/course.service');
const announcementService = require('../faculty/announcement.service');
const codingProfileService = require('../faculty/codingProfile.service');
const contentService = require('../faculty/content.service');

function sendJsonWithEtag(req, res, payload, cacheControl = 'private, no-cache') {
  const body = JSON.stringify(payload);
  const etag = `W/"${crypto.createHash('sha256').update(body).digest('base64url').slice(0, 27)}"`;

  res.set({
    'Cache-Control': cacheControl,
    ETag: etag,
    Vary: 'Authorization, Accept-Encoding'
  });

  const inm = String(req.headers['if-none-match'] || '').trim();
  if (inm) {
    const tags = inm.split(',').map((t) => t.trim());
    if (tags.includes('*') || tags.includes(etag) || tags.includes(etag.replace(/^W\//, ''))) {
      return res.status(304).end();
    }
  }

  res.type('application/json').send(body);
}

async function getBank(req, res) {
  try {
    const isSummary = req.query.summary === '1' || req.query.summary === 'true';
    const [tracks, topics, items, dailyStatus] = await Promise.all([
      studentService.getAllTracks(),
      studentService.getAllTopics(),
      isSummary
        ? studentService.summaryItemsForClass(req.user.cls)
        : studentService.publicItemsForClass(req.user.cls),
      studentService.getDailyChallengeForUser(req.user.id, req.user.cls)
    ]);

    sendJsonWithEtag(req, res, {
      tracks,
      topics,
      items,
      summary: isSummary,
      languages: compiler.LANGUAGE_LIST,
      daily: dailyStatus.questionId,
      dailyStatus,
      date: dailyStatus.date || today()
    });
  } catch (err) {
    console.error('getBank error:', err);
    res.status(500).json({ error: 'Failed to load question bank' });
  }
}

async function getStudentBootstrap(req, res) {
  try {
    const now = new Date();
    const classScope =
      req.user.cls === null || req.user.cls === undefined
        ? { class_id: null }
        : { OR: [{ class_id: null }, { class_id: req.user.cls }] };
    const examFilter = {
      AND: [
        classScope,
        { OR: [{ course_id: null }, { course: { end_date: { gte: now } } }] }
      ]
    };

    const [user, progressRow, tracks, topics, items, boardRows, exams, examAttempts] =
      await Promise.all([
        authService.getMe(req.user.id),
        prisma.progress.findUnique({
          where: { user_id: req.user.id },
          select: {
            xp: true,
            completed: true,
            attempts: true,
            streak: true,
            best_streak: true,
            last_active_date: true
          }
        }),
        studentService.getAllTracks(),
        studentService.getAllTopics(),
        studentService.summaryItemsForClass(req.user.cls),
        socialService.getClassBoard(req.user.cls),
        prisma.exam.findMany({
          where: examFilter,
          select: {
            id: true,
            title: true,
            instructions: true,
            opens_at: true,
            closes_at: true,
            duration_min: true,
            config: true
          },
          orderBy: { opens_at: 'desc' },
          take: 10
        }),
        prisma.examAttempt.findMany({
          where: { user_id: req.user.id },
          select: {
            exam_id: true,
            status: true,
            deadline: true,
            score: true,
            max_score: true,
            submitted_at: true
          }
        })
      ]);

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const progress = progressRow || {
      xp: 0,
      completed: [],
      attempts: 0,
      streak: 0,
      best_streak: 0
    };

    // Pass already-fetched progressRow to avoid a duplicate DB query
    const dailyStatus = await studentService.getDailyChallengeForUser(
      req.user.id,
      req.user.cls,
      progressRow
    );

    const meRow = boardRows.find((r) => r.user_id === req.user.id);
    const attMap = new Map(examAttempts.map((a) => [a.exam_id, a]));
    const formattedExams = exams.map((e) => {
      const a = attMap.get(e.id);
      return {
        id: e.id,
        title: e.title,
        instructions: e.instructions,
        opens_at: e.opens_at,
        closes_at: e.closes_at,
        duration_min: e.duration_min,
        status:
          a?.status ||
          (now < new Date(e.opens_at)
            ? 'upcoming'
            : now > new Date(e.closes_at)
              ? 'closed'
              : 'open'),
        score: a?.score,
        max_score: a?.max_score,
        submitted_at: a?.submitted_at
      };
    });

    sendJsonWithEtag(req, res, {
      user,
      progress,
      tracks,
      topics,
      items,
      summary: true,
      languages: compiler.LANGUAGE_LIST,
      daily: dailyStatus.questionId,
      dailyStatus,
      date: dailyStatus.date || today(),
      leaderboard: {
        top: boardRows.slice(0, 5).map(socialService.publicRow),
        me: meRow ? socialService.publicRow(meRow) : null,
        online: boardRows.filter((r) => r.online).length
      },
      exams: formattedExams
    });
  } catch (err) {
    console.error('getStudentBootstrap error:', err);
    res.status(500).json({ error: 'Failed to load student dashboard data' });
  }
}

async function getQuestionDetail(req, res) {
  try {
    const item = await studentService.findPublicItemFor(req.user, req.params.id);
    if (!item) {
      return res.status(404).json({ error: 'Question not found' });
    }
    sendJsonWithEtag(req, res, item);
  } catch (err) {
    console.error('getQuestionDetail error:', err);
    res.status(500).json({ error: 'Failed to load question details' });
  }
}

async function getQuestionsBatch(req, res) {
  try {
    const raw = String(req.query.ids || '').trim();
    if (!raw) {
      return res.status(400).json({ error: 'Missing ids query parameter' });
    }
    const ids = Array.from(
      new Set(
        raw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      )
    ).slice(0, 30);

    const results = await Promise.all(
      ids.map((id) => studentService.findPublicItemFor(req.user, id))
    );
    sendJsonWithEtag(req, res, { items: results.filter(Boolean) });
  } catch (err) {
    console.error('getQuestionsBatch error:', err);
    res.status(500).json({ error: 'Failed to load questions' });
  }
}

async function getProgress(req, res) {
  try {
    const p = await prisma.progress.findUnique({
      where: { user_id: req.user.id },
      select: { xp: true, completed: true, attempts: true, streak: true, best_streak: true, last_active_date: true }
    });
    res.json(p || { xp: 0, completed: [], attempts: 0, streak: 0, best_streak: 0 });
  } catch (err) {
    console.error('getProgress error:', err);
    res.status(500).json({ error: 'Failed to load progress' });
  }
}

async function getProgressAnalytics(req, res) {
  try {
    const [p, attempts] = await Promise.all([
      prisma.progress.findUnique({
        where: { user_id: req.user.id },
        select: { xp: true, completed: true, attempts: true, streak: true, best_streak: true, last_active_date: true }
      }),
      prisma.attempt.findMany({
        where: { user_id: req.user.id },
        orderBy: { created_at: 'desc' },
        take: 400,
        select: {
          id: true,
          activity_id: true,
          kind: true,
          result: true,
          score: true,
          lang: true,
          created_at: true
        }
      })
    ]);

    const passedResults = new Set(['passed', 'accepted', 'correct', 'ok']);
    let passedCount = 0;
    const byLang = {};
    const byKind = { code: { total: 0, passed: 0 }, quiz: { total: 0, passed: 0 }, maze: { total: 0, passed: 0 } };
    const dailyCounts = {};

    for (const a of attempts) {
      const isPass = passedResults.has(String(a.result || '').toLowerCase());
      if (isPass) passedCount++;

      if (byKind[a.kind]) {
        byKind[a.kind].total++;
        if (isPass) byKind[a.kind].passed++;
      }

      if (a.lang) {
        const l = String(a.lang).toLowerCase();
        byLang[l] = (byLang[l] || 0) + 1;
      }

      const dayKey = new Date(a.created_at).toISOString().slice(0, 10);
      dailyCounts[dayKey] = (dailyCounts[dayKey] || 0) + 1;
    }

    // Build last 28 days activity array
    const dailyActivity = [];
    const now = new Date();
    for (let i = 27; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      dailyActivity.push({ date: key, count: dailyCounts[key] || 0 });
    }

    const recentAttempts = attempts.slice(0, 15).map((a) => ({
      id: String(a.id),
      activity_id: a.activity_id,
      kind: a.kind,
      result: a.result,
      passed: passedResults.has(String(a.result || '').toLowerCase()),
      score: a.score,
      lang: a.lang || null,
      created_at: a.created_at
    }));

    res.json({
      progress: p || { xp: 0, completed: [], attempts: 0, streak: 0, best_streak: 0 },
      summary: {
        totalAttempts: attempts.length,
        passedAttempts: passedCount,
        accuracyPct: attempts.length > 0 ? Math.round((passedCount / attempts.length) * 100) : 0
      },
      byKind,
      byLang,
      dailyActivity,
      recentAttempts
    });
  } catch (err) {
    console.error('getProgressAnalytics error:', err);
    res.status(500).json({ error: 'Failed to load progress analytics' });
  }
}

async function getSubmissions(req, res) {
  try {
    const attempts = await prisma.attempt.findMany({
      where: { user_id: req.user.id },
      orderBy: { created_at: 'desc' },
      take: 150,
      select: {
        id: true,
        activity_id: true,
        kind: true,
        answer: true,
        source_code: true,
        stdout: true,
        stderr: true,
        result: true,
        score: true,
        lang: true,
        created_at: true
      }
    });

    const slugs = Array.from(
      new Set(
        attempts
          .filter((a) => a.kind !== 'maze' && a.activity_id !== 'playground')
          .map((a) => a.activity_id)
      )
    );

    const questionMeta = slugs.length
      ? await prisma.question.findMany({
          where: { slug: { in: slugs } },
          select: { slug: true, title: true, topic: true, level: true, type: true, options: true }
        })
      : [];

    const metaMap = new Map(questionMeta.map((q) => [q.slug, q]));
    const passedResults = new Set(['passed', 'accepted', 'correct', 'ok']);

    const items = attempts.map((a) => {
      const q = metaMap.get(a.activity_id);
      const passed = passedResults.has(String(a.result || '').toLowerCase());
      let title = q?.title || a.activity_id;
      if (a.kind === 'maze') {
        title = `Robot Maze · Level ${a.activity_id.replace('maze-', '')}`;
      } else if (a.activity_id === 'playground') {
        title = 'Code Playground Run';
      }

      let answerLabel = a.answer;
      if (a.kind === 'quiz' && q?.options && Array.isArray(q.options) && a.answer !== null && a.answer !== undefined) {
        const idx = Number(a.answer);
        if (Number.isInteger(idx) && q.options[idx] !== undefined) {
          answerLabel = String(q.options[idx]);
        }
      }

      return {
        id: String(a.id),
        activity_id: a.activity_id,
        title,
        topic: q?.topic || (a.kind === 'maze' ? 'robot-maze' : a.activity_id === 'playground' ? 'playground' : 'general'),
        level: q?.level || null,
        kind: a.kind,
        result: a.result,
        passed,
        score: a.score,
        lang: a.lang || null,
        source_code: a.source_code || null,
        answer: answerLabel || null,
        stdout: a.stdout || null,
        stderr: a.stderr || null,
        created_at: a.created_at
      };
    });

    const passedCount = items.filter((it) => it.passed).length;

    res.json({
      items,
      summary: {
        total: items.length,
        passed: passedCount,
        failed: items.length - passedCount,
        acceptancePct: items.length > 0 ? Math.round((passedCount / items.length) * 100) : 0
      }
    });
  } catch (err) {
    console.error('getSubmissions error:', err);
    res.status(500).json({ error: 'Failed to load submissions' });
  }
}

async function submitQuiz(req, res) {
  try {
    const { activity_id, answer } = req.body || {};
    const it = await studentService.findItemFor(req.user, activity_id);
    if (!it || it.type !== 'mcq' || !Number.isInteger(answer) || answer < 0 || answer >= it.options.length) {
      return res.status(400).json({ error: 'Invalid quiz answer' });
    }
    const correct = answer === it.answer;
    const pts = xpFor(it);

    const [, touchRes] = await Promise.all([
      studentService.record(req.user.id, it.id, 'quiz', correct ? 'correct' : 'incorrect', correct ? pts : 0, { answer: String(answer) }),
      studentService.touch(req.user.id, it.id, pts, correct)
    ]);
    bust('board');
    res.json({
      correct,
      correctAnswer: it.answer,
      explain: it.explain || '',
      awarded: touchRes.awarded,
      dailyBonus: touchRes.dailyBonus || 0,
      progress: touchRes.progress
    });
  } catch (err) {
    console.error('getProgress error:', err);
    res.status(500).json({ error: 'Failed to load progress' });
  }
}

async function getSolution(req, res) {
  try {
    const it = await studentService.findItemFor(req.user, req.params.id);
    if (!it || it.type !== 'code' || !it.solution) {
      return res.status(404).json({ error: 'No solution available' });
    }
    const [p, tries] = await Promise.all([
      prisma.progress.findUnique({ where: { user_id: req.user.id }, select: { completed: true } }),
      prisma.attempt.findMany({ where: { user_id: req.user.id, activity_id: it.id }, take: 3, select: { id: true } })
    ]);
    const solved = (p?.completed || []).includes(it.id);
    if (!solved && tries.length < 3) {
      return res.status(403).json({ error: `Solution unlocks after you solve it or after 3 attempts (${tries.length}/3 so far).` });
    }
    res.json({ solution: it.solution, lang: it.solutionLang || 'c' });
  } catch (err) {
    console.error('getProgress error:', err);
    res.status(500).json({ error: 'Failed to load progress' });
  }
}

async function getStudentCourses(req, res) {
  try {
    const courses = await courseService.listStudentCourses(req.user.id, req.user.cls);
    res.json({ courses });
  } catch (err) {
    console.error('getStudentCourses error:', err);
    res.status(500).json({ error: 'Failed to load courses' });
  }
}

async function getStudentCourseDetail(req, res) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid course id' });
    const course = await courseService.getStudentCourseDetail(id, req.user.id, req.user.cls);
    res.json(course);
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('getStudentCourseDetail error:', err);
    res.status(500).json({ error: 'Failed to load course' });
  }
}

async function toggleRemedialStep(req, res) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid remedial plan id' });
    const { index, done } = req.body || {};
    const result = await courseService.toggleStudentRemedialStep(id, req.user.id, req.user.cls, index, done);
    res.json(result);
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('toggleRemedialStep error:', err);
    res.status(500).json({ error: 'Failed to update remedial step' });
  }
}

async function getStudentAnnouncements(req, res) {
  try {
    const announcements = await announcementService.listStudentAnnouncements(req.user.cls);
    res.json({ announcements });
  } catch (err) {
    console.error('getStudentAnnouncements error:', err);
    res.status(500).json({ error: 'Failed to load announcements' });
  }
}

async function getMyCodingProfile(req, res) {
  try {
    res.json(await codingProfileService.getStudentCodingProfile(req.user.id));
  } catch (err) {
    console.error('getMyCodingProfile error:', err);
    res.status(500).json({ error: 'Failed to load coding profile' });
  }
}

async function updateMyCodingProfile(req, res) {
  try {
    res.json(await codingProfileService.upsertCodingProfile(req.user.id, req.body || {}, { self: true }));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('updateMyCodingProfile error:', err);
    res.status(500).json({ error: 'Failed to save coding profile' });
  }
}

async function syncMyCodingProfile(req, res) {
  try {
    res.json(await codingProfileService.syncCodingProfile(req.user.id, req.body || {}, { self: true }));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('syncMyCodingProfile error:', err);
    res.status(500).json({ error: 'Failed to sync coding profile' });
  }
}

async function getStudentVideos(req, res) {
  try {
    const videos = await contentService.listStudentVideos(req.user, req.query.course_id || null);
    res.json({ videos });
  } catch (err) {
    console.error('getStudentVideos error:', err);
    res.status(500).json({ error: 'Failed to load videos' });
  }
}

async function updateStudentVideoProgress(req, res) {
  try {
    res.json(await contentService.recordStudentVideoProgress(req.user, req.params.id, req.body || {}));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('updateStudentVideoProgress error:', err);
    res.status(500).json({ error: 'Failed to update video progress' });
  }
}

async function getStudentCourseSyllabus(req, res) {
  try {
    res.json(await contentService.getStudentCourseSyllabus(req.user, req.params.id));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('getStudentCourseSyllabus error:', err);
    res.status(500).json({ error: 'Failed to load course syllabus' });
  }
}

module.exports = {
  getBank,
  getStudentBootstrap,
  getStudentCourses,
  getStudentCourseDetail,
  getStudentAnnouncements,
  getMyCodingProfile,
  updateMyCodingProfile,
  syncMyCodingProfile,
  getStudentVideos,
  updateStudentVideoProgress,
  getStudentCourseSyllabus,
  toggleRemedialStep,
  getQuestionDetail,
  getQuestionsBatch,
  getProgress,
  getProgressAnalytics,
  getSubmissions,
  submitQuiz,
  getSolution
};
