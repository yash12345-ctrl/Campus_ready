'use strict';
const svc = require('./course.service');

const posInt = (val, label) => {
  const n = Number(val);
  if (!Number.isInteger(n) || n <= 0) {
    const err = new Error(`Invalid ${label}`);
    err.status = 400;
    throw err;
  }
  return n;
};

const handle = (fn, status = 200) => async (req, res) => {
  try {
    const result = await fn(req);
    res.status(status).json(result);
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('[courseController]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
};

module.exports = {
  listCourses: handle((req) => svc.listCourses(req.fac, req.user.id, req.query)),
  createCourse: handle((req) => svc.createCourse(req.user.id, req.fac, req.body || {}), 201),
  getCourseDetail: handle((req) => svc.getCourseDetail(posInt(req.params.id, 'course id'), req.fac, req.user.id)),
  updateCourse: handle((req) => svc.updateCourse(posInt(req.params.id, 'course id'), req.fac, req.user.id, req.body || {})),
  deleteCourse: handle((req) => svc.deleteCourse(posInt(req.params.id, 'course id'), req.fac, req.user.id)),

  addCourseTest: handle((req) => svc.addCourseTest(posInt(req.params.id, 'course id'), req.user.id, req.fac, req.body || {}), 201),
  updateCourseTest: handle((req) =>
    svc.updateCourseTest(posInt(req.params.id, 'course id'), posInt(req.params.examId, 'test id'), req.fac, req.user.id, req.body || {})
  ),
  removeCourseTest: handle((req) =>
    svc.removeCourseTest(posInt(req.params.id, 'course id'), posInt(req.params.examId, 'test id'), req.fac, req.user.id, req.query.mode === 'delete' ? 'delete' : 'unlink')
  ),

  addCourseGame: handle((req) => svc.addCourseGame(posInt(req.params.id, 'course id'), req.user.id, req.fac, req.body || {}), 201),
  updateCourseGame: handle((req) =>
    svc.updateCourseGame(posInt(req.params.id, 'course id'), posInt(req.params.gameId, 'game id'), req.fac, req.user.id, req.body || {})
  ),
  deleteCourseGame: handle((req) =>
    svc.deleteCourseGame(posInt(req.params.id, 'course id'), posInt(req.params.gameId, 'game id'), req.fac, req.user.id)
  ),

  addRemedialPlan: handle((req) => svc.addRemedialPlan(posInt(req.params.id, 'course id'), req.user.id, req.fac, req.body || {}), 201),
  updateRemedialPlan: handle((req) =>
    svc.updateRemedialPlan(posInt(req.params.id, 'course id'), posInt(req.params.planId, 'remedial plan id'), req.fac, req.user.id, req.body || {})
  ),
  deleteRemedialPlan: handle((req) =>
    svc.deleteRemedialPlan(posInt(req.params.id, 'course id'), posInt(req.params.planId, 'remedial plan id'), req.fac, req.user.id)
  )
};
