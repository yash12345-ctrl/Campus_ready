'use strict';
// V7 — Express API. Runs as a normal Node server (Render, Koyeb, a VPS) or as one
// Vercel serverless function (see api/index.js). All database access uses Supabase's REST API
// with the service-role key, which never leaves the server.
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const compiler = require('./lib/compiler');
const BANK = require('./data/bank.json');

const BASE = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SECRET = process.env.SESSION_SECRET;
const TZ = process.env.APP_TIMEZONE || 'Asia/Kolkata';
const DAILY_COMPILE_LIMIT = Number(process.env.DAILY_COMPILE_LIMIT || 250);
const CONFIG_OK = Boolean(BASE && KEY && SECRET && SECRET.length >= 32);
if (!CONFIG_OK) console.error('Set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and SESSION_SECRET (32+ characters).');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '150kb' }));
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' https://storage.googleapis.com; media-src 'self' blob:; frame-ancestors 'none'",
    'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(), fullscreen=(self)' });
  if (req.path.startsWith('/api/')) {
    res.set('Cache-Control', 'no-store');
    if (!CONFIG_OK && req.path !== '/api/health') return res.status(500).json({ error: 'Server is not configured. Set the environment variables.' });
  }
  next();
});

// ---------------------------------------------------------------- helpers
async function db(table, { method = 'GET', query = '', body, prefer } = {}) {
  const r = await fetch(`${BASE}/rest/v1/${table}${query}`, {
    method,
    headers: { apikey: KEY, ...(KEY.startsWith('eyJ') ? { Authorization: `Bearer ${KEY}` } : {}), 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const t = await r.text();
  if (!r.ok) throw Error(`Database ${r.status}: ${t.slice(0, 180)}`);
  return t ? JSON.parse(t) : null;
}
const rpc = (fn, args) => db(`rpc/${fn}`, { method: 'POST', body: args });
const fail = (res, e) => {
  if (e.code === 'NO_COMPILER') return res.status(503).json({ error: 'Compiler not configured on the server.' });
  if (e.code === 'COMPILER_DOWN') return res.status(503).json({ error: e.message });
  console.error(e);
  res.status(500).json({ error: 'Server error. Check service logs.' });
};
const route = (fn) => async (req, res) => { try { await fn(req, res); } catch (e) { fail(res, e); } };
const enc = encodeURIComponent;
const isUuid = (x) => /^[a-f0-9-]{36}$/i.test(String(x));
const validRegNo = (x) => typeof x === 'string' && /^[A-Za-z0-9_-]{3,40}$/.test(x);
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ }); // YYYY-MM-DD
const cache = new Map();
async function cached(key, ms, fn) {
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  const value = await fn();
  cache.set(key, { value, until: Date.now() + ms });
  return value;
}
const bust = (...keys) => keys.forEach((k) => cache.delete(k));

function auth(req, res, next) {
  try { req.user = jwt.verify((req.headers.authorization || '').replace(/^Bearer /, ''), SECRET, { algorithms: ['HS256'] }); next(); }
  catch { res.status(401).json({ error: 'Login required' }); }
}
// Roles: the super admin (is_admin) sees every section; co-faculty see only the sections assigned to them.
async function facultyInfo(userId) {
  return cached('fi:' + userId, 30000, async () => {
    const u = (await db('cq_users', { query: `?id=eq.${userId}&select=is_admin,active,role` }))[0];
    if (!u || u.role !== 'faculty' || u.active === false) return { ok: false, admin: false, classes: [] };
    if (u.is_admin) return { ok: true, admin: true, classes: null };
    const rows = await db('cq_faculty_classes', { query: `?faculty_id=eq.${userId}&select=class_id` });
    return { ok: true, admin: false, classes: rows.map((r) => Number(r.class_id)) };
  });
}
const facultyClasses = async (user) => (await facultyInfo(user.id)).classes; // null = every section (admin)
async function canAccessClass(user, classId) {
  const i = await facultyInfo(user.id);
  return i.admin || (classId !== null && classId !== undefined && classId !== '' && i.classes.includes(Number(classId)));
}
function faculty(req, res, next) {
  if (req.user.role !== 'faculty') return res.status(403).json({ error: 'Faculty only' });
  facultyInfo(req.user.id).then((i) => { if (!i.ok) return res.status(403).json({ error: 'This faculty account is disabled.' }); req.fac = i; next(); }, (e) => fail(res, e));
}
function admin(req, res, next) { if (!req.fac?.admin) return res.status(403).json({ error: 'Only the main admin can do this.' }); next(); }

// Simple in-memory limiter (per server instance). Good enough to stop accidents and button-mashing.
const hits = new Map();
function limited(key, max, windowMs) {
  const now = Date.now();
  const h = hits.get(key);
  if (!h || h.reset < now) { hits.set(key, { n: 1, reset: now + windowMs }); return false; }
  h.n++;
  return h.n > max;
}
setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (v.reset < now) hits.delete(k); }, 60000).unref();
function compileAllowed(req, res) {
  if (limited('gap:' + req.user.id, 1, 3000)) { res.status(429).json({ error: 'Please wait a few seconds between runs.' }); return false; }
  if (limited('day:' + req.user.id + ':' + today(), DAILY_COMPILE_LIMIT, 86400000)) { res.status(429).json({ error: `Daily compile limit (${DAILY_COMPILE_LIMIT}) reached. Come back tomorrow!` }); return false; }
  return true;
}

// ---------------------------------------------------------------- question bank
const XP = { mcq: [10, 15, 20], code: [20, 30, 40] };
const xpFor = (it) => XP[it.type][(it.level || 1) - 1] || 10;
const builtIn = new Map(BANK.items.map((it) => [it.id, it]));

function fromFacultyRow(q) {
  const type = q.type === 'code' ? 'code' : 'mcq';
  const base = { id: 'f-' + q.id, custom: true, class_id: q.class_id ?? null, type, topic: q.topic || 'custom', level: Math.min(3, Math.max(1, q.level || 1)), title: q.title, interview: !!q.interview, hint: q.hint || '', explain: q.explain || '' };
  if (type === 'mcq') return { ...base, code: q.code || '', q: q.question, options: q.options || [], answer: Number(q.answer) };
  return { ...base, statement: q.question, input: '', output: '', starter: q.code || '#include <stdio.h>\n\nint main(void) {\n    \n    return 0;\n}\n', samples: q.samples || [], tests: q.tests || [], solution: q.solution || '', solutionLang: q.lang || 'c', langs: Object.keys(compiler.LANGS) };
}
async function customItems() {
  return cached('custom', 60000, async () => (await db('cq_questions', { query: '?active=eq.true&select=*&order=created_at.asc' })).map(fromFacultyRow));
}
async function findItem(id) {
  if (builtIn.has(id)) return builtIn.get(id);
  if (/^f-\d+$/.test(id)) return (await customItems()).find((x) => x.id === id) || null;
  return null;
}
// Questions a section can see: built-in + faculty questions for every section + that section's own.
const visibleTo = (it, cls) => !it.custom || it.class_id === null || Number(it.class_id) === Number(cls);
async function itemsForClass(cls) { return [...BANK.items, ...(await customItems()).filter((c) => visibleTo(c, cls))]; }
async function findItemFor(req, id) {
  const it = typeof id === 'string' ? await findItem(id) : null;
  return it && (req.user.role === 'faculty' || visibleTo(it, req.user.cls)) ? it : null;
}
const langFor = (it, l) => { const langs = it.langs || Object.keys(compiler.LANGS); return langs.includes(l) ? l : null; };
function publicItem(it) {
  const { answer, explain, tests, solution, ...rest } = it;
  return { ...rest, xp: xpFor(it), hidden: tests ? tests.length : 0 };
}
// Built-in items only, so the daily pick never shifts when faculty add questions mid-day.
function dailyId() {
  const pool = BANK.items.filter((i) => i.type === 'code' || i.interview).map((i) => i.id).sort();
  const h = crypto.createHash('sha256').update('cquest:' + today()).digest().readUInt32BE(0);
  return pool[h % pool.length];
}

async function touch(userId, activity, points, success) {
  const p = await rpc('cq_touch', { p_user: userId, p_activity: activity, p_points: points, p_success: success });
  if (success) {
    if (activity === dailyId()) {
      const bonus = await rpc('cq_touch', { p_user: userId, p_activity: 'daily-' + today(), p_points: 10, p_success: true });
      return { ...bonus, awarded: p.awarded + bonus.awarded, dailyBonus: bonus.awarded };
    }
  }
  return p;
}
const record = (user_id, activity_id, kind, result, score, extras = {}) =>
  db('cq_attempts', { method: 'POST', body: { user_id, activity_id, kind, result, score, ...extras } });

// ---------------------------------------------------------------- auth
app.post('/api/auth/login', route(async (req, res) => {
  const { reg_no, password } = req.body || {};
  if (!validRegNo(reg_no) || typeof password !== 'string') return res.status(400).json({ error: 'Invalid credentials' });
  const k1 = 'login:' + reg_no.toLowerCase(), k2 = 'loginip:' + req.ip;
  if ((hits.get(k1)?.n || 0) >= 8 || (hits.get(k2)?.n || 0) >= 30) return res.status(429).json({ error: 'Too many failed attempts. Try again in 15 minutes.' });
  const u = (await db('cq_users', { query: `?reg_no=eq.${enc(reg_no)}&select=*` }))[0];
  if (u && u.active === false) return res.status(403).json({ error: 'This account is disabled. Contact your faculty.' });
  if (!u || !(await bcrypt.compare(password, u.password_hash))) { limited(k1, 1e9, 900000); limited(k2, 1e9, 900000); return res.status(401).json({ error: 'Invalid credentials' }); }
  hits.delete(k1);
  db('cq_users', { method: 'PATCH', query: `?id=eq.${u.id}`, body: { last_login_at: new Date().toISOString() } }).catch(() => {});
  const token = jwt.sign({ id: u.id, reg_no: u.reg_no, role: u.role, cls: u.class_id ?? null }, SECRET, { expiresIn: '8h', algorithm: 'HS256' });
  res.json({ token, user: { reg_no: u.reg_no, display_name: u.display_name, role: u.role, must_change_password: u.must_change_password } });
}));

app.post('/api/auth/change-password', auth, route(async (req, res) => {
  const { current_password, new_password } = req.body || {};
  if (typeof new_password !== 'string' || new_password.length < 10 || new_password.length > 128) return res.status(400).json({ error: 'New password must have 10–128 characters' });
  const u = (await db('cq_users', { query: `?id=eq.${req.user.id}&select=*` }))[0];
  if (!u || typeof current_password !== 'string' || !(await bcrypt.compare(current_password, u.password_hash))) return res.status(403).json({ error: 'Incorrect current password' });
  await db('cq_users', { method: 'PATCH', query: `?id=eq.${req.user.id}`, body: { password_hash: await bcrypt.hash(new_password, 12), must_change_password: false } });
  res.json({ ok: true });
}));

app.get('/api/me', auth, route(async (req, res) => {
  const u = (await db('cq_users', { query: `?id=eq.${req.user.id}&select=id,reg_no,display_name,role,must_change_password,is_admin,class_id` }))[0] || {};
  if (u.class_id) u.class = (await cached('class:' + u.class_id, 300000, () => db('cq_classes', { query: `?id=eq.${u.class_id}&select=code,name` })))[0] || null;
  res.json(u);
}));

// ---------------------------------------------------------------- student
app.get('/api/bank', auth, route(async (req, res) => {
  const items = req.user.role === 'faculty' ? [...BANK.items, ...(await customItems())] : await itemsForClass(req.user.cls);
  const topics = [...BANK.topics];
  const known = new Set(topics.map((t) => t.id));
  const list = items.map((it) => (known.has(it.topic) ? it : { ...it, topic: 'custom' }));
  if (list.some((i) => i.topic === 'custom')) topics.push({ track: 'programming', id: 'custom', name: 'From your faculty', icon: '🧑‍🏫', notes: ['Questions added by your faculty.'] });
  res.json({ tracks: BANK.tracks, topics, items: list.map(publicItem), languages: compiler.LANGUAGE_LIST, daily: dailyId(), date: today() });
}));

app.get('/api/progress', auth, route(async (req, res) => {
  const p = (await db('cq_progress', { query: `?user_id=eq.${req.user.id}&select=xp,completed,attempts,streak,best_streak,last_active_date` }))[0];
  res.json(p || { xp: 0, completed: [], attempts: 0, streak: 0, best_streak: 0 });
}));

app.post('/api/quiz', auth, route(async (req, res) => {
  const { activity_id, answer } = req.body || {};
  const it = await findItemFor(req, activity_id);
  if (!it || it.type !== 'mcq' || !Number.isInteger(answer) || answer < 0 || answer >= it.options.length) return res.status(400).json({ error: 'Invalid quiz answer' });
  const correct = answer === it.answer;
  const pts = xpFor(it);
  const [, progress] = await Promise.all([
    record(req.user.id, it.id, 'quiz', correct ? 'correct' : 'incorrect', correct ? pts : 0, { answer: String(answer) }),
    touch(req.user.id, it.id, pts, correct),
  ]);
  bust('board');
  res.json({ correct, correctAnswer: it.answer, explain: it.explain || '', awarded: progress.awarded, dailyBonus: progress.dailyBonus || 0, progress });
}));

app.post('/api/submit', auth, route(async (req, res) => {
  const { activity_id, source_code, paste_count = 0, lang = 'c' } = req.body || {};
  const it = await findItemFor(req, activity_id);
  if (!it || it.type !== 'code') return res.status(400).json({ error: 'Unknown problem' });
  const language = langFor(it, lang);
  if (!language) return res.status(400).json({ error: 'That language is not available for this problem.' });
  if (typeof source_code !== 'string' || !source_code.trim() || source_code.length > 20000 || !Number.isInteger(paste_count) || paste_count < 0 || paste_count > 10000) return res.status(400).json({ error: 'Invalid submission' });
  if (!it.samples.length && !it.tests.length) return res.status(400).json({ error: 'This problem has no test cases yet.' });
  if (!compileAllowed(req, res)) return;
  const all = [...it.samples, ...it.tests];
  const run = await compiler.runTests(source_code, all, language);
  const passed = run.results.filter((r) => r.pass).length;
  const success = !run.compile_output && passed === all.length;
  const pts = xpFor(it);
  const summary = run.compile_output ? 'Compilation error' : run.results.map((r, i) => `#${i + 1} ${r.verdict}`).join('\n');
  const [, progress] = await Promise.all([
    record(req.user.id, it.id, 'code', success ? 'passed' : run.compile_output ? 'compile error' : `${passed}/${all.length} passed`, success ? pts : 0,
      { source_code, stdout: summary.slice(0, 2000), stderr: String(run.compile_output || '').slice(0, 4000), paste_count, lang: language }),
    touch(req.user.id, it.id, pts, success),
  ]);
  bust('board');
  const ns = it.samples.length;
  res.json({
    success, passed, total: all.length, compile_output: run.compile_output, awarded: progress.awarded, dailyBonus: progress.dailyBonus || 0, progress,
    results: run.results.map((r, i) => (i < ns ? { sample: true, input: all[i].in, expected: all[i].out, got: r.got.slice(0, 2000), verdict: r.verdict, pass: r.pass } : { sample: false, verdict: r.verdict, pass: r.pass })),
  });
}));

// Solutions unlock after solving, or after 3 attempts.
app.get('/api/solution/:id', auth, route(async (req, res) => {
  const it = await findItemFor(req, req.params.id);
  if (!it || it.type !== 'code' || !it.solution) return res.status(404).json({ error: 'No solution available' });
  const [p, tries] = await Promise.all([
    db('cq_progress', { query: `?user_id=eq.${req.user.id}&select=completed` }),
    db('cq_attempts', { query: `?user_id=eq.${req.user.id}&activity_id=eq.${enc(it.id)}&select=id&limit=3` }),
  ]);
  const solved = (p[0]?.completed || []).includes(it.id);
  if (!solved && tries.length < 3) return res.status(403).json({ error: `Solution unlocks after you solve it or after 3 attempts (${tries.length}/3 so far).` });
  res.json({ solution: it.solution, lang: it.solutionLang || 'c' });
}));

// Free-form run: playground (activity_id "code") and robot maze levels ("maze-1" .. "maze-10").
const plans = ['RRR', 'RRRRRR', 'RRRDD', 'RRDDRRDD', 'DDDRRR', 'DDDDDD', 'RRDDDRRRUU', 'RRRRDDDD', 'RRDDRRUURRDD', 'DDRRUURRRRDDDD'];
const delta = { RIGHT: [0, 1], LEFT: [0, -1], UP: [-1, 0], DOWN: [1, 0] };
function checkMaze(n, output) {
  const seq = plans[n - 1]; let r = 1, c = 1; const allowed = new Set(['1,1']);
  for (const ch of seq) { r += (ch === 'D') - (ch === 'U'); c += (ch === 'R') - (ch === 'L'); allowed.add(`${r},${c}`); }
  const goal = `${r},${c}`; r = 1; c = 1;
  const cmds = output.trim().split(/\s+/).filter(Boolean);
  if (!cmds.length || cmds.length > 150) return false;
  for (const cmd of cmds) { if (!delta[cmd]) return false; r += delta[cmd][0]; c += delta[cmd][1]; if (!allowed.has(`${r},${c}`)) return false; }
  return `${r},${c}` === goal;
}
app.post('/api/run', auth, route(async (req, res) => {
  const { source_code, stdin = '', activity_id = 'code', paste_count = 0, lang = 'c' } = req.body || {};
  if (!compiler.LANGS[lang]) return res.status(400).json({ error: 'Unknown language' });
  if (typeof source_code !== 'string' || source_code.length > 20000 || typeof stdin !== 'string' || stdin.length > 5000 || !Number.isInteger(paste_count) || paste_count < 0 || paste_count > 10000) return res.status(400).json({ error: 'Invalid submission' });
  const maze = /^maze-(10|[1-9])$/.test(activity_id), n = maze ? Number(activity_id.slice(5)) : 0;
  const practice = !maze && activity_id !== 'code' && builtIn.has(activity_id); // "Run with my input" on a practice problem
  if (!maze && !practice && activity_id !== 'code' && !/^f-\d+$/.test(activity_id)) return res.status(400).json({ error: 'Invalid activity' });
  if (!compileAllowed(req, res)) return;
  const x = await compiler.execute(source_code, stdin, { lang: maze ? 'c' : lang });
  const success = maze ? x.status === 'ok' && checkMaze(n, x.stdout) : false;
  let awarded = 0, progress = null;
  if (maze) {
    await record(req.user.id, activity_id, 'maze', success ? 'passed' : x.status, success ? 20 : 0, { source_code, stdin, stdout: x.stdout.slice(0, 2000), stderr: (x.compile_output || x.stderr).slice(0, 4000), paste_count });
    progress = await touch(req.user.id, activity_id, 20, success); awarded = progress.awarded; bust('board');
  } else if (activity_id === 'code') {
    await record(req.user.id, 'playground', 'code', x.status, 0, { source_code, stdin, stdout: x.stdout.slice(0, 2000), stderr: (x.compile_output || x.stderr).slice(0, 4000), paste_count, lang });
  }
  res.json({ status: x.status, stdout: x.stdout.slice(0, 20000), stderr: x.stderr.slice(0, 5000), compile_output: x.compile_output, message: x.message, success, awarded, progress, backend: x.backend });
}));

// ---------------------------------------------------------------- live data
async function board() {
  return cached('board', 15000, async () => {
    const rows = await db('cq_board', { query: '?select=user_id,reg_no,display_name,class_id,xp,solved,attempts,streak,best_streak,last_active_date,last_seen&order=xp.desc,solved.desc,reg_no.asc' });
    rows.forEach((r) => { r.online = !!r.last_seen && Date.now() - Date.parse(r.last_seen) < 120000; });
    return rows;
  });
}
// Leaderboards are per class: students compete with their own classmates.
async function classBoard(cls) {
  const want = cls === undefined || cls === null || cls === '' ? null : Number(cls);
  const rows = (await board()).filter((r) => (r.class_id === null ? null : Number(r.class_id)) === want).map((r) => ({ ...r }));
  let rank = 0, prev = null;
  rows.forEach((r, i) => { if (r.xp !== prev) { rank = i + 1; prev = r.xp; } r.rank = rank; });
  return rows;
}
const publicRow = (r) => ({ rank: r.rank, reg_no: r.reg_no, name: r.display_name, xp: r.xp, solved: r.solved, streak: r.streak, online: r.online });

app.get('/api/leaderboard', auth, route(async (req, res) => {
  const rows = await classBoard(req.user.cls);
  const me = rows.find((r) => r.user_id === req.user.id);
  res.json({ top: rows.slice(0, 50).map(publicRow), me: me ? publicRow(me) : null, online: rows.filter((r) => r.online).length, updated: new Date().toISOString() });
}));

// Called by every open student page about once a minute: marks the student online and returns a tiny live summary.
const lastPulse = new Map();
app.post('/api/pulse', auth, route(async (req, res) => {
  const now = Date.now();
  if (now - (lastPulse.get(req.user.id) || 0) > 50000) {
    lastPulse.set(req.user.id, now);
    await db('cq_progress', { method: 'POST', query: '?on_conflict=user_id', body: { user_id: req.user.id, last_seen: new Date().toISOString() }, prefer: 'resolution=merge-duplicates' });
  }
  const rows = await classBoard(req.user.cls);
  const me = rows.find((r) => r.user_id === req.user.id);
  res.json({ top: rows.slice(0, 5).map(publicRow), me: me ? publicRow(me) : null, online: rows.filter((r) => r.online).length });
}));

app.post('/api/event', auth, route(async (req, res) => {
  const { type, activity_id = '' } = req.body || {};
  const allowed = ['paste', 'copy-blocked', 'fullscreen-exit', 'tab-hidden', 'tab-visible', 'window-blur', 'window-focus', 'lesson-open', 'mock-start', 'mock-finish'];
  if (!allowed.includes(type)) return res.status(400).json({ error: 'Invalid event' });
  if (limited('ev:' + req.user.id, 120, 3600000)) return res.json({ ok: true }); // silently drop floods
  await db('cq_events', { method: 'POST', body: { user_id: req.user.id, type, activity_id: String(activity_id).slice(0, 80), metadata: {} } });
  res.json({ ok: true });
}));

// ---------------------------------------------------------------- faculty
app.get('/api/faculty/overview', auth, faculty, route(async (req, res) => {
  const cls = req.query.class === 'none' ? null : req.query.class;
  if (cls !== null && cls !== undefined && !/^\d+$/.test(cls)) return res.status(400).json({ error: 'Invalid class' });
  if (cls === undefined) return res.status(400).json({ error: 'Choose a class' });
  if (cls === null ? !req.fac.admin : !(await canAccessClass(req.user, cls))) return res.status(403).json({ error: 'Not your section' });
  const [rows, comp, custom] = await Promise.all([
    classBoard(cls),
    cached('completed', 15000, () => db('cq_progress', { query: '?select=user_id,completed' })),
    customItems(),
  ]);
  const solveCount = {};
  const students = new Set(rows.map((r) => r.user_id));
  for (const p of comp) if (students.has(p.user_id)) for (const id of p.completed || []) solveCount[id] = (solveCount[id] || 0) + 1;
  const perStudent = Object.fromEntries(comp.map((p) => [p.user_id, (p.completed || []).filter((c) => !c.startsWith('daily-'))]));
  res.json({
    students: rows.map((r) => ({ id: r.user_id, reg_no: r.reg_no, name: r.display_name, class_id: r.class_id, xp: r.xp, solved: r.solved, attempts: r.attempts, streak: r.streak, best_streak: r.best_streak, lastSeen: r.last_seen, lastActive: r.last_active_date, online: r.online, rank: r.rank, completed: perStudent[r.user_id] || [] })),
    solveCount, topics: BANK.topics.map(({ id, name, icon, track }) => ({ id, name, icon, track })),
    items: [...BANK.items, ...custom.filter((c) => visibleTo(c, cls))].map((i) => ({ id: i.id, title: i.title, topic: i.topic, type: i.type, level: i.level, interview: !!i.interview, custom: !!i.custom })),
    tracks: BANK.tracks,
    updated: new Date().toISOString(),
  });
}));
app.get('/api/faculty/students', auth, faculty, route(async (req, res) => { // V4-compatible
  const mine = req.fac.classes;
  res.json((await board()).filter((r) => mine === null || mine.includes(Number(r.class_id))).map((r) => ({ id: r.user_id, reg_no: r.reg_no, name: r.display_name, xp: r.xp, completed: r.solved, attempts: r.attempts, lastSeen: r.last_seen, online: r.online })));
}));
app.get('/api/faculty/student/:id', auth, faculty, route(async (req, res) => {
  if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid student' });
  const id = req.params.id;
  const su = (await db('cq_users', { query: `?id=eq.${id}&select=class_id` }))[0];
  if (!su || !(await canAccessClass(req.user, su.class_id))) return res.status(403).json({ error: 'Not your student' });
  const [attempts, events] = await Promise.all([
    db('cq_attempts', { query: `?user_id=eq.${id}&select=*&order=created_at.desc&limit=100` }),
    db('cq_events', { query: `?user_id=eq.${id}&select=*&order=created_at.desc&limit=200` }),
  ]);
  res.json({ attempts, events });
}));
app.get('/api/faculty/questions', auth, faculty, route(async (req, res) => {
  const scope = req.fac.admin ? '' : `&class_id=in.(${req.fac.classes.join(',') || '0'})`;
  const [qs, users, classes] = await Promise.all([
    db('cq_questions', { query: `?active=eq.true${scope}&select=id,title,type,topic,level,interview,class_id,created_by,created_at&order=created_at.desc` }),
    cached('faculty-names', 60000, () => db('cq_users', { query: '?role=eq.faculty&select=id,reg_no,display_name' })),
    cached('class-codes', 60000, () => db('cq_classes', { query: '?select=id,code' })),
  ]);
  const who = new Map(users.map((u) => [u.id, u.reg_no])), code = new Map(classes.map((c) => [c.id, c.code]));
  res.json(qs.map((q) => ({ ...q, by: who.get(q.created_by) || '', section: q.class_id ? code.get(q.class_id) || '?' : 'All sections' })));
}));

function parseTests(x) {
  if (!Array.isArray(x)) return null;
  const out = x.slice(0, 20).map((t) => ({ in: String(t?.in ?? '').slice(0, 5000), out: compiler.norm(String(t?.out ?? '')).slice(0, 5000) }));
  return out.map((t) => ({ ...t, in: t.in && !t.in.endsWith('\n') ? t.in + '\n' : t.in }));
}
app.post('/api/faculty/questions/check', auth, faculty, route(async (req, res) => {
  const tests = parseTests(req.body?.tests);
  if (!tests?.length || typeof req.body?.solution !== 'string') return res.status(400).json({ error: 'Provide a solution and at least one test' });
  if (!compileAllowed(req, res)) return;
  res.json(await compiler.runTests(req.body.solution, tests, compiler.langOf(req.body.lang)));
}));
app.post('/api/questions', auth, faculty, route(async (req, res) => {
  const b = req.body || {};
  const type = b.type === 'code' ? 'code' : 'mcq';
  if (!b.title || !b.question) return res.status(400).json({ error: 'Title and question are required' });
  const row = {
    title: String(b.title).slice(0, 160), type, question: String(b.question).slice(0, 5000), code: String(b.code || '').slice(0, 10000),
    hint: String(b.hint || '').slice(0, 2000), explain: String(b.explain || '').slice(0, 2000), topic: String(b.topic || 'custom').slice(0, 40),
    level: Math.min(3, Math.max(1, Number(b.level) || 1)), interview: !!b.interview, active: true,
    class_id: b.class_id === null || b.class_id === '' || b.class_id === undefined ? null : Number(b.class_id), created_by: req.user.id,
  };
  if (row.class_id === null ? !req.fac.admin : !(await canAccessClass(req.user, row.class_id))) return res.status(403).json({ error: req.fac.admin ? 'Unknown section' : 'Choose one of your sections' });
  if (type === 'mcq') {
    const options = Array.isArray(b.options) ? b.options.map((o) => String(o).slice(0, 500)).filter(Boolean) : [];
    const answer = Number(b.answer);
    if (options.length < 2 || options.length > 6 || !Number.isInteger(answer) || answer < 0 || answer >= options.length) return res.status(400).json({ error: 'MCQ needs 2–6 options and the index of the correct one' });
    Object.assign(row, { options, answer: String(answer) });
  } else {
    const tests = parseTests(b.tests);
    if (!tests?.length) return res.status(400).json({ error: 'Coding questions need at least one test case' });
    const ns = Math.min(Math.max(Number(b.sampleCount) || 1, 0), tests.length);
    Object.assign(row, { samples: tests.slice(0, ns), tests: tests.slice(ns), solution: String(b.solution || '').slice(0, 20000), lang: compiler.langOf(b.lang), answer: '' });
  }
  await db('cq_questions', { method: 'POST', body: row });
  bust('custom');
  res.json({ ok: true });
}));
app.delete('/api/questions/:id', auth, faculty, route(async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
  const q = (await db('cq_questions', { query: `?id=eq.${req.params.id}&select=class_id` }))[0];
  if (!q || (q.class_id === null ? !req.fac.admin : !(await canAccessClass(req.user, q.class_id)))) return res.status(403).json({ error: 'You can only remove questions in your own sections' });
  await db('cq_questions', { method: 'PATCH', query: `?id=eq.${req.params.id}`, body: { active: false } });
  bust('custom');
  res.json({ ok: true });
}));

// ---------------------------------------------------------------- health / keep-alive
// GET /api/health?db=1 touches the database, which also stops a free Supabase project from pausing.
app.get('/api/health', route(async (req, res) => {
  const out = { ok: CONFIG_OK, compilers: compiler.order(), items: BANK.items.length, time: new Date().toISOString() };
  if (req.query.db && CONFIG_OK) { await db('cq_users', { query: '?select=id&limit=1' }); out.db = 'ok'; }
  res.json(out);
}));

// ---------------------------------------------------------------- classes + proctored exams
const ctx = { db, rpc, auth, faculty, admin, route, findItem, compiler, compileAllowed, cached, bust, isUuid, validRegNo,
  facultyInfo, facultyClasses, canAccessClass, allItems: itemsForClass, topics: () => BANK.topics };
require('./lib/exams')(app, ctx);
require('./lib/admin')(app, ctx);

app.use(express.static(path.join(__dirname, 'public'), { index: 'index.html', maxAge: '5m' }));

module.exports = app;
if (require.main === module) {
  if (!CONFIG_OK) process.exit(1);
  app.listen(process.env.PORT || 3000, '0.0.0.0', () => console.log(`Server V7 running on :${process.env.PORT || 3000} — compilers: ${compiler.order().join(' → ') || 'none'}`));
}
