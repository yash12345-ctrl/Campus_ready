'use strict';

const prisma = require('../../db/prisma');
const { decryptField } = require('../../utils/crypto');
const { buildCertificatePdf, buildExcelXml, buildZipBuffer } = require('../../utils/pdfExport');

function httpErr(status, msg) {
  const err = new Error(msg);
  err.status = status;
  return err;
}

function hasClassAccess(fac, classId) {
  if (fac.admin) return true;
  if (classId === null || classId === undefined) return false;
  return (fac.classes || []).includes(Number(classId));
}

const round1 = (n) => Math.round(Number(n) * 10) / 10;

function parseOptionalNumber(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).trim());
  return Number.isFinite(n) ? n : null;
}

/**
 * Computes CA3 (derived from lab_tests unless explicitly provided) and Total (/50 by default).
 * CA1 & CA2 scale to the non-CA3 portion equally (e.g. 15 + 15 = 30), Lab Tests scales to CA3 (20) -> Total /50.
 */
function computeInternalMarks({ ca1, ca2, lab_tests, ca3 }, sheet) {
  const ca1Max = Math.max(1, Number(sheet.ca1_max) || 15);
  const ca2Max = Math.max(1, Number(sheet.ca2_max) || 15);
  const labMax = Math.max(1, Number(sheet.lab_max) || 20);
  const ca3Max = Math.max(1, Number(sheet.ca3_max) || 20);
  const totalMax = Math.max(1, Number(sheet.total_max) || 50);

  const ca1Num = parseOptionalNumber(ca1);
  const ca2Num = parseOptionalNumber(ca2);
  const labNum = parseOptionalNumber(lab_tests);
  const explicitCa3 = parseOptionalNumber(ca3);

  const clampedCa1 = ca1Num === null ? null : Math.max(0, Math.min(ca1Max, round1(ca1Num)));
  const clampedCa2 = ca2Num === null ? null : Math.max(0, Math.min(ca2Max, round1(ca2Num)));
  const clampedLab = labNum === null ? null : Math.max(0, Math.min(labMax, round1(labNum)));

  let computedCa3 = null;
  if (explicitCa3 !== null) {
    computedCa3 = Math.max(0, Math.min(ca3Max, round1(explicitCa3)));
  } else if (clampedLab !== null) {
    computedCa3 = Math.max(0, Math.min(ca3Max, round1((clampedLab / labMax) * ca3Max)));
  }

  let total = null;
  if (clampedCa1 !== null || clampedCa2 !== null || computedCa3 !== null) {
    const remaining = Math.max(0, totalMax - ca3Max);
    const ca1Weight = remaining / 2;
    const ca2Weight = remaining / 2;
    const p1 = clampedCa1 !== null ? (clampedCa1 / ca1Max) * ca1Weight : 0;
    const p2 = clampedCa2 !== null ? (clampedCa2 / ca2Max) * ca2Weight : 0;
    const p3 = computedCa3 !== null ? computedCa3 : 0;
    total = Math.max(0, Math.min(totalMax, round1(p1 + p2 + p3)));
  }

  return {
    ca1: clampedCa1,
    ca2: clampedCa2,
    lab_tests: clampedLab,
    ca3: computedCa3,
    total
  };
}

/**
 * Parses CSV, TSV (direct paste from Excel/Google Sheets), or Excel SpreadsheetML XML (.xls).
 */
function parseSpreadsheetRows(content) {
  const raw = String(content || '').trim();
  if (!raw) return [];

  // Excel SpreadsheetML XML (.xls)
  if (raw.includes('<Workbook') || raw.includes('<Row')) {
    const rows = [];
    const rowRe = /<Row[^>]*>([\s\S]*?)<\/Row>/gi;
    let rm;
    while ((rm = rowRe.exec(raw))) {
      const cells = [];
      const cellRe = /<Cell[^>]*>[\s\S]*?<Data[^>]*>([\s\S]*?)<\/Data>[\s\S]*?<\/Cell>/gi;
      let cm;
      while ((cm = cellRe.exec(rm[1]))) {
        cells.push(
          cm[1]
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .trim()
        );
      }
      if (cells.length) rows.push(cells);
    }
    return rows;
  }

  // Plain CSV or TSV lines
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return lines.map((line) => {
    if (line.includes('\t')) {
      return line.split('\t').map((c) => c.trim().replace(/^"|"$/g, ''));
    }
    const cols = [];
    let cur = '';
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQ && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQ = !inQ;
        }
      } else if (ch === ',' && !inQ) {
        cols.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cols.push(cur.trim());
    return cols;
  });
}

async function getClassStudents(classId) {
  const users = await prisma.user.findMany({
    where: { role: 'student', active: true, class_id: Number(classId) },
    select: { id: true, reg_no: true, display_name: true, class_id: true, class: { select: { code: true, name: true } } },
    orderBy: { reg_no: 'asc' }
  });
  return users.map((u) => ({
    id: u.id,
    reg_no: u.reg_no,
    name: decryptField(u.display_name) || u.reg_no,
    class_id: u.class_id,
    class_code: u.class?.code || ''
  }));
}

async function requireMarkSheetForFaculty(sheetId, fac) {
  const id = Number(sheetId);
  if (!Number.isInteger(id) || id <= 0) throw httpErr(400, 'Invalid mark sheet id.');
  const sheet = await prisma.internalMarkSheet.findUnique({
    where: { id },
    include: { class: { select: { id: true, code: true, name: true, dept: true, ay: true, institution: true } } }
  });
  if (!sheet) throw httpErr(404, 'Internal mark sheet not found.');
  if (!hasClassAccess(fac, sheet.class_id)) throw httpErr(403, 'You do not have access to this section.');
  return sheet;
}

// =========================================================================
// 1. INTERNAL MARKS (CA1, CA2, Lab Tests -> CA3 & Total /50; Publish)
// =========================================================================
async function listMarkSheets(fac, filters = {}) {
  const where = {};
  if (filters.class_id && filters.class_id !== 'all') {
    const cid = Number(filters.class_id);
    if (!Number.isInteger(cid) || cid <= 0) throw httpErr(400, 'Invalid class_id');
    if (!hasClassAccess(fac, cid)) throw httpErr(403, 'No access to this section.');
    where.class_id = cid;
  } else if (!fac.admin) {
    where.class_id = { in: fac.classes || [] };
  }

  const sheets = await prisma.internalMarkSheet.findMany({
    where,
    orderBy: { created_at: 'desc' },
    include: {
      class: { select: { id: true, code: true, name: true } },
      rows: { select: { total: true } }
    }
  });

  const data = sheets.map((s) => {
    const graded = s.rows.filter((r) => r.total !== null && r.total !== undefined);
    const avg = graded.length ? round1(graded.reduce((acc, r) => acc + Number(r.total), 0) / graded.length) : 0;
    return {
      id: s.id,
      class_id: s.class_id,
      class: s.class,
      title: s.title,
      subject: s.subject,
      semester: s.semester,
      ca1_max: s.ca1_max,
      ca2_max: s.ca2_max,
      lab_max: s.lab_max,
      ca3_max: s.ca3_max,
      total_max: s.total_max,
      published: s.published,
      published_at: s.published_at,
      graded_count: graded.length,
      avg_total: avg,
      created_at: s.created_at
    };
  });

  return {
    sheets: data,
    summary: {
      total_sheets: data.length,
      published_sheets: data.filter((s) => s.published).length,
      total_graded_rows: data.reduce((acc, s) => acc + s.graded_count, 0)
    }
  };
}

async function createMarkSheet(body, fac) {
  const classId = Number(body?.class_id);
  if (!Number.isInteger(classId) || classId <= 0) throw httpErr(400, 'Please select a section.');
  if (!hasClassAccess(fac, classId)) throw httpErr(403, 'You do not have access to this section.');

  const title = String(body?.title || '').trim();
  if (!title) throw httpErr(400, 'Mark sheet title is required.');

  const sheet = await prisma.internalMarkSheet.create({
    data: {
      class_id: classId,
      title,
      subject: String(body?.subject || 'General').trim() || 'General',
      semester: String(body?.semester || 'Semester 1').trim() || 'Semester 1',
      ca1_max: Math.max(1, Number(body?.ca1_max) || 15),
      ca2_max: Math.max(1, Number(body?.ca2_max) || 15),
      lab_max: Math.max(1, Number(body?.lab_max) || 20),
      ca3_max: Math.max(1, Number(body?.ca3_max) || 20),
      total_max: Math.max(1, Number(body?.total_max) || 50),
      published: Boolean(body?.published),
      published_at: body?.published ? new Date() : null,
      created_by: fac.user.id
    },
    include: { class: { select: { id: true, code: true, name: true } } }
  });

  return { sheet };
}

async function getMarkSheetDetail(sheetId, fac) {
  const sheet = await requireMarkSheetForFaculty(sheetId, fac);
  const [students, rows, penalties] = await Promise.all([
    getClassStudents(sheet.class_id),
    prisma.internalMarkRow.findMany({ where: { sheet_id: sheet.id } }),
    prisma.studentPenalty.findMany({
      where: { active: true, user_id: { in: (await getClassStudents(sheet.class_id)).map((s) => s.id) } }
    })
  ]);

  const rowMap = new Map(rows.map((r) => [r.user_id, r]));
  const penMap = new Map();
  for (const p of penalties) {
    const cur = penMap.get(p.user_id) || { points: 0, count: 0 };
    cur.points = round1(cur.points + Number(p.points || 0));
    cur.count += 1;
    penMap.set(p.user_id, cur);
  }

  const entries = students.map((s) => {
    const r = rowMap.get(s.id);
    const pen = penMap.get(s.id) || { points: 0, count: 0 };
    const total = r?.total !== null && r?.total !== undefined ? Number(r.total) : null;
    const netTotal = total !== null ? Math.max(0, round1(total - pen.points)) : null;
    return {
      user_id: s.id,
      reg_no: s.reg_no,
      name: s.name,
      ca1: r?.ca1 ?? null,
      ca2: r?.ca2 ?? null,
      lab_tests: r?.lab_tests ?? null,
      ca3: r?.ca3 ?? null,
      total,
      remarks: r?.remarks || '',
      // Faculty-only private penalty summary
      penalty_points: pen.points,
      penalty_count: pen.count,
      net_total: netTotal
    };
  });

  const graded = entries.filter((e) => e.total !== null);
  const avg = graded.length ? round1(graded.reduce((acc, e) => acc + Number(e.total), 0) / graded.length) : 0;

  return {
    sheet,
    entries,
    stats: {
      total_students: entries.length,
      graded_count: graded.length,
      avg_total: avg,
      pass_count: graded.filter((e) => Number(e.total) >= sheet.total_max * 0.5).length
    }
  };
}

async function updateMarkSheet(sheetId, body, fac) {
  const sheet = await requireMarkSheetForFaculty(sheetId, fac);
  const data = {};
  if (body.title !== undefined) data.title = String(body.title).trim() || sheet.title;
  if (body.subject !== undefined) data.subject = String(body.subject).trim() || sheet.subject;
  if (body.semester !== undefined) data.semester = String(body.semester).trim() || sheet.semester;

  let maxChanged = false;
  for (const field of ['ca1_max', 'ca2_max', 'lab_max', 'ca3_max', 'total_max']) {
    if (body[field] !== undefined) {
      data[field] = Math.max(1, Number(body[field]) || sheet[field]);
      if (data[field] !== sheet[field]) maxChanged = true;
    }
  }

  if (body.published !== undefined) {
    data.published = Boolean(body.published);
    data.published_at = data.published ? new Date() : null;
  }

  const updated = await prisma.internalMarkSheet.update({
    where: { id: sheet.id },
    data,
    include: { class: { select: { id: true, code: true, name: true } } }
  });

  if (maxChanged) {
    const existingRows = await prisma.internalMarkRow.findMany({ where: { sheet_id: sheet.id } });
    for (const r of existingRows) {
      const calc = computeInternalMarks({ ca1: r.ca1, ca2: r.ca2, lab_tests: r.lab_tests }, updated);
      await prisma.internalMarkRow.update({
        where: { id: r.id },
        data: calc
      });
    }
  }

  return { sheet: updated };
}

async function deleteMarkSheet(sheetId, fac) {
  const sheet = await requireMarkSheetForFaculty(sheetId, fac);
  await prisma.internalMarkSheet.delete({ where: { id: sheet.id } });
  return { deleted: true };
}

async function saveMarkRow(sheetId, userId, body, fac) {
  const sheet = await requireMarkSheetForFaculty(sheetId, fac);
  const student = await prisma.user.findFirst({
    where: { id: String(userId), role: 'student', class_id: sheet.class_id, active: true },
    select: { id: true, reg_no: true }
  });
  if (!student) throw httpErr(404, 'Student not found in this section.');

  const calc = computeInternalMarks(
    { ca1: body?.ca1, ca2: body?.ca2, lab_tests: body?.lab_tests, ca3: body?.ca3 },
    sheet
  );

  const row = await prisma.internalMarkRow.upsert({
    where: { sheet_id_user_id: { sheet_id: sheet.id, user_id: student.id } },
    create: {
      sheet_id: sheet.id,
      user_id: student.id,
      ...calc,
      remarks: body?.remarks ? String(body.remarks).trim().slice(0, 200) : null
    },
    update: {
      ...calc,
      remarks: body?.remarks !== undefined ? (String(body.remarks).trim().slice(0, 200) || null) : undefined
    }
  });

  return { row };
}

async function importMarkSheet(sheetId, content, fac) {
  const sheet = await requireMarkSheetForFaculty(sheetId, fac);
  const parsed = parseSpreadsheetRows(content);
  if (!parsed.length) throw httpErr(400, 'No rows found. Paste CSV/TSV or upload an Excel (.xls/.csv) file.');

  const students = await getClassStudents(sheet.class_id);
  const byReg = new Map(students.map((s) => [String(s.reg_no).trim().toLowerCase(), s]));

  // Detect optional header row
  let startIdx = 0;
  let idxReg = 0;
  let idxCa1 = 1;
  let idxCa2 = 2;
  let idxLab = 3;
  let idxCa3 = -1;
  let idxRemarks = -1;

  const first = parsed[0].map((c) => c.toLowerCase());
  const looksHeader = first.some((c) => /reg|roll|student|ca1|ca\s*1|lab/.test(c));
  if (looksHeader) {
    startIdx = 1;
    const findCol = (re, fallback) => {
      const idx = first.findIndex((c) => re.test(c));
      return idx >= 0 ? idx : fallback;
    };
    idxReg = findCol(/reg|roll|id/, 0);
    idxCa1 = findCol(/ca\s*1/, 1);
    idxCa2 = findCol(/ca\s*2/, 2);
    idxLab = findCol(/lab/, 3);
    idxCa3 = findCol(/ca\s*3/, -1);
    idxRemarks = findCol(/remark|note|comment/, -1);
  }

  let imported = 0;
  const warnings = [];

  for (let i = startIdx; i < parsed.length; i++) {
    const cols = parsed[i];
    const regRaw = String(cols[idxReg] || '').trim();
    if (!regRaw) continue;
    const student = byReg.get(regRaw.toLowerCase());
    if (!student) {
      warnings.push(`Row ${i + 1}: Student "${regRaw}" not found in section ${sheet.class.code}.`);
      continue;
    }

    const calc = computeInternalMarks(
      {
        ca1: cols[idxCa1],
        ca2: cols[idxCa2],
        lab_tests: cols[idxLab],
        ca3: idxCa3 >= 0 ? cols[idxCa3] : undefined
      },
      sheet
    );

    const remarks = idxRemarks >= 0 && cols[idxRemarks] ? String(cols[idxRemarks]).trim().slice(0, 200) : null;

    await prisma.internalMarkRow.upsert({
      where: { sheet_id_user_id: { sheet_id: sheet.id, user_id: student.id } },
      create: {
        sheet_id: sheet.id,
        user_id: student.id,
        ...calc,
        remarks
      },
      update: {
        ...calc,
        ...(idxRemarks >= 0 ? { remarks } : {})
      }
    });
    imported++;
  }

  return { imported, warnings };
}

async function exportMarkSheetExcel(sheetId, fac) {
  const detail = await getMarkSheetDetail(sheetId, fac);
  const s = detail.sheet;
  const headers = [
    'Reg No',
    'Student Name',
    `CA1 (/${s.ca1_max})`,
    `CA2 (/${s.ca2_max})`,
    `Lab Tests (/${s.lab_max})`,
    `CA3 (/${s.ca3_max})`,
    `Total (/${s.total_max})`,
    'Faculty Penalties (Private)',
    `Net Total (/${s.total_max})`,
    'Remarks'
  ];
  const rows = detail.entries.map((e) => [
    e.reg_no,
    e.name,
    e.ca1 ?? '',
    e.ca2 ?? '',
    e.lab_tests ?? '',
    e.ca3 ?? '',
    e.total ?? '',
    e.penalty_points ? -e.penalty_points : 0,
    e.net_total ?? '',
    e.remarks || ''
  ]);
  const xml = buildExcelXml(`${s.class.code}_Internal`, headers, rows);
  return {
    filename: `internal-marks-${s.class.code}-sheet${s.id}.xls`,
    contentType: 'application/vnd.ms-excel; charset=utf-8',
    body: Buffer.from(xml, 'utf8')
  };
}

/**
 * STUDENT VIEW: Strictly returns ONLY the authenticated student's OWN rows from PUBLISHED sheets.
 * ZERO penalty fields, ZERO classmate rows, ZERO unpublished sheets.
 */
async function getStudentInternalMarks(userId) {
  const rows = await prisma.internalMarkRow.findMany({
    where: {
      user_id: String(userId),
      sheet: { published: true }
    },
    include: {
      sheet: {
        select: {
          id: true,
          title: true,
          subject: true,
          semester: true,
          ca1_max: true,
          ca2_max: true,
          lab_max: true,
          ca3_max: true,
          total_max: true,
          published_at: true,
          class: { select: { code: true, name: true } }
        }
      }
    },
    orderBy: { sheet: { published_at: 'desc' } }
  });

  return {
    marks: rows.map((r) => ({
      sheet_id: r.sheet.id,
      title: r.sheet.title,
      subject: r.sheet.subject,
      semester: r.sheet.semester,
      section: r.sheet.class?.code || '',
      ca1: r.ca1,
      ca1_max: r.sheet.ca1_max,
      ca2: r.ca2,
      ca2_max: r.sheet.ca2_max,
      lab_tests: r.lab_tests,
      lab_max: r.sheet.lab_max,
      ca3: r.ca3,
      ca3_max: r.sheet.ca3_max,
      total: r.total,
      total_max: r.sheet.total_max,
      remarks: r.remarks || '',
      published_at: r.sheet.published_at
    }))
  };
}

// =========================================================================
// 2. PENALTIES (FACULTY ONLY — STUDENTS NEVER SEE THEM)
// =========================================================================
async function listPenalties(fac, filters = {}) {
  const where = {};
  if (filters.class_id && filters.class_id !== 'all') {
    const cid = Number(filters.class_id);
    if (!Number.isInteger(cid) || cid <= 0) throw httpErr(400, 'Invalid class_id');
    if (!hasClassAccess(fac, cid)) throw httpErr(403, 'No access to this section.');
    where.class_id = cid;
  } else if (!fac.admin) {
    where.class_id = { in: fac.classes || [] };
  }

  const [rows, studentRows] = await Promise.all([
    prisma.studentPenalty.findMany({
      where,
      orderBy: { created_at: 'desc' },
      include: {
        student: { select: { id: true, reg_no: true, display_name: true, class: { select: { id: true, code: true } } } },
        creator: { select: { reg_no: true, display_name: true } }
      }
    }),
    prisma.user.findMany({
      where: {
        role: 'student',
        active: true,
        ...(where.class_id ? { class_id: where.class_id } : {})
      },
      select: { id: true, reg_no: true, display_name: true, class_id: true, class: { select: { code: true } } },
      orderBy: { reg_no: 'asc' }
    })
  ]);

  const penalties = rows.map((p) => ({
    id: p.id,
    class_id: p.class_id,
    class_code: p.student?.class?.code || '',
    user_id: p.user_id,
    reg_no: p.student?.reg_no || '',
    student_name: decryptField(p.student?.display_name) || p.student?.reg_no || '',
    category: p.category,
    points: p.points,
    reason: p.reason,
    note: p.note || '',
    active: p.active,
    created_by_name: decryptField(p.creator?.display_name) || p.creator?.reg_no || '',
    created_at: p.created_at,
    updated_at: p.updated_at
  }));

  return {
    penalties,
    students: studentRows.map((s) => ({
      id: s.id,
      reg_no: s.reg_no,
      name: decryptField(s.display_name) || s.reg_no,
      class_id: s.class_id,
      class_code: s.class?.code || ''
    })),
    summary: {
      total: penalties.length,
      active_count: penalties.filter((p) => p.active).length,
      total_points: round1(penalties.filter((p) => p.active).reduce((s, p) => s + Number(p.points || 0), 0))
    }
  };
}

async function createPenalty(body, fac) {
  const userId = String(body?.user_id || '').trim();
  if (!userId) throw httpErr(400, 'Please select a student.');
  const student = await prisma.user.findFirst({
    where: { id: userId, role: 'student', active: true },
    select: { id: true, class_id: true }
  });
  if (!student) throw httpErr(404, 'Student not found.');
  if (!hasClassAccess(fac, student.class_id)) throw httpErr(403, 'You do not have access to this student.');

  const reason = String(body?.reason || '').trim();
  if (!reason) throw httpErr(400, 'Penalty reason is required.');
  const points = Math.max(0, Math.min(50, round1(Number(body?.points) || 0)));

  const penalty = await prisma.studentPenalty.create({
    data: {
      class_id: student.class_id,
      user_id: student.id,
      category: String(body?.category || 'Misconduct').trim() || 'Misconduct',
      points,
      reason,
      note: body?.note ? String(body.note).trim() : null,
      active: body?.active !== false,
      created_by: fac.user.id
    }
  });

  return { penalty };
}

async function updatePenalty(penaltyId, body, fac) {
  const id = Number(penaltyId);
  if (!Number.isInteger(id) || id <= 0) throw httpErr(400, 'Invalid penalty id.');
  const existing = await prisma.studentPenalty.findUnique({ where: { id } });
  if (!existing) throw httpErr(404, 'Penalty not found.');
  if (!hasClassAccess(fac, existing.class_id)) throw httpErr(403, 'No access to this penalty.');

  const data = {};
  if (body.category !== undefined) data.category = String(body.category).trim() || existing.category;
  if (body.points !== undefined) data.points = Math.max(0, Math.min(50, round1(Number(body.points) || 0)));
  if (body.reason !== undefined) {
    const r = String(body.reason).trim();
    if (!r) throw httpErr(400, 'Reason cannot be empty.');
    data.reason = r;
  }
  if (body.note !== undefined) data.note = String(body.note).trim() || null;
  if (body.active !== undefined) data.active = Boolean(body.active);

  const penalty = await prisma.studentPenalty.update({ where: { id }, data });
  return { penalty };
}

async function deletePenalty(penaltyId, fac) {
  const id = Number(penaltyId);
  if (!Number.isInteger(id) || id <= 0) throw httpErr(400, 'Invalid penalty id.');
  const existing = await prisma.studentPenalty.findUnique({ where: { id } });
  if (!existing) throw httpErr(404, 'Penalty not found.');
  if (!hasClassAccess(fac, existing.class_id)) throw httpErr(403, 'No access to this penalty.');
  await prisma.studentPenalty.delete({ where: { id } });
  return { deleted: true };
}

// =========================================================================
// 3. SEMESTER CERTIFICATES (Fill Once, Preview PDF, Release, Withdraw, PDF/ZIP)
// =========================================================================
const DEFAULT_CERT_BODY =
  'has successfully completed the coursework, laboratory evaluations, and semester assessments for {course_title} during {semester_label} in section {section}.';

function defaultBatchConfig(cls) {
  return {
    class_id: cls.id,
    institution_name: cls.institution || 'CampusReady Institute of Technology',
    department: cls.dept || 'Department of Computer Science & Engineering',
    course_title: cls.name || 'B.Tech Computer Science',
    semester_label: cls.year ? `Year ${cls.year} · Semester Completion` : 'Semester Completion',
    academic_year: cls.ay || `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`,
    certificate_title: 'Certificate of Semester Completion',
    body_template: DEFAULT_CERT_BODY,
    signatory_1_name: 'Course Coordinator',
    signatory_1_title: 'Faculty Coordinator',
    signatory_2_name: 'Head of Department',
    signatory_2_title: 'Department Chair',
    issue_date: new Date().toISOString().slice(0, 10)
  };
}

function interpolateCertBody(template, vars) {
  return String(template || DEFAULT_CERT_BODY)
    .replace(/\{student_name\}/gi, vars.student_name || '')
    .replace(/\{reg_no\}/gi, vars.reg_no || '')
    .replace(/\{section\}/gi, vars.section || '')
    .replace(/\{course_title\}/gi, vars.course_title || '')
    .replace(/\{semester_label\}/gi, vars.semester_label || '')
    .replace(/\{academic_year\}/gi, vars.academic_year || '');
}

function buildCertPayload(config, cls, student, release, isPreview = false) {
  const sectionLabel = cls.code || cls.name || '';
  return {
    institution_name: config.institution_name,
    department: config.department,
    certificate_title: config.certificate_title,
    student_name: student.name,
    reg_no: student.reg_no,
    section: sectionLabel,
    course_title: config.course_title,
    semester_label: config.semester_label,
    academic_year: config.academic_year,
    body_text: interpolateCertBody(config.body_template, {
      student_name: student.name,
      reg_no: student.reg_no,
      section: sectionLabel,
      course_title: config.course_title,
      semester_label: config.semester_label,
      academic_year: config.academic_year
    }),
    grade_note: release?.grade_note || '',
    certificate_no: release?.certificate_no || `PREVIEW-${cls.code || cls.id}`,
    issue_date: config.issue_date || new Date().toISOString().slice(0, 10),
    signatory_1_name: config.signatory_1_name,
    signatory_1_title: config.signatory_1_title,
    signatory_2_name: config.signatory_2_name,
    signatory_2_title: config.signatory_2_title,
    is_preview: isPreview
  };
}

async function requireClassForFaculty(classId, fac) {
  const cid = Number(classId);
  if (!Number.isInteger(cid) || cid <= 0) throw httpErr(400, 'Invalid section id.');
  if (!hasClassAccess(fac, cid)) throw httpErr(403, 'You do not have access to this section.');
  const cls = await prisma.class.findUnique({ where: { id: cid } });
  if (!cls) throw httpErr(404, 'Section not found.');
  return cls;
}

async function getCertificateSectionData(classId, fac) {
  const cls = await requireClassForFaculty(classId, fac);
  const [batch, students] = await Promise.all([
    prisma.certificateBatch.findUnique({
      where: { class_id: cls.id },
      include: { releases: true }
    }),
    getClassStudents(cls.id)
  ]);

  const config = batch ? { ...batch, releases: undefined } : defaultBatchConfig(cls);
  const relMap = new Map((batch?.releases || []).map((r) => [r.user_id, r]));

  const roster = students.map((s) => {
    const r = relMap.get(s.id);
    return {
      user_id: s.id,
      reg_no: s.reg_no,
      name: s.name,
      release_id: r?.id || null,
      certificate_no: r?.certificate_no || null,
      status: r ? r.status : 'not_released',
      grade_note: r?.grade_note || '',
      released_at: r?.released_at || null,
      withdrawn_at: r?.withdrawn_at || null
    };
  });

  return {
    class: { id: cls.id, code: cls.code, name: cls.name },
    configured: Boolean(batch),
    config,
    students: roster,
    summary: {
      total: roster.length,
      released: roster.filter((s) => s.status === 'released').length,
      withdrawn: roster.filter((s) => s.status === 'withdrawn').length,
      pending: roster.filter((s) => s.status === 'not_released').length
    }
  };
}

async function saveCertificateConfig(classId, body, fac) {
  const cls = await requireClassForFaculty(classId, fac);
  const defs = defaultBatchConfig(cls);

  const payload = {
    institution_name: String(body?.institution_name || defs.institution_name).trim(),
    department: String(body?.department || defs.department).trim(),
    course_title: String(body?.course_title || defs.course_title).trim(),
    semester_label: String(body?.semester_label || defs.semester_label).trim(),
    academic_year: String(body?.academic_year || defs.academic_year).trim(),
    certificate_title: String(body?.certificate_title || defs.certificate_title).trim(),
    body_template: String(body?.body_template || defs.body_template).trim(),
    signatory_1_name: String(body?.signatory_1_name || defs.signatory_1_name).trim(),
    signatory_1_title: String(body?.signatory_1_title || defs.signatory_1_title).trim(),
    signatory_2_name: String(body?.signatory_2_name || defs.signatory_2_name).trim(),
    signatory_2_title: String(body?.signatory_2_title || defs.signatory_2_title).trim(),
    issue_date: String(body?.issue_date || defs.issue_date).trim(),
    updated_by: fac.user.id
  };

  const batch = await prisma.certificateBatch.upsert({
    where: { class_id: cls.id },
    create: { class_id: cls.id, ...payload },
    update: payload
  });

  return { config: batch };
}

async function previewCertificatePdf(classId, query, fac) {
  const cls = await requireClassForFaculty(classId, fac);
  const batch = await prisma.certificateBatch.findUnique({ where: { class_id: cls.id } });
  const config = batch || defaultBatchConfig(cls);

  let sampleStudent = { name: 'Aarav Sharma (Sample Preview)', reg_no: 'STU2026001' };
  let release = null;

  if (query?.user_id) {
    const u = await prisma.user.findFirst({
      where: { id: String(query.user_id), class_id: cls.id, role: 'student' },
      select: { id: true, reg_no: true, display_name: true }
    });
    if (u) {
      sampleStudent = { name: decryptField(u.display_name) || u.reg_no, reg_no: u.reg_no };
      if (batch) {
        release = await prisma.certificateRelease.findUnique({
          where: { batch_id_user_id: { batch_id: batch.id, user_id: u.id } }
        });
      }
    }
  }

  const pdf = buildCertificatePdf([buildCertPayload(config, cls, sampleStudent, release, !release || release.status !== 'released')]);
  return {
    filename: `certificate-preview-${cls.code}.pdf`,
    contentType: 'application/pdf',
    body: pdf
  };
}

async function releaseCertificates(classId, body, fac) {
  const cls = await requireClassForFaculty(classId, fac);
  let batch = await prisma.certificateBatch.findUnique({ where: { class_id: cls.id } });
  if (!batch) {
    const saved = await saveCertificateConfig(classId, {}, fac);
    batch = saved.config;
  }

  const userIds = Array.isArray(body?.user_ids) ? body.user_ids.map(String).filter(Boolean) : [];
  if (!userIds.length) throw httpErr(400, 'Select at least one student to release certificates.');

  const students = await prisma.user.findMany({
    where: { id: { in: userIds }, class_id: cls.id, role: 'student', active: true },
    select: { id: true, reg_no: true }
  });
  if (!students.length) throw httpErr(404, 'No matching students found in this section.');

  const safeCode = String(cls.code || `SEC${cls.id}`).replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12);
  const gradeNote = body?.grade_note ? String(body.grade_note).trim().slice(0, 120) : null;
  let releasedCount = 0;

  for (const s of students) {
    const existing = await prisma.certificateRelease.findUnique({
      where: { batch_id_user_id: { batch_id: batch.id, user_id: s.id } }
    });
    if (existing) {
      await prisma.certificateRelease.update({
        where: { id: existing.id },
        data: {
          status: 'released',
          withdrawn_at: null,
          released_at: new Date(),
          released_by: fac.user.id,
          ...(gradeNote !== null ? { grade_note: gradeNote } : {})
        }
      });
    } else {
      const suffix = String(s.reg_no || s.id.slice(0, 6)).replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(-10);
      const certNo = `CERT-${safeCode}-${suffix}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
      await prisma.certificateRelease.create({
        data: {
          batch_id: batch.id,
          user_id: s.id,
          certificate_no: certNo,
          status: 'released',
          grade_note: gradeNote,
          released_by: fac.user.id
        }
      });
    }
    releasedCount++;
  }

  return { released: releasedCount };
}

async function withdrawCertificates(classId, body, fac) {
  const cls = await requireClassForFaculty(classId, fac);
  const batch = await prisma.certificateBatch.findUnique({ where: { class_id: cls.id } });
  if (!batch) throw httpErr(404, 'No certificates have been issued for this section.');

  const userIds = Array.isArray(body?.user_ids) ? body.user_ids.map(String).filter(Boolean) : [];
  if (!userIds.length) throw httpErr(400, 'Select at least one student to withdraw.');

  const res = await prisma.certificateRelease.updateMany({
    where: { batch_id: batch.id, user_id: { in: userIds }, status: 'released' },
    data: { status: 'withdrawn', withdrawn_at: new Date() }
  });

  return { withdrawn: res.count };
}

async function getReleasedCertEntries(classId, fac) {
  const cls = await requireClassForFaculty(classId, fac);
  const batch = await prisma.certificateBatch.findUnique({
    where: { class_id: cls.id },
    include: {
      releases: {
        where: { status: 'released' },
        include: { user: { select: { id: true, reg_no: true, display_name: true } } },
        orderBy: { released_at: 'asc' }
      }
    }
  });
  if (!batch || !batch.releases.length) {
    throw httpErr(404, 'No released certificates found for this section.');
  }
  return { cls, batch };
}

async function downloadAllCertificatesPdf(classId, fac) {
  const { cls, batch } = await getReleasedCertEntries(classId, fac);
  const payloads = batch.releases.map((r) =>
    buildCertPayload(
      batch,
      cls,
      { name: decryptField(r.user?.display_name) || r.user?.reg_no || 'Student', reg_no: r.user?.reg_no || '' },
      r,
      false
    )
  );
  return {
    filename: `certificates-${cls.code}-all.pdf`,
    contentType: 'application/pdf',
    body: buildCertificatePdf(payloads)
  };
}

async function downloadAllCertificatesZip(classId, fac) {
  const { cls, batch } = await getReleasedCertEntries(classId, fac);
  const files = batch.releases.map((r) => {
    const safeReg = String(r.user?.reg_no || r.id).replace(/[^\w-]/g, '_');
    const payload = buildCertPayload(
      batch,
      cls,
      { name: decryptField(r.user?.display_name) || r.user?.reg_no || 'Student', reg_no: r.user?.reg_no || '' },
      r,
      false
    );
    return {
      name: `certificate_${safeReg}.pdf`,
      data: buildCertificatePdf([payload])
    };
  });
  return {
    filename: `certificates-${cls.code}-all.zip`,
    contentType: 'application/zip',
    body: buildZipBuffer(files)
  };
}

async function downloadSingleCertificatePdf(classId, userId, fac) {
  const cls = await requireClassForFaculty(classId, fac);
  const batch = await prisma.certificateBatch.findUnique({ where: { class_id: cls.id } });
  if (!batch) throw httpErr(404, 'Certificate configuration not found.');
  const rel = await prisma.certificateRelease.findUnique({
    where: { batch_id_user_id: { batch_id: batch.id, user_id: String(userId) } },
    include: { user: { select: { reg_no: true, display_name: true } } }
  });
  if (!rel || rel.status !== 'released') throw httpErr(404, 'Released certificate not found for this student.');
  const payload = buildCertPayload(
    batch,
    cls,
    { name: decryptField(rel.user?.display_name) || rel.user?.reg_no || 'Student', reg_no: rel.user?.reg_no || '' },
    rel,
    false
  );
  const safeReg = String(rel.user?.reg_no || rel.id).replace(/[^\w-]/g, '_');
  return {
    filename: `certificate-${safeReg}.pdf`,
    contentType: 'application/pdf',
    body: buildCertificatePdf([payload])
  };
}

// =========================================================================
// STUDENT CERTIFICATES (ONLY RELEASED, NEVER WITHDRAWN)
// =========================================================================
async function listStudentCertificates(userId) {
  const releases = await prisma.certificateRelease.findMany({
    where: { user_id: String(userId), status: 'released' },
    include: {
      batch: {
        include: { class: { select: { id: true, code: true, name: true } } }
      }
    },
    orderBy: { released_at: 'desc' }
  });

  return {
    certificates: releases.map((r) => ({
      id: r.id,
      certificate_no: r.certificate_no,
      certificate_title: r.batch.certificate_title,
      institution_name: r.batch.institution_name,
      department: r.batch.department,
      course_title: r.batch.course_title,
      semester_label: r.batch.semester_label,
      academic_year: r.batch.academic_year,
      section: r.batch.class?.code || '',
      grade_note: r.grade_note || '',
      issue_date: r.batch.issue_date,
      released_at: r.released_at
    }))
  };
}

async function downloadStudentCertificatePdf(releaseId, userId) {
  const id = Number(releaseId);
  if (!Number.isInteger(id) || id <= 0) throw httpErr(400, 'Invalid certificate id.');
  const rel = await prisma.certificateRelease.findFirst({
    where: { id, user_id: String(userId), status: 'released' },
    include: {
      user: { select: { reg_no: true, display_name: true } },
      batch: { include: { class: true } }
    }
  });
  if (!rel) throw httpErr(404, 'Certificate not found or has been withdrawn.');

  const payload = buildCertPayload(
    rel.batch,
    rel.batch.class,
    { name: decryptField(rel.user?.display_name) || rel.user?.reg_no || 'Student', reg_no: rel.user?.reg_no || '' },
    rel,
    false
  );
  const safeReg = String(rel.user?.reg_no || rel.id).replace(/[^\w-]/g, '_');
  return {
    filename: `semester-certificate-${safeReg}.pdf`,
    contentType: 'application/pdf',
    body: buildCertificatePdf([payload])
  };
}

module.exports = {
  // Internal Marks
  listMarkSheets,
  createMarkSheet,
  getMarkSheetDetail,
  updateMarkSheet,
  deleteMarkSheet,
  saveMarkRow,
  importMarkSheet,
  exportMarkSheetExcel,
  getStudentInternalMarks,
  // Penalties (Faculty-only)
  listPenalties,
  createPenalty,
  updatePenalty,
  deletePenalty,
  // Certificates
  getCertificateSectionData,
  saveCertificateConfig,
  previewCertificatePdf,
  releaseCertificates,
  withdrawCertificates,
  downloadSingleCertificatePdf,
  downloadAllCertificatesPdf,
  downloadAllCertificatesZip,
  listStudentCertificates,
  downloadStudentCertificatePdf
};
