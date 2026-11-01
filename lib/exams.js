'use strict';
// Classes, student import and proctored exams.
//
// Anti-cheating is layered, because no single browser signal is reliable:
//  1. Prevention   — every student gets a different random question set and shuffled options,
//                    copy/paste blocked, fullscreen required, one device at a time, server-side timer.
//  2. Detection    — the exam page reports tab switches, window blur, fullscreen exits, idle periods,
//                    typing bursts after idling (typical of copying from a phone), DevTools/PrintScreen keys,
//                    second screens, heartbeat gaps; optional webcam snapshots and on-device phone detection.
//  3. Response     — weighted risk score, live faculty monitor, warnings, auto-submit after N serious flags.
// The server decides each event's weight; the browser only reports what happened.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const WEIGHTS = {
  'tab-hidden': 3, 'window-blur': 2, 'fullscreen-exit': 3, 'paste-blocked': 1, 'copy-blocked': 1, 'large-insert': 3,
  'idle': 1, 'burst-after-idle': 4, 'devtools-key': 3, 'printscreen': 3, 'context-menu': 0, 'multi-screen': 3, 'resize': 1,
  'reload': 1, 'device-change': 5, 'offline': 2, 'camera-denied': 3, 'camera-stopped': 3, 'phone-detected': 5,
  'no-person': 3, 'multiple-people': 4, 'shortcut-blocked': 1, 'student-note': 0, 'pointer-left': 1,
};
const DEFAULTS = {
  topics: [], mcq: 10, code: 2, interviewOnly: false, levels: [1, 2, 3], ids: [], mcqMarks: 1, codeMarks: 5, shuffle: true,
  fullscreen: true, blockCopyPaste: true, idleSeconds: 60, camera: 'off', snapshotEvery: 60, maxViolations: 0, allowRun: true,
  showResult: 'after_close',
};
const GRACE_MS = 15000;

function cleanConfig(c = {}, validTopics) {
  const n = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Math.round(Number(v)))) : d);
  return {
    topics: Array.isArray(c.topics) ? c.topics.filter((t) => validTopics.has(t)).slice(0, 20) : [],
    mcq: n(c.mcq, 0, 60, DEFAULTS.mcq), code: n(c.code, 0, 10, DEFAULTS.code),
    interviewOnly: !!c.interviewOnly,
    levels: Array.isArray(c.levels) && c.levels.length ? c.levels.map(Number).filter((l) => [1, 2, 3].includes(l)) : [1, 2, 3],
    ids: Array.isArray(c.ids) ? c.ids.filter((x) => typeof x === 'string' && /^[a-z0-9-]{2,40}$/.test(x)).slice(0, 70) : [],
    mcqMarks: n(c.mcqMarks, 0, 100, 1), codeMarks: n(c.codeMarks, 0, 100, 5), shuffle: c.shuffle !== false,
    fullscreen: c.fullscreen !== false, blockCopyPaste: c.blockCopyPaste !== false,
    idleSeconds: n(c.idleSeconds, 0, 900, 60),
    camera: ['off', 'snapshots', 'ai'].includes(c.camera) ? c.camera : 'off',
    snapshotEvery: n(c.snapshotEvery, 20, 600, 60),
    maxViolations: n(c.maxViolations, 0, 50, 0),
    allowRun: c.allowRun !== false,
    showResult: ['immediately', 'after_close', 'never'].includes(c.showResult) ? c.showResult : 'after_close',
    languages: Array.isArray(c.languages) && c.languages.filter((l) => ALL_LANGS.includes(l)).length ? c.languages.filter((l) => ALL_LANGS.includes(l)) : ALL_LANGS,
    accessCode: typeof c.accessCode === 'string' ? c.accessCode.trim().slice(0, 20) : '',           // announced in the room
    allowedIps: typeof c.allowedIps === 'string' ? c.allowedIps.split(/[\s,]+/).filter(Boolean).slice(0, 20).join(', ') : '', // lab network only
    desktopOnly: !!c.desktopOnly,
    hideOnBlur: c.hideOnBlur !== false,
  };
}
const ALL_LANGS = ['c', 'cpp', 'java', 'python'];
// IP allow-list: exact addresses, IPv4 CIDR (10.1.0.0/16) or wildcards (10.1.*).
function ipAllowed(ip, list) {
  if (!list) return true;
  ip = String(ip || '').replace(/^::ffff:/, '');
  const v4 = (x) => x.split('.').reduce((n, o) => (n << 8) + Number(o), 0) >>> 0;
  return list.split(/[\s,]+/).filter(Boolean).some((rule) => {
    if (rule.includes('*')) return new RegExp('^' + rule.replace(/\./g, '\\.').replace(/\*/g, '\\d+') + '$').test(ip);
    if (rule.includes('/') && /^\d+\.\d+\.\d+\.\d+$/.test(ip)) {
      const [base, bits] = rule.split('/'); const b = Number(bits);
      if (!/^\d+\.\d+\.\d+\.\d+$/.test(base) || !(b >= 0 && b <= 32)) return false;
      const mask = b === 0 ? 0 : (~0 << (32 - b)) >>> 0;
      return (v4(ip) & mask) === (v4(base) & mask);
    }
    return rule === ip;
  });
}
// On Vercel, x-real-ip is set by Vercel itself (clients can't forge it). Elsewhere use the address recorded by the
// one trusted proxy (app.set('trust proxy', 1)), which is also not forgeable by the client.
const clientIp = (req) => String((process.env.VERCEL && req.headers['x-real-ip']) || req.ip || '').trim().replace(/^::ffff:/, '');
const isMobile = (req) => /Android|iPhone|iPad|iPod|Mobile|Silk|Kindle/i.test(String(req.headers['user-agent'] || ''));
const proctorPart = (c) => ({ fullscreen: c.fullscreen, blockCopyPaste: c.blockCopyPaste, idleSeconds: c.idleSeconds, camera: c.camera, snapshotEvery: c.snapshotEvery, maxViolations: c.maxViolations, allowRun: c.allowRun, showResult: c.showResult, mcqMarks: c.mcqMarks, codeMarks: c.codeMarks,
  languages: c.languages, needsCode: !!c.accessCode, labOnly: !!c.allowedIps, desktopOnly: c.desktopOnly, hideOnBlur: c.hideOnBlur });
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const validSnapshot = (s) => typeof s === 'string' && s.length < 40000 && /^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s);
const newSid = () => crypto.randomBytes(18).toString('base64url');

module.exports = function mountExams(app, ctx) {
  const { db, rpc, auth, faculty, route, findItem, allItems, topics, compiler, compileAllowed, cached, bust, isUuid, validRegNo } = ctx;
  const topicIds = () => new Set(topics().map((t) => t.id));

  const { facultyClasses, canAccessClass, admin } = ctx;

  // ------------------------------------------------------------ classes & students
  app.get('/api/faculty/classes', auth, faculty, route(async (req, res) => {
    const [classes, students, mine] = await Promise.all([
      db('cq_classes', { query: '?select=*&order=code.asc' }),
      db('cq_users', { query: '?role=eq.student&select=class_id' }),
      facultyClasses(req.user),
    ]);
    const counts = {};
    for (const s of students) counts[s.class_id ?? 'none'] = (counts[s.class_id ?? 'none'] || 0) + 1;
    const visible = classes.filter((c) => mine === null || mine.includes(Number(c.id))).map((c) => ({ ...c, students: counts[c.id] || 0 }));
    res.json({ classes: visible, unassigned: mine === null ? counts.none || 0 : 0, all: mine === null, admin: req.fac.admin });
  }));

  app.post('/api/faculty/classes', auth, faculty, admin, route(async (req, res) => {
    const b = req.body || {};
    const code = String(b.code || '').trim();
    if (!/^[A-Za-z0-9_.-]{2,40}$/.test(code) || !String(b.name || '').trim()) return res.status(400).json({ error: 'Class code (letters, digits, - _ .) and name are required' });
    const row = { code, name: String(b.name).trim().slice(0, 120), department: String(b.department || '').slice(0, 120), year: Number(b.year) || null,
      section: String(b.section || '').slice(0, 20), academic_year: String(b.academic_year || '').slice(0, 20), institution: String(b.institution || '').slice(0, 160) };
    let created;
    try { created = (await db('cq_classes', { method: 'POST', body: row, prefer: 'return=representation' }))[0]; }
    catch (e) { if (/409|duplicate/.test(e.message)) return res.status(409).json({ error: 'That class code already exists' }); throw e; }
    res.json(created);
  }));

  // Import students into a class: rows of { reg_no, name, password, email }. Existing reg numbers are moved
  // into the class (their passwords are NOT changed).
  app.post('/api/faculty/classes/:id/import', auth, faculty, route(async (req, res) => {
    const classId = Number(req.params.id);
    if (!Number.isInteger(classId) || !(await canAccessClass(req.user, classId))) return res.status(403).json({ error: 'Not your class' });
    const rows = Array.isArray(req.body?.rows) ? req.body.rows.slice(0, 400) : [];
    const errors = [];
    const clean = [];
    const seen = new Set();
    rows.forEach((r, i) => {
      const reg = String(r.reg_no || '').trim(), name = String(r.name || '').trim(), pw = String(r.password || '');
      if (!validRegNo(reg)) return errors.push(`Row ${i + 1}: invalid reg no "${reg}"`);
      if (seen.has(reg)) return errors.push(`Row ${i + 1}: duplicate ${reg}`);
      seen.add(reg);
      clean.push({ reg, name: name.slice(0, 120) || reg, pw, email: String(r.email || '').slice(0, 160) });
    });
    if (!clean.length) return res.status(400).json({ error: 'No valid rows', errors });
    const existing = new Set();
    for (let i = 0; i < clean.length; i += 100) {
      const part = clean.slice(i, i + 100).map((c) => `"${c.reg}"`).join(',');
      (await db('cq_users', { query: `?reg_no=in.(${encodeURIComponent(part)})&select=reg_no,role` })).forEach((u) => existing.add(u.reg_no));
    }
    const toCreate = clean.filter((c) => !existing.has(c.reg));
    const weak = toCreate.filter((c) => c.pw.length < 8);
    if (weak.length) return res.status(400).json({ error: `Temporary passwords must be 8+ characters (e.g. ${weak.slice(0, 3).map((w) => w.reg).join(', ')})`, errors });
    const created = [];
    for (let i = 0; i < toCreate.length; i += 25) {
      const batch = await Promise.all(toCreate.slice(i, i + 25).map(async (c) => ({ reg_no: c.reg, display_name: c.name, email: c.email, role: 'student', class_id: classId, must_change_password: true, password_hash: await bcrypt.hash(c.pw, 10) })));
      created.push(...(await db('cq_users', { method: 'POST', body: batch, prefer: 'return=representation' })));
    }
    if (created.length) await db('cq_progress', { method: 'POST', query: '?on_conflict=user_id', body: created.map((u) => ({ user_id: u.id, last_seen: null })), prefer: 'resolution=ignore-duplicates' });
    const moved = clean.filter((c) => existing.has(c.reg)).map((c) => c.reg);
    if (moved.length) await db('cq_users', { method: 'PATCH', query: `?role=eq.student&reg_no=in.(${encodeURIComponent(moved.map((r) => `"${r}"`).join(','))})`, body: { class_id: classId } });
    bust('board');
    res.json({ created: created.length, moved: moved.length, errors });
  }));

  // Reset a student's password / move class / deactivate.
  app.patch('/api/faculty/students/:id', auth, faculty, route(async (req, res) => {
    if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid student' });
    const u = (await db('cq_users', { query: `?id=eq.${req.params.id}&role=eq.student&select=id,class_id` }))[0];
    if (!u || !(await canAccessClass(req.user, u.class_id))) return res.status(403).json({ error: 'Not your student' });
    const b = req.body || {}, patch = {};
    if (b.password !== undefined) { if (String(b.password).length < 8) return res.status(400).json({ error: 'Temporary password must be 8+ characters' }); patch.password_hash = await bcrypt.hash(String(b.password), 10); patch.must_change_password = true; }
    if (b.class_id === null) patch.class_id = null; // remove from section
    else if (b.class_id !== undefined) { if (!(await canAccessClass(req.user, b.class_id))) return res.status(403).json({ error: 'Not your section' }); patch.class_id = Number(b.class_id); }
    if (b.active !== undefined) patch.active = !!b.active;
    if (!Object.keys(patch).length) return res.status(400).json({ error: 'Nothing to change' });
    await db('cq_users', { method: 'PATCH', query: `?id=eq.${u.id}`, body: patch });
    bust('board');
    res.json({ ok: true });
  }));

  // ------------------------------------------------------------ exam helpers
  const state = (e) => { const t = Date.now(); return t < Date.parse(e.opens_at) ? 'upcoming' : t > Date.parse(e.closes_at) ? 'closed' : 'open'; };
  const expired = (a) => a.status === 'in_progress' && Date.now() > Date.parse(a.deadline) + GRACE_MS;
  const effStatus = (a) => (expired(a) ? 'submitted' : a.status);
  async function loadExam(id) {
    if (!/^\d+$/.test(String(id))) return null;
    return cached('exam:' + id, 10000, async () => (await db('cq_exams', { query: `?id=eq.${id}&select=*` }))[0] || null);
  }
  async function examForStudent(req) {
    const e = await loadExam(req.params.id);
    if (!e || (e.class_id !== null && Number(e.class_id) !== Number(req.user.cls))) return null;
    return e;
  }
  const attemptIds = new Map();
  async function loadAttempt(examId, userId) {
    return (await db('cq_exam_attempts', { query: `?exam_id=eq.${examId}&user_id=eq.${userId}&select=*` }))[0] || null;
  }
  async function finalizeIfExpired(a) {
    if (expired(a)) { await db('cq_exam_attempts', { method: 'PATCH', query: `?id=eq.${a.id}&status=eq.in_progress`, body: { status: 'submitted', submitted_at: a.deadline } }); a.status = 'submitted'; a.submitted_at = a.deadline; }
    return a;
  }
  async function pickQuestions(cfg, classId) {
    const items = (await allItems(classId)).filter((i) => i.type !== 'code' || (i.langs || ALL_LANGS).some((l) => cfg.languages.includes(l)));
    if (cfg.ids.length) {
      const chosen = cfg.ids.map((id) => items.find((i) => i.id === id)).filter(Boolean);
      return cfg.shuffle ? [...shuffle(chosen.filter((i) => i.type === 'mcq')), ...shuffle(chosen.filter((i) => i.type === 'code'))] : chosen;
    }
    const pool = items.filter((i) => (!cfg.topics.length || cfg.topics.includes(i.topic)) && cfg.levels.includes(i.level) && (!cfg.interviewOnly || i.interview));
    const mcq = shuffle(pool.filter((i) => i.type === 'mcq')).slice(0, cfg.mcq);
    const code = shuffle(pool.filter((i) => i.type === 'code' && (i.samples.length + i.tests.length) > 0)).slice(0, cfg.code);
    return [...mcq, ...code];
  }
  function score(a, cfg, items) {
    let s = 0;
    for (const qid of a.questions) {
      const it = items.get(qid); if (!it) continue;
      if (it.type === 'mcq' && a.answers[qid] !== undefined && Number(a.answers[qid]) === it.answer) s += cfg.mcqMarks;
      if (it.type === 'code' && a.code[qid]?.total) s += (cfg.codeMarks * a.code[qid].passed) / a.code[qid].total;
    }
    return Math.round(s * 100) / 100;
  }
  const countAnswered = (a) => Object.keys(a.answers).length + Object.keys(a.code).length;
  async function itemMap(ids) { const m = new Map(); for (const id of ids) { const it = await findItem(id); if (it) m.set(id, it); } return m; }
  function studentView(a, e, items) {
    const cfg = cleanConfig(e.config, topicIds());
    const questions = a.questions.map((qid) => {
      const it = items.get(qid); if (!it) return null;
      if (it.type === 'mcq') {
        const p = a.perms[qid] || it.options.map((_, i) => i);
        return { id: qid, type: 'mcq', title: it.title, code: it.code || '', q: it.q, options: p.map((k) => it.options[k]), marks: cfg.mcqMarks };
      }
      return { id: qid, type: 'code', title: it.title, statement: it.statement, input: it.input || '', output: it.output || '', samples: it.samples, starter: it.starter, hidden: it.tests.length, marks: cfg.codeMarks,
        langs: (it.langs || ALL_LANGS).filter((l) => cfg.languages.includes(l)) };
    }).filter(Boolean);
    const answers = {};
    for (const [qid, orig] of Object.entries(a.answers)) { const p = a.perms[qid]; answers[qid] = p ? p.indexOf(Number(orig)) : Number(orig); }
    const code = {};
    for (const [qid, c] of Object.entries(a.code)) code[qid] = { source: c.source, passed: c.passed, total: c.total, lang: c.lang || 'c' };
    return { exam: { id: e.id, title: e.title, instructions: e.instructions, proctor: proctorPart(cfg), closes_at: e.closes_at },
      attempt: { id: a.id, status: effStatus(a), deadline: a.deadline, answers, code, message: a.message, message_at: a.message_at, risk: a.risk, violations: a.violations },
      questions, serverNow: new Date().toISOString() };
  }
  async function activeAttempt(req, res) {
    const e = await examForStudent(req);
    if (!e) { res.status(404).json({ error: 'Exam not found' }); return null; }
    const a = await loadAttempt(e.id, req.user.id);
    if (!a) { res.status(400).json({ error: 'Start the exam first' }); return null; }
    if (a.session_id !== req.body?.sid) { res.status(409).json({ error: 'This exam was opened on another device or tab.', moved: true }); return null; }
    await finalizeIfExpired(a);
    if (a.status !== 'in_progress') { res.status(410).json({ error: a.status === 'terminated' ? 'Your exam was ended.' : 'Time is up — your exam has been submitted.', status: a.status }); return null; }
    const cfg = cleanConfig(e.config, topicIds());
    if (!ipAllowed(clientIp(req), cfg.allowedIps)) { res.status(403).json({ error: 'This exam can only be written from the lab network.' }); return null; }
    return { e, a, cfg };
  }
  async function beat(a, sid, events, cfg, current = null, focus = null) {
    return rpc('cq_exam_beat', { p_attempt: a.id, p_session: sid, p_events: events, p_current: current, p_focus: focus, p_limit: cfg.maxViolations });
  }

  // ------------------------------------------------------------ student exam API
  app.get('/api/exams', auth, route(async (req, res) => {
    if (req.user.role !== 'student') return res.json({ exams: [] });
    const cls = req.user.cls;
    const filter = cls ? `or=(class_id.eq.${Number(cls)},class_id.is.null)` : 'class_id=is.null';
    const [exams, attempts] = await Promise.all([
      db('cq_exams', { query: `?${filter}&select=id,title,instructions,opens_at,closes_at,duration_min,config&order=opens_at.desc&limit=30` }),
      db('cq_exam_attempts', { query: `?user_id=eq.${req.user.id}&select=exam_id,status,deadline,score,max_score,submitted_at` }),
    ]);
    const byExam = new Map(attempts.map((a) => [a.exam_id, a]));
    res.json({ serverNow: new Date().toISOString(), exams: exams.map((e) => {
      const a = byExam.get(e.id), cfg = cleanConfig(e.config, topicIds()), st = state(e);
      const showScore = a && effStatus(a) !== 'in_progress' && (cfg.showResult === 'immediately' || (cfg.showResult === 'after_close' && st === 'closed'));
      return { id: e.id, title: e.title, instructions: e.instructions, opens_at: e.opens_at, closes_at: e.closes_at, duration_min: e.duration_min, state: st,
        proctor: proctorPart(cfg), questions: cfg.ids.length || cfg.mcq + cfg.code,
        attempt: a ? { status: effStatus(a), deadline: a.deadline, score: showScore ? Number(a.score) : null, max_score: showScore ? Number(a.max_score) : null } : null };
    }) });
  }));

  app.post('/api/exams/:id/start', auth, route(async (req, res) => {
    if (req.user.role !== 'student') return res.status(403).json({ error: 'Students only' });
    const e = await examForStudent(req);
    if (!e) return res.status(404).json({ error: 'Exam not found' });
    const cfg = cleanConfig(e.config, topicIds());
    if (!ipAllowed(clientIp(req), cfg.allowedIps)) return res.status(403).json({ error: `This exam can only be written from the lab network (your address: ${clientIp(req)}).` });
    if (cfg.desktopOnly && isMobile(req)) return res.status(403).json({ error: 'This exam must be written on a laptop or desktop computer, not a phone or tablet.' });
    const codeOk = !cfg.accessCode || String(req.body?.code || '').trim().toLowerCase() === cfg.accessCode.toLowerCase();
    let a = await loadAttempt(e.id, req.user.id);
    if (a) {
      await finalizeIfExpired(a);
      if (a.status !== 'in_progress') return res.status(410).json({ error: 'You have already finished this exam.', status: a.status });
      const sid = req.body?.sid;
      if (sid && sid === a.session_id) {
        await beat(a, sid, [{ type: 'reload', detail: 'Exam page reopened', weight: WEIGHTS.reload }], cfg);
        return res.json({ sid, ...studentView(a, e, await itemMap(a.questions)) });
      }
      if (!codeOk) return res.status(403).json({ error: 'Enter the access code announced by your invigilator.', needsCode: true });
      const fresh = newSid();
      await db('cq_exam_attempts', { method: 'PATCH', query: `?id=eq.${a.id}`, body: { session_id: fresh } });
      a.session_id = fresh;
      await beat(a, fresh, [{ type: 'device-change', detail: `Exam reopened from another device/tab (${String(req.headers['user-agent'] || '').slice(0, 120)})`, weight: WEIGHTS['device-change'] }], cfg);
      return res.json({ sid: fresh, ...studentView(a, e, await itemMap(a.questions)) });
    }
    if (state(e) !== 'open') return res.status(400).json({ error: state(e) === 'upcoming' ? 'This exam has not opened yet.' : 'This exam is closed.' });
    if (!codeOk) return res.status(403).json({ error: 'Wrong or missing access code. Ask your invigilator.', needsCode: true });
    const qs = await pickQuestions(cfg, e.class_id);
    if (!qs.length) return res.status(500).json({ error: 'No questions match this exam\'s settings. Ask your faculty.' });
    const perms = {};
    for (const q of qs) if (q.type === 'mcq') perms[q.id] = cfg.shuffle ? shuffle(q.options.map((_, i) => i)) : q.options.map((_, i) => i);
    const maxScore = qs.reduce((s, q) => s + (q.type === 'mcq' ? cfg.mcqMarks : cfg.codeMarks), 0);
    const deadline = new Date(Math.min(Date.now() + e.duration_min * 60000, Date.parse(e.closes_at))).toISOString();
    const sid = newSid();
    try {
      a = (await db('cq_exam_attempts', { method: 'POST', prefer: 'return=representation', body: { exam_id: e.id, user_id: req.user.id, deadline, session_id: sid, questions: qs.map((q) => q.id), perms, max_score: maxScore } }))[0];
    } catch (err) {
      if (/409|duplicate/.test(err.message)) return res.status(409).json({ error: 'Exam already started in another tab. Reload this page.' });
      throw err;
    }
    res.json({ sid, ...studentView(a, e, new Map(qs.map((q) => [q.id, q]))) });
  }));

  app.post('/api/exams/:id/answer', auth, route(async (req, res) => {
    const x = await activeAttempt(req, res); if (!x) return;
    const { a, cfg } = x;
    const { qid, choice } = req.body || {};
    const it = a.questions.includes(qid) ? await findItem(qid) : null;
    if (!it || it.type !== 'mcq' || !Number.isInteger(choice) || choice < -1 || choice >= it.options.length) return res.status(400).json({ error: 'Invalid answer' });
    if (choice === -1) delete a.answers[qid];
    else a.answers[qid] = a.perms[qid] ? a.perms[qid][choice] : choice;
    const s = score(a, cfg, await itemMap(a.questions));
    await db('cq_exam_attempts', { method: 'PATCH', query: `?id=eq.${a.id}&session_id=eq.${encodeURIComponent(a.session_id)}`, body: { answers: a.answers, score: s, current_q: qid, answered: countAnswered(a) } });
    res.json({ ok: true, saved: Object.keys(a.answers).length });
  }));

  app.post('/api/exams/:id/code', auth, route(async (req, res) => {
    const x = await activeAttempt(req, res); if (!x) return;
    const { a, cfg } = x;
    const { qid, source, lang = 'c' } = req.body || {};
    const it = a.questions.includes(qid) ? await findItem(qid) : null;
    if (!it || it.type !== 'code' || typeof source !== 'string' || !source.trim() || source.length > 20000) return res.status(400).json({ error: 'Invalid submission' });
    if (!cfg.languages.includes(lang) || !(it.langs || ALL_LANGS).includes(lang)) return res.status(400).json({ error: 'That language is not allowed for this question.' });
    if (!compileAllowed(req, res)) return;
    const all = [...it.samples, ...it.tests];
    const run = await compiler.runTests(source, all, lang);
    const passed = run.compile_output ? 0 : run.results.filter((r) => r.pass).length;
    const prev = a.code[qid];
    a.code[qid] = { source, lang, passed: Math.max(passed, prev?.passed || 0), total: all.length, last: passed, at: new Date().toISOString(), runs: (prev?.runs || 0) + 1 };
    const s = score(a, cfg, await itemMap(a.questions));
    await db('cq_exam_attempts', { method: 'PATCH', query: `?id=eq.${a.id}&session_id=eq.${encodeURIComponent(a.session_id)}`, body: { code: a.code, score: s, current_q: qid, answered: countAnswered(a) } });
    const ns = it.samples.length;
    res.json({ passed, total: all.length, best: a.code[qid].passed, compile_output: run.compile_output,
      results: run.results.map((r, i) => (i < ns ? { sample: true, input: all[i].in, expected: all[i].out, got: r.got.slice(0, 2000), verdict: r.verdict, pass: r.pass } : { sample: false, verdict: r.verdict, pass: r.pass })) });
  }));

  app.post('/api/exams/:id/run', auth, route(async (req, res) => {
    const x = await activeAttempt(req, res); if (!x) return;
    if (!x.cfg.allowRun) return res.status(403).json({ error: 'Running custom input is disabled in this exam.' });
    const { source, stdin = '', lang = 'c' } = req.body || {};
    if (!x.cfg.languages.includes(lang)) return res.status(400).json({ error: 'That language is not allowed in this exam.' });
    if (typeof source !== 'string' || source.length > 20000 || typeof stdin !== 'string' || stdin.length > 5000) return res.status(400).json({ error: 'Invalid run' });
    if (!compileAllowed(req, res)) return;
    const r = await compiler.execute(source, stdin, { lang });
    res.json({ status: r.status, stdout: r.stdout.slice(0, 20000), stderr: r.stderr.slice(0, 5000), compile_output: r.compile_output, message: r.message });
  }));

  // Heartbeat every ~10 s: batched proctoring events in, live status/messages out.
  app.post('/api/exams/:id/beat', auth, route(async (req, res) => {
    const e = await examForStudent(req);
    if (!e) return res.status(404).json({ error: 'Exam not found' });
    const key = e.id + ':' + req.user.id;
    let aid = attemptIds.get(key);
    let a = null;
    if (!aid) { a = await loadAttempt(e.id, req.user.id); if (!a) return res.status(400).json({ error: 'Start the exam first' }); aid = a.id; attemptIds.set(key, aid); }
    const cfg = cleanConfig(e.config, topicIds());
    let snaps = 0;
    const events = (Array.isArray(req.body?.events) ? req.body.events : []).slice(0, 40).filter((ev) => ev && WEIGHTS[ev.type] !== undefined).map((ev) => {
      const out = { type: ev.type, detail: String(ev.detail || '').slice(0, 300), weight: WEIGHTS[ev.type] };
      if (ev.snapshot && snaps < 3 && validSnapshot(ev.snapshot)) { out.snapshot = ev.snapshot; snaps++; }
      return out;
    });
    const r = await rpc('cq_exam_beat', { p_attempt: aid, p_session: String(req.body?.sid || ''), p_events: events, p_current: typeof req.body?.current === 'string' ? req.body.current.slice(0, 40) : null, p_focus: typeof req.body?.focus === 'string' ? req.body.focus.slice(0, 20) : null, p_limit: cfg.maxViolations });
    if (r.error) { attemptIds.delete(key); return res.status(400).json({ error: 'Attempt not found' }); }
    if (r.moved) return res.status(409).json({ moved: true, error: 'This exam was opened on another device or tab.' });
    let status = r.status;
    if (status === 'in_progress' && Date.now() > Date.parse(r.deadline) + GRACE_MS) {
      await db('cq_exam_attempts', { method: 'PATCH', query: `?id=eq.${aid}&status=eq.in_progress`, body: { status: 'submitted', submitted_at: r.deadline } });
      status = 'submitted';
    }
    res.json({ status, message: r.message, message_at: r.message_at, deadline: r.deadline, risk: r.risk, violations: r.violations, serverNow: new Date().toISOString() });
  }));

  app.post('/api/exams/:id/snapshot', auth, route(async (req, res) => {
    const e = await examForStudent(req);
    if (!e || !validSnapshot(req.body?.image)) return res.status(400).json({ error: 'Invalid snapshot' });
    await db('cq_exam_attempts', { method: 'PATCH', query: `?exam_id=eq.${e.id}&user_id=eq.${req.user.id}&session_id=eq.${encodeURIComponent(String(req.body.sid || ''))}`, body: { last_snapshot: req.body.image, last_snapshot_at: new Date().toISOString() } });
    res.json({ ok: true });
  }));

  app.post('/api/exams/:id/submit', auth, route(async (req, res) => {
    const x = await activeAttempt(req, res); if (!x) return;
    await db('cq_exam_attempts', { method: 'PATCH', query: `?id=eq.${x.a.id}&status=eq.in_progress`, body: { status: 'submitted', submitted_at: new Date().toISOString() } });
    const show = x.cfg.showResult === 'immediately';
    res.json({ ok: true, score: show ? Number(x.a.score) : null, max_score: show ? Number(x.a.max_score) : null });
  }));

  // Detailed result for the student (only when the faculty's setting allows it).
  app.get('/api/exams/:id/result', auth, route(async (req, res) => {
    const e = await examForStudent(req);
    if (!e) return res.status(404).json({ error: 'Exam not found' });
    const cfg = cleanConfig(e.config, topicIds());
    const a = await loadAttempt(e.id, req.user.id);
    if (!a || effStatus(a) === 'in_progress') return res.status(400).json({ error: 'Not finished yet' });
    if (cfg.showResult === 'never' || (cfg.showResult === 'after_close' && state(e) !== 'closed')) return res.status(403).json({ error: cfg.showResult === 'never' ? 'Results are not published for this exam.' : 'Results appear after the exam closes.' });
    const items = await itemMap(a.questions);
    res.json({ score: Number(a.score), max_score: Number(a.max_score), status: effStatus(a), questions: a.questions.map((qid) => {
      const it = items.get(qid); if (!it) return null;
      if (it.type === 'mcq') return { id: qid, type: 'mcq', title: it.title, code: it.code || '', q: it.q, options: it.options, yours: a.answers[qid] ?? null, correct: it.answer, explain: it.explain || '' };
      return { id: qid, type: 'code', title: it.title, passed: a.code[qid]?.passed || 0, total: it.samples.length + it.tests.length };
    }).filter(Boolean) });
  }));

  // ------------------------------------------------------------ faculty exam API
  app.get('/api/faculty/exams', auth, faculty, route(async (req, res) => {
    const mine = await facultyClasses(req.user);
    const cls = req.query.class;
    let q = '?select=id,class_id,title,opens_at,closes_at,duration_min,config,created_at&order=opens_at.desc&limit=100';
    if (cls) q += cls === 'none' ? '&class_id=is.null' : `&class_id=eq.${Number(cls)}`;
    let exams = await db('cq_exams', { query: q });
    if (mine !== null) exams = exams.filter((e) => e.class_id === null || mine.includes(Number(e.class_id)));
    const ids = exams.map((e) => e.id);
    const atts = ids.length ? await db('cq_exam_attempts', { query: `?exam_id=in.(${ids.join(',')})&select=exam_id,status,deadline` }) : [];
    res.json(exams.map((e) => { const as = atts.filter((a) => a.exam_id === e.id); return { ...e, state: state(e), started: as.length, finished: as.filter((a) => effStatus(a) !== 'in_progress').length }; }));
  }));

  app.post('/api/faculty/exams', auth, faculty, route(async (req, res) => {
    const b = req.body || {};
    const classId = b.class_id === null || b.class_id === '' || b.class_id === undefined ? null : Number(b.class_id);
    if (classId === null ? !req.fac.admin : !(await canAccessClass(req.user, classId))) return res.status(403).json({ error: 'Choose one of your classes' });
    const opens = Date.parse(b.opens_at), closes = Date.parse(b.closes_at), dur = Number(b.duration_min);
    if (!String(b.title || '').trim() || !Number.isFinite(opens) || !Number.isFinite(closes) || closes <= opens || !(dur >= 1 && dur <= 600)) return res.status(400).json({ error: 'Title, valid open/close times (close after open) and a duration of 1–600 minutes are required' });
    const config = cleanConfig(b.config, topicIds());
    if (!config.ids.length && config.mcq + config.code === 0) return res.status(400).json({ error: 'Choose at least one question' });
    const row = (await db('cq_exams', { method: 'POST', prefer: 'return=representation', body: { class_id: classId, title: String(b.title).slice(0, 160), instructions: String(b.instructions || '').slice(0, 4000), opens_at: new Date(opens).toISOString(), closes_at: new Date(closes).toISOString(), duration_min: Math.round(dur), config, created_by: req.user.id } }))[0];
    res.json(row);
  }));

  async function examForFaculty(req, res, id) {
    const e = await loadExam(id);
    if (!e) { res.status(404).json({ error: 'Exam not found' }); return null; }
    const mine = await facultyClasses(req.user);
    if (mine !== null && (e.class_id === null || !mine.includes(Number(e.class_id)))) { res.status(403).json({ error: 'Not your exam' }); return null; }
    return e;
  }

  app.post('/api/faculty/exams/:id/close', auth, faculty, route(async (req, res) => {
    const e = await examForFaculty(req, res, req.params.id); if (!e) return;
    const now = new Date().toISOString();
    await db('cq_exams', { method: 'PATCH', query: `?id=eq.${e.id}`, body: { closes_at: now } });
    await db('cq_exam_attempts', { method: 'PATCH', query: `?exam_id=eq.${e.id}&status=eq.in_progress`, body: { status: 'submitted', submitted_at: now, deadline: now, message: 'The exam was closed by your faculty.', message_at: now } });
    bust('exam:' + e.id);
    res.json({ ok: true });
  }));

  app.delete('/api/faculty/exams/:id', auth, faculty, route(async (req, res) => {
    const e = await examForFaculty(req, res, req.params.id); if (!e) return;
    await db('cq_exams', { method: 'DELETE', query: `?id=eq.${e.id}` });
    bust('exam:' + e.id);
    res.json({ ok: true });
  }));

  // Live monitor: every student in the class with their attempt status, risk and latest snapshot.
  app.get('/api/faculty/exams/:id/monitor', auth, faculty, route(async (req, res) => {
    const e = await examForFaculty(req, res, req.params.id); if (!e) return;
    // Snapshots are sent only when newer than ?since=<ISO time> to keep database egress small.
    const since = req.query.snaps ? (Date.parse(req.query.snaps) ? new Date(Date.parse(req.query.snaps)).toISOString() : '1970-01-01T00:00:00Z') : null;
    const cols = 'id,user_id,status,started_at,deadline,submitted_at,score,max_score,answered,violations,risk,current_q,focus,last_seen,message,questions,last_snapshot_at';
    const [students, attempts, snapRows] = await Promise.all([
      cached(`mon-users:${e.class_id}`, 30000, () => db('cq_users', { query: `?role=eq.student&active=eq.true${e.class_id === null ? '' : `&class_id=eq.${e.class_id}`}&select=id,reg_no,display_name&order=reg_no.asc` })),
      db('cq_exam_attempts', { query: `?exam_id=eq.${e.id}&select=${cols}` }),
      since ? db('cq_exam_attempts', { query: `?exam_id=eq.${e.id}&last_snapshot_at=gt.${encodeURIComponent(since)}&select=user_id,last_snapshot,last_snapshot_at` }) : [],
    ]);
    const ids = attempts.map((a) => a.id);
    const flags = ids.length ? await db('cq_exam_flags', { query: `?attempt_id=in.(${ids.join(',')})&weight=gt.0&select=id,attempt_id,type,detail,weight,created_at&order=created_at.desc&limit=60` }) : [];
    const byUser = new Map(attempts.map((a) => [a.user_id, a]));
    const byAttempt = new Map(attempts.map((a) => [a.id, a]));
    const reg = new Map(students.map((s) => [s.id, s]));
    res.json({
      exam: { ...e, state: state(e) }, serverNow: new Date().toISOString(),
      rows: students.map((s) => {
        const a = byUser.get(s.id);
        if (!a) return { user_id: s.id, reg_no: s.reg_no, name: s.display_name, status: 'not_started' };
        const { questions, ...rest } = a;
        return { ...rest, attempt_id: a.id, reg_no: s.reg_no, name: s.display_name, status: effStatus(a), total: questions.length,
          online: a.status === 'in_progress' && Date.now() - Date.parse(a.last_seen) < 30000, qIndex: questions.indexOf(a.current_q) + 1 };
      }),
      snapshots: snapRows,
      feed: flags.map((f) => ({ ...f, reg_no: reg.get(byAttempt.get(f.attempt_id)?.user_id)?.reg_no || '?' })),
    });
  }));

  app.get('/api/faculty/attempts/:aid', auth, faculty, route(async (req, res) => {
    if (!/^\d+$/.test(req.params.aid)) return res.status(400).json({ error: 'Invalid attempt' });
    const a = (await db('cq_exam_attempts', { query: `?id=eq.${req.params.aid}&select=*` }))[0];
    if (!a) return res.status(404).json({ error: 'Attempt not found' });
    const e = await examForFaculty(req, res, a.exam_id); if (!e) return;
    const [flags, u] = await Promise.all([
      db('cq_exam_flags', { query: `?attempt_id=eq.${a.id}&select=*&order=created_at.asc&limit=400` }),
      db('cq_users', { query: `?id=eq.${a.user_id}&select=reg_no,display_name` }),
    ]);
    const items = await itemMap(a.questions);
    res.json({ attempt: { ...a, status: effStatus(a) }, student: u[0], flags, questions: a.questions.map((qid) => {
      const it = items.get(qid); if (!it) return { id: qid, title: '(deleted question)' };
      if (it.type === 'mcq') return { id: qid, type: 'mcq', title: it.title, options: it.options, correct: it.answer, chosen: a.answers[qid] ?? null };
      return { id: qid, type: 'code', title: it.title, ...(a.code[qid] || { passed: 0, total: it.samples.length + it.tests.length }) };
    }) });
  }));

  app.post('/api/faculty/attempts/:aid/action', auth, faculty, route(async (req, res) => {
    if (!/^\d+$/.test(req.params.aid)) return res.status(400).json({ error: 'Invalid attempt' });
    const a = (await db('cq_exam_attempts', { query: `?id=eq.${req.params.aid}&select=id,exam_id,status,deadline` }))[0];
    if (!a) return res.status(404).json({ error: 'Attempt not found' });
    const e = await examForFaculty(req, res, a.exam_id); if (!e) return;
    const { action, message = '', minutes = 5 } = req.body || {};
    const now = new Date().toISOString();
    const mins = Math.min(240, Math.max(1, Number(minutes) || 5));
    const patch = {
      warn: { message: String(message || 'Please focus on your own exam. Your activity is being recorded.').slice(0, 300), message_at: now },
      terminate: { status: 'terminated', submitted_at: now, message: String(message || 'Your exam was ended by the invigilator.').slice(0, 300), message_at: now },
      extend: { deadline: new Date(Math.max(Date.parse(a.deadline), Date.now()) + mins * 60000).toISOString(), message: `You have been given ${mins} extra minute(s).`, message_at: now },
      reopen: { status: 'in_progress', submitted_at: null, strikes_from: now, deadline: new Date(Date.now() + mins * 60000).toISOString(), message: `Your exam was reopened for ${mins} minute(s).`, message_at: now },
      'clear-risk': { risk: 0, violations: {}, strikes_from: now },
    }[action];
    if (!patch) return res.status(400).json({ error: 'Unknown action' });
    if ((action === 'extend' || action === 'reopen') && Date.parse(patch.deadline) > Date.parse(e.closes_at)) {
      await db('cq_exams', { method: 'PATCH', query: `?id=eq.${e.id}`, body: { closes_at: patch.deadline } }); bust('exam:' + e.id); // keep the exam open long enough
    }
    await db('cq_exam_attempts', { method: 'PATCH', query: `?id=eq.${a.id}`, body: patch });
    res.json({ ok: true });
  }));

  // Faculty helper: shows the address the server sees, to fill in "Lab network only".
  app.get('/api/faculty/my-ip', auth, faculty, route(async (req, res) => { res.json({ ip: clientIp(req) }); }));

  return { WEIGHTS };
};
module.exports.WEIGHTS = WEIGHTS;
module.exports.cleanConfig = cleanConfig;
module.exports.ipAllowed = ipAllowed;
