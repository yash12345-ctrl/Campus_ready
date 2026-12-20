'use strict';
const prisma = require('../../db/prisma');
const { xpFor } = require('../../config/constants');
const { today } = require('../../utils/validators');
const { bust } = require('../../db/cache');
const studentService = require('./student.service');
const compiler = require('../compiler/compiler.service');

async function getBank(req, res) {
  try {
    const [tracks, topics, items, dailyStatus] = await Promise.all([
      studentService.getAllTracks(),
      studentService.getAllTopics(),
      studentService.itemsForClass(req.user.cls),
      studentService.getDailyChallengeForUser(req.user.id, req.user.cls)
    ]);

    res.json({
      tracks,
      topics,
      items: items.map(studentService.publicItem),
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

async function getProgress(req, res) {
  try {
    const p = await prisma.progress.findUnique({
      where: { user_id: req.user.id },
      select: { xp: true, completed: true, attempts: true, streak: true, best_streak: true, last_active_date: true }
    });
    res.json(p || { xp: 0, completed: [], attempts: 0, streak: 0, best_streak: 0 });
  } catch (err) {
    res.status(500).json({ error: err.message });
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
    res.status(500).json({ error: err.message || 'Failed to load progress analytics' });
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
    res.status(500).json({ error: err.message || 'Failed to load submissions' });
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
    res.status(500).json({ error: err.message });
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
    res.status(500).json({ error: err.message });
  }
}

module.exports = {
  getBank,
  getProgress,
  getProgressAnalytics,
  getSubmissions,
  submitQuiz,
  getSolution
};
