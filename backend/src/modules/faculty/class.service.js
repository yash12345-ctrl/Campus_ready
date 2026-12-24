'use strict';
const prisma = require('../../db/prisma');
const { hashPassword } = require('../../utils/crypto');
const { bust, bustPrefix } = require('../../db/cache');

async function getClasses() {
  return prisma.class.findMany({
    orderBy: { code: 'asc' },
    include: {
      _count: {
        select: { users: { where: { role: 'student' } } }
      }
    }
  });
}

async function createClass(data) {
  return prisma.class.create({
    data: {
      code: data.code,
      name: data.name,
      dept: data.dept || null,
      year: data.year ? Number(data.year) : null,
      sec: data.sec || null,
      ay: data.ay || null,
      institution: data.institution || null
    }
  });
}

async function importStudentsCsv(classId, csvText) {
  const lines = csvText.trim().split(/\r?\n/).filter(Boolean);
  const startIdx = lines[0]?.toLowerCase().includes('reg') ? 1 : 0;
  const created = [];
  const moved = [];

  for (let i = startIdx; i < lines.length; i++) {
    const parts = lines[i].split(',').map((s) => s.trim());
    const reg_no = parts[0];
    const name = parts[1] || '';
    const pw = parts[2] || reg_no;

    if (!reg_no || reg_no.length < 3) continue;

    const existing = await prisma.user.findUnique({ where: { reg_no } });
    if (existing) {
      if (existing.role === 'student') {
        await prisma.user.update({
          where: { id: existing.id },
          data: { class_id: Number(classId) }
        });
        moved.push(reg_no);
      }
    } else {
      const hash = await hashPassword(pw);
      const u = await prisma.user.create({
        data: {
          reg_no,
          display_name: name,
          password_hash: hash,
          role: 'student',
          must_change_password: true,
          class_id: Number(classId)
        }
      });
      await prisma.progress.create({
        data: { user_id: u.id, xp: 0, completed: [] }
      });
      created.push(reg_no);
    }
  }

  bust('board');
  bustPrefix('faculty:overview:');
  return { created: created.length, moved: moved.length };
}

module.exports = {
  getClasses,
  createClass,
  importStudentsCsv
};
