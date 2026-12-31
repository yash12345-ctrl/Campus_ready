'use strict';
const prisma = require('../../db/prisma');
const { decryptField } = require('../../utils/crypto');
const { buildSimplePdf, buildZipBuffer } = require('../../utils/pdfExport');
const studentService = require('../student/student.service');
const compiler = require('../compiler/compiler.service');
const fnQuestion = require('./functionQuestion.service');

const err = (status, msg) => Object.assign(new Error(msg), { status });
const round2 = (n) => Math.round(Number(n) * 100) / 100;
const clamp = (n, min, max, fallback) => {
  const v = Number(n);
  return Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
};

const PLAN_TYPES = {
  unit5_team_lab: 'Unit 5 Team Lab',
  lab_test_1_2: 'Lab Test 1/2 (30-Min)',
  ca2_from_ca1: 'CA2 from CA1'
};
const CAMERA_MODES = new Set(['off', 'snapshots', 'ai_browser']);
const STATUSES = new Set(['draft', 'active', 'closed']);
const VERDICTS = new Set(['pending', 'pass', 'fail', 'disqualified']);
const LANGS = new Set(['c', 'cpp', 'java', 'python']);

const RUBRICS = {
  '4_1_2': {
    key: '4_1_2', label: '4 + 1 + 2 = 7', total: 7, defaultPass: 4,
    items: [
      { id: 'c1', label: 'Logic & Output', max_marks: 4 },
      { id: 'c2', label: 'Code Quality', max_marks: 1 },
      { id: 'c3', label: 'Execution & Viva', max_marks: 2 }
    ]
  },
  '3_1_1': {
    key: '3_1_1', label: '3 + 1 + 1 = 5', total: 5, defaultPass: 3,
    items: [
      { id: 'c1', label: 'Logic & Output', max_marks: 3 },
      { id: 'c2', label: 'Code Quality', max_marks: 1 },
      { id: 'c3', label: 'Execution & Viva', max_marks: 1 }
    ]
  }
};

// Minimal fallback only if question bank has no coding questions
const FALLBACK_PROGRAMS = [
  {
    id: 'rem-sum-even', type: 'code', title: 'Sum of Even Numbers (1..N)', topic: 'loops', level: 1, lang: 'c',
    statement: 'Read integer N and print the sum of all even integers from 1 to N inclusive.',
    code: '#include <stdio.h>\nint main(){ int n; if(scanf("%d",&n)!=1) return 0; /* TODO */ return 0; }\n',
    samples: [{ in: '6', out: '12' }], tests: [{ in: '10', out: '30' }, { in: '1', out: '0' }]
  },
  {
    id: 'rem-rev-num', type: 'code', title: 'Reverse an Integer', topic: 'loops', level: 1, lang: 'c',
    statement: 'Read non-negative integer N and print its digits reversed.',
    code: '#include <stdio.h>\nint main(){ int n; if(scanf("%d",&n)!=1) return 0; /* TODO */ return 0; }\n',
    samples: [{ in: '1234', out: '4321' }], tests: [{ in: '507', out: '705' }, { in: '0', out: '0' }]
  }
];

const hasClass = (fac, cid) => Boolean(fac?.ok && (fac.admin || (cid != null && fac.classes?.includes(Number(cid)))));
const normLangs = (raw) => {
  const out = Array.isArray(raw) ? [...new Set(raw.map((x) => String(x || '').toLowerCase()).filter((x) => LANGS.has(x)))] : [];
  return out.length ? out : ['c', 'cpp', 'java', 'python'];
};
const rubricOf = (preset) => RUBRICS[preset === '3_1_1' ? '3_1_1' : '4_1_2'];

function computeRubric(rawScores, items, penalty) {
  const src = rawScores && typeof rawScores === 'object' ? rawScores : {};
  const clean = Object.create(null);
  let sum = 0;
  let any = false;
  for (const it of items) {
    const raw = src[it.id];
    if (raw !== undefined && raw !== null && raw !== '' && Number.isFinite(Number(raw))) {
      const v = clamp(round2(raw), 0, it.max_marks, 0);
      clean[it.id] = v;
      sum += v;
      any = true;
    }
  }
  const pen = Math.max(0, round2(Number(penalty) || 0));
  const rubric_total = any ? round2(sum) : null;
  const final_score = rubric_total !== null ? Math.max(0, round2(rubric_total - pen)) : null;
  return { rubric_scores: { ...clean }, rubric_total, flag_penalty: pen, final_score };
}

async function getPool(test) {
  const bank = (await studentService.itemsForClass(test.class_id ?? null)).filter((i) => i.type === 'code');
  const tf = String(test.topic_filter || '').trim().toLowerCase();
  if (tf && tf !== 'all') {
    const byTopic = bank.filter((i) => String(i.topic || '').toLowerCase() === tf);
    if (byTopic.length) return byTopic;
  }
  return bank.length ? bank : FALLBACK_PROGRAMS;
}

async function resolveProgram(programId, classId = null) {
  const fb = FALLBACK_PROGRAMS.find((p) => p.id === String(programId));
  if (fb) return fb;
  const found = programId ? await studentService.findItem(String(programId)) : null;
  if (found?.type === 'code') return found;
  const pool = await getPool({ class_id: classId });
  return pool[0] || FALLBACK_PROGRAMS[0];
}

function pickRandom(pool, exclude = []) {
  const ex = new Set(exclude.map(String));
  const list = pool.filter((p) => !ex.has(String(p.id)));
  const src = list.length ? list : pool;
  return src[Math.floor(Math.random() * src.length)] || FALLBACK_PROGRAMS[0];
}

async function requireTest(testId, fac) {
  const id = Number(testId);
  if (!Number.isInteger(id) || id <= 0) throw err(400, 'Invalid remedial test id.');
  const test = await prisma.remedialTest.findUnique({
    where: { id },
    include: { class: { select: { id: true, code: true, name: true } } }
  });
  if (!test) throw err(404, 'Remedial plan not found.');
  if (!fac.admin && !hasClass(fac, test.class_id)) throw err(403, 'Access denied to this remedial plan.');
  return test;
}

// =========================================================================
// 1. CANDIDATES WITH MARKS (CA1, CA2, LAB, EXAMS) — FOR "TICK BY MARKS"
// =========================================================================
async function getCandidates(fac, query = {}) {
  const cid = query.class_id && query.class_id !== 'all' ? Number(query.class_id) : null;
  if (cid !== null && (!Number.isInteger(cid) || cid <= 0 || !hasClass(fac, cid))) {
    throw err(403, 'Invalid or inaccessible section.');
  }
  const classScope = cid ? { class_id: cid } : fac.admin ? {} : { class_id: { in: fac.classes || [] } };

  const [students, sheets, exams] = await Promise.all([
    prisma.user.findMany({
      where: { role: 'student', active: true, ...classScope },
      orderBy: { reg_no: 'asc' },
      select: { id: true, reg_no: true, display_name: true, class: { select: { code: true } } }
    }),
    prisma.internalMarkSheet.findMany({ where: classScope, orderBy: { updated_at: 'desc' }, take: 5, include: { rows: true } }),
    prisma.exam.findMany({
      where: classScope, orderBy: { opens_at: 'desc' }, take: 15,
      select: { id: true, title: true, attempts: { select: { user_id: true, score: true, override_score: true, max_score: true } } }
    })
  ]);

  const sheet = sheets[0] || null;
  const rowByUser = new Map((sheet?.rows || []).map((r) => [r.user_id, r]));
  const examsByUser = new Map();
  for (const ex of exams) {
    for (const a of ex.attempts) {
      const score = a.override_score ?? a.score ?? 0;
      const pct = a.max_score > 0 ? Math.round((Number(score) / a.max_score) * 100) : 0;
      const rec = examsByUser.get(a.user_id) || { list: [], byId: {} };
      rec.list.push(pct);
      rec.byId[ex.id] = pct;
      examsByUser.set(a.user_id, rec);
    }
  }

  return {
    students: students.map((u) => {
      const r = rowByUser.get(u.id);
      const ex = examsByUser.get(u.id);
      const avgExam = ex?.list.length ? Math.round(ex.list.reduce((a, b) => a + b, 0) / ex.list.length) : null;
      return {
        id: u.id, reg_no: u.reg_no, name: decryptField(u.display_name) || u.reg_no, class_code: u.class?.code || '',
        ca1: r?.ca1 ?? null, ca1_max: sheet?.ca1_max ?? 15,
        ca2: r?.ca2 ?? null, ca2_max: sheet?.ca2_max ?? 15,
        lab_tests: r?.lab_tests ?? null, lab_max: sheet?.lab_max ?? 20,
        internal_total: r?.total ?? null, total_max: sheet?.total_max ?? 50,
        latest_exam_pct: ex?.list[0] ?? null, avg_exam_pct: avgExam, per_exam: ex?.byId || {}
      };
    }),
    exams: exams.map((e) => ({ id: e.id, title: e.title }))
  };
}

// =========================================================================
// 2. REMEDIAL PLANS CRUD
// =========================================================================
function parsePlanFields(body, fallback = {}) {
  const plan_type = PLAN_TYPES[body.plan_type] ? body.plan_type : (fallback.plan_type || 'lab_test_1_2');
  const rubric = rubricOf(body.rubric_preset || fallback.rubric_preset || (plan_type === 'ca2_from_ca1' ? '3_1_1' : '4_1_2'));
  const camera_mode = CAMERA_MODES.has(body.camera_mode) ? body.camera_mode : (fallback.camera_mode || 'snapshots');
  const status = STATUSES.has(body.status) ? body.status : (fallback.status || 'active');
  return {
    plan_type,
    status,
    description: body.description !== undefined ? (String(body.description || '').trim().slice(0, 2000) || null) : fallback.description,
    max_attempts: Number(body.max_attempts ?? fallback.max_attempts) === 2 ? 2 : 1,
    one_random_program: body.one_random_program !== undefined ? Boolean(body.one_random_program) : (fallback.one_random_program ?? true),
    duration_min: Math.round(clamp(body.duration_min ?? fallback.duration_min, 10, 30, 30)),
    show_test_counts: body.show_test_counts !== undefined ? Boolean(body.show_test_counts) : (fallback.show_test_counts ?? true),
    languages: body.languages !== undefined ? normLangs(body.languages) : (fallback.languages || ['c', 'cpp', 'java', 'python']),
    topic_filter: body.topic_filter !== undefined ? (String(body.topic_filter || '').trim().slice(0, 60) || null) : fallback.topic_filter,
    camera_mode,
    ai_check_phone: body.ai_check_phone !== undefined ? Boolean(body.ai_check_phone) : (fallback.ai_check_phone ?? true),
    ai_check_second_person: body.ai_check_second_person !== undefined ? Boolean(body.ai_check_second_person) : (fallback.ai_check_second_person ?? true),
    ai_check_face: body.ai_check_face !== undefined ? Boolean(body.ai_check_face) : (fallback.ai_check_face ?? true),
    flag_limit: Math.round(clamp(body.flag_limit ?? fallback.flag_limit, 1, 20, 3)),
    rubric_preset: rubric.key,
    rubric_items: rubric.items,
    pass_marks: clamp(body.pass_marks ?? (body.rubric_preset && body.rubric_preset !== fallback.rubric_preset ? rubric.defaultPass : fallback.pass_marks), 0.5, rubric.total, rubric.defaultPass),
    penalty_per_flag: round2(clamp(body.penalty_per_flag ?? fallback.penalty_per_flag, 0, 5, 0.5)),
    max_penalty: round2(clamp(body.max_penalty ?? fallback.max_penalty, 0, rubric.total, 3))
  };
}

async function listTests(fac, filters = {}) {
  const where = {};
  if (filters.class_id && filters.class_id !== 'all') {
    const cid = Number(filters.class_id);
    if (!Number.isInteger(cid) || !hasClass(fac, cid)) throw err(403, 'Access denied.');
    where.OR = [{ class_id: cid }, { class_id: null }];
  } else if (!fac.admin) {
    where.class_id = { in: fac.classes || [] };
  }

  const rows = await prisma.remedialTest.findMany({
    where, orderBy: { created_at: 'desc' },
    include: {
      class: { select: { id: true, code: true, name: true } },
      enrollments: { select: { verdict: true, disqualified: true } },
      attempts: { select: { flags_count: true } }
    }
  });

  const tests = rows.map((t) => {
    const rub = rubricOf(t.rubric_preset);
    return {
      id: t.id, title: t.title, plan_type: t.plan_type, plan_type_label: PLAN_TYPES[t.plan_type] || t.plan_type,
      description: t.description || '', class_id: t.class_id, class: t.class, status: t.status,
      max_attempts: t.max_attempts, one_random_program: t.one_random_program, duration_min: t.duration_min,
      show_test_counts: t.show_test_counts, languages: t.languages, topic_filter: t.topic_filter || '',
      camera_mode: t.camera_mode, ai_check_phone: t.ai_check_phone, ai_check_second_person: t.ai_check_second_person,
      ai_check_face: t.ai_check_face, flag_limit: t.flag_limit,
      rubric_preset: rub.key, rubric_label: rub.label, rubric_total: rub.total, rubric_items: rub.items,
      pass_marks: t.pass_marks, penalty_per_flag: t.penalty_per_flag, max_penalty: t.max_penalty,
      counts: {
        enrolled: t.enrollments.length,
        passed: t.enrollments.filter((e) => e.verdict === 'pass').length,
        failed: t.enrollments.filter((e) => e.verdict === 'fail').length,
        disqualified: t.enrollments.filter((e) => e.verdict === 'disqualified' || e.disqualified).length,
        total_flags: t.attempts.reduce((s, a) => s + (a.flags_count || 0), 0)
      }
    };
  });

  return {
    tests,
    summary: {
      total: tests.length,
      active: tests.filter((x) => x.status === 'active').length,
      enrolled_total: tests.reduce((s, x) => s + x.counts.enrolled, 0),
      passed_total: tests.reduce((s, x) => s + x.counts.passed, 0)
    }
  };
}

async function createTest(userId, fac, body = {}) {
  const title = String(body.title || '').trim().slice(0, 160);
  if (title.length < 2) throw err(400, 'Plan title must be at least 2 characters.');
  const class_id = body.class_id != null && body.class_id !== '' ? Number(body.class_id) : null;
  if (class_id !== null) {
    if (!Number.isInteger(class_id) || !hasClass(fac, class_id)) throw err(403, 'Invalid or inaccessible section.');
  } else if (!fac.admin) {
    throw err(403, 'Co-faculty must assign plans to a section.');
  }

  const created = await prisma.remedialTest.create({
    data: { title, class_id, created_by: userId, ...parsePlanFields(body) }
  });
  return getDetail(created.id, fac);
}

async function updateTest(testId, fac, body = {}) {
  const existing = await requireTest(testId, fac);
  const patch = parsePlanFields(body, existing);
  if (body.title !== undefined) {
    const t = String(body.title || '').trim().slice(0, 160);
    if (t.length < 2) throw err(400, 'Title must be at least 2 characters.');
    patch.title = t;
  }
  await prisma.remedialTest.update({ where: { id: existing.id }, data: patch });
  return getDetail(existing.id, fac);
}

async function deleteTest(testId, fac) {
  const existing = await requireTest(testId, fac);
  await prisma.remedialTest.delete({ where: { id: existing.id } });
  return { ok: true };
}

async function getDetail(testId, fac) {
  const t = await requireTest(testId, fac);
  const rub = rubricOf(t.rubric_preset);
  const [teams, enrollments, attempts, pool] = await Promise.all([
    prisma.remedialTeam.findMany({ where: { test_id: t.id }, orderBy: { id: 'asc' } }),
    prisma.remedialEnrollment.findMany({
      where: { test_id: t.id },
      include: {
        user: { select: { id: true, reg_no: true, display_name: true, class: { select: { code: true } } } },
        team: { select: { id: true, name: true, disqualified: true, second_chance_used: true } }
      },
      orderBy: { user: { reg_no: 'asc' } }
    }),
    prisma.remedialAttempt.findMany({ where: { test_id: t.id }, orderBy: [{ attempt_no: 'desc' }, { started_at: 'desc' }] }),
    getPool(t)
  ]);

  const progMap = new Map([...FALLBACK_PROGRAMS, ...pool].map((p) => [String(p.id), p]));
  const attByUser = new Map();
  for (const a of attempts) {
    const arr = attByUser.get(a.user_id) || [];
    arr.push(a);
    attByUser.set(a.user_id, arr);
  }

  const rows = enrollments.map((en) => {
    const uAtts = attByUser.get(en.user_id) || [];
    const latest = uAtts[0] || null;
    const totalFlags = uAtts.reduce((s, a) => s + (a.flags_count || 0), 0);
    const prog = en.assigned_program_id ? progMap.get(String(en.assigned_program_id)) : null;
    return {
      user_id: en.user_id, reg_no: en.user?.reg_no || '',
      name: decryptField(en.user?.display_name) || en.user?.reg_no || 'Student',
      class_code: en.user?.class?.code || '',
      team_id: en.team_id, team_name: en.team?.name || '',
      selection_source: en.selection_source, source_mark_label: en.source_mark_label || '',
      assigned_program_id: en.assigned_program_id || '',
      assigned_program_title: prog?.title || latest?.program_title || 'Random on start',
      max_allowed_attempts: t.max_attempts + (en.extra_attempts || 0),
      attempts_used: uAtts.length,
      disqualified: Boolean(en.disqualified || en.team?.disqualified),
      second_chance_used: Boolean(en.second_chance_used || en.team?.second_chance_used),
      rubric_scores: en.rubric_scores || {}, rubric_total: en.rubric_total,
      flag_penalty: en.flag_penalty ?? 0, final_score: en.final_score,
      verdict: en.verdict, remarks: en.remarks || '',
      total_flags: totalFlags,
      flags: uAtts.flatMap((a) => (Array.isArray(a.flags) ? a.flags : [])).slice(-20),
      snapshots: uAtts.flatMap((a) => (Array.isArray(a.snapshots) ? a.snapshots : [])).slice(-6),
      latest_attempt: latest
        ? {
            id: latest.id, attempt_no: latest.attempt_no, is_second_chance: latest.is_second_chance,
            status: latest.status, lang: latest.lang, source_code: latest.source_code || '',
            tests_passed: latest.tests_passed, tests_total: latest.tests_total,
            flags_count: latest.flags_count, auto_submitted: latest.auto_submitted,
            submit_reason: latest.submit_reason || ''
          }
        : null
    };
  });

  const graded = rows.filter((r) => r.final_score !== null);
  return {
    test: {
      id: t.id, title: t.title, plan_type: t.plan_type, plan_type_label: PLAN_TYPES[t.plan_type] || t.plan_type,
      description: t.description || '', class_id: t.class_id, class: t.class, status: t.status,
      max_attempts: t.max_attempts, one_random_program: t.one_random_program, duration_min: t.duration_min,
      show_test_counts: t.show_test_counts, languages: t.languages, topic_filter: t.topic_filter || '',
      camera_mode: t.camera_mode, ai_check_phone: t.ai_check_phone, ai_check_second_person: t.ai_check_second_person,
      ai_check_face: t.ai_check_face, flag_limit: t.flag_limit,
      rubric_preset: rub.key, rubric_label: rub.label, rubric_total: rub.total, rubric_items: rub.items,
      pass_marks: t.pass_marks, penalty_per_flag: t.penalty_per_flag, max_penalty: t.max_penalty
    },
    summary: {
      enrolled: rows.length,
      passed: rows.filter((r) => r.verdict === 'pass').length,
      failed: rows.filter((r) => r.verdict === 'fail').length,
      disqualified: rows.filter((r) => r.disqualified || r.verdict === 'disqualified').length,
      total_flags: rows.reduce((s, r) => s + r.total_flags, 0),
      avg_score: graded.length ? round2(graded.reduce((s, r) => s + Number(r.final_score), 0) / graded.length) : null
    },
    teams: teams.map((tm) => {
      const members = rows.filter((r) => r.team_id === tm.id);
      return {
        id: tm.id, name: tm.name, disqualified: tm.disqualified,
        disqualified_reason: tm.disqualified_reason || '',
        second_chance_used: tm.second_chance_used, second_chance_note: tm.second_chance_note || '',
        can_grant_second_chance: Boolean(tm.disqualified && !tm.second_chance_used),
        total_flags: members.reduce((s, m) => s + m.total_flags, 0),
        members: members.map((m) => ({ user_id: m.user_id, reg_no: m.reg_no, name: m.name, verdict: m.verdict, total_flags: m.total_flags }))
      };
    }),
    enrollments: rows
  };
}

// =========================================================================
// 3. WHO TAKES IT (TICK BY MARKS / HAND + RANDOM PROGRAM ASSIGNMENT)
// =========================================================================
async function syncStudents(testId, fac, body = {}) {
  const test = await requireTest(testId, fac);
  const ids = Array.isArray(body.student_ids) ? [...new Set(body.student_ids.map(String).filter(Boolean))] : [];
  const meta = body.selection_meta && typeof body.selection_meta === 'object' ? body.selection_meta : {};
  const [existing, pool] = await Promise.all([
    prisma.remedialEnrollment.findMany({ where: { test_id: test.id } }),
    getPool(test)
  ]);

  const existingMap = new Map(existing.map((e) => [e.user_id, e]));
  const desired = new Set(ids);
  const removeIds = existing.filter((e) => !desired.has(e.user_id)).map((e) => e.id);

  // Balanced random program assignment across students
  const counts = new Map();
  for (const e of existing) {
    if (desired.has(e.user_id) && e.assigned_program_id) counts.set(e.assigned_program_id, (counts.get(e.assigned_program_id) || 0) + 1);
  }
  const nextProg = () => {
    if (!test.one_random_program) return String(pool[0]?.id || FALLBACK_PROGRAMS[0].id);
    const min = Math.min(...pool.map((p) => counts.get(String(p.id)) || 0));
    const least = pool.filter((p) => (counts.get(String(p.id)) || 0) === min);
    const picked = least[Math.floor(Math.random() * least.length)] || pool[0];
    counts.set(String(picked.id), (counts.get(String(picked.id)) || 0) + 1);
    return String(picked.id);
  };

  const ops = [];
  if (removeIds.length) ops.push(prisma.remedialEnrollment.deleteMany({ where: { id: { in: removeIds } } }));
  for (const uid of ids) {
    const m = Object.prototype.hasOwnProperty.call(meta, uid) ? meta[uid] : {};
    const src = m?.selection_source === 'marks' ? 'marks' : 'manual';
    const lbl = m?.source_mark_label ? String(m.source_mark_label).slice(0, 120) : null;
    if (!existingMap.has(uid)) {
      ops.push(prisma.remedialEnrollment.create({
        data: { test_id: test.id, user_id: uid, selection_source: src, source_mark_label: lbl, assigned_program_id: nextProg() }
      }));
    } else if (m?.selection_source) {
      ops.push(prisma.remedialEnrollment.update({
        where: { id: existingMap.get(uid).id },
        data: { selection_source: src, source_mark_label: lbl }
      }));
    }
  }
  if (ops.length) await prisma.$transaction(ops);
  return getDetail(test.id, fac);
}

async function reassignPrograms(testId, fac) {
  const test = await requireTest(testId, fac);
  const [enrollments, attempts, pool] = await Promise.all([
    prisma.remedialEnrollment.findMany({ where: { test_id: test.id } }),
    prisma.remedialAttempt.findMany({ where: { test_id: test.id }, select: { user_id: true } }),
    getPool(test)
  ]);
  const started = new Set(attempts.map((a) => a.user_id));
  const ops = enrollments
    .filter((en) => !started.has(en.user_id))
    .map((en) => prisma.remedialEnrollment.update({
      where: { id: en.id },
      data: { assigned_program_id: String(pickRandom(pool, [en.assigned_program_id]).id) }
    }));
  if (ops.length) await prisma.$transaction(ops);
  return { ...(await getDetail(test.id, fac)), reassigned: ops.length };
}

// =========================================================================
// 4. TEAMS, SECOND CHANCE (STRICTLY 1 RETRY FOR DISQUALIFIED TEAM) & PENALTIES
// =========================================================================
async function createTeam(testId, fac, body = {}) {
  const test = await requireTest(testId, fac);
  const name = String(body.name || '').trim().slice(0, 80);
  if (!name) throw err(400, 'Team name is required.');
  const memberIds = Array.isArray(body.member_ids) ? [...new Set(body.member_ids.map(String).filter(Boolean))] : [];
  const team = await prisma.remedialTeam.create({ data: { test_id: test.id, name } });
  if (memberIds.length) {
    await prisma.remedialEnrollment.updateMany({ where: { test_id: test.id, user_id: { in: memberIds } }, data: { team_id: team.id } });
  }
  return getDetail(test.id, fac);
}

async function autoGroupTeams(testId, fac, body = {}) {
  const test = await requireTest(testId, fac);
  const size = Math.round(clamp(body.team_size, 2, 6, 2));
  const unassigned = await prisma.remedialEnrollment.findMany({
    where: { test_id: test.id, team_id: null }, orderBy: { user: { reg_no: 'asc' } }
  });
  if (!unassigned.length) throw err(400, 'All enrolled students are already in teams.');
  let idx = await prisma.remedialTeam.count({ where: { test_id: test.id } });
  for (let i = 0; i < unassigned.length; i += size) {
    const team = await prisma.remedialTeam.create({ data: { test_id: test.id, name: `Team ${++idx}` } });
    await prisma.remedialEnrollment.updateMany({
      where: { id: { in: unassigned.slice(i, i + size).map((s) => s.id) } },
      data: { team_id: team.id }
    });
  }
  return getDetail(test.id, fac);
}

async function deleteTeam(testId, teamId, fac) {
  const test = await requireTest(testId, fac);
  const del = await prisma.remedialTeam.deleteMany({ where: { id: Number(teamId), test_id: test.id } });
  if (!del.count) throw err(404, 'Team not found.');
  return getDetail(test.id, fac);
}

async function disqualifyTeam(testId, teamId, fac, body = {}) {
  const test = await requireTest(testId, fac);
  const team = await prisma.remedialTeam.findFirst({ where: { id: Number(teamId), test_id: test.id } });
  if (!team) throw err(404, 'Team not found.');
  const reason = String(body.reason || 'Disqualified for activity/proctoring violation').trim().slice(0, 300);
  await prisma.$transaction([
    prisma.remedialTeam.update({ where: { id: team.id }, data: { disqualified: true, disqualified_reason: reason, disqualified_at: new Date() } }),
    prisma.remedialEnrollment.updateMany({ where: { test_id: test.id, team_id: team.id }, data: { disqualified: true, disqualified_reason: reason, verdict: 'disqualified' } })
  ]);
  return getDetail(test.id, fac);
}

async function grantTeamSecondChance(testId, teamId, fac, body = {}) {
  const test = await requireTest(testId, fac);
  const note = String(body.note || 'One-time second chance granted to disqualified team').trim().slice(0, 300);
  const pool = await getPool(test);

  // Atomic guard: guarantees strictly ONE second-chance retry even under concurrent clicks
  const claimed = await prisma.remedialTeam.updateMany({
    where: { id: Number(teamId), test_id: test.id, disqualified: true, second_chance_used: false },
    data: { disqualified: false, second_chance_used: true, second_chance_at: new Date(), second_chance_note: note }
  });
  if (!claimed.count) {
    const existing = await prisma.remedialTeam.findFirst({ where: { id: Number(teamId), test_id: test.id } });
    if (!existing) throw err(404, 'Team not found.');
    throw err(400, existing.second_chance_used ? 'This team already used its 1 second-chance retry.' : 'Only a disqualified team can be granted a second chance.');
  }

  const members = await prisma.remedialEnrollment.findMany({ where: { test_id: test.id, team_id: Number(teamId) } });
  if (members.length) {
    await prisma.$transaction(
      members.map((m) =>
        prisma.remedialEnrollment.update({
          where: { id: m.id },
          data: {
            disqualified: false, second_chance_used: true, extra_attempts: { increment: 1 }, verdict: 'pending',
            assigned_program_id: String(pickRandom(pool, [m.assigned_program_id]).id),
            remarks: m.remarks ? `${m.remarks} | Second chance: ${note}` : `Second chance: ${note}`
          }
        })
      )
    );
  }
  return getDetail(test.id, fac);
}

// =========================================================================
// 5. MARKING (4+1+2 = 7 OR 3+1+1 = 5), PASS/FAIL & ACTIVITY FLAG PENALTIES
// =========================================================================
async function saveMarking(testId, userId, fac, body = {}) {
  const test = await requireTest(testId, fac);
  const en = await prisma.remedialEnrollment.findUnique({ where: { test_id_user_id: { test_id: test.id, user_id: String(userId) } } });
  if (!en) throw err(404, 'Student enrollment not found.');

  const rub = rubricOf(test.rubric_preset);
  const computed = computeRubric(body.rubric_scores ?? en.rubric_scores, rub.items, body.flag_penalty ?? en.flag_penalty);
  let verdict = VERDICTS.has(body.verdict) ? body.verdict : en.verdict;
  if (!body.verdict && computed.final_score !== null && verdict === 'pending') {
    verdict = computed.final_score >= Number(test.pass_marks) ? 'pass' : 'fail';
  }

  await prisma.remedialEnrollment.update({
    where: { id: en.id },
    data: {
      ...computed, verdict,
      disqualified: verdict === 'disqualified' ? true : (body.verdict ? false : en.disqualified),
      ...(body.remarks !== undefined ? { remarks: String(body.remarks || '').trim().slice(0, 1000) || null } : {})
    }
  });
  return getDetail(test.id, fac);
}

async function applyPenalties(testId, fac, body = {}) {
  const test = await requireTest(testId, fac);
  const rub = rubricOf(test.rubric_preset);
  const perFlag = round2(clamp(body.penalty_per_flag ?? test.penalty_per_flag, 0, 5, 0.5));
  const maxPen = round2(clamp(body.max_penalty ?? test.max_penalty, 0, rub.total, 3));

  const [enrollments, attempts] = await Promise.all([
    prisma.remedialEnrollment.findMany({ where: { test_id: test.id } }),
    prisma.remedialAttempt.findMany({ where: { test_id: test.id }, select: { user_id: true, flags_count: true } })
  ]);
  const flagCount = new Map();
  for (const a of attempts) flagCount.set(a.user_id, (flagCount.get(a.user_id) || 0) + (a.flags_count || 0));

  const ops = [prisma.remedialTest.update({ where: { id: test.id }, data: { penalty_per_flag: perFlag, max_penalty: maxPen } })];
  let penalized = 0;
  for (const en of enrollments) {
    const pen = Math.min(maxPen, round2((flagCount.get(en.user_id) || 0) * perFlag));
    if (pen > 0) penalized++;
    const c = computeRubric(en.rubric_scores, rub.items, pen);
    const verdict = body.auto_verdict && c.final_score !== null && !en.disqualified
      ? (c.final_score >= Number(test.pass_marks) ? 'pass' : 'fail')
      : en.verdict;
    ops.push(prisma.remedialEnrollment.update({ where: { id: en.id }, data: { flag_penalty: pen, final_score: c.final_score, verdict } }));
  }
  await prisma.$transaction(ops);
  return { ...(await getDetail(test.id, fac)), penalized_count: penalized };
}

// =========================================================================
// 6. REPORT PDF, PER-STUDENT PDF & ALL PDFs ZIP
// =========================================================================
function buildStudentPdf(detail, en) {
  const t = detail.test;
  const latest = en.latest_attempt;
  const lines = [
    { text: `Student: ${en.name} (${en.reg_no})  |  Section: ${en.class_code || t.class?.code || 'All'}`, bold: true, size: 11, gap: 3 },
    ...(en.team_name ? [{ text: `Team: ${en.team_name}  |  Second Chance Used: ${en.second_chance_used ? 'YES' : 'No'}`, size: 9.5, gap: 3 }] : []),
    { text: `VERDICT: ${String(en.verdict).toUpperCase()}  |  FINAL: ${en.final_score ?? '-'} / ${t.rubric_total}  (Pass >= ${t.pass_marks})`, bold: true, size: 11, gap: 6 },
    { text: `Rubric (${t.rubric_label}):`, bold: true, size: 10, gap: 2 },
    ...t.rubric_items.map((it) => ({ text: `  - ${it.label}: ${en.rubric_scores?.[it.id] ?? '-'} / ${it.max_marks}`, size: 9.5, gap: 2 })),
    { text: `  Subtotal: ${en.rubric_total ?? '-'}  |  Flag Penalty: -${en.flag_penalty || 0}  |  Net: ${en.final_score ?? '-'} / ${t.rubric_total}`, bold: true, size: 9.5, gap: 6 },
    ...(en.remarks ? [{ text: `Remarks: ${en.remarks}`, size: 9.5, gap: 5 }] : []),
    { text: `Program: ${en.assigned_program_title}  |  Attempts: ${en.attempts_used}/${en.max_allowed_attempts}`, bold: true, size: 9.5, gap: 3 }
  ];
  if (latest) {
    lines.push({ text: `Attempt #${latest.attempt_no}${latest.is_second_chance ? ' (2nd Chance)' : ''} | ${latest.status.toUpperCase()} | ${latest.lang.toUpperCase()} | Tests: ${latest.tests_passed}/${latest.tests_total}`, size: 9, gap: 3 });
    if (latest.auto_submitted) lines.push({ text: `Auto-Submitted: ${latest.submit_reason}`, bold: true, size: 9, gap: 3 });
    for (const cl of String(latest.source_code || '(No code)').split('\n').slice(0, 40)) {
      lines.push({ text: `  ${cl.slice(0, 88)}`, size: 8.5, gap: 1 });
    }
  }
  lines.push({ text: `Activity & AI Flags (${en.total_flags} | Camera: ${t.camera_mode}):`, bold: true, size: 9.5, gap: 3 });
  for (const f of en.flags.slice(0, 15)) {
    lines.push({ text: `  - ${f.type}: ${f.detail || ''}`, size: 8.5, gap: 2 });
  }
  return buildSimplePdf({ title: `Remedial Report · ${en.name}`, subtitle: `${t.title} (${t.plan_type_label})`, lines, footerLabel: 'CampusReady Remedial' });
}

async function exportPlanPdf(testId, fac) {
  const detail = await getDetail(testId, fac);
  const { test: t, summary: s } = detail;
  const lines = [
    { text: `${t.plan_type_label}  |  ${t.duration_min} min  |  ${t.max_attempts} attempt(s)  |  Camera: ${t.camera_mode} (limit ${t.flag_limit})`, bold: true, size: 9.5, gap: 3 },
    { text: `Rubric: ${t.rubric_label} (Pass >= ${t.pass_marks})  |  Enrolled: ${s.enrolled}  |  Pass: ${s.passed}  |  Fail: ${s.failed}  |  Disq: ${s.disqualified}  |  Avg: ${s.avg_score ?? '-'}`, bold: true, size: 9.5, gap: 7 },
    ...detail.enrollments.map((en) => {
      const rStr = t.rubric_items.map((it) => `${en.rubric_scores?.[it.id] ?? '-'}/${it.max_marks}`).join('+');
      return { text: `${en.reg_no} | ${en.name}${en.team_name ? ` [${en.team_name}]` : ''} | ${rStr}=${en.rubric_total ?? '-'} | Pen -${en.flag_penalty || 0} | Final ${en.final_score ?? '-'}/${t.rubric_total} | Flags ${en.total_flags} | ${String(en.verdict).toUpperCase()}`, size: 8.5, gap: 3 };
    })
  ];
  return { filename: `remedial-${t.id}-report.pdf`, contentType: 'application/pdf', body: buildSimplePdf({ title: `Remedial Summary · ${t.title}`, subtitle: `Generated ${new Date().toLocaleString()}`, lines }) };
}

async function exportStudentPdf(testId, userId, fac) {
  const detail = await getDetail(testId, fac);
  const en = detail.enrollments.find((e) => e.user_id === String(userId));
  if (!en) throw err(404, 'Student not enrolled.');
  const safe = String(en.reg_no || en.user_id).replace(/[^\w-]/g, '_');
  return { filename: `remedial-${detail.test.id}-${safe}.pdf`, contentType: 'application/pdf', body: buildStudentPdf(detail, en) };
}

async function exportAllPdfsZip(testId, fac) {
  const detail = await getDetail(testId, fac);
  if (!detail.enrollments.length) throw err(404, 'No enrolled students to export.');
  const summaryPdf = (await exportPlanPdf(testId, fac)).body;
  const files = [
    { name: `00_summary_${detail.test.id}.pdf`, data: summaryPdf },
    ...detail.enrollments.map((en) => ({ name: `${String(en.reg_no || en.user_id).replace(/[^\w-]/g, '_')}.pdf`, data: buildStudentPdf(detail, en) }))
  ];
  return { filename: `remedial-${detail.test.id}-pdfs.zip`, contentType: 'application/zip', body: buildZipBuffer(files) };
}

// =========================================================================
// 7. STUDENT RUNNER (LIST, START, RUN, BEAT + AUTO-SUBMIT, SUBMIT)
// =========================================================================
async function listStudentTests(userId) {
  const enrollments = await prisma.remedialEnrollment.findMany({
    where: { user_id: userId, test: { status: { not: 'draft' } } },
    include: { test: true, team: { select: { name: true, disqualified: true, second_chance_used: true } } },
    orderBy: { created_at: 'desc' }
  });
  const testIds = enrollments.map((e) => e.test_id);
  const attempts = testIds.length ? await prisma.remedialAttempt.findMany({ where: { user_id: userId, test_id: { in: testIds } }, orderBy: { attempt_no: 'desc' } }) : [];
  const byTest = new Map();
  for (const a of attempts) {
    const arr = byTest.get(a.test_id) || [];
    arr.push(a);
    byTest.set(a.test_id, arr);
  }

  return enrollments.map((en) => {
    const t = en.test;
    const rub = rubricOf(t.rubric_preset);
    const myAtts = byTest.get(t.id) || [];
    const active = myAtts.find((a) => a.status === 'in_progress');
    const maxAllowed = t.max_attempts + (en.extra_attempts || 0);
    const disq = Boolean(en.disqualified || en.team?.disqualified);
    return {
      id: t.id, title: t.title, plan_type: t.plan_type, plan_type_label: PLAN_TYPES[t.plan_type] || t.plan_type,
      description: t.description || '', status: t.status, duration_min: t.duration_min,
      max_allowed_attempts: maxAllowed, attempts_used: myAtts.length, has_active_attempt: Boolean(active),
      can_start: t.status === 'active' && !disq && (Boolean(active) || myAtts.length < maxAllowed),
      show_test_counts: t.show_test_counts, languages: t.languages, camera_mode: t.camera_mode,
      ai_check_phone: t.ai_check_phone, ai_check_second_person: t.ai_check_second_person, ai_check_face: t.ai_check_face,
      flag_limit: t.flag_limit, rubric_label: rub.label, rubric_total: rub.total,
      team_name: en.team?.name || '', disqualified: disq, disqualified_reason: en.disqualified_reason || '',
      second_chance_granted: Boolean(en.extra_attempts > 0 || en.second_chance_used || en.team?.second_chance_used),
      verdict: en.verdict, final_score: en.final_score, flag_penalty: en.flag_penalty, remarks: en.remarks || ''
    };
  });
}

async function gradeCode(attempt, test) {
  const prog = await resolveProgram(attempt.program_id, test.class_id);
  const tests = [...(prog.samples || []), ...(prog.tests || [])];
  let passed = 0;
  if (String(attempt.source_code || '').trim() && tests.length) {
    try {
      const lang = attempt.lang || test.languages[0] || 'c';
      const src = prog.fn_spec ? fnQuestion.wrapFunctionSource(attempt.source_code, prog.fn_spec, lang) : attempt.source_code;
      const run = await compiler.runTests(src, tests, lang, { compareMode: prog.compare_mode || 'exact', files: prog.files || null });
      if (!run.compile_output) passed = run.results.filter((r) => r.pass).length;
    } catch {}
  }
  return { tests_passed: passed, tests_total: tests.length };
}

async function finalizeAttempt(attempt, test, userId, { status, auto_submitted, submit_reason, source_code, lang, flags, flags_count, snapshots }) {
  const grade = await gradeCode({ ...attempt, source_code, lang }, test);
  await prisma.remedialAttempt.update({
    where: { id: attempt.id },
    data: { status, auto_submitted, submit_reason, source_code, lang, submitted_at: new Date(), ...grade, ...(flags ? { flags, flags_count, snapshots } : {}) }
  });
  const [en, allAtts] = await Promise.all([
    prisma.remedialEnrollment.findUnique({ where: { test_id_user_id: { test_id: test.id, user_id: userId } } }),
    prisma.remedialAttempt.findMany({ where: { test_id: test.id, user_id: userId }, select: { flags_count: true } })
  ]);
  if (en) {
    const rub = rubricOf(test.rubric_preset);
    const totalFlags = allAtts.reduce((s, a) => s + (a.flags_count || 0), 0);
    const pen = Math.min(Number(test.max_penalty || 0), round2(totalFlags * Number(test.penalty_per_flag || 0)));
    const nextScores = { ...(en.rubric_scores || {}) };
    if (nextScores.c1 === undefined && grade.tests_total > 0) nextScores.c1 = round2((grade.tests_passed / grade.tests_total) * rub.items[0].max_marks);
    await prisma.remedialEnrollment.update({ where: { id: en.id }, data: computeRubric(nextScores, rub.items, pen) });
  }
  return grade;
}

async function startStudentAttempt(testId, userId, body = {}) {
  const en = await prisma.remedialEnrollment.findUnique({
    where: { test_id_user_id: { test_id: Number(testId), user_id: userId } },
    include: { test: true, team: true }
  });
  if (!en) throw err(403, 'You are not enrolled in this remedial test.');
  const test = en.test;
  if (test.status !== 'active') throw err(403, 'This remedial test is closed.');
  if (en.disqualified || en.team?.disqualified) throw err(403, 'Disqualified from this remedial test.');
  if (test.camera_mode !== 'off' && !body.camera_verified) throw err(403, 'Enable your camera before starting.');

  const prev = await prisma.remedialAttempt.findMany({ where: { test_id: test.id, user_id: userId }, orderBy: { attempt_no: 'desc' } });
  let active = prev.find((a) => a.status === 'in_progress');
  if (active && Date.now() > new Date(active.deadline).getTime() + 5000) {
    await finalizeAttempt(active, test, userId, { status: 'auto_submitted', auto_submitted: true, submit_reason: 'Timer expired', source_code: active.source_code || '', lang: active.lang });
    active = null;
  }

  const maxAllowed = test.max_attempts + (en.extra_attempts || 0);
  if (!active) {
    if (prev.length >= maxAllowed) throw err(403, `All ${maxAllowed} attempt(s) used.`);
    const attemptNo = prev.length + 1;
    const pool = await getPool(test);
    const prog = attemptNo === 1 && en.assigned_program_id
      ? await resolveProgram(en.assigned_program_id, test.class_id)
      : pickRandom(pool, prev.map((a) => a.program_id));
    if (attemptNo > 1) await prisma.remedialEnrollment.update({ where: { id: en.id }, data: { assigned_program_id: String(prog.id) } });
    active = await prisma.remedialAttempt.create({
      data: {
        test_id: test.id, user_id: userId, attempt_no: attemptNo, is_second_chance: attemptNo > test.max_attempts,
        program_id: String(prog.id), program_title: prog.title || 'Remedial Program',
        source_code: prog.code || '', lang: test.languages[0] || prog.lang || 'c',
        deadline: new Date(Date.now() + test.duration_min * 60_000)
      }
    });
  }

  const prog = await resolveProgram(active.program_id, test.class_id);
  const totalTests = (prog.samples?.length || 0) + (prog.tests?.length || 0);
  return {
    attempt: { id: active.id, attempt_no: active.attempt_no, max_allowed_attempts: maxAllowed, is_second_chance: active.is_second_chance, deadline: active.deadline, source_code: active.source_code || '', lang: active.lang, flags_count: active.flags_count },
    test: { id: test.id, title: test.title, plan_type_label: PLAN_TYPES[test.plan_type] || test.plan_type, duration_min: test.duration_min, show_test_counts: test.show_test_counts, languages: test.languages, camera_mode: test.camera_mode, ai_check_phone: test.ai_check_phone, ai_check_second_person: test.ai_check_second_person, ai_check_face: test.ai_check_face, flag_limit: test.flag_limit },
    program: { id: String(prog.id), title: prog.title, statement: prog.q || prog.statement || '', starter_code: prog.code || '', samples: prog.samples || [], test_count: test.show_test_counts ? totalTests : null }
  };
}

async function runStudentSample(testId, attemptId, userId, body = {}) {
  const attempt = await prisma.remedialAttempt.findFirst({ where: { id: Number(attemptId), test_id: Number(testId), user_id: userId, status: 'in_progress' }, include: { test: true } });
  if (!attempt) throw err(403, 'Active attempt not found.');
  const src = String(body.source_code ?? attempt.source_code ?? '').slice(0, 25000);
  const lang = String(body.lang || attempt.lang || 'c').toLowerCase();
  if (!attempt.test.languages.includes(lang)) throw err(400, `Language "${lang}" is not allowed.`);

  await prisma.remedialAttempt.update({ where: { id: attempt.id }, data: { source_code: src, lang } });
  const prog = await resolveProgram(attempt.program_id, attempt.test.class_id);
  const samples = prog.samples?.length ? prog.samples : (prog.tests || []).slice(0, 1);
  const execSrc = prog.fn_spec ? fnQuestion.wrapFunctionSource(src, prog.fn_spec, lang) : src;
  const run = await compiler.runTests(execSrc, samples, lang, { compareMode: prog.compare_mode || 'exact', files: prog.files || null });
  return {
    ok: true, compile_output: run.compile_output || '',
    all_sample_passed: !run.compile_output && run.results.every((r) => r.pass),
    results: attempt.test.show_test_counts ? run.results : run.results.slice(0, 1).map(({ pass, actual, expected }) => ({ pass, actual, expected }))
  };
}

async function beatStudentAttempt(testId, attemptId, userId, body = {}) {
  const attempt = await prisma.remedialAttempt.findFirst({ where: { id: Number(attemptId), test_id: Number(testId), user_id: userId }, include: { test: true } });
  if (!attempt) throw err(404, 'Attempt not found.');
  if (attempt.status !== 'in_progress') {
    return { ok: false, auto_submitted: attempt.auto_submitted, status: attempt.status, reason: attempt.submit_reason, flags_count: attempt.flags_count };
  }

  const test = attempt.test;
  const incoming = Array.isArray(body.flags) ? body.flags.slice(0, 10) : [];
  const added = incoming.map((f) => ({ type: String(f?.type || 'flag').slice(0, 50), detail: String(f?.detail || '').slice(0, 200), at: new Date().toISOString() }));
  const flags = [...(Array.isArray(attempt.flags) ? attempt.flags : []), ...added].slice(-60);
  const flags_count = (attempt.flags_count || 0) + added.length;

  let snapshots = Array.isArray(attempt.snapshots) ? attempt.snapshots : [];
  if (typeof body.snapshot === 'string' && /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(body.snapshot) && body.snapshot.length < 120000) {
    snapshots = [...snapshots.slice(-5), { at: new Date().toISOString(), image: body.snapshot, reason: String(body.snapshot_reason || 'periodic').slice(0, 50) }];
  }

  const source_code = typeof body.source_code === 'string' ? body.source_code.slice(0, 25000) : (attempt.source_code || '');
  const lang = body.lang && test.languages.includes(String(body.lang).toLowerCase()) ? String(body.lang).toLowerCase() : attempt.lang;
  const hitLimit = test.flag_limit > 0 && flags_count >= test.flag_limit;
  const timedOut = Date.now() > new Date(attempt.deadline).getTime() + 5000;

  if (hitLimit || timedOut) {
    const reason = hitLimit ? `Auto-submitted: flag limit reached (${flags_count}/${test.flag_limit})` : 'Auto-submitted: timer expired';
    const grade = await finalizeAttempt(attempt, test, userId, { status: 'auto_submitted', auto_submitted: true, submit_reason: reason, source_code, lang, flags, flags_count, snapshots });
    return { ok: false, auto_submitted: true, status: 'auto_submitted', reason, flags_count, tests_passed: grade.tests_passed, tests_total: test.show_test_counts ? grade.tests_total : null };
  }

  await prisma.remedialAttempt.update({ where: { id: attempt.id }, data: { source_code, lang, flags, flags_count, snapshots } });
  return { ok: true, auto_submitted: false, flags_count, flag_limit: test.flag_limit };
}

async function submitStudentAttempt(testId, attemptId, userId, body = {}) {
  const attempt = await prisma.remedialAttempt.findFirst({ where: { id: Number(attemptId), test_id: Number(testId), user_id: userId }, include: { test: true } });
  if (!attempt) throw err(404, 'Attempt not found.');
  if (attempt.status !== 'in_progress') {
    return { ok: true, status: attempt.status, tests_passed: attempt.tests_passed, tests_total: attempt.test.show_test_counts ? attempt.tests_total : null, flags_count: attempt.flags_count };
  }
  const source_code = typeof body.source_code === 'string' ? body.source_code.slice(0, 25000) : (attempt.source_code || '');
  const lang = body.lang && attempt.test.languages.includes(String(body.lang).toLowerCase()) ? String(body.lang).toLowerCase() : attempt.lang;
  const isAuto = Boolean(body.auto_submitted);
  const grade = await finalizeAttempt(attempt, attempt.test, userId, {
    status: isAuto ? 'auto_submitted' : 'submitted', auto_submitted: isAuto,
    submit_reason: String(body.reason || (isAuto ? 'Auto-submitted' : 'Submitted by student')).slice(0, 200),
    source_code, lang
  });
  return { ok: true, status: isAuto ? 'auto_submitted' : 'submitted', tests_passed: grade.tests_passed, tests_total: attempt.test.show_test_counts ? grade.tests_total : null, flags_count: attempt.flags_count };
}

module.exports = {
  getCandidates, listTests, createTest, getDetail, updateTest, deleteTest,
  syncStudents, reassignPrograms,
  createTeam, autoGroupTeams, deleteTeam, disqualifyTeam, grantTeamSecondChance,
  saveMarking, applyPenalties,
  exportPlanPdf, exportStudentPdf, exportAllPdfsZip,
  listStudentTests, startStudentAttempt, runStudentSample, beatStudentAttempt, submitStudentAttempt
};
