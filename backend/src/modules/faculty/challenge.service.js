'use strict';
const prisma = require('../../db/prisma');
const { bust, bustPrefix } = require('../../db/cache');
const { xpFor } = require('../../config/constants');
const { decryptField } = require('../../utils/crypto');
const compiler = require('../compiler/compiler.service');
const questionImportService = require('./questionImport.service');
const fnQuestion = require('./functionQuestion.service');

const httpErr = (status, msg) => Object.assign(new Error(msg), { status });

function hasClassAccess(fac, classId) {
  if (!fac?.ok) return false;
  if (fac.admin) return true;
  if (classId === null || classId === undefined || classId === '') return false;
  return Array.isArray(fac.classes) && fac.classes.includes(Number(classId));
}

function bustQuestionCaches() {
  bust('topics', 'tracks', 'board');
  bustPrefix('items:', 'publicItems:', 'summaryItems:', 'faculty:overview:');
}

async function resolveChallenge(idOrSlug, fac) {
  const raw = String(idOrSlug || '').trim();
  if (!raw) throw httpErr(400, 'Challenge id required.');
  const where = /^\d+$/.test(raw) ? { OR: [{ id: BigInt(raw) }, { slug: raw }] } : { slug: raw };
  const q = await prisma.question.findFirst({ where: { ...where, active: true, type: 'code' } });
  if (!q) throw httpErr(404, 'Practice challenge not found.');
  if (!fac.admin && q.class_id !== null && !fac.classes?.includes(Number(q.class_id))) {
    throw httpErr(403, 'You do not have access to this practice challenge.');
  }
  return q;
}

const isPassingResult = (res) => /^(pass|passed|accepted|correct|ok|solved)/i.test(String(res || '').trim());

// =========================================================================
// 1. CHALLENGES CRUD, COPY, EXPORT & IMPORT FROM FILE / LIBRARY
// =========================================================================
async function listChallenges(fac, filters = {}) {
  const classFilter = filters.class_id && filters.class_id !== 'all' ? Number(filters.class_id) : null;
  if (classFilter !== null && (!Number.isInteger(classFilter) || classFilter <= 0)) {
    throw httpErr(400, 'Invalid class_id.');
  }
  if (classFilter !== null && !hasClassAccess(fac, classFilter)) {
    throw httpErr(403, 'You do not have access to this section.');
  }

  const qWhere = { active: true, type: 'code' };
  if (classFilter !== null) {
    qWhere.OR = [{ class_id: null }, { class_id: classFilter }];
  } else if (!fac.admin) {
    qWhere.OR = [{ class_id: null }, { class_id: { in: fac.classes || [] } }];
  }

  const studentWhere = {
    role: 'student',
    active: true,
    ...(classFilter !== null
      ? { class_id: classFilter }
      : !fac.admin
        ? { class_id: { in: fac.classes || [] } }
        : {})
  };

  const [questions, students, classes] = await Promise.all([
    prisma.question.findMany({ where: qWhere, orderBy: [{ class_id: 'desc' }, { created_at: 'desc' }] }),
    prisma.user.findMany({
      where: studentWhere,
      select: { id: true, progress: { select: { completed: true } } }
    }),
    prisma.class.findMany({ select: { id: true, code: true, name: true } })
  ]);

  const studentIds = students.map((s) => s.id);
  const attempts = studentIds.length
    ? await prisma.attempt.findMany({
        where: { user_id: { in: studentIds }, kind: 'code' },
        select: { activity_id: true, user_id: true, result: true }
      })
    : [];

  const attemptStats = new Map();
  for (const a of attempts) {
    const key = String(a.activity_id);
    if (!attemptStats.has(key)) attemptStats.set(key, { attempts: 0, users: new Set(), passedUsers: new Set() });
    const st = attemptStats.get(key);
    st.attempts++;
    st.users.add(a.user_id);
    if (isPassingResult(a.result)) st.passedUsers.add(a.user_id);
  }

  const completedCounts = new Map();
  for (const s of students) {
    for (const slug of s.progress?.completed || []) {
      completedCounts.set(slug, (completedCounts.get(slug) || 0) + 1);
    }
  }

  const classMap = new Map(classes.map((c) => [c.id, c]));
  const totalStudents = students.length;

  const list = questions.map((q) => {
    const slug = q.slug || String(q.id);
    const st = attemptStats.get(slug);
    const solved = Math.max(completedCounts.get(slug) || 0, st?.passedUsers.size || 0);
    const attempted = Math.max(solved, st?.users.size || 0);
    const cls = q.class_id ? classMap.get(q.class_id) || null : null;
    const samples = Array.isArray(q.samples) ? q.samples : [];
    const tests = Array.isArray(q.tests) ? q.tests : [];

    return {
      id: slug,
      db_id: Number(q.id),
      slug,
      title: q.title,
      topic: q.topic || 'custom',
      level: q.level || 1,
      lang: q.lang || 'c',
      compare_mode: q.compare_mode || 'exact',
      test_only: Boolean(q.test_only),
      has_files: Boolean(q.files?.input_files?.length || q.files?.output_file),
      is_function_only: Boolean(q.fn_spec),
      custom: q.class_id !== null,
      class_id: q.class_id,
      class_code: cls?.code || null,
      sample_count: samples.length,
      hidden_count: tests.length,
      attempts_count: st?.attempts || 0,
      attempted_students: attempted,
      solved_count: solved,
      total_students: totalStudents,
      solve_rate_pct: totalStudents ? Math.round((solved / totalStudents) * 100) : 0,
      preview: String(q.question || '').replace(/\s+/g, ' ').trim().slice(0, 160),
      created_at: q.created_at
    };
  });

  return {
    challenges: list,
    summary: {
      total: list.length,
      custom: list.filter((c) => c.custom).length,
      library: list.filter((c) => !c.custom).length,
      total_attempts: list.reduce((s, c) => s + c.attempts_count, 0),
      total_students: totalStudents
    }
  };
}

async function createChallenge(userId, fac, data = {}) {
  const title = String(data.title || '').trim().slice(0, 160);
  const question = String(data.question || '').trim().slice(0, 5000);
  if (title.length < 2 || question.length < 4) {
    throw httpErr(400, 'Challenge title and problem statement are required.');
  }

  let classId = null;
  if (data.class_id !== undefined && data.class_id !== null && data.class_id !== '') {
    classId = Number(data.class_id);
    if (!Number.isInteger(classId) || classId <= 0) throw httpErr(400, 'Invalid section id.');
    if (!hasClassAccess(fac, classId)) throw httpErr(403, 'You do not have access to this section.');
  } else if (!fac.admin) {
    throw httpErr(403, 'Co-faculty must select one of their assigned sections.');
  }

  const samples = Array.isArray(data.samples) ? data.samples.filter((t) => t && (t.in !== '' || t.out !== '')) : [];
  const tests = Array.isArray(data.tests) ? data.tests.filter((t) => t && (t.in !== '' || t.out !== '')) : [];
  if (!samples.length && !tests.length) {
    throw httpErr(400, 'Provide at least one sample or hidden test case.');
  }

  const slug = 'pc-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
  const saved = await prisma.question.create({
    data: {
      slug,
      title,
      type: 'code',
      question,
      code: String(data.code || '').slice(0, 10000),
      hint: String(data.hint || '').slice(0, 2000),
      explain: String(data.explain || '').slice(0, 2000),
      topic: String(data.topic || 'custom').slice(0, 40),
      level: Math.min(3, Math.max(1, Number(data.level) || 1)),
      interview: Boolean(data.interview),
      test_only: Boolean(data.test_only),
      compare_mode: data.compare_mode === 'lenient' ? 'lenient' : 'exact',
      files: data.files && typeof data.files === 'object' ? data.files : null,
      fn_spec: data.fn_spec && typeof data.fn_spec === 'object' ? data.fn_spec : null,
      samples,
      tests,
      solution: String(data.solution || '').slice(0, 20000),
      lang: compiler.langOf(data.lang || 'c'),
      active: true,
      class_id: classId,
      created_by: userId
    }
  });
  bustQuestionCaches();
  return questionImportService.getQuestionDetail(saved.slug, fac);
}

async function updateChallenge(idOrSlug, fac, data = {}) {
  const existing = await resolveChallenge(idOrSlug, fac);
  if (existing.class_id === null && !fac.admin) {
    throw httpErr(403, 'Shared library challenges cannot be edited directly by co-faculty. Copy it to your section first.');
  }

  const patch = {};
  if (data.title !== undefined) {
    const t = String(data.title || '').trim().slice(0, 160);
    if (t.length < 2) throw httpErr(400, 'Title must be at least 2 characters.');
    patch.title = t;
  }
  if (data.question !== undefined) {
    const qText = String(data.question || '').trim().slice(0, 5000);
    if (qText.length < 4) throw httpErr(400, 'Problem statement is required.');
    patch.question = qText;
  }
  if (data.code !== undefined) patch.code = String(data.code || '').slice(0, 10000);
  if (data.hint !== undefined) patch.hint = String(data.hint || '').slice(0, 2000);
  if (data.explain !== undefined) patch.explain = String(data.explain || '').slice(0, 2000);
  if (data.topic !== undefined) patch.topic = String(data.topic || 'custom').slice(0, 40);
  if (data.level !== undefined) patch.level = Math.min(3, Math.max(1, Number(data.level) || 1));
  if (data.lang !== undefined) patch.lang = compiler.langOf(data.lang);
  if (data.compare_mode !== undefined) patch.compare_mode = data.compare_mode === 'lenient' ? 'lenient' : 'exact';
  if (data.test_only !== undefined) patch.test_only = Boolean(data.test_only);
  if (data.solution !== undefined) patch.solution = String(data.solution || '').slice(0, 20000);
  if (data.samples !== undefined) patch.samples = Array.isArray(data.samples) ? data.samples : [];
  if (data.tests !== undefined) patch.tests = Array.isArray(data.tests) ? data.tests : [];
  if (data.files !== undefined) patch.files = data.files && typeof data.files === 'object' ? data.files : null;
  if (data.fn_spec !== undefined) patch.fn_spec = data.fn_spec && typeof data.fn_spec === 'object' ? data.fn_spec : null;

  await prisma.question.update({ where: { id: existing.id }, data: patch });
  bustQuestionCaches();
  return questionImportService.getQuestionDetail(existing.slug, fac);
}

async function deleteChallenge(idOrSlug, fac) {
  const existing = await resolveChallenge(idOrSlug, fac);
  if (existing.class_id === null && !fac.admin) {
    throw httpErr(403, 'Only main admin can delete shared library challenges.');
  }
  await prisma.question.update({ where: { id: existing.id }, data: { active: false } });
  bustQuestionCaches();
  return { ok: true };
}

async function exportChallenge(idOrSlug, fac, format = 'json') {
  const detail = await questionImportService.getQuestionDetail(idOrSlug, fac);
  if (format === 'txt' || format === 'template') {
    const lines = [
      'Type: code',
      `Title: ${detail.title}`,
      `Topic: ${detail.topic}`,
      `Level: ${detail.level === 3 ? 'hard' : detail.level === 2 ? 'medium' : 'easy'}`,
      `Language: ${detail.lang || 'c'}`,
      `Compare: ${detail.compare_mode || 'exact'}`,
      ...(detail.test_only ? ['Test only: yes'] : []),
      ...(detail.files?.output_file ? [`Output-File: ${detail.files.output_file}`] : []),
      `Question: ${detail.question}`
    ];
    if (detail.code) lines.push('Code:', '```' + (detail.lang || 'c'), detail.code, '```');
    for (const f of detail.files?.input_files || []) {
      lines.push(`File: ${f.name}`, f.content);
    }
    for (const s of detail.samples || []) {
      lines.push('Sample:', 'Input:', s.in || '', 'Output:', s.out || '');
    }
    for (const t of detail.tests || []) {
      lines.push('Hidden:', 'Input:', t.in || '', 'Output:', t.out || '');
    }
    if (detail.solution) lines.push('Solution:', '```' + (detail.lang || 'c'), detail.solution, '```');
    if (detail.hint) lines.push(`Hint: ${detail.hint}`);
    if (detail.explain) lines.push(`Explain: ${detail.explain}`);
    return {
      filename: `${detail.slug}.txt`,
      contentType: 'text/plain; charset=utf-8',
      body: lines.join('\n')
    };
  }

  const payload = {
    schema: 'campusready-challenge-v1',
    exported_at: new Date().toISOString(),
    challenge: {
      title: detail.title,
      type: 'code',
      topic: detail.topic,
      level: detail.level,
      lang: detail.lang,
      compare_mode: detail.compare_mode,
      test_only: detail.test_only,
      question: detail.question,
      code: detail.code,
      samples: detail.samples,
      tests: detail.tests,
      solution: detail.solution,
      hint: detail.hint,
      explain: detail.explain,
      files: detail.files,
      fn_spec: detail.fn_spec
    }
  };
  return {
    filename: `${detail.slug}.json`,
    contentType: 'application/json; charset=utf-8',
    body: JSON.stringify(payload, null, 2)
  };
}

async function importChallengesFromFile(userId, fac, { content, filename = '', class_id = null } = {}) {
  const raw = String(content || '').trim();
  if (!raw) throw httpErr(400, 'File content is empty.');

  const looksJson = raw.startsWith('{') || raw.startsWith('[') || /\.json$/i.test(filename);
  if (looksJson) {
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw httpErr(400, 'Invalid JSON challenge file.');
    }
    const arr = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed.challenges)
        ? parsed.challenges
        : parsed.challenge
          ? [parsed.challenge]
          : [parsed];
    const created = [];
    for (const item of arr) {
      const saved = await createChallenge(userId, fac, { ...item, class_id });
      created.push(saved);
    }
    return { ok: true, imported_count: created.length, created };
  }

  // Fallback: text template file (.txt / .md)
  const res = await questionImportService.importTemplate(userId, fac, {
    template: raw,
    class_id,
    dry_run: false,
    run_tests: false
  });
  return { ok: true, imported_count: res.created_count, created: res.created };
}

// =========================================================================
// 2. SUBMISSIONS, MANUAL ACCEPT & CHALLENGE REPORT
// =========================================================================
async function getChallengeSubmissions(idOrSlug, fac, filters = {}) {
  const q = await resolveChallenge(idOrSlug, fac);
  const slug = q.slug || String(q.id);
  const classFilter = filters.class_id && filters.class_id !== 'all' ? Number(filters.class_id) : null;
  if (classFilter !== null && !hasClassAccess(fac, classFilter)) {
    throw httpErr(403, 'You do not have access to this section.');
  }

  const studentWhere = {
    role: 'student',
    active: true,
    ...(classFilter !== null
      ? { class_id: classFilter }
      : q.class_id !== null
        ? { class_id: q.class_id }
        : !fac.admin
          ? { class_id: { in: fac.classes || [] } }
          : {})
  };

  const students = await prisma.user.findMany({
    where: studentWhere,
    orderBy: { reg_no: 'asc' },
    select: {
      id: true,
      reg_no: true,
      display_name: true,
      class_id: true,
      class: { select: { code: true } },
      progress: { select: { completed: true } }
    }
  });

  const studentMap = new Map(students.map((s) => [s.id, s]));
  const studentIds = students.map((s) => s.id);

  const attempts = studentIds.length
    ? await prisma.attempt.findMany({
        where: { activity_id: slug, user_id: { in: studentIds } },
        orderBy: { created_at: 'desc' },
        take: 300
      })
    : [];

  const formattedAttempts = attempts.map((a) => {
    const stu = studentMap.get(a.user_id);
    const passed = isPassingResult(a.result);
    const manuallyAccepted = /manual/i.test(String(a.result || ''));
    return {
      id: Number(a.id),
      user_id: a.user_id,
      reg_no: stu?.reg_no || '',
      student_name: decryptField(stu?.display_name) || stu?.reg_no || 'Student',
      class_code: stu?.class?.code || '',
      lang: a.lang || q.lang || 'c',
      result: a.result,
      passed,
      manually_accepted: manuallyAccepted,
      score: a.score,
      paste_count: a.paste_count || 0,
      source_code: a.source_code || '',
      stdout: a.stdout || '',
      stderr: a.stderr || '',
      created_at: a.created_at
    };
  });

  // Per-student rollup for Challenge Report
  const perStudent = students.map((s) => {
    const myAtts = formattedAttempts.filter((a) => a.user_id === s.id);
    const solvedInProg = (s.progress?.completed || []).includes(slug);
    const manual = myAtts.some((a) => a.manually_accepted);
    const passed = solvedInProg || myAtts.some((a) => a.passed);
    const bestAttempt = myAtts.find((a) => a.passed) || myAtts[0] || null;
    return {
      id: s.id,
      reg_no: s.reg_no,
      name: decryptField(s.display_name) || s.reg_no,
      class_code: s.class?.code || '',
      attempts_count: myAtts.length,
      status: manual ? 'accepted_manual' : passed ? 'solved' : myAtts.length ? 'attempted' : 'not_started',
      paste_total: myAtts.reduce((sum, a) => sum + (a.paste_count || 0), 0),
      last_attempt_at: myAtts[0]?.created_at || null,
      best_attempt_id: bestAttempt?.id || null
    };
  });

  const solvedCount = perStudent.filter((s) => s.status === 'solved' || s.status === 'accepted_manual').length;
  const attemptedCount = perStudent.filter((s) => s.attempts_count > 0 || s.status !== 'not_started').length;
  const manualCount = formattedAttempts.filter((a) => a.manually_accepted).length;
  const solverAttempts = perStudent
    .filter((s) => s.status === 'solved' || s.status === 'accepted_manual')
    .reduce((sum, s) => sum + Math.max(1, s.attempts_count), 0);

  return {
    challenge: {
      id: slug,
      title: q.title,
      topic: q.topic,
      level: q.level,
      lang: q.lang || 'c',
      compare_mode: q.compare_mode || 'exact'
    },
    report: {
      total_students: students.length,
      attempted_students: attemptedCount,
      solved_students: solvedCount,
      solve_rate_pct: students.length ? Math.round((solvedCount / students.length) * 100) : 0,
      total_attempts: formattedAttempts.length,
      avg_attempts_per_solver: solvedCount ? Number((solverAttempts / solvedCount).toFixed(1)) : 0,
      manually_accepted_count: manualCount,
      paste_flagged_attempts: formattedAttempts.filter((a) => a.paste_count > 0).length
    },
    student_report: perStudent,
    attempts: formattedAttempts
  };
}

async function acceptSubmissionByHand(attemptId, facultyUserId, fac, { note = '' } = {}) {
  const rawId = String(attemptId || '');
  if (!/^\d+$/.test(rawId)) throw httpErr(400, 'Invalid attempt id.');
  const attempt = await prisma.attempt.findUnique({
    where: { id: BigInt(rawId) },
    include: { user: { select: { id: true, class_id: true, reg_no: true } } }
  });
  if (!attempt) throw httpErr(404, 'Submission attempt not found.');
  if (!hasClassAccess(fac, attempt.user?.class_id)) {
    throw httpErr(403, 'You do not have access to this student submission.');
  }

  const q = await prisma.question.findFirst({ where: { slug: attempt.activity_id, active: true } });
  const pts = q ? xpFor({ type: q.type, level: q.level }) : 20;

  const updatedAttempt = await prisma.attempt.update({
    where: { id: attempt.id },
    data: {
      result: 'accepted (manual)',
      score: Math.max(attempt.score || 0, pts)
    }
  });

  // Mark problem solved in student Progress & award XP if not yet completed
  const prog = await prisma.progress.findUnique({ where: { user_id: attempt.user_id } });
  const completed = new Set(prog?.completed || []);
  const newlySolved = !completed.has(attempt.activity_id);
  completed.add(attempt.activity_id);

  await prisma.progress.upsert({
    where: { user_id: attempt.user_id },
    create: { user_id: attempt.user_id, xp: pts, completed: Array.from(completed), attempts: 1 },
    update: {
      completed: Array.from(completed),
      ...(newlySolved ? { xp: { increment: pts } } : {})
    }
  });

  await prisma.event
    .create({
      data: {
        user_id: attempt.user_id,
        type: 'manual-accept',
        activity_id: attempt.activity_id,
        metadata: {
          attempt_id: Number(attempt.id),
          accepted_by: facultyUserId,
          note: String(note || '').trim().slice(0, 300)
        }
      }
    })
    .catch(() => {});

  bust('board');
  bustPrefix('faculty:overview:');

  return {
    ok: true,
    attempt_id: Number(updatedAttempt.id),
    result: updatedAttempt.result,
    score: updatedAttempt.score,
    awarded_xp: newlySolved ? pts : 0
  };
}

// =========================================================================
// 3. COPY CHECK (CODE SIMILARITY REPORT WITH DISMISS)
// =========================================================================
const CODE_KEYWORDS = new Set([
  'int', 'long', 'short', 'char', 'float', 'double', 'void', 'bool', 'boolean', 'string', 'auto', 'const',
  'static', 'struct', 'class', 'public', 'private', 'protected', 'return', 'if', 'else', 'for', 'while',
  'do', 'switch', 'case', 'break', 'continue', 'default', 'true', 'false', 'null', 'nullptr', 'none',
  'def', 'elif', 'in', 'not', 'and', 'or', 'import', 'from', 'as', 'with', 'try', 'except', 'pass',
  'include', 'using', 'namespace', 'std', 'new', 'delete', 'sizeof', 'unsigned', 'signed',
  'printf', 'scanf', 'cout', 'cin', 'print', 'input', 'len', 'range', 'main', 'system', 'out', 'println'
]);

function normalizeTokens(source) {
  const cleaned = String(source || '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/#[^\n]*/g, (m) => (/^#\s*(include|define)\b/.test(m) ? ' ' : ' '))
    .replace(/"(?:\\.|[^"\\])*"/g, ' STR ')
    .replace(/'(?:\\.|[^'\\])*'/g, ' CHR ')
    .replace(/\b\d+(?:\.\d+)?\b/g, ' NUM ');

  const rawTokens = cleaned.match(/[A-Za-z_]\w*|==|!=|<=|>=|&&|\|\||[+\-*/%=<>!&|^~{}()[\];,.:]/g) || [];
  const identMap = new Map();
  let identSeq = 0;

  return rawTokens.map((tok) => {
    if (/^[A-Za-z_]\w*$/.test(tok)) {
      const low = tok.toLowerCase();
      if (CODE_KEYWORDS.has(low) || tok === 'STR' || tok === 'CHR' || tok === 'NUM') return low;
      if (!identMap.has(tok)) identMap.set(tok, `v${identSeq++}`);
      return identMap.get(tok);
    }
    return tok;
  });
}

function buildShingles(tokens, k = 4) {
  const set = new Set();
  if (tokens.length < k) {
    if (tokens.length) set.add(tokens.join(' '));
    return set;
  }
  for (let i = 0; i <= tokens.length - k; i++) {
    set.add(tokens.slice(i, i + k).join(' '));
  }
  return set;
}

function computeCodeSimilarity(codeA, codeB) {
  const tokA = normalizeTokens(codeA);
  const tokB = normalizeTokens(codeB);
  if (tokA.length < 5 || tokB.length < 5) return { pct: 0, shared_shingles: 0 };

  const shA = buildShingles(tokA, 4);
  const shB = buildShingles(tokB, 4);
  let shared = 0;
  for (const s of shA) if (shB.has(s)) shared++;

  const dice = (2 * shared) / (shA.size + shB.size);
  const jaccard = shared / (shA.size + shB.size - shared);
  // Weighted blend gives an intuitive, accurate structural similarity score
  const pct = Math.round(((dice * 0.65) + (jaccard * 0.35)) * 100);
  return { pct: Math.min(100, Math.max(0, pct)), shared_shingles: shared };
}

const makePairKey = (a, b) => [String(a), String(b)].sort().join(':');

async function getCopyCheckReport(idOrSlug, fac, filters = {}) {
  const q = await resolveChallenge(idOrSlug, fac);
  const slug = q.slug || String(q.id);
  const minSim = Math.max(20, Math.min(99, Number(filters.min_similarity) || 55));
  const includeDismissed = filters.include_dismissed === '1' || filters.include_dismissed === 'true' || filters.include_dismissed === true;
  const classFilter = filters.class_id && filters.class_id !== 'all' ? Number(filters.class_id) : null;
  if (classFilter !== null && !hasClassAccess(fac, classFilter)) {
    throw httpErr(403, 'You do not have access to this section.');
  }

  const studentWhere = {
    role: 'student',
    active: true,
    ...(classFilter !== null
      ? { class_id: classFilter }
      : !fac.admin
        ? { class_id: { in: fac.classes || [] } }
        : {})
  };

  const [students, dismissals] = await Promise.all([
    prisma.user.findMany({
      where: studentWhere,
      select: { id: true, reg_no: true, display_name: true, class: { select: { code: true } } }
    }),
    prisma.similarityDismissal.findMany({ where: { activity_id: slug } })
  ]);

  const studentMap = new Map(students.map((s) => [s.id, s]));
  const dismissMap = new Map(dismissals.map((d) => [d.pair_key, d]));
  const studentIds = students.map((s) => s.id);

  const attempts = studentIds.length
    ? await prisma.attempt.findMany({
        where: { activity_id: slug, user_id: { in: studentIds }, source_code: { not: null } },
        orderBy: { created_at: 'desc' }
      })
    : [];

  // Pick each student's best passing submission (or latest non-empty code)
  const latestByUser = new Map();
  for (const a of attempts) {
    if (!a.source_code || !a.source_code.trim()) continue;
    const prev = latestByUser.get(a.user_id);
    if (!prev || (!isPassingResult(prev.result) && isPassingResult(a.result))) {
      latestByUser.set(a.user_id, a);
    }
  }

  const submissions = Array.from(latestByUser.values());
  const pairs = [];
  let dismissedCount = 0;

  for (let i = 0; i < submissions.length; i++) {
    for (let j = i + 1; j < submissions.length; j++) {
      const a = submissions[i];
      const b = submissions[j];
      const sim = computeCodeSimilarity(a.source_code, b.source_code);
      if (sim.pct < minSim) continue;

      const pairKey = makePairKey(a.user_id, b.user_id);
      const dis = dismissMap.get(pairKey) || null;
      if (dis) dismissedCount++;
      if (dis && !includeDismissed) continue;

      const stuA = studentMap.get(a.user_id);
      const stuB = studentMap.get(b.user_id);
      pairs.push({
        pair_key: pairKey,
        similarity_pct: sim.pct,
        shared_shingles: sim.shared_shingles,
        severity: sim.pct >= 85 ? 'high' : sim.pct >= 70 ? 'medium' : 'low',
        dismissed: Boolean(dis),
        dismiss_reason: dis?.reason || null,
        student_a: {
          id: a.user_id,
          reg_no: stuA?.reg_no || '',
          name: decryptField(stuA?.display_name) || stuA?.reg_no || 'Student',
          class_code: stuA?.class?.code || '',
          lang: a.lang || 'c',
          result: a.result,
          paste_count: a.paste_count || 0,
          submitted_at: a.created_at,
          source_code: a.source_code
        },
        student_b: {
          id: b.user_id,
          reg_no: stuB?.reg_no || '',
          name: decryptField(stuB?.display_name) || stuB?.reg_no || 'Student',
          class_code: stuB?.class?.code || '',
          lang: b.lang || 'c',
          result: b.result,
          paste_count: b.paste_count || 0,
          submitted_at: b.created_at,
          source_code: b.source_code
        }
      });
    }
  }

  pairs.sort((x, y) => y.similarity_pct - x.similarity_pct);

  return {
    challenge: { id: slug, title: q.title },
    compared_students: submissions.length,
    threshold_pct: minSim,
    flagged_count: pairs.filter((p) => !p.dismissed).length,
    dismissed_count: dismissedCount,
    pairs
  };
}

async function dismissSimilarityPair(idOrSlug, facultyUserId, fac, { student_a, student_b, reason = '' } = {}) {
  const q = await resolveChallenge(idOrSlug, fac);
  const slug = q.slug || String(q.id);
  if (!student_a || !student_b || student_a === student_b) {
    throw httpErr(400, 'Provide two distinct student IDs to dismiss.');
  }
  const pair_key = makePairKey(student_a, student_b);
  const saved = await prisma.similarityDismissal.upsert({
    where: { activity_id_pair_key: { activity_id: slug, pair_key } },
    create: { activity_id: slug, pair_key, dismissed_by: facultyUserId, reason: String(reason || '').trim().slice(0, 300) || null },
    update: { dismissed_by: facultyUserId, reason: String(reason || '').trim().slice(0, 300) || null }
  });
  return { ok: true, dismissal: saved };
}

async function undismissSimilarityPair(idOrSlug, fac, pairKey) {
  const q = await resolveChallenge(idOrSlug, fac);
  const slug = q.slug || String(q.id);
  await prisma.similarityDismissal.deleteMany({ where: { activity_id: slug, pair_key: String(pairKey || '') } });
  return { ok: true };
}

// =========================================================================
// 4. EDGE CASES (SUGGEST & PREVIEW EXTRA TEST CASES BEFORE SAVING)
// =========================================================================
function buildCandidateEdgeCases({ question = '', samples = [], tests = [] }) {
  const existingInputs = new Set(
    [...(samples || []), ...(tests || [])].map((t) => compiler.norm(t?.in || ''))
  );
  const sampleIn = String(samples?.[0]?.in || '').trim();
  const lines = sampleIn ? sampleIn.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : [];
  const text = `${question}`.toLowerCase();

  const candidates = [];
  const push = (label, reason, input) => {
    const clean = compiler.norm(input);
    if (!existingInputs.has(clean)) {
      existingInputs.add(clean);
      candidates.push({ label, reason, in: input });
    }
  };

  // Pattern A: First line is N, second line is N space-separated integers (classic array input)
  if (lines.length >= 2 && /^\d+$/.test(lines[0]) && /^-?\d+(?:\s+-?\d+)+$/.test(lines[1])) {
    push('Single Element', 'Minimum non-empty array size (N = 1)', '1\n42');
    push('All Zeroes', 'Zero boundary values across array', '4\n0 0 0 0');
    push('All Negatives', 'Negative numbers & sign handling', '4\n-5 -2 -9 -1');
    push('Duplicate Values', 'Repeated identical elements', '5\n7 7 7 7 7');
    push('Reverse Sorted', 'Descending order / worst-case input', '5\n9 7 5 3 1');
    push('Mixed Extremes', 'Mix of negative, zero, and large values', '5\n-1000 0 500 1000 -1');
  } else if (lines.length === 1 && /^-?\d+\s+-?\d+$/.test(lines[0])) {
    // Pattern B: Two integers on one line (e.g., "3 4")
    push('Both Zero', 'Zero boundary inputs', '0 0');
    push('Negative Numbers', 'Both inputs negative', '-8 -12');
    push('Mixed Signs', 'Opposite signs canceling or differing', '-15 15');
    push('Equal Inputs', 'Identical operands', '9 9');
    push('Large Values', 'Larger integer magnitudes', '10000 25000');
  } else if (lines.length === 1 && /^-?\d+$/.test(lines[0])) {
    // Pattern C: Single integer
    push('Zero Boundary', 'N = 0 edge case', '0');
    push('Unit Value', 'N = 1 minimal positive case', '1');
    push('Small Prime / Even', 'N = 2 smallest even prime', '2');
    push('Negative Value', 'Negative integer handling', '-7');
    push('Larger Value', 'Larger input boundary', '100');
  } else if (sampleIn && /^[A-Za-z0-9 _-]+$/.test(sampleIn) && !/^-?\d+$/.test(sampleIn)) {
    // Pattern D: String input
    push('Single Character', '1-character string boundary', 'a');
    push('Palindrome', 'Symmetric string case', 'racecar');
    push('Repeated Characters', 'All identical characters', 'aaaaa');
    push('Mixed Case', 'Uppercase and lowercase letters', 'CampusReady');
    push('Digits & Letters', 'Alphanumeric characters', 'abc123xyz');
  } else if (/array|list|elements|sort/.test(text)) {
    push('Single Element', 'Minimum array size (N = 1)', '1\n7');
    push('All Zeroes', 'Zero values', '3\n0 0 0');
    push('Negative Values', 'Negative elements', '4\n-4 -1 -9 -2');
    push('Duplicates', 'Repeated values', '4\n5 5 5 5');
  } else {
    push('Zero Boundary', 'Zero input boundary', '0');
    push('Minimum Positive', 'Minimal positive value', '1');
    push('Negative Case', 'Negative input check', '-5');
    push('Larger Input', 'Higher magnitude check', '99');
  }

  return candidates.slice(0, 6);
}

async function suggestEdgeCases({
  question = '',
  samples = [],
  tests = [],
  solution = '',
  lang = 'c',
  compare_mode = 'exact',
  files = null,
  fn_spec = null
} = {}) {
  const candidates = buildCandidateEdgeCases({ question, samples, tests });
  if (!candidates.length) {
    return { ok: true, has_solution: Boolean(solution?.trim()), compile_output: '', suggestions: [] };
  }

  const hasSolution = typeof solution === 'string' && solution.trim().length > 0;
  if (!hasSolution) {
    return {
      ok: true,
      has_solution: false,
      compile_output: '',
      suggestions: candidates.map((c) => ({ ...c, out: '', status: 'no_solution', ok: true, selected: true }))
    };
  }

  const language = compiler.langOf(lang);
  const execSource = fn_spec ? fnQuestion.wrapFunctionSource(solution, fn_spec, language) : solution;
  const suggestions = [];
  let compileOutput = '';

  for (const c of candidates) {
    const x = await compiler.execute(execSource, c.in, { lang: language, files });
    if (x.status === 'compile_error') {
      compileOutput = x.compile_output || x.stderr || 'Compilation failed';
      break;
    }
    const rawOut = files?.output_file ? (x.file_output ?? '') : x.stdout;
    suggestions.push({
      label: c.label,
      reason: c.reason,
      in: c.in,
      out: compiler.norm(rawOut),
      status: x.status,
      ok: x.status === 'ok',
      stderr: x.stderr || x.message || '',
      selected: x.status === 'ok'
    });
  }

  return {
    ok: !compileOutput,
    has_solution: true,
    compare_mode: compare_mode === 'lenient' ? 'lenient' : 'exact',
    compile_output: compileOutput,
    suggestions
  };
}

module.exports = {
  listChallenges,
  createChallenge,
  updateChallenge,
  deleteChallenge,
  exportChallenge,
  importChallengesFromFile,
  getChallengeSubmissions,
  acceptSubmissionByHand,
  getCopyCheckReport,
  dismissSimilarityPair,
  undismissSimilarityPair,
  suggestEdgeCases
};
