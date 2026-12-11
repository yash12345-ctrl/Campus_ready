'use strict';
const prisma = require('../db/prisma');
const { cached } = require('../db/cache');

async function facultyInfo(userId) {
  return cached('fi:' + userId, 30000, async () => {
    const u = await prisma.user.findUnique({
      where: { id: userId },
      select: { is_admin: true, active: true, role: true }
    });
    if (!u || u.role !== 'faculty' || u.active === false) return { ok: false, admin: false, classes: [] };
    if (u.is_admin) return { ok: true, admin: true, classes: null };

    const rows = await prisma.facultyClass.findMany({
      where: { faculty_id: userId },
      select: { class_id: true }
    });
    return { ok: true, admin: false, classes: rows.map((r) => Number(r.class_id)) };
  });
}

const facultyClasses = async (user) => (await facultyInfo(user.id)).classes;

async function canAccessClass(user, classId) {
  const i = await facultyInfo(user.id);
  return i.admin || (classId !== null && classId !== undefined && classId !== '' && i.classes.includes(Number(classId)));
}

async function faculty(req, res, next) {
  if (req.user?.role !== 'faculty') return res.status(403).json({ error: 'Faculty only' });
  try {
    const i = await facultyInfo(req.user.id);
    if (!i.ok) return res.status(403).json({ error: 'This faculty account is disabled.' });
    req.fac = i;
    next();
  } catch (e) {
    console.error('Faculty check error:', e);
    return res.status(500).json({ error: 'Failed to verify faculty permissions' });
  }
}

function admin(req, res, next) {
  if (!req.fac?.admin) return res.status(403).json({ error: 'Only the main admin can do this.' });
  next();
}

module.exports = {
  facultyInfo,
  facultyClasses,
  canAccessClass,
  faculty,
  admin
};
