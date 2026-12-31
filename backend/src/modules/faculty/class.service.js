'use strict';
const prisma = require('../../db/prisma');
const { hashPassword } = require('../../utils/crypto');
const { validRegNo } = require('../../utils/validators');
const { levelFromXp } = require('./codingProfile.service');
const { bust, bustPrefix } = require('../../db/cache');
const { invalidateUserAuthCache } = require('../../middlewares/auth.middleware');

const CLASS_COUNT_INCLUDE = {
  _count: {
    select: { users: { where: { role: 'student' } }, courses: true, exams: true, reps: true }
  },
  reps: {
    orderBy: { created_at: 'asc' },
    select: {
      id: true,
      student_id: true,
      label: true,
      student: { select: { id: true, reg_no: true, display_name: true } }
    }
  }
};

const httpErr = (status, msg) => Object.assign(new Error(msg), { status });

function normalizeClassData(data, isUpdate = false) {
  const out = {};
  const str = (v, max) => (v ? String(v).trim().slice(0, max) : null);

  if (!isUpdate || data.code !== undefined) {
    const code = str(data.code, 40);
    if (!code) throw httpErr(400, 'Section code is required.');
    out.code = code;
  }
  if (!isUpdate || data.name !== undefined) {
    const name = str(data.name, 120);
    if (!name) throw httpErr(400, 'Section name is required.');
    out.name = name;
  }
  if (!isUpdate || data.dept !== undefined) out.dept = str(data.dept, 100);
  if (!isUpdate || data.sec !== undefined) out.sec = str(data.sec, 20);
  if (!isUpdate || data.ay !== undefined) out.ay = str(data.ay, 30);
  if (!isUpdate || data.institution !== undefined) out.institution = str(data.institution, 160);

  if (!isUpdate || data.year !== undefined) {
    if (data.year === null || data.year === '' || data.year === undefined) {
      out.year = null;
    } else {
      const yr = Number(data.year);
      if (!Number.isInteger(yr) || yr < 1 || yr > 6) throw httpErr(400, 'Year must be between 1 and 6.');
      out.year = yr;
    }
  }
  return out;
}

async function getClasses(facInfo) {
  const where = facInfo && !facInfo.admin ? { id: { in: facInfo.classes || [] } } : {};
  return prisma.class.findMany({ where, orderBy: { code: 'asc' }, include: CLASS_COUNT_INCLUDE });
}

async function createClass(data, userId = null, facInfo = { admin: true }) {
  const created = await prisma.class.create({
    data: normalizeClassData(data, false),
    include: CLASS_COUNT_INCLUDE
  });

  if (userId) {
    await prisma.facultyClass
      .upsert({
        where: { faculty_id_class_id: { faculty_id: userId, class_id: created.id } },
        update: {},
        create: { faculty_id: userId, class_id: created.id }
      })
      .catch(() => {});
    if (facInfo && !facInfo.admin) bust('fi:' + userId);
  }

  bustPrefix('faculty:overview:');
  return created;
}

async function updateClass(classId, data) {
  const id = Number(classId);
  const existing = await prisma.class.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw httpErr(404, 'Section not found.');

  const updated = await prisma.class.update({
    where: { id },
    data: normalizeClassData(data, true),
    include: CLASS_COUNT_INCLUDE
  });
  bustPrefix('faculty:overview:');
  return updated;
}

async function getClassStudents(classId) {
  const cid = Number(classId);
  const [students, reps] = await Promise.all([
    prisma.user.findMany({
      where: { role: 'student', active: true, class_id: cid },
      orderBy: { reg_no: 'asc' },
      select: {
        id: true, reg_no: true, display_name: true, avatar_url: true, email: true, year: true, section: true,
        must_change_password: true, created_at: true, last_login_at: true,
        progress: { select: { xp: true, completed: true, streak: true, last_seen: true } }
      }
    }),
    prisma.classRep.findMany({ where: { class_id: cid }, select: { student_id: true, label: true } })
  ]);

  const repMap = new Map(reps.map((r) => [r.student_id, r.label]));

  return students.map((s) => ({
    id: s.id,
    reg_no: s.reg_no,
    display_name: s.display_name || s.reg_no,
    avatar_url: s.avatar_url || null,
    email: s.email || '',
    year: s.year,
    section: s.section || '',
    must_change_password: s.must_change_password,
    created_at: s.created_at,
    last_login_at: s.last_login_at,
    xp: s.progress?.xp ?? 0,
    ...levelFromXp(s.progress?.xp ?? 0),
    solved: (s.progress?.completed || []).filter((c) => !c.startsWith('daily-')).length,
    streak: s.progress?.streak ?? 0,
    last_seen: s.progress?.last_seen || null,
    is_rep: repMap.has(s.id),
    rep_label: repMap.get(s.id) || null
  }));
}

async function getClassReps(classId) {
  return prisma.classRep.findMany({
    where: { class_id: Number(classId) },
    orderBy: { created_at: 'asc' },
    select: {
      id: true,
      class_id: true,
      student_id: true,
      label: true,
      created_at: true,
      student: { select: { id: true, reg_no: true, display_name: true, email: true } }
    }
  });
}

async function assignClassRep(classId, studentId, label, assignedBy) {
  const cid = Number(classId);
  const student = await prisma.user.findUnique({
    where: { id: String(studentId) },
    select: { id: true, role: true, class_id: true, active: true }
  });
  if (!student || student.role !== 'student' || student.active === false) {
    throw httpErr(404, 'Student not found.');
  }
  if (Number(student.class_id) !== cid) {
    throw httpErr(400, 'Student must belong to this section to be named a class representative.');
  }

  const cleanLabel = String(label || 'Class Representative').trim().slice(0, 60) || 'Class Representative';
  const rep = await prisma.classRep.upsert({
    where: { class_id_student_id: { class_id: cid, student_id: student.id } },
    update: { label: cleanLabel, assigned_by: assignedBy || null },
    create: { class_id: cid, student_id: student.id, label: cleanLabel, assigned_by: assignedBy || null },
    select: {
      id: true,
      class_id: true,
      student_id: true,
      label: true,
      created_at: true,
      student: { select: { id: true, reg_no: true, display_name: true, email: true } }
    }
  });
  bustPrefix('faculty:overview:');
  return rep;
}

async function removeClassRep(classId, studentId) {
  const cid = Number(classId);
  const existing = await prisma.classRep.findUnique({
    where: { class_id_student_id: { class_id: cid, student_id: String(studentId) } },
    select: { id: true }
  });
  if (!existing) throw httpErr(404, 'Class representative not found.');
  await prisma.classRep.delete({ where: { id: existing.id } });
  bustPrefix('faculty:overview:');
  return { ok: true };
}

function splitLine(line) {
  const sep = line.includes('\t') ? '\t' : line.includes(';') && !line.includes(',') ? ';' : ',';
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') { cur += '"'; i++; } else quoted = !quoted;
    } else if (ch === sep && !quoted) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

function parseRosterRows(payload) {
  if (Array.isArray(payload?.students)) {
    return payload.students.map((s, i) => ({
      line: i + 1,
      reg_no: String(s?.reg_no ?? s?.login_id ?? s?.id ?? '').trim(),
      display_name: String(s?.display_name ?? s?.name ?? '').trim(),
      password: String(s?.password ?? '').trim()
    }));
  }

  const lines = String(payload?.csv ?? payload?.roster ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return [];

  const cols = splitLine(lines[0]).map((c) => c.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const isId = (c) => ['regno', 'reg', 'loginid', 'login', 'userid', 'studentid', 'username', 'id'].includes(c);
  const isName = (c) => ['name', 'fullname', 'displayname', 'studentname'].includes(c);
  const isPw = (c) => ['password', 'pass', 'pwd', 'passcode'].includes(c);
  const hasHeader = cols.some(isId) && cols.some((c) => isPw(c) || isName(c));

  const idIdx = hasHeader ? Math.max(0, cols.findIndex(isId)) : 0;
  const nameIdx = hasHeader ? cols.findIndex(isName) : -1;
  const pwIdx = hasHeader ? cols.findIndex(isPw) : 1;

  return lines.slice(hasHeader ? 1 : 0).map((raw, idx) => {
    const p = splitLine(raw);
    const line = idx + (hasHeader ? 2 : 1);
    if (hasHeader) {
      return { line, reg_no: p[idIdx] || '', display_name: nameIdx >= 0 ? p[nameIdx] || '' : '', password: pwIdx >= 0 ? p[pwIdx] || '' : '' };
    }
    return p.length === 2
      ? { line, reg_no: p[0] || '', display_name: '', password: p[1] || '' }
      : { line, reg_no: p[0] || '', display_name: p[1] || '', password: p[2] || '' };
  });
}

async function importStudentsCsv(classId, input, facInfo = { admin: true, classes: null }) {
  const targetClassId = Number(classId);
  const payload = typeof input === 'string' ? { csv: input } : input || {};
  const rows = parseRosterRows(payload);
  if (!rows.length) throw httpErr(400, 'Roster is empty. Provide at least one student row (login ID + password).');
  if (rows.length > 500) throw httpErr(400, 'A single roster import is limited to 500 students.');

  const targetClass = await prisma.class.findUnique({
    where: { id: targetClassId },
    select: { year: true, sec: true, institution: true }
  });

  const stats = { created: [], moved: [], updated: [], skipped: [], errors: [] };
  const seen = new Set();

  for (const row of rows) {
    const { reg_no, line } = row;
    const pw = row.password || reg_no;
    if (!reg_no || !validRegNo(reg_no)) {
      stats.errors.push({ line, reg_no, error: 'Login ID must be 3-40 letters, digits, underscores, or hyphens.' });
      continue;
    }
    if (seen.has(reg_no.toLowerCase())) { stats.skipped.push(reg_no); continue; }
    seen.add(reg_no.toLowerCase());
    if (pw.length < 4 || pw.length > 128) {
      stats.errors.push({ line, reg_no, error: 'Password must be 4-128 characters.' });
      continue;
    }

    const existing = await prisma.user.findUnique({ where: { reg_no } });
    if (existing) {
      if (existing.role !== 'student') {
        stats.skipped.push(reg_no);
        stats.errors.push({ line, reg_no, error: 'Login ID belongs to a non-student account.' });
        continue;
      }
      const curClass = existing.class_id == null ? null : Number(existing.class_id);
      const canMove = facInfo.admin || curClass === null || curClass === targetClassId || facInfo.classes?.includes(curClass);
      if (!canMove) { stats.skipped.push(reg_no); continue; }

      const data = { class_id: targetClassId };
      if (row.display_name) data.display_name = row.display_name.slice(0, 80);
      if (targetClass?.sec && !existing.section) data.section = targetClass.sec;
      if (targetClass?.year && !existing.year) data.year = targetClass.year;
      if (payload.updatePasswords && row.password) {
        data.password_hash = await hashPassword(row.password);
        data.must_change_password = true;
      }

      await prisma.user.update({ where: { id: existing.id }, data });
      invalidateUserAuthCache(existing.id);
      (curClass === targetClassId ? stats.updated : stats.moved).push(reg_no);
    } else {
      const u = await prisma.user.create({
        data: {
          reg_no,
          display_name: (row.display_name || reg_no).slice(0, 80),
          password_hash: await hashPassword(pw),
          role: 'student',
          must_change_password: true,
          class_id: targetClassId,
          year: targetClass?.year ?? null,
          section: targetClass?.sec ?? null,
          college: targetClass?.institution ?? null
        }
      });
      await prisma.progress.create({ data: { user_id: u.id, xp: 0, completed: [] } });
      stats.created.push(reg_no);
    }
  }

  bust('board');
  bustPrefix('faculty:overview:');

  return {
    ok: true,
    created: stats.created.length,
    moved: stats.moved.length,
    updated: stats.updated.length,
    skipped: stats.skipped.length,
    invalid: stats.errors.length,
    errors: stats.errors
  };
}

module.exports = { getClasses, createClass, updateClass, getClassStudents, getClassReps, assignClassRep, removeClassRep, importStudentsCsv };
