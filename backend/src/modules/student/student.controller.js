'use strict';
const prisma = require('../../db/prisma');
const { xpFor } = require('../../config/constants');
const { today } = require('../../utils/validators');
const { bust } = require('../../db/cache');
const studentService = require('./student.service');
const compiler = require('../compiler/compiler.service');

async function getBank(req, res) {
  try {
    const [tracks, topics, items, daily] = await Promise.all([
      studentService.getAllTracks(),
      studentService.getAllTopics(),
      studentService.itemsForClass(req.user.cls),
      studentService.dailyId()
    ]);

    res.json({
      tracks,
      topics,
      items: items.map(studentService.publicItem),
      languages: compiler.LANGUAGE_LIST,
      daily,
      date: today()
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
  submitQuiz,
  getSolution
};
