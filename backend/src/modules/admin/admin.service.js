'use strict';
const prisma = require('../../db/prisma');
const { bust, bustPrefix } = require('../../db/cache');
const { hashPassword } = require('../../utils/crypto');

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
          class: { select: { id: true, code: true } }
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
  const hash = await hashPassword(data.password);
  const user = await prisma.user.create({
    data: {
      reg_no: data.reg_no,
      display_name: data.name,
      password_hash: hash,
      role: 'faculty',
      must_change_password: true,
      is_admin: false,
      active: true
    }
  });

  if (Array.isArray(data.class_ids) && data.class_ids.length) {
    await prisma.facultyClass.createMany({
      data: data.class_ids.map((cid) => ({ faculty_id: user.id, class_id: Number(cid) }))
    });
  }

  bust('fi:' + user.id);
  return user;
}

async function updateFaculty(id, data) {
  const updateData = {};
  if (data.active !== undefined) updateData.active = Boolean(data.active);
  if (data.name !== undefined) updateData.display_name = String(data.name);
  if (data.password) updateData.password_hash = await hashPassword(data.password);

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
  return user;
}

async function deleteStudent(studentId) {
  const res = await prisma.user.delete({ where: { id: studentId, role: 'student' } });
  bust('board');
  bustPrefix('faculty:overview:');
  return res;
}

module.exports = {
  getFacultyList,
  addFaculty,
  updateFaculty,
  deleteStudent
};
