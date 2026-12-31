'use strict';
const crypto = require('crypto');
const prisma = require('../../db/prisma');
const { decryptField } = require('../../utils/crypto');
const { ipMatches } = require('../../utils/network');
const { buildSimplePdf, buildCsv, buildExcelXml } = require('../../utils/pdfExport');

const httpErr = (status, msg) => Object.assign(new Error(msg), { status });

function hasClassAccess(fac, classId) {
  if (!fac?.ok) return false;
  if (fac.admin) return true;
  if (classId === null || classId === undefined || classId === '') return false;
  return Array.isArray(fac.classes) && fac.classes.includes(Number(classId));
}

function parseDateOpt(v) {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

function parseIpList(raw) {
  if (Array.isArray(raw)) return raw.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 20);
  return String(raw || '')
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 20);
}

function deterministicPick(pool, count, seedStr) {
  if (!pool.length) return [];
  const scored = pool.map((item) => {
    const h = crypto.createHash('sha256').update(`${seedStr}:${item}`).digest().readUInt32BE(0);
    return { item, h };
  });
  scored.sort((a, b) => a.h - b.h);
  return scored.slice(0, Math.min(count, pool.length)).map((x) => x.item);
}

async function requireLabForFaculty(labId, fac) {
  const id = Number(labId);
  if (!Number.isInteger(id) || id <= 0) throw httpErr(400, 'Invalid lab id.');
  const lab = await prisma.labSession.findUnique({
    where: { id },
    include: {
      class: { select: { id: true, code: true, name: true } },
      course: { select: { id: true, code: true, name: true } }
    }
  });
  if (!lab || !lab.active) throw httpErr(404, 'Lab not found.');
  if (!hasClassAccess(fac, lab.class_id)) throw httpErr(403, 'You do not have access to this lab.');
  return lab;
}

async function getScopedStudents(lab, fac) {
  const where = {
    role: 'student',
    active: true,
    ...(lab.class_id !== null
      ? { class_id: lab.class_id }
      : !fac.admin
        ? { class_id: { in: fac.classes || [] } }
        : {})
  };
  const rows = await prisma.user.findMany({
    where,
    orderBy: { reg_no: 'asc' },
    select: { id: true, reg_no: true, display_name: true, class: { select: { code: true } } }
  });
  return rows.map((r) => ({
    id: r.id,
    reg_no: r.reg_no,
    name: decryptField(r.display_name) || r.reg_no,
    class_code: r.class?.code || ''
  }));
}

function evaluateRoomAccess(lab, reqIp, hasApprovedMakeup) {
  if (hasApprovedMakeup) return { allowed: true, reason: null, via_makeup: true };
  if (lab.lab_room_only && Array.isArray(lab.allowed_ips) && lab.allowed_ips.length > 0) {
    const ok = lab.allowed_ips.some((pat) => ipMatches(reqIp, pat));
    if (!ok) {
      return {
        allowed: false,
        via_makeup: false,
        reason: `Lab room only: your IP (${reqIp || 'unknown'}) is outside the allowed lab network. Submit a Make-up Lab request if you missed the lab.`
      };
    }
  }
  return { allowed: true, reason: null, via_makeup: false };
}

// =========================================================================
// 1. COLAB STARTER NOTEBOOK GENERATOR & AUTOMATIC CELL CHECKS + VIVA
// =========================================================================
function buildStarterNotebook(lab) {
  const cfg = lab.config && typeof lab.config === 'object' ? lab.config : {};
  const gpuType = String(cfg.gpu_type || 'T4');
  const starterCells = Array.isArray(cfg.starter_cells) && cfg.starter_cells.length
    ? cfg.starter_cells
    : [
        {
          cell_type: 'markdown',
          source: `# ${lab.title}\n\n${lab.description || 'Complete the cells below in Google Colab (Runtime → Change runtime type → T4 GPU), run all cells, download as `.ipynb`, and upload back to CampusReady.'}`
        },
        {
          cell_type: 'code',
          source: '# Verify GPU / environment\nimport sys, platform\nprint("Python:", platform.python_version())\ntry:\n    import torch\n    print("CUDA available:", torch.cuda.is_available())\nexcept ImportError:\n    print("Running standard Python runtime")'
        },
        {
          cell_type: 'code',
          source: '# TODO: Implement your lab solution below and print the final result\ndef solve():\n    return "DONE"\n\nresult = solve()\nprint("RESULT:", result)'
        }
      ];

  const checks = Array.isArray(cfg.cell_checks) ? cfg.cell_checks : [];
  const checkSummaryMd = checks.length
    ? [
        {
          cell_type: 'markdown',
          metadata: {},
          source: [
            '### Automatic Cell Checks\n',
            ...checks.map((c, i) => `${i + 1}. **${c.label || `Check #${i + 1}`}** — expected: \`${c.pattern || ''}\`\n`)
          ]
        }
      ]
    : [];

  return {
    nbformat: 4,
    nbformat_minor: 5,
    metadata: {
      colab: {
        name: `${lab.title}.ipynb`,
        provenance: [],
        gpuType
      },
      accelerator: 'GPU',
      kernelspec: { name: 'python3', display_name: 'Python 3' },
      language_info: { name: 'python' }
    },
    cells: [
      ...starterCells.map((c, idx) => {
        const lines = String(c.source || '').split('\n').map((l, i, arr) => (i < arr.length - 1 ? l + '\n' : l));
        if (c.cell_type === 'markdown') {
          return { cell_type: 'markdown', id: `cell-${idx}`, metadata: {}, source: lines };
        }
        return { cell_type: 'code', id: `cell-${idx}`, metadata: {}, execution_count: null, outputs: [], source: lines };
      }),
      ...checkSummaryMd
    ]
  };
}

function cellSourceText(cell) {
  if (Array.isArray(cell?.source)) return cell.source.join('');
  return String(cell?.source || '');
}

function cellOutputText(cell) {
  const outputs = Array.isArray(cell?.outputs) ? cell.outputs : [];
  const parts = [];
  let hasError = false;
  let errorMsg = '';
  for (const o of outputs) {
    if (o.output_type === 'error') {
      hasError = true;
      errorMsg = `${o.ename || 'Error'}: ${o.evalue || ''}`.trim();
    } else if (o.output_type === 'stream') {
      parts.push(Array.isArray(o.text) ? o.text.join('') : String(o.text || ''));
    } else if (o.data) {
      const plain = o.data['text/plain'];
      if (plain) parts.push(Array.isArray(plain) ? plain.join('') : String(plain));
    }
  }
  return { text: parts.join('\n').trim(), hasError, errorMsg };
}

function analyzeColabNotebook(nb, lab) {
  if (!nb || typeof nb !== 'object' || !Array.isArray(nb.cells)) {
    throw httpErr(400, 'Invalid Jupyter/Colab notebook (.ipynb) JSON. Make sure you upload a valid .ipynb file.');
  }

  const cfg = lab.config && typeof lab.config === 'object' ? lab.config : {};
  const codeCells = nb.cells.filter((c) => c && c.cell_type === 'code');
  const executedCells = codeCells.filter((c) => Number(c.execution_count) > 0 || (Array.isArray(c.outputs) && c.outputs.length > 0));

  const allCodeParts = [];
  const allOutputParts = [];
  const errorCells = [];
  const detectedFunctions = [];
  const detectedImports = new Set();
  const sampleOutputs = [];

  codeCells.forEach((cell, idx) => {
    const src = cellSourceText(cell);
    const out = cellOutputText(cell);
    allCodeParts.push(src);
    if (out.text) {
      allOutputParts.push(out.text);
      if (sampleOutputs.length < 4) {
        sampleOutputs.push({ cell: idx + 1, snippet: out.text.split('\n')[0].slice(0, 120) });
      }
    }
    if (out.hasError) {
      errorCells.push({ cell: idx + 1, error: out.errorMsg.slice(0, 160) });
    }
    for (const m of src.matchAll(/\bdef\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/g)) {
      if (detectedFunctions.length < 6) detectedFunctions.push({ cell: idx + 1, name: m[1], params: m[2].trim() });
    }
    for (const m of src.matchAll(/^\s*(?:import|from)\s+([A-Za-z_]\w*)/gm)) {
      detectedImports.add(m[1]);
    }
  });

  const combinedCode = allCodeParts.join('\n');
  const combinedOut = allOutputParts.join('\n');

  // Evaluate automatic cell checks
  const configuredChecks = Array.isArray(cfg.cell_checks) ? cfg.cell_checks : [];
  const checkResults = [];

  // Built-in hygiene checks always included if no custom checks are defined (or alongside them)
  checkResults.push({
    label: 'Code cells executed in runtime',
    pass: executedCells.length > 0 && executedCells.length >= Math.ceil(codeCells.length * 0.5),
    detail: `${executedCells.length}/${codeCells.length} code cell(s) have execution output`
  });
  checkResults.push({
    label: 'No unhandled cell errors',
    pass: errorCells.length === 0,
    detail: errorCells.length === 0 ? '0 error cells' : `${errorCells.length} cell(s) raised errors`
  });

  for (const chk of configuredChecks) {
    const pat = String(chk?.pattern || '').trim();
    if (!pat) continue;
    const target = chk.target || 'output';
    const haystack = target === 'code' ? combinedCode : target === 'both' ? `${combinedCode}\n${combinedOut}` : combinedOut;
    const pass = haystack.toLowerCase().includes(pat.toLowerCase());
    checkResults.push({
      label: chk.label || `Matches "${pat}"`,
      pass,
      detail: pass ? `Matched "${pat}" in ${target}` : `Expected "${pat}" in ${target}`
    });
  }

  const passedCount = checkResults.filter((c) => c.pass).length;
  const totalChecks = checkResults.length;
  const autoMax = Number(cfg.auto_max_marks ?? Math.round((lab.max_marks || 20) * 0.6));
  const autoMarks = totalChecks ? Number(((passedCount / totalChecks) * autoMax).toFixed(1)) : 0;

  // Generate tailored Viva Questions grounded in the student's OWN notebook run
  const vivaQuestions = [];
  if (detectedFunctions.length) {
    const fn = detectedFunctions[0];
    vivaQuestions.push(
      `In Cell #${fn.cell}, you implemented \`${fn.name}(${fn.params})\`. Walk through its logic and explain its time/space complexity.`
    );
  }
  if (sampleOutputs.length) {
    const o = sampleOutputs[0];
    vivaQuestions.push(
      `Your run produced "${o.snippet}" in Cell #${o.cell}. How did your code compute this output, and what would change if the input size doubled?`
    );
  }
  if (detectedImports.size) {
    const libs = Array.from(detectedImports).slice(0, 4).join(', ');
    vivaQuestions.push(
      `Your notebook imports ${libs}. Explain why you chose ${Array.from(detectedImports)[0]} here and what happens if GPU acceleration is unavailable.`
    );
  }
  if (errorCells.length) {
    vivaQuestions.push(
      `Cell #${errorCells[0].cell} encountered "${errorCells[0].error}". What caused this exception and how would you fix it?`
    );
  } else {
    vivaQuestions.push(
      `All ${executedCells.length} executed cells completed without runtime errors. Explain one edge case that could still break your notebook.`
    );
  }

  const gpuUsed = Boolean(
    nb.metadata?.accelerator === 'GPU' ||
    nb.metadata?.colab?.gpuType ||
    /cuda available:\s*true|tesla|t4|gpu/i.test(combinedOut)
  );

  return {
    autoMarks,
    report: {
      total_code_cells: codeCells.length,
      executed_cells: executedCells.length,
      error_cells: errorCells,
      gpu_configured: gpuUsed,
      passed_checks: passedCount,
      total_checks: totalChecks,
      checks: checkResults,
      detected_functions: detectedFunctions,
      detected_imports: Array.from(detectedImports).slice(0, 8),
      sample_outputs: sampleOutputs,
      viva_questions: vivaQuestions
    }
  };
}

// =========================================================================
// 2. FACULTY LAB CRUD, LAB SETS, MARKS & MAKE-UP REVIEW
// =========================================================================
async function listFacultyLabs(fac, filters = {}) {
  const where = { active: true };
  if (filters.kind && filters.kind !== 'all') where.kind = String(filters.kind);
  if (filters.course_id && filters.course_id !== 'all') where.course_id = Number(filters.course_id);
  if (filters.class_id && filters.class_id !== 'all') {
    const cid = Number(filters.class_id);
    if (!Number.isInteger(cid) || cid <= 0) throw httpErr(400, 'Invalid class_id');
    if (!hasClassAccess(fac, cid)) throw httpErr(403, 'You do not have access to this section.');
    where.OR = [{ class_id: cid }, { class_id: null }];
  } else if (!fac.admin) {
    where.class_id = { in: fac.classes || [] };
  }

  const [labs, pendingMakeups] = await Promise.all([
    prisma.labSession.findMany({
      where,
      orderBy: [{ scheduled_date: 'desc' }, { created_at: 'desc' }],
      include: {
        class: { select: { id: true, code: true, name: true } },
        course: { select: { id: true, code: true, name: true } },
        assignments: { select: { user_id: true, marks: true, completed_steps: true, submitted_at: true, assigned_questions: true } },
        makeup_reqs: { where: { status: 'pending' }, select: { id: true } }
      }
    }),
    prisma.makeupLabRequest.count({
      where: {
        status: 'pending',
        lab: fac.admin ? { active: true } : { active: true, class_id: { in: fac.classes || [] } }
      }
    })
  ]);

  const formatted = labs.map((l) => {
    const cfg = l.config && typeof l.config === 'object' ? l.config : {};
    const stepCount = Array.isArray(cfg.steps) ? cfg.steps.length : 0;
    const graded = l.assignments.filter((a) => a.marks !== null && a.marks !== undefined);
    const avgMarks = graded.length ? Number((graded.reduce((s, a) => s + Number(a.marks), 0) / graded.length).toFixed(1)) : null;
    const submittedCount = l.assignments.filter((a) => a.submitted_at !== null).length;
    const setsAssigned = l.assignments.filter((a) => Array.isArray(a.assigned_questions) && a.assigned_questions.length > 0).length;

    return {
      id: l.id,
      title: l.title,
      description: l.description || '',
      kind: l.kind,
      course_id: l.course_id,
      course: l.course,
      class_id: l.class_id,
      class: l.class,
      scheduled_date: l.scheduled_date,
      start_time: l.start_time,
      end_time: l.end_time,
      lab_room_only: l.lab_room_only,
      allowed_ips: l.allowed_ips || [],
      max_marks: l.max_marks,
      step_count: stepCount,
      counts: {
        assignments: l.assignments.length,
        sets_assigned: setsAssigned,
        graded: graded.length,
        submitted: submittedCount,
        pending_makeups: l.makeup_reqs.length,
        avg_marks: avgMarks
      },
      created_at: l.created_at
    };
  });

  return {
    labs: formatted,
    summary: {
      total: formatted.length,
      lab_sets: formatted.filter((l) => l.kind === 'lab_set').length,
      guided: formatted.filter((l) => l.kind === 'guided').length,
      colab: formatted.filter((l) => l.kind === 'colab').length,
      pending_makeups: pendingMakeups
    }
  };
}

async function createLab(userId, fac, data = {}) {
  const title = String(data.title || '').trim().slice(0, 160);
  if (title.length < 2) throw httpErr(400, 'Lab title must be at least 2 characters.');
  const kind = ['lab_set', 'guided', 'colab'].includes(data.kind) ? data.kind : 'lab_set';

  let courseId = null;
  let classId = data.class_id !== undefined && data.class_id !== null && data.class_id !== '' ? Number(data.class_id) : null;

  if (data.course_id !== undefined && data.course_id !== null && data.course_id !== '') {
    courseId = Number(data.course_id);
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

  const max_marks = Math.max(1, Math.min(200, Math.round(Number(data.max_marks) || 20)));
  const config = data.config && typeof data.config === 'object' ? { ...data.config } : {};

  if (kind === 'colab') {
    config.gpu_type = config.gpu_type || 'T4';
    if (config.auto_max_marks === undefined) config.auto_max_marks = Math.round(max_marks * 0.6);
    if (config.viva_max_marks === undefined) config.viva_max_marks = max_marks - config.auto_max_marks;
  }

  const created = await prisma.labSession.create({
    data: {
      title,
      description: data.description ? String(data.description).trim().slice(0, 2000) : null,
      kind,
      course_id: courseId,
      class_id: classId,
      scheduled_date: parseDateOpt(data.scheduled_date),
      start_time: parseDateOpt(data.start_time),
      end_time: parseDateOpt(data.end_time),
      lab_room_only: Boolean(data.lab_room_only),
      allowed_ips: parseIpList(data.allowed_ips),
      max_marks,
      config,
      created_by: userId
    }
  });

  // Auto-generate per-student exercise sets immediately if pool_question_ids were provided
  if (kind === 'lab_set' && Array.isArray(config.pool_question_ids) && config.pool_question_ids.length) {
    await generateLabSets(created.id, fac, {
      pool_question_ids: config.pool_question_ids,
      questions_per_student: config.questions_per_student || 2
    });
  }

  return getFacultyLabDetail(created.id, fac);
}

async function updateLab(labId, fac, data = {}) {
  const existing = await requireLabForFaculty(labId, fac);
  const patch = {};
  if (data.title !== undefined) {
    const t = String(data.title || '').trim().slice(0, 160);
    if (t.length < 2) throw httpErr(400, 'Title must be at least 2 characters.');
    patch.title = t;
  }
  if (data.description !== undefined) patch.description = data.description ? String(data.description).trim().slice(0, 2000) : null;
  if (data.scheduled_date !== undefined) patch.scheduled_date = parseDateOpt(data.scheduled_date);
  if (data.start_time !== undefined) patch.start_time = parseDateOpt(data.start_time);
  if (data.end_time !== undefined) patch.end_time = parseDateOpt(data.end_time);
  if (data.lab_room_only !== undefined) patch.lab_room_only = Boolean(data.lab_room_only);
  if (data.allowed_ips !== undefined) patch.allowed_ips = parseIpList(data.allowed_ips);
  if (data.max_marks !== undefined) patch.max_marks = Math.max(1, Math.min(200, Math.round(Number(data.max_marks) || 20)));
  if (data.config !== undefined && typeof data.config === 'object') {
    patch.config = { ...(existing.config || {}), ...data.config };
  }

  await prisma.labSession.update({ where: { id: existing.id }, data: patch });
  return getFacultyLabDetail(existing.id, fac);
}

async function deleteLab(labId, fac) {
  const existing = await requireLabForFaculty(labId, fac);
  await prisma.labSession.update({ where: { id: existing.id }, data: { active: false } });
  return { ok: true };
}

async function getFacultyLabDetail(labId, fac) {
  const lab = await requireLabForFaculty(labId, fac);
  const [students, assignments, makeups] = await Promise.all([
    getScopedStudents(lab, fac),
    prisma.labAssignment.findMany({ where: { lab_id: lab.id } }),
    prisma.makeupLabRequest.findMany({
      where: { lab_id: lab.id },
      orderBy: { created_at: 'desc' },
      include: { user: { select: { id: true, reg_no: true, display_name: true } } }
    })
  ]);

  const cfg = lab.config && typeof lab.config === 'object' ? lab.config : {};
  const steps = Array.isArray(cfg.steps) ? cfg.steps : [];

  // Resolve question titles for assigned lab sets
  const allAssignedSlugs = new Set();
  for (const a of assignments) {
    if (Array.isArray(a.assigned_questions)) {
      for (const qid of a.assigned_questions) allAssignedSlugs.add(String(qid));
    }
  }
  const poolSlugs = Array.isArray(cfg.pool_question_ids) ? cfg.pool_question_ids.map(String) : [];
  for (const s of poolSlugs) allAssignedSlugs.add(s);

  const qRows = allAssignedSlugs.size
    ? await prisma.question.findMany({
        where: { slug: { in: Array.from(allAssignedSlugs) } },
        select: { slug: true, title: true, type: true, topic: true, level: true }
      })
    : [];
  const qMap = new Map(qRows.map((q) => [q.slug, q]));

  const assignMap = new Map(assignments.map((a) => [a.user_id, a]));
  const studentRows = students.map((s) => {
    const a = assignMap.get(s.id);
    const assignedIds = Array.isArray(a?.assigned_questions) ? a.assigned_questions.map(String) : [];
    const completedSteps = Array.isArray(a?.completed_steps) ? a.completed_steps : [];
    const guidedPct = steps.length ? Math.round((completedSteps.length / steps.length) * 100) : 0;

    return {
      student_id: s.id,
      reg_no: s.reg_no,
      name: s.name,
      class_code: s.class_code,
      assigned_questions: assignedIds.map((slug) => ({
        id: slug,
        title: qMap.get(slug)?.title || slug,
        topic: qMap.get(slug)?.topic || '',
        type: qMap.get(slug)?.type || 'code'
      })),
      completed_steps: completedSteps,
      guided_pct: guidedPct,
      marks: a?.marks ?? null,
      auto_marks: a?.auto_marks ?? null,
      viva_marks: a?.viva_marks ?? null,
      remarks: a?.remarks || '',
      notebook_report: a?.notebook_report || null,
      submitted_at: a?.submitted_at || null
    };
  });

  return {
    lab: {
      id: lab.id,
      title: lab.title,
      description: lab.description || '',
      kind: lab.kind,
      course_id: lab.course_id,
      course: lab.course,
      class_id: lab.class_id,
      class: lab.class,
      scheduled_date: lab.scheduled_date,
      start_time: lab.start_time,
      end_time: lab.end_time,
      lab_room_only: lab.lab_room_only,
      allowed_ips: lab.allowed_ips || [],
      max_marks: lab.max_marks,
      config: cfg
    },
    students: studentRows,
    makeup_requests: makeups.map((m) => ({
      id: m.id,
      lab_id: m.lab_id,
      student_id: m.user_id,
      reg_no: m.user?.reg_no || '',
      student_name: decryptField(m.user?.display_name) || m.user?.reg_no || 'Student',
      reason: m.reason,
      requested_date: m.requested_date,
      status: m.status,
      review_note: m.review_note || '',
      created_at: m.created_at
    }))
  };
}

async function generateLabSets(labId, fac, opts = {}) {
  const lab = await requireLabForFaculty(labId, fac);
  const cfg = lab.config && typeof lab.config === 'object' ? { ...lab.config } : {};
  const pool = (Array.isArray(opts.pool_question_ids) ? opts.pool_question_ids : cfg.pool_question_ids || [])
    .map(String)
    .filter(Boolean);
  if (!pool.length) throw httpErr(400, 'Select at least one exercise question in the pool to generate lab sets.');

  const perStudent = Math.max(1, Math.min(pool.length, Number(opts.questions_per_student ?? cfg.questions_per_student) || 2));
  const salt = opts.reshuffle ? Date.now().toString(36) : String(cfg.set_salt || 'v1');
  cfg.pool_question_ids = pool;
  cfg.questions_per_student = perStudent;
  cfg.set_salt = salt;

  await prisma.labSession.update({ where: { id: lab.id }, data: { config: cfg } });

  const students = await getScopedStudents(lab, fac);
  for (const s of students) {
    const picked = deterministicPick(pool, perStudent, `${lab.id}:${salt}:${s.id}`);
    await prisma.labAssignment.upsert({
      where: { lab_id_user_id: { lab_id: lab.id, user_id: s.id } },
      create: { lab_id: lab.id, user_id: s.id, assigned_questions: picked },
      update: { assigned_questions: picked }
    });
  }

  return getFacultyLabDetail(lab.id, fac);
}

async function exportLabSets(labId, fac, format = 'pdf') {
  const detail = await getFacultyLabDetail(labId, fac);
  const { lab, students } = detail;

  if (format === 'csv') {
    const headers = ['Set #', 'Reg No', 'Student Name', 'Section', 'Assigned Exercises'];
    const rows = students.map((s, idx) => [
      idx + 1,
      s.reg_no,
      s.name,
      s.class_code,
      s.assigned_questions.map((q, qi) => `${qi + 1}) ${q.title}`).join(' | ')
    ]);
    return {
      filename: `lab-sets-${lab.id}.csv`,
      contentType: 'text/csv; charset=utf-8',
      body: buildCsv(headers, rows)
    };
  }

  const lines = [];
  students.forEach((s, idx) => {
    lines.push({ text: `Set #${idx + 1} - ${s.name} (${s.reg_no})${s.class_code ? ` [${s.class_code}]` : ''}`, bold: true, size: 10.5, gap: 2 });
    if (!s.assigned_questions.length) {
      lines.push({ text: '   (No exercises assigned yet)', size: 9, gap: 6 });
    } else {
      s.assigned_questions.forEach((q, qi) => {
        lines.push({ text: `   ${qi + 1}. ${q.title}${q.topic ? ` [${q.topic}]` : ''}`, size: 9.5, gap: qi === s.assigned_questions.length - 1 ? 8 : 2 });
      });
    }
  });

  const pdfBuf = buildSimplePdf({
    title: `Printable Lab Sets: ${lab.title}`,
    subtitle: `${lab.class?.code || 'All Sections'} | ${lab.scheduled_date ? new Date(lab.scheduled_date).toDateString() : 'Unscheduled'} | ${students.length} students`,
    lines
  });
  return {
    filename: `lab-sets-${lab.id}.pdf`,
    contentType: 'application/pdf',
    body: pdfBuf
  };
}

async function saveLabMarks(labId, fac, entries = []) {
  const lab = await requireLabForFaculty(labId, fac);
  const list = Array.isArray(entries) ? entries : [entries];
  let updated = 0;

  for (const row of list) {
    if (!row?.student_id) continue;
    const student = await prisma.user.findUnique({ where: { id: String(row.student_id) }, select: { id: true, class_id: true } });
    if (!student || !hasClassAccess(fac, student.class_id)) continue;

    const existing = await prisma.labAssignment.findUnique({
      where: { lab_id_user_id: { lab_id: lab.id, user_id: student.id } }
    });

    const auto_marks = row.auto_marks !== undefined && row.auto_marks !== null && row.auto_marks !== ''
      ? Math.max(0, Math.min(lab.max_marks, Number(row.auto_marks)))
      : existing?.auto_marks ?? null;
    const viva_marks = row.viva_marks !== undefined && row.viva_marks !== null && row.viva_marks !== ''
      ? Math.max(0, Math.min(lab.max_marks, Number(row.viva_marks)))
      : existing?.viva_marks ?? null;

    let marks;
    if (row.marks !== undefined && row.marks !== null && row.marks !== '') {
      marks = Math.max(0, Math.min(lab.max_marks, Number(row.marks)));
    } else if (lab.kind === 'colab' && (auto_marks !== null || viva_marks !== null)) {
      marks = Math.min(lab.max_marks, Number(((auto_marks || 0) + (viva_marks || 0)).toFixed(1)));
    } else {
      marks = existing?.marks ?? null;
    }

    const remarks = row.remarks !== undefined ? String(row.remarks || '').trim().slice(0, 300) : existing?.remarks ?? null;

    await prisma.labAssignment.upsert({
      where: { lab_id_user_id: { lab_id: lab.id, user_id: student.id } },
      create: { lab_id: lab.id, user_id: student.id, marks, auto_marks, viva_marks, remarks },
      update: { marks, auto_marks, viva_marks, remarks }
    });
    updated++;
  }

  const detail = await getFacultyLabDetail(lab.id, fac);
  return { ok: true, updated, ...detail };
}

async function importLabMarksCsv(labId, fac, csvText) {
  const lab = await requireLabForFaculty(labId, fac);
  const lines = String(csvText || '').trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) throw httpErr(400, 'CSV is empty.');
  const start = /reg|student|marks/i.test(lines[0]) ? 1 : 0;

  let updated = 0;
  let skipped = 0;
  for (let i = start; i < lines.length; i++) {
    const parts = lines[i].split(',').map((s) => s.trim().replace(/^"|"$/g, ''));
    const regNo = parts[0];
    if (!regNo) continue;
    const stu = await prisma.user.findUnique({ where: { reg_no: regNo }, select: { id: true, role: true, class_id: true } });
    if (!stu || stu.role !== 'student' || !hasClassAccess(fac, stu.class_id)) {
      skipped++;
      continue;
    }
    const marks = parts[1] !== '' && parts[1] !== undefined ? Math.max(0, Math.min(lab.max_marks, Number(parts[1]) || 0)) : null;
    const remarks = parts[2] || null;
    await prisma.labAssignment.upsert({
      where: { lab_id_user_id: { lab_id: lab.id, user_id: stu.id } },
      create: { lab_id: lab.id, user_id: stu.id, marks, remarks },
      update: { marks, ...(remarks !== null ? { remarks } : {}) }
    });
    updated++;
  }

  return { ok: true, updated, skipped };
}

async function exportLabMarks(labId, fac, format = 'csv') {
  const detail = await getFacultyLabDetail(labId, fac);
  const { lab, students } = detail;
  const isColab = lab.kind === 'colab';

  const headers = isColab
    ? ['Reg No', 'Student Name', 'Section', 'Auto Checks', 'Auto Marks', 'Viva Marks', 'Total Marks', 'Max Marks', 'Remarks']
    : ['Reg No', 'Student Name', 'Section', 'Marks', 'Max Marks', 'Remarks'];

  const rows = students.map((s) =>
    isColab
      ? [
          s.reg_no,
          s.name,
          s.class_code,
          s.notebook_report ? `${s.notebook_report.passed_checks}/${s.notebook_report.total_checks}` : 'Not submitted',
          s.auto_marks ?? 0,
          s.viva_marks ?? 0,
          s.marks ?? 0,
          lab.max_marks,
          s.remarks || ''
        ]
      : [s.reg_no, s.name, s.class_code, s.marks ?? '', lab.max_marks, s.remarks || '']
  );

  if (format === 'excel' || format === 'xls') {
    return {
      filename: `lab-marks-${lab.id}.xls`,
      contentType: 'application/vnd.ms-excel; charset=utf-8',
      body: buildExcelXml(lab.title, headers, rows)
    };
  }

  if (format === 'pdf') {
    const lines = [];
    lines.push({
      text: isColab
        ? 'Reg No | Name | Auto | Viva | Total / Max | Remarks'
        : 'Reg No | Name | Marks / Max | Remarks',
      bold: true,
      size: 9.5,
      gap: 6
    });
    for (const s of students) {
      const lineText = isColab
        ? `${s.reg_no} | ${s.name} | Auto: ${s.auto_marks ?? '-'} | Viva: ${s.viva_marks ?? '-'} | Total: ${s.marks ?? '-'}/${lab.max_marks}${s.remarks ? ` | ${s.remarks}` : ''}`
        : `${s.reg_no} | ${s.name} | ${s.marks ?? '-'}/${lab.max_marks}${s.remarks ? ` | ${s.remarks}` : ''}`;
      lines.push({ text: lineText, size: 9, gap: 4 });
    }
    return {
      filename: `lab-marks-${lab.id}.pdf`,
      contentType: 'application/pdf',
      body: buildSimplePdf({
        title: `Lab Marks Sheet: ${lab.title}`,
        subtitle: `${lab.class?.code || 'All Sections'} | Max Marks: ${lab.max_marks} | Students: ${students.length}`,
        lines
      })
    };
  }

  return {
    filename: `lab-marks-${lab.id}.csv`,
    contentType: 'text/csv; charset=utf-8',
    body: buildCsv(headers, rows)
  };
}

async function listMakeupRequests(fac, filters = {}) {
  const labScope = fac.admin ? { active: true } : { active: true, class_id: { in: fac.classes || [] } };
  const where = {
    lab: labScope,
    ...(filters.status && filters.status !== 'all' ? { status: String(filters.status) } : {}),
    ...(filters.lab_id ? { lab_id: Number(filters.lab_id) } : {})
  };
  const rows = await prisma.makeupLabRequest.findMany({
    where,
    orderBy: { created_at: 'desc' },
    include: {
      lab: { select: { id: true, title: true, kind: true, scheduled_date: true, class: { select: { code: true } } } },
      user: { select: { id: true, reg_no: true, display_name: true } }
    }
  });
  return {
    requests: rows.map((r) => ({
      id: r.id,
      lab_id: r.lab_id,
      lab_title: r.lab?.title || '',
      lab_kind: r.lab?.kind || 'lab_set',
      class_code: r.lab?.class?.code || '',
      student_id: r.user_id,
      reg_no: r.user?.reg_no || '',
      student_name: decryptField(r.user?.display_name) || r.user?.reg_no || 'Student',
      reason: r.reason,
      requested_date: r.requested_date,
      status: r.status,
      review_note: r.review_note || '',
      created_at: r.created_at
    }))
  };
}

async function reviewMakeupRequest(reqId, facultyUserId, fac, { status, review_note = '' } = {}) {
  const id = Number(reqId);
  if (!Number.isInteger(id) || id <= 0) throw httpErr(400, 'Invalid make-up request id.');
  if (!['approved', 'rejected'].includes(status)) throw httpErr(400, 'Status must be approved or rejected.');

  const existing = await prisma.makeupLabRequest.findUnique({
    where: { id },
    include: { lab: { select: { id: true, class_id: true } } }
  });
  if (!existing) throw httpErr(404, 'Make-up lab request not found.');
  if (!hasClassAccess(fac, existing.lab.class_id)) throw httpErr(403, 'You do not have access to this lab.');

  const updated = await prisma.makeupLabRequest.update({
    where: { id },
    data: {
      status,
      review_note: String(review_note || '').trim().slice(0, 500) || null,
      reviewed_by: facultyUserId
    }
  });
  return { ok: true, request: updated };
}

// =========================================================================
// 3. STUDENT LAB ENDPOINTS (WITH LAB ROOM IP & COURSE END ENFORCEMENT)
// =========================================================================
async function requireLabForStudent(user, labId) {
  const id = Number(labId);
  if (!Number.isInteger(id) || id <= 0) throw httpErr(400, 'Invalid lab id.');
  const now = new Date();
  const lab = await prisma.labSession.findUnique({
    where: { id },
    include: { course: { select: { id: true, code: true, name: true, end_date: true } } }
  });
  if (!lab || !lab.active) throw httpErr(404, 'Lab not found.');
  if (lab.class_id !== null && Number(lab.class_id) !== Number(user.cls)) {
    throw httpErr(403, 'You do not have access to this lab.');
  }
  if (lab.course && new Date(lab.course.end_date) < now) {
    throw httpErr(403, 'This course has ended.');
  }
  return lab;
}

async function listStudentLabs(user, reqIp) {
  const now = new Date();
  const classScope = user.cls != null
    ? { OR: [{ class_id: null }, { class_id: Number(user.cls) }] }
    : { class_id: null };

  const labs = await prisma.labSession.findMany({
    where: {
      active: true,
      AND: [
        classScope,
        { OR: [{ course_id: null }, { course: { end_date: { gte: now } } }] }
      ]
    },
    orderBy: [{ scheduled_date: 'desc' }, { created_at: 'desc' }],
    include: {
      course: { select: { id: true, code: true, name: true } },
      assignments: { where: { user_id: user.id } },
      makeup_reqs: { where: { user_id: user.id }, orderBy: { created_at: 'desc' } }
    }
  });

  // Resolve assigned exercise titles
  const slugs = new Set();
  for (const l of labs) {
    const a = l.assignments[0];
    if (Array.isArray(a?.assigned_questions)) {
      for (const s of a.assigned_questions) slugs.add(String(s));
    }
  }
  const qRows = slugs.size
    ? await prisma.question.findMany({
        where: { slug: { in: Array.from(slugs) } },
        select: { slug: true, title: true, type: true, topic: true, level: true }
      })
    : [];
  const qMap = new Map(qRows.map((q) => [q.slug, q]));

  return {
    client_ip: reqIp,
    labs: labs.map((l) => {
      const cfg = l.config && typeof l.config === 'object' ? l.config : {};
      const a = l.assignments[0] || null;
      const latestMakeup = l.makeup_reqs[0] || null;
      const hasApprovedMakeup = l.makeup_reqs.some((m) => m.status === 'approved');
      const access = evaluateRoomAccess(l, reqIp, hasApprovedMakeup);
      const steps = Array.isArray(cfg.steps) ? cfg.steps : [];
      const completedSteps = Array.isArray(a?.completed_steps) ? a.completed_steps : [];
      const assignedIds = Array.isArray(a?.assigned_questions) ? a.assigned_questions.map(String) : [];

      return {
        id: l.id,
        title: l.title,
        description: l.description || '',
        kind: l.kind,
        course: l.course,
        scheduled_date: l.scheduled_date,
        start_time: l.start_time,
        end_time: l.end_time,
        lab_room_only: l.lab_room_only,
        room_access: access,
        max_marks: l.max_marks,
        assigned_questions: assignedIds.map((slug) => ({
          id: slug,
          title: qMap.get(slug)?.title || slug,
          topic: qMap.get(slug)?.topic || '',
          type: qMap.get(slug)?.type || 'code',
          level: qMap.get(slug)?.level || 1
        })),
        steps,
        completed_steps: completedSteps,
        guided_pct: steps.length ? Math.round((completedSteps.length / steps.length) * 100) : 0,
        colab: l.kind === 'colab'
          ? {
              gpu_type: cfg.gpu_type || 'T4',
              auto_max_marks: cfg.auto_max_marks ?? Math.round(l.max_marks * 0.6),
              viva_max_marks: cfg.viva_max_marks ?? (l.max_marks - Math.round(l.max_marks * 0.6)),
              cell_checks: Array.isArray(cfg.cell_checks) ? cfg.cell_checks : [],
              report: a?.notebook_report || null,
              submitted_at: a?.submitted_at || null
            }
          : null,
        marks: a?.marks ?? null,
        auto_marks: a?.auto_marks ?? null,
        viva_marks: a?.viva_marks ?? null,
        remarks: a?.remarks || '',
        makeup_request: latestMakeup
          ? {
              id: latestMakeup.id,
              status: latestMakeup.status,
              reason: latestMakeup.reason,
              requested_date: latestMakeup.requested_date,
              review_note: latestMakeup.review_note || ''
            }
          : null
      };
    })
  };
}

async function toggleStudentGuidedStep(user, labId, reqIp, { step_index, completed = true } = {}) {
  const lab = await requireLabForStudent(user, labId);
  const approvedMakeup = await prisma.makeupLabRequest.findFirst({
    where: { lab_id: lab.id, user_id: user.id, status: 'approved' },
    select: { id: true }
  });
  const access = evaluateRoomAccess(lab, reqIp, Boolean(approvedMakeup));
  if (!access.allowed) throw httpErr(403, access.reason);

  const steps = Array.isArray(lab.config?.steps) ? lab.config.steps : [];
  const idx = Number(step_index);
  if (!Number.isInteger(idx) || idx < 0 || idx >= steps.length) {
    throw httpErr(400, 'Invalid guided step index.');
  }

  const existing = await prisma.labAssignment.findUnique({
    where: { lab_id_user_id: { lab_id: lab.id, user_id: user.id } }
  });
  const set = new Set(Array.isArray(existing?.completed_steps) ? existing.completed_steps : []);
  if (completed) set.add(idx);
  else set.delete(idx);
  const nextSteps = Array.from(set).sort((a, b) => a - b);

  await prisma.labAssignment.upsert({
    where: { lab_id_user_id: { lab_id: lab.id, user_id: user.id } },
    create: { lab_id: lab.id, user_id: user.id, completed_steps: nextSteps },
    update: { completed_steps: nextSteps }
  });

  return {
    ok: true,
    completed_steps: nextSteps,
    guided_pct: steps.length ? Math.round((nextSteps.length / steps.length) * 100) : 0
  };
}

async function submitStudentColabNotebook(user, labId, reqIp, { notebook_json } = {}) {
  const lab = await requireLabForStudent(user, labId);
  if (lab.kind !== 'colab') throw httpErr(400, 'This lab is not a Colab notebook lab.');

  const approvedMakeup = await prisma.makeupLabRequest.findFirst({
    where: { lab_id: lab.id, user_id: user.id, status: 'approved' },
    select: { id: true }
  });
  const access = evaluateRoomAccess(lab, reqIp, Boolean(approvedMakeup));
  if (!access.allowed) throw httpErr(403, access.reason);

  let parsed = notebook_json;
  if (typeof notebook_json === 'string') {
    try {
      parsed = JSON.parse(notebook_json);
    } catch {
      throw httpErr(400, 'Uploaded file is not valid JSON (.ipynb).');
    }
  }

  const { autoMarks, report } = analyzeColabNotebook(parsed, lab);

  const existing = await prisma.labAssignment.findUnique({
    where: { lab_id_user_id: { lab_id: lab.id, user_id: user.id } }
  });
  const vivaMarks = existing?.viva_marks ?? null;
  const totalMarks = vivaMarks !== null ? Math.min(lab.max_marks, Number((autoMarks + vivaMarks).toFixed(1))) : autoMarks;

  await prisma.labAssignment.upsert({
    where: { lab_id_user_id: { lab_id: lab.id, user_id: user.id } },
    create: {
      lab_id: lab.id,
      user_id: user.id,
      auto_marks: autoMarks,
      marks: totalMarks,
      notebook_report: report,
      submitted_at: new Date()
    },
    update: {
      auto_marks: autoMarks,
      marks: totalMarks,
      notebook_report: report,
      submitted_at: new Date()
    }
  });

  return { ok: true, auto_marks: autoMarks, marks: totalMarks, report };
}

async function requestMakeupLab(user, labId, { reason, requested_date } = {}) {
  const lab = await requireLabForStudent(user, labId);
  const cleanReason = String(reason || '').trim().slice(0, 1000);
  if (cleanReason.length < 5) throw httpErr(400, 'Please explain why you need a make-up lab (at least 5 characters).');

  const existingPending = await prisma.makeupLabRequest.findFirst({
    where: { lab_id: lab.id, user_id: user.id, status: 'pending' }
  });
  if (existingPending) throw httpErr(409, 'You already have a pending make-up request for this lab.');

  const created = await prisma.makeupLabRequest.create({
    data: {
      lab_id: lab.id,
      user_id: user.id,
      reason: cleanReason,
      requested_date: parseDateOpt(requested_date),
      status: 'pending'
    }
  });
  return { ok: true, request: created };
}

module.exports = {
  buildStarterNotebook,
  listFacultyLabs,
  createLab,
  updateLab,
  deleteLab,
  getFacultyLabDetail,
  generateLabSets,
  exportLabSets,
  saveLabMarks,
  importLabMarksCsv,
  exportLabMarks,
  listMakeupRequests,
  reviewMakeupRequest,
  listStudentLabs,
  requireLabForStudent,
  toggleStudentGuidedStep,
  submitStudentColabNotebook,
  requestMakeupLab
};
