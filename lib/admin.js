'use strict';
// Super-admin tools: create and manage co-faculty, assign them to sections, monitor what they do,
// and permanently delete students. Co-faculty cannot reach any of these routes.
const bcrypt = require('bcryptjs');

module.exports = function mountAdmin(app, ctx) {
  const { db, auth, faculty, admin, route, bust, isUuid, validRegNo, canAccessClass } = ctx;

  async function setSections(facultyId, classIds) {
    await db('cq_faculty_classes', { method: 'DELETE', query: `?faculty_id=eq.${facultyId}` });
    const ids = [...new Set((classIds || []).map(Number).filter(Number.isInteger))];
    if (ids.length) await db('cq_faculty_classes', { method: 'POST', body: ids.map((class_id) => ({ faculty_id: facultyId, class_id })) });
    bust('fi:' + facultyId);
  }

  // All faculty with their sections and activity (exams created, questions added, last login).
  app.get('/api/admin/faculty', auth, faculty, admin, route(async (req, res) => {
    const [fac, maps, classes, exams, questions] = await Promise.all([
      db('cq_users', { query: '?role=eq.faculty&select=id,reg_no,display_name,email,is_admin,active,last_login_at,created_at&order=reg_no.asc' }),
      db('cq_faculty_classes', { query: '?select=faculty_id,class_id' }),
      db('cq_classes', { query: '?select=id,code,name' }),
      db('cq_exams', { query: '?select=created_by,created_at' }),
      db('cq_questions', { query: '?active=eq.true&select=created_by,created_at' }),
    ]);
    const code = new Map(classes.map((c) => [c.id, c]));
    const count = (rows, id) => rows.filter((r) => r.created_by === id);
    res.json(fac.map((f) => {
      const ex = count(exams, f.id), qs = count(questions, f.id);
      return { ...f, sections: maps.filter((m) => m.faculty_id === f.id).map((m) => code.get(m.class_id)).filter(Boolean),
        exams: ex.length, questions: qs.length,
        lastAction: [...ex, ...qs].map((r) => r.created_at).sort().pop() || null, me: f.id === req.user.id };
    }));
  }));

  app.post('/api/admin/faculty', auth, faculty, admin, route(async (req, res) => {
    const b = req.body || {};
    const reg = String(b.reg_no || '').trim();
    if (!validRegNo(reg) || !String(b.name || '').trim()) return res.status(400).json({ error: 'Faculty ID (letters, digits, - _) and name are required' });
    if (String(b.password || '').length < 8) return res.status(400).json({ error: 'Temporary password must be 8+ characters' });
    let u;
    try {
      u = (await db('cq_users', { method: 'POST', prefer: 'return=representation', body: {
        reg_no: reg, display_name: String(b.name).trim().slice(0, 120), email: String(b.email || '').slice(0, 160), role: 'faculty', is_admin: false,
        must_change_password: true, password_hash: await bcrypt.hash(String(b.password), 10), created_by: req.user.id } }))[0];
    } catch (e) { if (/409|duplicate/.test(e.message)) return res.status(409).json({ error: 'That ID is already used' }); throw e; }
    await setSections(u.id, b.class_ids);
    res.json({ ok: true, id: u.id });
  }));

  app.patch('/api/admin/faculty/:id', auth, faculty, admin, route(async (req, res) => {
    if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid faculty' });
    const f = (await db('cq_users', { query: `?id=eq.${req.params.id}&role=eq.faculty&select=id,is_admin` }))[0];
    if (!f) return res.status(404).json({ error: 'Faculty not found' });
    const b = req.body || {}, self = f.id === req.user.id, patch = {};
    if (b.name !== undefined) patch.display_name = String(b.name).trim().slice(0, 120);
    if (b.email !== undefined) patch.email = String(b.email).slice(0, 160);
    if (b.active !== undefined) { if (self) return res.status(400).json({ error: 'You cannot disable your own account' }); patch.active = !!b.active; }
    if (b.is_admin !== undefined) { if (self) return res.status(400).json({ error: 'You cannot change your own admin role' }); patch.is_admin = !!b.is_admin; }
    if (b.password !== undefined) { if (String(b.password).length < 8) return res.status(400).json({ error: 'Temporary password must be 8+ characters' }); patch.password_hash = await bcrypt.hash(String(b.password), 10); patch.must_change_password = true; }
    if (Object.keys(patch).length) await db('cq_users', { method: 'PATCH', query: `?id=eq.${f.id}`, body: patch });
    if (Array.isArray(b.class_ids)) await setSections(f.id, b.class_ids);
    bust('fi:' + f.id, 'faculty-names');
    res.json({ ok: true });
  }));

  // Permanently delete a student and everything they did (progress, submissions, exam attempts).
  app.delete('/api/faculty/students/:id', auth, faculty, admin, route(async (req, res) => {
    if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid student' });
    const u = (await db('cq_users', { query: `?id=eq.${req.params.id}&role=eq.student&select=id,class_id` }))[0];
    if (!u || !(await canAccessClass(req.user, u.class_id))) return res.status(404).json({ error: 'Student not found' });
    await db('cq_users', { method: 'DELETE', query: `?id=eq.${u.id}` });
    bust('board');
    res.json({ ok: true });
  }));
};
