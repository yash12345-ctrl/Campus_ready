'use strict';
const prisma = require('../../db/prisma');

const httpErr = (status, msg) => Object.assign(new Error(msg), { status });

const hasClassAccess = (fac, cid) =>
  Boolean(fac?.ok && (fac.admin || (cid != null && fac.classes?.includes(Number(cid)))));

const INCLUDE = {
  class: { select: { id: true, code: true, name: true } },
  author: { select: { id: true, reg_no: true, display_name: true } }
};

const format = (a) => ({
  id: a.id,
  class_id: a.class_id,
  class: a.class || null,
  title: a.title,
  body: a.body,
  pinned: Boolean(a.pinned),
  hidden: Boolean(a.hidden),
  created_by: a.created_by,
  author: a.author ? { id: a.author.id, reg_no: a.author.reg_no, name: a.author.display_name || a.author.reg_no } : null,
  created_at: a.created_at,
  updated_at: a.updated_at
});

async function requireAnnouncement(id, fac, userId) {
  const row = await prisma.announcement.findUnique({ where: { id: Number(id) } });
  if (!row) throw httpErr(404, 'Announcement not found.');
  const allowed = fac.admin || row.created_by === userId || (row.class_id != null && fac.classes?.includes(Number(row.class_id)));
  if (!allowed) throw httpErr(403, 'You do not have permission to manage this announcement.');
  return row;
}

async function listFacultyAnnouncements(fac, userId, filters = {}) {
  const where = {};
  if (!fac.admin) {
    where.OR = [
      { created_by: userId },
      ...(fac.classes?.length ? [{ class_id: { in: fac.classes } }] : [])
    ];
  }
  if (filters.class_id && filters.class_id !== 'all') {
    const cid = Number(filters.class_id);
    if (Number.isInteger(cid) && cid > 0) where.class_id = cid;
  }

  const rows = await prisma.announcement.findMany({
    where,
    orderBy: [{ pinned: 'desc' }, { created_at: 'desc' }],
    include: INCLUDE
  });

  const all = rows.map(format);
  const counts = {
    all: all.length,
    visible: all.filter((a) => !a.hidden).length,
    hidden: all.filter((a) => a.hidden).length
  };

  const announcements =
    filters.visibility === 'visible'
      ? all.filter((a) => !a.hidden)
      : filters.visibility === 'hidden'
        ? all.filter((a) => a.hidden)
        : all;

  return { announcements, counts };
}

async function createAnnouncement(userId, fac, data) {
  const title = String(data?.title || '').trim().slice(0, 160);
  const body = String(data?.body || '').trim().slice(0, 4000);
  if (!title || !body) throw httpErr(400, 'Announcement title and message are required.');

  let classId = null;
  if (data?.class_id !== undefined && data?.class_id !== null && data?.class_id !== '' && data?.class_id !== 'all') {
    classId = Number(data.class_id);
    if (!Number.isInteger(classId) || classId <= 0) throw httpErr(400, 'Invalid section.');
    if (!hasClassAccess(fac, classId)) throw httpErr(403, 'You do not have access to this section.');
  } else if (!fac.admin) {
    throw httpErr(403, 'Only main admin can post announcements to all sections. Select an assigned section.');
  }

  const created = await prisma.announcement.create({
    data: {
      class_id: classId,
      title,
      body,
      pinned: Boolean(data?.pinned),
      hidden: Boolean(data?.hidden),
      created_by: userId
    },
    include: INCLUDE
  });
  return format(created);
}

async function updateAnnouncement(id, fac, userId, data) {
  const existing = await requireAnnouncement(id, fac, userId);
  const patch = {};

  if (data.title !== undefined) {
    const t = String(data.title || '').trim().slice(0, 160);
    if (!t) throw httpErr(400, 'Title cannot be empty.');
    patch.title = t;
  }
  if (data.body !== undefined) {
    const b = String(data.body || '').trim().slice(0, 4000);
    if (!b) throw httpErr(400, 'Message cannot be empty.');
    patch.body = b;
  }
  if (data.pinned !== undefined) patch.pinned = Boolean(data.pinned);
  if (data.hidden !== undefined) patch.hidden = Boolean(data.hidden);

  if (data.class_id !== undefined) {
    if (data.class_id === null || data.class_id === '' || data.class_id === 'all') {
      if (!fac.admin) throw httpErr(403, 'Only main admin can assign announcements to all sections.');
      patch.class_id = null;
    } else {
      const cid = Number(data.class_id);
      if (!Number.isInteger(cid) || cid <= 0) throw httpErr(400, 'Invalid section.');
      if (!hasClassAccess(fac, cid)) throw httpErr(403, 'You do not have access to this section.');
      patch.class_id = cid;
    }
  }

  const updated = await prisma.announcement.update({
    where: { id: existing.id },
    data: patch,
    include: INCLUDE
  });
  return format(updated);
}

async function deleteAnnouncement(id, fac, userId) {
  const existing = await requireAnnouncement(id, fac, userId);
  await prisma.announcement.delete({ where: { id: existing.id } });
  return { ok: true };
}

async function listStudentAnnouncements(classId) {
  const scope = classId == null
    ? { class_id: null }
    : { OR: [{ class_id: null }, { class_id: Number(classId) }] };

  const rows = await prisma.announcement.findMany({
    where: { AND: [scope, { hidden: false }] },
    orderBy: [{ pinned: 'desc' }, { created_at: 'desc' }],
    take: 25,
    include: INCLUDE
  });
  return rows.map(format);
}

module.exports = {
  listFacultyAnnouncements,
  createAnnouncement,
  updateAnnouncement,
  deleteAnnouncement,
  listStudentAnnouncements
};
