'use strict';
const prisma = require('../../db/prisma');
const { cached } = require('../../db/cache');
const { decryptField } = require('../../utils/crypto');

async function getFullBoard() {
  return cached('board', 30000, async () => {
    const rows = await prisma.$queryRaw`
      SELECT 
        u.id as user_id,
        u.reg_no,
        u.display_name,
        u.class_id,
        coalesce(p.xp, 0) as xp,
        array_length(coalesce(p.completed, array[]::text[]), 1) as solved,
        coalesce(p.attempts, 0) as attempts,
        coalesce(p.streak, 0) as streak,
        coalesce(p.best_streak, 0) as best_streak,
        p.last_active_date,
        p.last_seen
      FROM cq_users u
      LEFT JOIN cq_progress p ON p.user_id = u.id
      WHERE u.role = 'student' AND u.active = true
      ORDER BY xp DESC, solved DESC, u.reg_no ASC;
    `;

    const now = Date.now();
    return rows.map((r) => {
      const isOnline = !!r.last_seen && now - new Date(r.last_seen).getTime() < 120000;
      return {
        user_id: r.user_id,
        reg_no: r.reg_no,
        display_name: decryptField(r.display_name),
        class_id: r.class_id,
        xp: Number(r.xp || 0),
        solved: Number(r.solved || 0),
        attempts: Number(r.attempts || 0),
        streak: Number(r.streak || 0),
        best_streak: Number(r.best_streak || 0),
        last_active_date: r.last_active_date,
        last_seen: r.last_seen,
        online: isOnline
      };
    });
  });
}

async function getClassBoard(cls) {
  const full = await getFullBoard();
  let rows;
  if (cls === 'all') {
    rows = full.map((r) => ({ ...r }));
  } else if (Array.isArray(cls)) {
    const allowed = new Set(cls.map(Number).filter((n) => Number.isInteger(n) && n > 0));
    rows = full
      .filter((r) => r.class_id !== null && allowed.has(Number(r.class_id)))
      .map((r) => ({ ...r }));
  } else {
    const want = cls === undefined || cls === null || cls === '' ? null : Number(cls);
    rows = full.filter((r) => (r.class_id === null ? null : Number(r.class_id)) === want).map((r) => ({ ...r }));
  }
  let rank = 0;
  let prev = null;
  rows.forEach((r, i) => {
    if (r.xp !== prev) {
      rank = i + 1;
      prev = r.xp;
    }
    r.rank = rank;
  });
  return rows;
}

const publicRow = (r) => ({
  rank: r.rank,
  reg_no: r.reg_no,
  name: r.display_name,
  xp: r.xp,
  solved: r.solved,
  streak: r.streak,
  online: r.online
});

module.exports = {
  getFullBoard,
  getClassBoard,
  publicRow
};
