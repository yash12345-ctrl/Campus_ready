'use strict';
const prisma = require('../../db/prisma');
const { bust, bustPrefix } = require('../../db/cache');
const { hashPassword } = require('../../utils/crypto');
const { revokeUserTokens, invalidateUserAuthCache } = require('../../middlewares/auth.middleware');
const { validRegNo } = require('../../utils/validators');
const { auditLog } = require('../../utils/auditLogger');

async function getFacultyList() {
  const faculty = await prisma.user.findMany({
    where: { role: 'faculty' },
    select: {
      id: true,
      reg_no: true,
      display_name: true,
      is_admin: true,
      active: true,
      last_login_at: true,
      faculty_classes: {
        select: {
          class: { select: { id: true, code: true, name: true } }
        }
      }
    },
    orderBy: { reg_no: 'asc' }
  });

  return faculty.map((f) => ({
    id: f.id,
    reg_no: f.reg_no,
    name: f.display_name,
    is_admin: f.is_admin,
    active: f.active,
    last_login: f.last_login_at,
    classes: f.faculty_classes.map((fc) => fc.class)
  }));
}

async function addFaculty(data) {
  const regNo = String(data.reg_no || '').trim();
  const name = String(data.name || '').trim().slice(0, 80);
  if (!validRegNo(regNo)) throw Object.assign(new Error('Faculty ID must be 3–40 letters, digits, underscores, or hyphens.'), { status: 400 });
  if (name.length < 2) throw Object.assign(new Error('Full name is required.'), { status: 400 });

  const hash = await hashPassword(data.password);
  let user;
  try {
    user = await prisma.user.create({
      data: {
        reg_no: regNo,
        display_name: name,
        password_hash: hash,
        role: 'faculty',
        must_change_password: true,
        is_admin: false,
        active: true
      }
    });
  } catch (err) {
    if (err?.code === 'P2002') throw Object.assign(new Error('A faculty or user account with this ID already exists.'), { status: 409 });
    throw err;
  }

  const classIds = Array.isArray(data.class_ids)
    ? [...new Set(data.class_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))]
    : [];
  if (classIds.length) {
    await prisma.facultyClass.createMany({
      data: classIds.map((cid) => ({ faculty_id: user.id, class_id: cid })),
      skipDuplicates: true
    });
  }

  bust('fi:' + user.id);
  auditLog('admin_faculty_created', { targetUserId: user.id, reg_no: user.reg_no, classIds }, 'info');
  return user;
}

async function updateFaculty(id, data) {
  const existing = await prisma.user.findFirst({
    where: { id, role: 'faculty' },
    select: { id: true }
  });
  if (!existing) {
    const err = new Error('Faculty account not found');
    err.status = 404;
    throw err;
  }

  const updateData = {};
  if (data.active !== undefined) updateData.active = Boolean(data.active);
  if (data.name !== undefined) updateData.display_name = String(data.name).trim().slice(0, 80);
  if (data.password) {
    if (typeof data.password !== 'string' || data.password.length < 8 || data.password.length > 128) {
      const err = new Error('Password must be between 8 and 128 characters');
      err.status = 400;
      throw err;
    }
    updateData.password_hash = await hashPassword(data.password);
  }

  const user = await prisma.user.update({
    where: { id },
    data: updateData
  });

  if (Array.isArray(data.class_ids)) {
    await prisma.facultyClass.deleteMany({ where: { faculty_id: id } });
    if (data.class_ids.length) {
      await prisma.facultyClass.createMany({
        data: data.class_ids.map((cid) => ({ faculty_id: id, class_id: Number(cid) }))
      });
    }
  }

  bust('fi:' + id);
  if (updateData.active === false || updateData.password_hash) {
    revokeUserTokens(id, Date.now());
  } else {
    invalidateUserAuthCache(id);
  }
  auditLog('admin_faculty_updated', { targetUserId: id, active: updateData.active, passwordChanged: Boolean(updateData.password_hash) }, 'info');
  return user;
}

async function deleteStudent(studentId) {
  const existing = await prisma.user.findFirst({
    where: { id: studentId, role: 'student' },
    select: { id: true }
  });
  if (!existing) {
    const err = new Error('Student account not found');
    err.status = 404;
    throw err;
  }
  const res = await prisma.user.delete({ where: { id: studentId } });
  revokeUserTokens(studentId, Date.now());
  bust('board');
  bustPrefix('faculty:overview:');
  auditLog('admin_student_deleted', { targetUserId: studentId }, 'warn');
  return res;
}

async function deleteFaculty(id, actorId) {
  if (id === actorId) throw Object.assign(new Error('You cannot delete your own account.'), { status: 400 });
  const existing = await prisma.user.findFirst({ where: { id, role: 'faculty' }, select: { id: true, is_admin: true } });
  if (!existing) throw Object.assign(new Error('Faculty account not found'), { status: 404 });
  if (existing.is_admin) throw Object.assign(new Error('Cannot remove a main admin account.'), { status: 403 });
  await prisma.user.delete({ where: { id } });
  revokeUserTokens(id, Date.now());
  bust('fi:' + id);
  auditLog('admin_faculty_deleted', { targetUserId: id }, 'warn');
  return { ok: true };
}

module.exports = {
  getFacultyList,
  addFaculty,
  updateFaculty,
  deleteFaculty,
  deleteStudent
};
