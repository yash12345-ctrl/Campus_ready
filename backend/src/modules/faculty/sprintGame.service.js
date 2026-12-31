'use strict';
const prisma = require('../../db/prisma');
const { decryptField } = require('../../utils/crypto');
const { buildSimplePdf, buildExcelXml } = require('../../utils/pdfExport');
const studentService = require('../student/student.service');
const compiler = require('../compiler/compiler.service');
const fnQuestion = require('./functionQuestion.service');

const err = (status, msg) => Object.assign(new Error(msg), { status });
const round2 = (n) => Math.round(Number(n) * 100) / 100;
const clamp = (n, min, max, fb) => (Number.isFinite(Number(n)) ? Math.max(min, Math.min(max, Number(n))) : fb);
const parseDate = (v) => { if (!v) return null; const d = new Date(v); return Number.isNaN(d.getTime()) ? null : d; };

const MODES = {
  code_sprint: 'Team Code Sprint', levels_sprint: 'Levels Sprint (3 Rounds)',
  anytime_task: 'Anytime Team Task', lab_record: 'Lab-Record Sprint',
  live_quiz: 'Live Class Quiz', duel: 'Head-to-Head Duels'
};
const VALID_MODES = new Set(Object.keys(MODES));
const VALID_STATUSES = new Set(['draft', 'active', 'closed']);
const TEAM_MODES = new Set(['code_sprint', 'levels_sprint', 'anytime_task', 'lab_record']);
const LANGS = new Set(['c', 'cpp', 'java', 'python']);
const PHONE_RE = /Android|iPhone|iPod|Windows Phone|Mobile|BlackBerry|Opera Mini/i;
const USER_SEL = { id: true, reg_no: true, display_name: true };

const FALLBACK_CODE = [
  { id: 'sp-sum-even', type: 'code', title: 'Sum of Even Numbers (1..N)', topic: 'loops', lang: 'c', statement: 'Read N and print sum of even integers 1..N.', code: '#include <stdio.h>\nint main(){ int n; if(scanf("%d",&n)!=1) return 0; return 0; }\n', samples: [{ in: '6', out: '12' }], tests: [{ in: '10', out: '30' }, { in: '1', out: '0' }] },
  { id: 'sp-max-arr', type: 'code', title: 'Maximum Element in Array', topic: 'arrays', lang: 'c', statement: 'Read N and N integers; print the maximum.', code: '#include <stdio.h>\nint main(){ int n; if(scanf("%d",&n)!=1) return 0; return 0; }\n', samples: [{ in: '4\n3 9 2 7', out: '9' }], tests: [{ in: '3\n-5 -1 -8', out: '-1' }] }
];
const FALLBACK_MCQ = [
  { id: 'sq-1', prompt: 'Time complexity of binary search on sorted array of size N?', options: ['O(1)', 'O(log N)', 'O(N)', 'O(N log N)'], answer_index: 1, points: 10 },
  { id: 'sq-2', prompt: 'Which structure follows LIFO?', options: ['Queue', 'Stack', 'Linked List', 'Heap'], answer_index: 1, points: 10 },
  { id: 'sq-3', prompt: 'In C, which operator returns the address of a variable?', options: ['*', '&', '->', '%'], answer_index: 1, points: 10 }
];

const hasClass = (fac, cid) => Boolean(fac?.ok && (fac.admin || cid == null || fac.classes?.includes(Number(cid))));
const normLangs = (raw) => { const out = Array.isArray(raw) ? [...new Set(raw.map((x) => String(x || '').toLowerCase()).filter((x) => LANGS.has(x)))] : []; return out.length ? out : ['c', 'cpp', 'java', 'python']; };
const normMins = (raw) => [0, 1, 2].map((i) => clamp((Array.isArray(raw) ? raw : [15, 20, 25])[i], 1, 180, [15, 20, 25][i]));
const fmtUser = (u) => ({ id: u.id, reg_no: decryptField(u.reg_no) || u.reg_no, name: decryptField(u.display_name) || u.display_name || 'Student' });
const activeFlags = (flags) => (Array.isArray(flags) ? flags.filter((f) => !f.forgiven).length : 0);
const isPhoneBlocked = (game, ua) => Boolean(game.refuse_phones && game.strict_typing && TEAM_MODES.has(game.mode) && PHONE_RE.test(String(ua || '')));

function classScope(fac, classId) {
  if (classId && classId !== 'all') {
    const cid = Number(classId);
    if (!hasClass(fac, cid)) throw err(403, 'Access denied.');
    return { class_id: cid };
  }
  return fac.admin ? {} : { OR: [{ class_id: { in: fac.classes || [] } }, { class_id: null }] };
}

async function getCodePool(classId = null) {
  const bank = (await studentService.itemsForClass(classId ?? null)).filter((i) => i.type === 'code');
  return bank.length ? bank : FALLBACK_CODE;
}
async function getMcqPool(classId = null) {
  const bank = (await studentService.itemsForClass(classId ?? null))
    .filter((i) => i.type === 'quiz' && Array.isArray(i.opts) && i.opts.length >= 2)
    .map((i) => ({ id: String(i.id), prompt: i.q || i.title || 'Question', options: i.opts.slice(0, 6), answer_index: Number.isInteger(i.ans) ? i.ans : 0, points: 10 }));
  return bank.length ? bank : FALLBACK_MCQ;
}
const summarizeProb = (p) => ({
  id: String(p.id), title: p.title || 'Coding Problem', statement: p.q || p.statement || '',
  starter_code: p.starter_code ?? p.code ?? '', lang: p.lang || 'c', samples: p.samples || [], tests: p.tests || [],
  compare_mode: p.compare_mode || 'exact', fn_spec: p.fn_spec || null, files: p.files || null
});

async function resolveProb(probObj, classId = null) {
  if (probObj && (probObj.statement || probObj.samples?.length || probObj.tests?.length)) return probObj;
  const id = typeof probObj === 'string' ? probObj : probObj?.id;
  if (id) {
    const fb = FALLBACK_CODE.find((p) => p.id === String(id));
    if (fb) return summarizeProb(fb);
    const found = await studentService.findItem(String(id));
    if (found?.type === 'code') return summarizeProb(found);
  }
  const pool = await getCodePool(classId);
  return summarizeProb(pool[0] || FALLBACK_CODE[0]);
}

async function runCodeTests(code, lang, prob) {
  const tests = [...(prob.samples || []), ...(prob.tests || [])];
  if (!String(code || '').trim()) return { passed: 0, total: tests.length, output: 'No code submitted.' };
  if (!tests.length) return { passed: 0, total: 0, output: 'No automated tests configured.' };
  try {
    const src = prob.fn_spec ? fnQuestion.wrapFunctionSource(code, prob.fn_spec, lang) : code;
    const run = await compiler.runTests(src, tests, lang, { compareMode: prob.compare_mode || 'exact', files: prob.files || null });
    if (run.compile_output) return { passed: 0, total: tests.length, output: `Compile Error:\n${run.compile_output}` };
    const passed = run.results.filter((r) => r.pass).length;
    const output = run.results.map((r, i) => `Case ${i + 1}: ${r.pass ? 'PASS' : 'FAIL'}${r.stdout ? ` | out=${String(r.stdout).trim().slice(0, 80)}` : ''}${r.stderr ? ` | err=${String(r.stderr).trim().slice(0, 80)}` : ''}`).join('\n');
    return { passed, total: tests.length, output, results: run.results };
  } catch (e) {
    return { passed: 0, total: tests.length, output: e.message || 'Execution failed.' };
  }
}

async function requireGame(gameId, fac) {
  const id = Number(gameId);
  if (!Number.isInteger(id) || id <= 0) throw err(400, 'Invalid game id.');
  const game = await prisma.sprintGame.findUnique({ where: { id }, include: { class: { select: { id: true, code: true, name: true } } } });
  if (!game) throw err(404, 'Game not found.');
  if (fac && !hasClass(fac, game.class_id)) throw err(403, 'Access denied for this class.');
  return game;
}
async function requireTeam(gameId, teamId, fac, include) {
  const game = await requireGame(gameId, fac);
  const team = await prisma.sprintTeam.findFirst({ where: { id: Number(teamId), game_id: game.id }, ...(include ? { include } : {}) });
  if (!team) throw err(404, 'Team not found.');
  return { game, team };
}
async function requireDuel(gameId, matchId, fac) {
  const game = await requireGame(gameId, fac);
  const match = await prisma.duelMatch.findFirst({ where: { id: Number(matchId), game_id: game.id } });
  if (!match) throw err(404, 'Duel match not found.');
  return { game, match };
}
async function findMyTeam(gameId, userId) {
  const teams = await prisma.sprintTeam.findMany({ where: { game_id: gameId } });
  return teams.find((t) => Array.isArray(t.members) && t.members.some((m) => m.user_id === userId)) || null;
}

function normQuestions(raw, mode) {
  if (!Array.isArray(raw)) return [];
  if (TEAM_MODES.has(mode)) {
    const normCases = (arr) => (Array.isArray(arr) ? arr : [])
      .filter((c) => c && (String(c.in ?? '').trim() || String(c.out ?? '').trim()))
      .map((c) => ({ in: String(c.in ?? ''), out: String(c.out ?? '') }));
    return raw.filter((q) => q && String(q.title || '').trim()).map((q, i) => ({
      id: String(q.id || `sp-q-${Date.now()}-${i + 1}`),
      title: String(q.title).trim(),
      statement: String(q.statement || q.q || '').trim(),
      starter_code: String(q.starter_code ?? q.code ?? ''),
      lang: LANGS.has(String(q.lang || '').toLowerCase()) ? String(q.lang).toLowerCase() : 'c',
      samples: normCases(q.samples),
      tests: normCases(q.tests)
    }));
  }
  if (mode !== 'live_quiz' && mode !== 'duel') return raw;
  return raw.filter((q) => q && String(q.prompt || q.q || '').trim()).map((q, i) => ({
    id: String(q.id || `q-${i + 1}`),
    prompt: String(q.prompt || q.q || '').trim(),
    options: (Array.isArray(q.options) ? q.options : ['Option A', 'Option B']).map((o) => String(o || '').trim()).filter(Boolean).slice(0, 6),
    answer_index: clamp(q.answer_index ?? q.ans ?? 0, 0, 5, 0),
    points: clamp(q.points ?? 10, 1, 100, 10)
  }));
}

function parseCsvTeams(csvText) {
  const grouped = new Map();
  String(csvText || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).forEach((line, i) => {
    const [col1 = '', col2 = ''] = line.split(/[,\t;]+/).map((p) => p.trim().replace(/^["']|["']$/g, ''));
    if (!col1 || !col2 || (i === 0 && /team/i.test(col1) && /reg|roll|student|id/i.test(col2))) return;
    const key = col1.slice(0, 60);
    if (!grouped.has(key)) grouped.set(key, new Set());
    grouped.get(key).add(col2.toUpperCase());
  });
  return grouped;
}

// ---------- FACULTY CRUD & CONTROLS ----------

async function listGames(fac, query = {}) {
  const where = { ...classScope(fac, query.classId) };
  if (query.mode && VALID_MODES.has(query.mode)) where.mode = query.mode;
  if (query.status && VALID_STATUSES.has(query.status)) where.status = query.status;
  const games = await prisma.sprintGame.findMany({
    where,
    include: { class: { select: { id: true, code: true, name: true } }, _count: { select: { teams: true, submissions: true, duels: true } } },
    orderBy: { created_at: 'desc' }
  });
  return games.map((g) => ({ ...g, mode_label: MODES[g.mode] || g.mode, questions_count: Array.isArray(g.questions) ? g.questions.length : 0 }));
}

async function createGame(fac, userId, body = {}) {
  const title = String(body.title || '').trim();
  if (!title) throw err(400, 'Title is required.');
  const mode = VALID_MODES.has(body.mode) ? body.mode : 'code_sprint';
  const classId = body.class_id ? Number(body.class_id) : null;
  if (classId != null && !hasClass(fac, classId)) throw err(403, 'Access denied for selected class.');

  let questions = normQuestions(body.questions, mode);
  if ((mode === 'live_quiz' || mode === 'duel') && !questions.length) {
    questions = (await getMcqPool(classId)).slice(0, clamp(body.seed_count ?? 5, 1, 20, 5));
  }
  const now = new Date();
  return prisma.sprintGame.create({
    data: {
      title, mode, description: String(body.description || '').trim() || null, class_id: classId,
      status: VALID_STATUSES.has(body.status) ? body.status : (mode === 'anytime_task' ? 'active' : 'draft'),
      current_level: mode === 'live_quiz' ? 0 : 1, quiz_phase: 'waiting',
      opens_at: parseDate(body.opens_at) || (mode === 'anytime_task' ? now : null),
      closes_at: parseDate(body.closes_at) || (mode === 'anytime_task' ? new Date(now.getTime() + 86400_000) : null),
      level_minutes: normMins(body.level_minutes),
      strict_typing: body.strict_typing !== false, refuse_phones: body.refuse_phones !== false,
      idle_sec: clamp(body.idle_sec ?? 45, 10, 600, 45), capture_photos: body.capture_photos !== false,
      languages: normLangs(body.languages), questions,
      config: body.config && typeof body.config === 'object' ? body.config : {}, created_by: userId
    }
  });
}

async function getGameDetail(gameId, fac) {
  const game = await requireGame(gameId, fac);
  const studentWhere = { role: 'student', active: true, ...(game.class_id ? { class_id: game.class_id } : (!fac.admin ? { class_id: { in: fac.classes || [] } } : {})) };
  const [teams, subs, duels, studentsRaw, codeBank] = await Promise.all([
    prisma.sprintTeam.findMany({ where: { game_id: game.id }, orderBy: { id: 'asc' } }),
    prisma.sprintSubmission.findMany({ where: { game_id: game.id }, include: { user: { select: USER_SEL } }, orderBy: [{ level_no: 'asc' }, { updated_at: 'desc' }] }),
    prisma.duelMatch.findMany({ where: { game_id: game.id }, include: { player1: { select: USER_SEL }, player2: { select: USER_SEL } }, orderBy: [{ round_no: 'asc' }, { id: 'asc' }] }),
    prisma.user.findMany({ where: studentWhere, select: USER_SEL, orderBy: { created_at: 'asc' }, take: 300 }),
    TEAM_MODES.has(game.mode) ? getCodePool(game.class_id) : Promise.resolve([])
  ]);

  const submissions = subs.map((s) => ({
    id: s.id, game_id: s.game_id, team_id: s.team_id, user_id: s.user_id, student: fmtUser(s.user),
    level_no: s.level_no, attempt_no: s.attempt_no, aim: s.aim || '', algorithm: s.algorithm || '',
    code: s.code || '', lang: s.lang, output: s.output || '', tests_passed: s.tests_passed, tests_total: s.tests_total,
    answers: Array.isArray(s.answers) ? s.answers : [], score: s.score, status: s.status,
    replay_count: Array.isArray(s.replay_frames) ? s.replay_frames.length : 0,
    flags: Array.isArray(s.flags) ? s.flags : [], active_flags: activeFlags(s.flags),
    photos_count: Array.isArray(s.photos) ? s.photos.length : 0, submitted_at: s.submitted_at, updated_at: s.updated_at
  }));

  const quiz_leaderboard = game.mode === 'live_quiz'
    ? submissions.map((s) => ({
        user_id: s.user_id, name: s.student.name, reg_no: s.student.reg_no,
        score: s.score, answered: s.answers.length, correct: s.answers.filter((a) => a.correct).length
      })).sort((a, b) => b.score - a.score || b.correct - a.correct)
    : [];

  return {
    game: { ...game, mode_label: MODES[game.mode] || game.mode },
    teams, submissions,
    duels: duels.map((d) => ({ ...d, player1: fmtUser(d.player1), player2: fmtUser(d.player2) })),
    quiz_leaderboard, students: studentsRaw.map(fmtUser),
    code_bank: codeBank.slice(0, 40).map(summarizeProb)
  };
}

async function updateGame(gameId, fac, body = {}) {
  const game = await requireGame(gameId, fac);
  const data = {};
  if (body.title !== undefined) data.title = String(body.title).trim() || game.title;
  if (body.description !== undefined) data.description = String(body.description || '').trim() || null;
  if (body.status && VALID_STATUSES.has(body.status)) data.status = body.status;
  if (body.opens_at !== undefined) data.opens_at = parseDate(body.opens_at);
  if (body.closes_at !== undefined) data.closes_at = parseDate(body.closes_at);
  if (body.level_minutes !== undefined) data.level_minutes = normMins(body.level_minutes);
  if (body.strict_typing !== undefined) data.strict_typing = Boolean(body.strict_typing);
  if (body.refuse_phones !== undefined) data.refuse_phones = Boolean(body.refuse_phones);
  if (body.idle_sec !== undefined) data.idle_sec = clamp(body.idle_sec, 10, 600, game.idle_sec);
  if (body.capture_photos !== undefined) data.capture_photos = Boolean(body.capture_photos);
  if (body.languages !== undefined) data.languages = normLangs(body.languages);
  if (body.questions !== undefined) data.questions = normQuestions(body.questions, game.mode);
  if (body.current_level !== undefined) data.current_level = clamp(body.current_level, 0, 100, game.current_level);
  return prisma.sprintGame.update({ where: { id: game.id }, data });
}

async function deleteGame(gameId, fac) {
  const game = await requireGame(gameId, fac);
  await prisma.sprintGame.delete({ where: { id: game.id } });
  return { ok: true, id: game.id };
}

async function startGame(gameId, fac) {
  const g = await requireGame(gameId, fac);
  return prisma.sprintGame.update({
    where: { id: g.id },
    data: { status: 'active', ...(g.mode === 'live_quiz' ? { current_level: 0, quiz_phase: 'question' } : {}), ...(!g.opens_at ? { opens_at: new Date() } : {}) }
  });
}

async function endGame(gameId, fac) {
  const g = await requireGame(gameId, fac);
  return prisma.sprintGame.update({ where: { id: g.id }, data: { status: 'closed', ...(g.mode === 'live_quiz' ? { quiz_phase: 'ended' } : {}) } });
}

async function reopenWindow(gameId, fac, body = {}) {
  const g = await requireGame(gameId, fac);
  const closes_at = parseDate(body.closes_at) || new Date(Date.now() + clamp(body.extend_hours ?? 24, 1, 720, 24) * 3600_000);
  return prisma.sprintGame.update({ where: { id: g.id }, data: { status: 'active', closes_at } });
}

async function spinProblems(gameId, fac, body = {}) {
  const g = await requireGame(gameId, fac);
  const level = clamp(body.level ?? g.current_level ?? 1, 1, 3, 1);
  const teams = await prisma.sprintTeam.findMany({ where: { game_id: g.id, eliminated: false }, orderBy: { id: 'asc' } });
  if (!teams.length) throw err(400, 'Add at least one active team before spinning problems.');
  const customPool = Array.isArray(g.questions) && g.questions.length ? g.questions : null;
  const sourcePool = customPool || (await getCodePool(g.class_id));
  const shuffled = [...sourcePool].sort(() => Math.random() - 0.5);
  const assignments = [];
  for (let i = 0; i < teams.length; i++) {
    const picked = summarizeProb(shuffled[i % shuffled.length]);
    await prisma.sprintTeam.update({ where: { id: teams[i].id }, data: { assigned_problems: { ...(teams[i].assigned_problems || {}), [String(level)]: picked } } });
    assignments.push({ team_id: teams[i].id, team_name: teams[i].name, level, problem_id: picked.id, problem_title: picked.title });
  }
  return { ok: true, level, assignments };
}

async function advanceLevel(gameId, fac, body = {}) {
  const g = await requireGame(gameId, fac);
  const cur = clamp(g.current_level || 1, 1, 3, 1);
  const eliminated_team_ids = [];
  if (body.eliminate_unsubmitted) {
    const [teams, subs] = await Promise.all([
      prisma.sprintTeam.findMany({ where: { game_id: g.id, eliminated: false } }),
      prisma.sprintSubmission.findMany({ where: { game_id: g.id, level_no: cur, status: 'submitted' }, select: { team_id: true } })
    ]);
    const done = new Set(subs.map((s) => s.team_id).filter(Boolean));
    for (const t of teams) {
      if (!done.has(t.id)) {
        await prisma.sprintTeam.update({ where: { id: t.id }, data: { eliminated: true, eliminated_round: cur } });
        eliminated_team_ids.push(t.id);
      }
    }
  }
  const finished = Boolean(body.finish) || cur >= 3;
  const game = await prisma.sprintGame.update({ where: { id: g.id }, data: finished ? { status: 'closed', current_level: cur } : { current_level: cur + 1, status: 'active' } });
  return { ok: true, game, eliminated_team_ids, finished };
}

async function stepLiveQuiz(gameId, fac, body = {}) {
  const g = await requireGame(gameId, fac);
  const qs = Array.isArray(g.questions) ? g.questions : [];
  if (!qs.length) throw err(400, 'Add quiz questions first.');
  const a = String(body.action || 'next');
  let level = clamp(g.current_level ?? 0, 0, qs.length - 1, 0);
  let phase = g.quiz_phase || 'waiting';
  let status = a === 'end' ? 'closed' : 'active';
  if (a === 'start') { level = 0; phase = 'question'; }
  else if (a === 'reveal' || a === 'leaderboard') phase = a;
  else if (a === 'next') { if (level + 1 < qs.length) { level++; phase = 'question'; } else phase = 'leaderboard'; }
  else if (a === 'prev') { level = Math.max(0, level - 1); phase = 'question'; }
  else if (a === 'goto') { level = clamp(body.index ?? 0, 0, qs.length - 1, 0); phase = 'question'; }
  else if (a === 'end') phase = 'ended';
  return prisma.sprintGame.update({ where: { id: g.id }, data: { current_level: level, quiz_phase: phase, status } });
}

// ---------- TEAMS, MARKS, REPLAY & LAB RECORD ----------

async function createTeam(gameId, fac, body = {}) {
  const g = await requireGame(gameId, fac);
  const name = String(body.name || '').trim();
  if (!name) throw err(400, 'Team name is required.');
  const ids = Array.isArray(body.member_ids) ? [...new Set(body.member_ids.map(String).filter(Boolean))] : [];
  const users = ids.length ? await prisma.user.findMany({ where: { id: { in: ids }, role: 'student' }, select: USER_SEL }) : [];
  const members = users.map((u) => { const f = fmtUser(u); return { user_id: f.id, reg_no: f.reg_no, name: f.name }; });
  return prisma.sprintTeam.create({ data: { game_id: g.id, name, members } });
}

async function importTeamsCsv(gameId, fac, body = {}) {
  const g = await requireGame(gameId, fac);
  const grouped = parseCsvTeams(body.csv_text || '');
  if (!grouped.size) throw err(400, 'No valid rows found. Use format: Team Name, Reg No');
  const students = await prisma.user.findMany({ where: { role: 'student', active: true, ...(g.class_id ? { class_id: g.class_id } : {}) }, select: USER_SEL });
  const byReg = new Map(students.map((s) => { const f = fmtUser(s); return [String(f.reg_no).toUpperCase(), { user_id: f.id, reg_no: f.reg_no, name: f.name }]; }));
  const teams = []; const unmatched = [];
  for (const [name, regs] of grouped.entries()) {
    const members = [];
    for (const reg of regs) { const m = byReg.get(reg); if (m) members.push(m); else unmatched.push(reg); }
    teams.push(await prisma.sprintTeam.create({ data: { game_id: g.id, name, members } }));
  }
  return { ok: true, created_count: teams.length, teams, unmatched };
}

async function deleteTeam(gameId, teamId, fac) {
  const { team } = await requireTeam(gameId, teamId, fac);
  await prisma.sprintTeam.delete({ where: { id: team.id } });
  return { ok: true };
}

async function saveTeamMarks(gameId, teamId, fac, body = {}) {
  const { team } = await requireTeam(gameId, teamId, fac);
  const marks = body.marks === '' || body.marks == null ? null : round2(clamp(body.marks, 0, 1000, 0));
  return prisma.sprintTeam.update({ where: { id: team.id }, data: { marks, remarks: body.remarks !== undefined ? String(body.remarks || '').trim() || null : team.remarks } });
}

async function setTeamEliminated(gameId, teamId, fac, eliminated) {
  const { game, team } = await requireTeam(gameId, teamId, fac);
  return prisma.sprintTeam.update({ where: { id: team.id }, data: eliminated ? { eliminated: true, eliminated_round: game.current_level || 1 } : { eliminated: false, revived: true } });
}

async function grantTeamRetry(gameId, teamId, fac) {
  const { team } = await requireTeam(gameId, teamId, fac);
  return prisma.sprintTeam.update({ where: { id: team.id }, data: { extra_tries: (team.extra_tries || 0) + 1 } });
}

async function getReplayDetail(gameId, submissionId, fac) {
  const game = await requireGame(gameId, fac);
  const sub = await prisma.sprintSubmission.findFirst({ where: { id: Number(submissionId), game_id: game.id }, include: { team: true, user: { select: USER_SEL } } });
  if (!sub) throw err(404, 'Submission not found.');
  return {
    id: sub.id, game_id: sub.game_id, game_title: game.title, level_no: sub.level_no, attempt_no: sub.attempt_no,
    team_name: sub.team?.name || 'Individual', student: fmtUser(sub.user), aim: sub.aim || '', algorithm: sub.algorithm || '',
    code: sub.code || '', lang: sub.lang, output: sub.output || '', tests_passed: sub.tests_passed, tests_total: sub.tests_total,
    score: sub.score, status: sub.status, replay_frames: sub.replay_frames || [], flags: sub.flags || [], photos: sub.photos || [], submitted_at: sub.submitted_at
  };
}

async function forgiveFlag(gameId, submissionId, fac, body = {}) {
  const game = await requireGame(gameId, fac);
  const sub = await prisma.sprintSubmission.findFirst({ where: { id: Number(submissionId), game_id: game.id } });
  if (!sub) throw err(404, 'Submission not found.');
  const target = String(body.flag_id || '');
  let matched = false;
  const flags = (Array.isArray(sub.flags) ? sub.flags : []).map((f, i) => {
    if (String(f.id || i) !== target && !(target === 'all_leaves' && f.type === 'tab_leave')) return f;
    matched = true;
    return { ...f, forgiven: body.forgiven !== false, note: String(body.note || 'Forgiven by faculty') };
  });
  if (!matched) throw err(404, 'Flag not found.');
  await prisma.sprintSubmission.update({ where: { id: sub.id }, data: { flags } });
  return { ok: true, flags, active_flags: activeFlags(flags) };
}

async function downloadLabRecordPdf(gameId, teamId, fac) {
  const { game, team } = await requireTeam(gameId, teamId, fac, { submissions: { orderBy: { updated_at: 'desc' }, take: 1 } });
  const sub = team.submissions[0];
  const members = (Array.isArray(team.members) ? team.members : []).map((m) => `${m.name} (${m.reg_no})`).join(', ') || 'None';
  const lines = [
    `Sprint: ${game.title} | Team: ${team.name}`, `Members: ${members}`,
    `Marks: ${team.marks ?? 'Not graded'} | Tests: ${sub ? `${sub.tests_passed}/${sub.tests_total}` : '-'}`,
    '', '1. AIM', sub?.aim || '(Not submitted)', '', '2. ALGORITHM', ...String(sub?.algorithm || '(Not submitted)').split('\n'),
    '', `3. PROGRAM (${sub?.lang || 'c'})`, ...String(sub?.code || '(Not submitted)').split('\n').slice(0, 80),
    '', '4. OUTPUT', ...String(sub?.output || '(No output)').split('\n').slice(0, 20)
  ];
  return { filename: `lab-record-${game.id}-team-${team.id}.pdf`, contentType: 'application/pdf', body: buildSimplePdf({ title: `Lab Record · ${team.name}`, subtitle: game.title, lines, footerLabel: 'CampusReady Lab Record' }) };
}

// ---------- DUELS ----------

async function pairDuels(gameId, fac, body = {}) {
  const g = await requireGame(gameId, fac);
  const round_no = clamp(body.round_no ?? g.current_level ?? 1, 1, 20, 1);
  const pool = body.question_type === 'code'
    ? (await getCodePool(g.class_id)).map((p) => ({ kind: 'code', ...summarizeProb(p) }))
    : (Array.isArray(g.questions) && g.questions.length ? g.questions : await getMcqPool(g.class_id)).map((q) => ({ kind: 'mcq', ...q }));

  let pairs = Array.isArray(body.pairs) ? body.pairs.filter((p) => Array.isArray(p) && p[0] && p[1] && p[0] !== p[1]) : [];
  if (!pairs.length) {
    let ids = Array.isArray(body.student_ids) ? [...new Set(body.student_ids.map(String).filter(Boolean))] : [];
    if (!ids.length) {
      ids = (await prisma.user.findMany({ where: { role: 'student', active: true, ...(g.class_id ? { class_id: g.class_id } : {}) }, select: { id: true }, take: 40 })).map((s) => s.id);
    }
    const shuf = [...ids].sort(() => Math.random() - 0.5);
    for (let i = 0; i + 1 < shuf.length; i += 2) pairs.push([shuf[i], shuf[i + 1]]);
  }
  if (!pairs.length) throw err(400, 'Need at least 2 students to pair a duel.');
  const matches = [];
  for (let i = 0; i < pairs.length; i++) {
    matches.push(await prisma.duelMatch.create({ data: { game_id: g.id, round_no, player1_id: pairs[i][0], player2_id: pairs[i][1], question: pool[i % pool.length], status: 'active' } }));
  }
  await prisma.sprintGame.update({ where: { id: g.id }, data: { current_level: round_no, status: 'active' } });
  return { ok: true, round_no, count: matches.length, matches };
}

async function decideDuel(gameId, matchId, fac, body = {}) {
  const { match } = await requireDuel(gameId, matchId, fac);
  let winner_id = body.winner_id || null;
  if (!winner_id) {
    if (match.p1_score !== match.p2_score) winner_id = match.p1_score > match.p2_score ? match.player1_id : match.player2_id;
    else if (match.p1_time_ms != null && match.p2_time_ms != null) winner_id = match.p1_time_ms <= match.p2_time_ms ? match.player1_id : match.player2_id;
  }
  return prisma.duelMatch.update({ where: { id: match.id }, data: { winner_id, status: 'finished' } });
}

async function deleteDuel(gameId, matchId, fac) {
  const { match } = await requireDuel(gameId, matchId, fac);
  await prisma.duelMatch.delete({ where: { id: match.id } });
  return { ok: true };
}

// ---------- REPORTS & GAMES LOG ----------

async function buildGameReport(gameId, fac) {
  const game = await requireGame(gameId, fac);
  const [teams, subs, duels] = await Promise.all([
    prisma.sprintTeam.findMany({ where: { game_id: game.id } }),
    prisma.sprintSubmission.findMany({ where: { game_id: game.id }, include: { user: { select: USER_SEL }, team: true }, orderBy: { updated_at: 'desc' } }),
    prisma.duelMatch.findMany({ where: { game_id: game.id }, include: { player1: { select: USER_SEL }, player2: { select: USER_SEL } } })
  ]);

  const per_question = [];
  const student_answers = [];

  if (game.mode === 'live_quiz') {
    const qs = Array.isArray(game.questions) ? game.questions : [];
    qs.forEach((q, idx) => {
      let attempts = 0; let correct = 0; let ms = 0;
      const option_counts = (q.options || []).map(() => 0);
      subs.forEach((s) => {
        const a = (Array.isArray(s.answers) ? s.answers : []).find((x) => Number(x.q_index) === idx);
        if (!a) return;
        attempts++; if (a.correct) correct++; ms += Number(a.ms || 0);
        if (a.choice >= 0 && a.choice < option_counts.length) option_counts[a.choice]++;
      });
      per_question.push({ index: idx + 1, question: q.prompt, correct_option: q.options?.[q.answer_index] || `Opt ${q.answer_index + 1}`, attempts, correct, accuracy_pct: attempts ? round2((correct / attempts) * 100) : 0, avg_ms: attempts ? Math.round(ms / attempts) : 0, option_counts });
    });
    subs.forEach((s) => {
      const u = fmtUser(s.user); const arr = Array.isArray(s.answers) ? s.answers : [];
      student_answers.push({ user_id: u.id, reg_no: u.reg_no, name: u.name, team: 'Individual', score: s.score, summary: `${arr.filter((a) => a.correct).length}/${qs.length} correct`, flags: activeFlags(s.flags), status: s.status });
    });
  } else if (game.mode === 'duel') {
    const qMap = new Map();
    duels.forEach((d) => {
      const title = d.question?.prompt || d.question?.title || `Round ${d.round_no}`;
      const e = qMap.get(title) || { index: qMap.size + 1, question: title, attempts: 0, correct: 0, ms: 0 };
      const [p1, p2] = [fmtUser(d.player1), fmtUser(d.player2)];
      [[p1, p2, d.p1_answer, d.p1_score, d.p1_time_ms], [p2, p1, d.p2_answer, d.p2_score, d.p2_time_ms]].forEach(([u, opp, ans, sc, tms]) => {
        if (!ans) return;
        e.attempts++; if (sc > 0) e.correct++; e.ms += tms || 0;
        student_answers.push({ user_id: u.id, reg_no: u.reg_no, name: u.name, team: `R${d.round_no} vs ${opp.name}`, score: sc, summary: d.winner_id === u.id ? 'Won' : (d.status === 'finished' ? 'Lost/Draw' : 'Live'), flags: 0, status: d.status });
      });
      qMap.set(title, e);
    });
    qMap.forEach((e) => per_question.push({ index: e.index, question: e.question, attempts: e.attempts, correct: e.correct, accuracy_pct: e.attempts ? round2((e.correct / e.attempts) * 100) : 0, avg_ms: e.attempts ? Math.round(e.ms / e.attempts) : 0 }));
  } else {
    const byLvl = new Map();
    subs.forEach((s) => {
      const key = `L${s.level_no}: ${s.team?.assigned_problems?.[String(s.level_no)]?.title || `Level ${s.level_no}`}`;
      const e = byLvl.get(key) || { index: byLvl.size + 1, question: key, attempts: 0, correct: 0 };
      e.attempts++; if (s.tests_total > 0 && s.tests_passed === s.tests_total) e.correct++;
      byLvl.set(key, e);
      const u = fmtUser(s.user);
      student_answers.push({ user_id: u.id, reg_no: u.reg_no, name: u.name, team: s.team?.name || 'Individual', score: s.team?.marks ?? s.score, summary: `L${s.level_no} · ${s.tests_passed}/${s.tests_total} (${s.lang})`, flags: activeFlags(s.flags), status: s.status });
    });
    byLvl.forEach((e) => per_question.push({ ...e, accuracy_pct: e.attempts ? round2((e.correct / e.attempts) * 100) : 0, avg_ms: 0 }));
  }

  return {
    game: { id: game.id, title: game.title, mode: game.mode, mode_label: MODES[game.mode] || game.mode, status: game.status },
    summary: { teams_count: teams.length, participants_count: student_answers.length, questions_analyzed: per_question.length, avg_accuracy_pct: per_question.length ? round2(per_question.reduce((s, q) => s + q.accuracy_pct, 0) / per_question.length) : 0 },
    per_question, student_answers
  };
}

async function exportReportExcel(gameId, fac) {
  const rep = await buildGameReport(gameId, fac);
  const headers = ['Section', 'Reg No / Q#', 'Student / Question', 'Team / Correct', 'Score / Accuracy %', 'Summary', 'Flags', 'Status'];
  const rows = [
    ...rep.per_question.map((q) => ['Per-Question', `Q${q.index}`, q.question, q.correct_option || '-', q.accuracy_pct, `${q.correct}/${q.attempts}`, 0, 'Analyzed']),
    ...rep.student_answers.map((a) => ['Student Answer', a.reg_no, a.name, a.team, Number(a.score || 0), a.summary, a.flags, a.status])
  ];
  return { filename: `game-report-${rep.game.id}.xls`, contentType: 'application/vnd.ms-excel; charset=utf-8', body: buildExcelXml(`Report-${rep.game.id}`, headers, rows) };
}

async function exportReportPdf(gameId, fac) {
  const rep = await buildGameReport(gameId, fac);
  const lines = [
    `Mode: ${rep.game.mode_label} | Status: ${rep.game.status} | Avg Accuracy: ${rep.summary.avg_accuracy_pct}%`, '',
    'PER-QUESTION ANALYSIS',
    ...(rep.per_question.length ? rep.per_question.map((q) => `Q${q.index}. ${q.question.slice(0, 72)} — ${q.correct}/${q.attempts} (${q.accuracy_pct}%)`) : ['None']), '',
    'STUDENT ANSWERS',
    ...(rep.student_answers.length ? rep.student_answers.map((a) => `${a.reg_no} | ${a.name} | ${a.team} | Score: ${a.score} | ${a.summary} | Flags: ${a.flags}`) : ['None'])
  ];
  return { filename: `game-report-${rep.game.id}.pdf`, contentType: 'application/pdf', body: buildSimplePdf({ title: `Game Report · ${rep.game.title}`, subtitle: `Generated ${new Date().toLocaleString()}`, lines, footerLabel: 'CampusReady Games Report' }) };
}

async function getGamesLog(fac, query = {}) {
  const studentId = query.studentId ? String(query.studentId) : null;
  const gameWhere = { ...classScope(fac, query.classId), ...(query.mode && VALID_MODES.has(query.mode) ? { mode: query.mode } : {}) };
  const stuWhere = { role: 'student', active: true, ...(query.classId && query.classId !== 'all' ? { class_id: Number(query.classId) } : (!fac.admin ? { class_id: { in: fac.classes || [] } } : {})) };

  const [subs, duels, studentsRaw] = await Promise.all([
    prisma.sprintSubmission.findMany({ where: { ...(studentId ? { user_id: studentId } : {}), game: gameWhere }, include: { game: { select: { id: true, title: true, mode: true } }, team: { select: { name: true, marks: true, eliminated: true } }, user: { select: USER_SEL } }, orderBy: { updated_at: 'desc' }, take: 300 }),
    prisma.duelMatch.findMany({ where: { ...(studentId ? { OR: [{ player1_id: studentId }, { player2_id: studentId }] } : {}), game: gameWhere }, include: { game: { select: { id: true, title: true } }, player1: { select: USER_SEL }, player2: { select: USER_SEL } }, orderBy: { updated_at: 'desc' }, take: 200 }),
    prisma.user.findMany({ where: stuWhere, select: USER_SEL, orderBy: { created_at: 'asc' }, take: 300 })
  ]);

  const entries = subs.map((s) => ({
    key: `sub-${s.id}`, played_at: s.submitted_at || s.updated_at, game_id: s.game.id, game_title: s.game.title,
    mode: s.game.mode, mode_label: MODES[s.game.mode] || s.game.mode, student: fmtUser(s.user),
    team_or_match: s.team?.name || 'Individual', level: s.level_no, score: s.team?.marks ?? s.score,
    result: s.game.mode === 'live_quiz' ? `${(s.answers || []).filter((a) => a.correct).length}/${(s.answers || []).length} Qs` : `${s.tests_passed}/${s.tests_total} tests`,
    flags: activeFlags(s.flags), status: s.team?.eliminated ? 'eliminated' : s.status
  }));
  duels.forEach((d) => {
    const [p1, p2] = [fmtUser(d.player1), fmtUser(d.player2)];
    [[p1, p2.name, d.p1_score], [p2, p1.name, d.p2_score]].forEach(([u, opp, score]) => {
      if (studentId && u.id !== studentId) return;
      entries.push({ key: `duel-${d.id}-${u.id}`, played_at: d.updated_at, game_id: d.game.id, game_title: d.game.title, mode: 'duel', mode_label: MODES.duel, student: u, team_or_match: `R${d.round_no} vs ${opp}`, level: d.round_no, score, result: d.winner_id === u.id ? 'Winner' : (d.status === 'finished' ? 'Completed' : 'Live'), flags: 0, status: d.status });
    });
  });
  entries.sort((a, b) => new Date(b.played_at).getTime() - new Date(a.played_at).getTime());
  return { entries, students: studentsRaw.map(fmtUser) };
}

// ---------- STUDENT SIDE ----------

async function listStudentGames(userId) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, class_id: true } });
  if (!user) throw err(404, 'Student not found.');
  const games = await prisma.sprintGame.findMany({
    where: { status: { in: ['active', 'closed'] }, OR: [{ class_id: user.class_id ?? -1 }, { class_id: null }] },
    include: { teams: true, duels: { where: { OR: [{ player1_id: userId }, { player2_id: userId }] } }, submissions: { where: { user_id: userId }, select: { id: true, level_no: true, score: true, status: true, tests_passed: true, tests_total: true } } },
    orderBy: { created_at: 'desc' }
  });
  return games.map((g) => {
    const myTeam = g.teams.find((t) => Array.isArray(t.members) && t.members.some((m) => m.user_id === userId)) || null;
    return {
      id: g.id, title: g.title, mode: g.mode, mode_label: MODES[g.mode] || g.mode, status: g.status,
      current_level: g.current_level, quiz_phase: g.quiz_phase, closes_at: g.closes_at, strict_typing: g.strict_typing,
      my_team: myTeam ? { id: myTeam.id, name: myTeam.name, eliminated: myTeam.eliminated, revived: myTeam.revived, extra_tries: myTeam.extra_tries, marks: myTeam.marks } : null,
      my_duels_count: g.duels.length, my_submissions: g.submissions
    };
  });
}

async function getStudentGameState(gameId, userId, ua = '') {
  const game = await requireGame(gameId, null);
  const [myTeam, mySubs, myDuels] = await Promise.all([
    findMyTeam(game.id, userId),
    prisma.sprintSubmission.findMany({ where: { game_id: game.id, user_id: userId }, orderBy: { updated_at: 'desc' } }),
    prisma.duelMatch.findMany({ where: { game_id: game.id, OR: [{ player1_id: userId }, { player2_id: userId }] }, include: { player1: { select: USER_SEL }, player2: { select: USER_SEL } }, orderBy: { round_no: 'desc' } })
  ]);
  const level = game.mode === 'live_quiz' ? game.current_level : clamp(game.current_level || 1, 1, 3, 1);
  const rawProb = TEAM_MODES.has(game.mode) ? (myTeam?.assigned_problems?.[String(level)] || myTeam?.assigned_problems?.['1'] || null) : null;
  const qs = Array.isArray(game.questions) ? game.questions : [];
  const q = game.mode === 'live_quiz' ? qs[level] : null;
  const teamSubs = myTeam ? await prisma.sprintSubmission.findMany({ where: { game_id: game.id, team_id: myTeam.id }, orderBy: { updated_at: 'desc' } }) : mySubs;
  const sub = teamSubs.find((s) => s.level_no === level) || mySubs[0] || null;

  return {
    game: {
      id: game.id, title: game.title, mode: game.mode, mode_label: MODES[game.mode] || game.mode,
      status: game.status, current_level: level, quiz_phase: game.quiz_phase,
      closes_at: game.closes_at, window_closed: Boolean(game.closes_at && Date.now() > new Date(game.closes_at).getTime()),
      level_minutes: game.level_minutes, strict_typing: game.strict_typing, refuse_phones: game.refuse_phones,
      idle_sec: game.idle_sec, capture_photos: game.capture_photos, languages: game.languages
    },
    phone_refused: isPhoneBlocked(game, ua), my_team: myTeam, max_tries: 1 + (myTeam?.extra_tries || 0),
    current_problem: rawProb ? { id: rawProb.id, title: rawProb.title, statement: rawProb.statement, starter_code: rawProb.starter_code || '', lang: rawProb.lang || 'c', samples: rawProb.samples || [] } : null,
    current_quiz_question: q ? { q_index: level, total: qs.length, prompt: q.prompt, options: q.options || [], points: q.points || 10, answer_index: game.quiz_phase === 'reveal' || game.quiz_phase === 'ended' ? q.answer_index : null } : null,
    my_duels: myDuels.map((d) => ({ ...d, player1: fmtUser(d.player1), player2: fmtUser(d.player2), question: d.status === 'finished' ? d.question : { ...d.question, answer_index: undefined } })),
    submission: sub ? { id: sub.id, level_no: sub.level_no, attempt_no: sub.attempt_no, aim: sub.aim || '', algorithm: sub.algorithm || '', code: sub.code || '', lang: sub.lang, output: sub.output || '', tests_passed: sub.tests_passed, tests_total: sub.tests_total, answers: sub.answers || [], score: sub.score, status: sub.status, active_flags: activeFlags(sub.flags) } : null
  };
}

async function getOrCreateSubmission(game, userId, team, levelNo) {
  const existing = await prisma.sprintSubmission.findFirst({ where: { game_id: game.id, ...(team ? { team_id: team.id } : { user_id: userId }), level_no: levelNo }, orderBy: { attempt_no: 'desc' } });
  if (existing && (existing.status === 'in_progress' || game.mode !== 'anytime_task' || !team || existing.attempt_no >= 1 + (team.extra_tries || 0))) return existing;
  return prisma.sprintSubmission.create({ data: { game_id: game.id, team_id: team?.id || null, user_id: userId, level_no: levelNo, attempt_no: existing ? existing.attempt_no + 1 : 1, lang: game.languages[0] || 'c' } });
}

async function recordStudentTelemetry(gameId, userId, body = {}, ua = '') {
  const game = await requireGame(gameId, null);
  if (isPhoneBlocked(game, ua)) throw err(403, 'Phones are refused for strict typing sprints.');
  const myTeam = await findMyTeam(game.id, userId);
  const sub = await getOrCreateSubmission(game, userId, myTeam, clamp(body.level_no ?? game.current_level ?? 1, 1, 3, 1));
  const replay_frames = Array.isArray(body.frames)
    ? [...(sub.replay_frames || []), ...body.frames.slice(0, 30).map((f) => ({ t: Number(f.t) || Date.now(), code: String(f.code || '').slice(0, 12000), len: Number(f.len) || 0, ev: String(f.ev || 'type').slice(0, 32) }))].slice(-180)
    : (sub.replay_frames || []);
  const flags = Array.isArray(body.flags)
    ? [...(sub.flags || []), ...body.flags.slice(0, 10).map((f, i) => ({ id: f.id || `fl-${Date.now()}-${i}`, type: String(f.type || 'flag').slice(0, 32), detail: String(f.detail || '').slice(0, 200), at: f.at || new Date().toISOString(), forgiven: false }))].slice(-100)
    : (sub.flags || []);
  const photos = typeof body.photo === 'string' && body.photo.startsWith('data:image/') && body.photo.length < 180_000
    ? [...(sub.photos || []), { at: new Date().toISOString(), data_url: body.photo }].slice(-12)
    : (sub.photos || []);
  await prisma.sprintSubmission.update({ where: { id: sub.id }, data: { replay_frames, flags, photos, ...(body.code !== undefined ? { code: String(body.code) } : {}), ...(body.lang ? { lang: String(body.lang) } : {}) } });
  return { ok: true, submission_id: sub.id, active_flags: activeFlags(flags), replay_count: replay_frames.length };
}

async function runStudentSprintCode(gameId, userId, body = {}) {
  const game = await requireGame(gameId, null);
  const myTeam = await findMyTeam(game.id, userId);
  const prob = await resolveProb(myTeam?.assigned_problems?.[String(clamp(body.level_no ?? game.current_level ?? 1, 1, 3, 1))] || null, game.class_id);
  const lang = LANGS.has(String(body.lang || '').toLowerCase()) ? String(body.lang).toLowerCase() : 'c';
  return runCodeTests(body.code || '', lang, { ...prob, tests: [] });
}

async function submitStudentWork(gameId, userId, body = {}, ua = '') {
  const game = await requireGame(gameId, null);
  if (game.status !== 'active') throw err(403, 'This game is not currently active.');
  if (game.closes_at && Date.now() > new Date(game.closes_at).getTime()) throw err(403, 'The submission window has closed.');

  if (game.mode === 'live_quiz') {
    const qs = Array.isArray(game.questions) ? game.questions : [];
    const qIdx = clamp(body.q_index ?? game.current_level, 0, Math.max(0, qs.length - 1), 0);
    const q = qs[qIdx]; if (!q) throw err(400, 'Invalid question.');
    const choice = Number(body.choice); const correct = choice === Number(q.answer_index);
    const sub = await getOrCreateSubmission(game, userId, null, 1);
    const answers = [...(Array.isArray(sub.answers) ? sub.answers : []).filter((a) => Number(a.q_index) !== qIdx), { q_index: qIdx, choice, correct, ms: clamp(body.ms ?? 0, 0, 300_000, 0), at: new Date().toISOString() }];
    const score = answers.reduce((s, a) => s + (a.correct ? Number(qs[a.q_index]?.points || 10) : 0), 0);
    await prisma.sprintSubmission.update({ where: { id: sub.id }, data: { answers, score, status: 'submitted', submitted_at: new Date() } });
    return { ok: true, correct, score, answers_count: answers.length };
  }

  if (game.mode === 'duel') {
    const match = await prisma.duelMatch.findFirst({ where: { id: Number(body.match_id), game_id: game.id, OR: [{ player1_id: userId }, { player2_id: userId }] } });
    if (!match) throw err(404, 'Duel match not found.');
    const isP1 = match.player1_id === userId; const q = match.question || {};
    let score = 0; let ans;
    if (q.kind === 'code') {
      const lang = LANGS.has(String(body.lang || '').toLowerCase()) ? String(body.lang).toLowerCase() : 'c';
      const run = await runCodeTests(body.code || '', lang, await resolveProb(q, game.class_id));
      score = run.total ? round2((run.passed / run.total) * 100) : 0;
      ans = { kind: 'code', lang, passed: run.passed, total: run.total, chosen: `${run.passed}/${run.total} tests` };
    } else {
      const choice = Number(body.choice); const correct = choice === Number(q.answer_index);
      score = correct ? Number(q.points || 10) : 0;
      ans = { kind: 'mcq', choice, chosen: q.options?.[choice] ?? String(choice), correct };
    }
    const ms = clamp(body.ms ?? 0, 0, 600_000, 0);
    const patch = isP1 ? { p1_score: score, p1_time_ms: ms, p1_answer: ans } : { p2_score: score, p2_time_ms: ms, p2_answer: ans };
    if (isP1 ? match.p2_answer : match.p1_answer) {
      const [s1, s2] = isP1 ? [score, match.p2_score] : [match.p1_score, score];
      const [t1, t2] = isP1 ? [ms, match.p2_time_ms ?? 999999] : [match.p1_time_ms ?? 999999, ms];
      patch.winner_id = s1 !== s2 ? (s1 > s2 ? match.player1_id : match.player2_id) : (t1 <= t2 ? match.player1_id : match.player2_id);
      patch.status = 'finished';
    }
    return { ok: true, score, match: await prisma.duelMatch.update({ where: { id: match.id }, data: patch }) };
  }

  if (isPhoneBlocked(game, ua)) throw err(403, 'Phones are refused for strict typing sprints.');
  const myTeam = await findMyTeam(game.id, userId);
  if (myTeam?.eliminated) throw err(403, 'Your team was eliminated from this sprint.');
  const levelNo = clamp(body.level_no ?? game.current_level ?? 1, 1, 3, 1);
  const sub = await getOrCreateSubmission(game, userId, myTeam, levelNo);
  const lang = LANGS.has(String(body.lang || '').toLowerCase()) ? String(body.lang).toLowerCase() : 'c';
  const run = await runCodeTests(body.code || '', lang, await resolveProb(myTeam?.assigned_problems?.[String(levelNo)] || null, game.class_id));
  const submission = await prisma.sprintSubmission.update({
    where: { id: sub.id },
    data: {
      aim: body.aim !== undefined ? String(body.aim) : sub.aim,
      algorithm: body.algorithm !== undefined ? String(body.algorithm) : sub.algorithm,
      code: String(body.code || ''), lang, output: run.output,
      tests_passed: run.passed, tests_total: run.total, score: run.total ? round2((run.passed / run.total) * 100) : 0,
      status: 'submitted', submitted_at: new Date()
    }
  });
  return { ok: true, submission, tests_passed: run.passed, tests_total: run.total, output: run.output };
}

module.exports = {
  MODES, listGames, createGame, getGameDetail, updateGame, deleteGame,
  startGame, endGame, reopenWindow, spinProblems, advanceLevel, stepLiveQuiz,
  createTeam, importTeamsCsv, deleteTeam, saveTeamMarks, setTeamEliminated, grantTeamRetry,
  getReplayDetail, forgiveFlag, downloadLabRecordPdf, pairDuels, decideDuel, deleteDuel,
  buildGameReport, exportReportExcel, exportReportPdf, getGamesLog,
  listStudentGames, getStudentGameState, recordStudentTelemetry, runStudentSprintCode, submitStudentWork
};
