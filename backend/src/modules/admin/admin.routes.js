'use strict';
const express = require('express');
const router = express.Router();
const adminController = require('./admin.controller');
const auth = require('../../middlewares/auth.middleware');
const { faculty, admin } = require('../../middlewares/role.middleware');

router.get('/admin/faculty', auth, faculty, admin, adminController.getFaculty);
router.post('/admin/faculty', auth, faculty, admin, adminController.addFaculty);
router.patch('/admin/faculty/:id', auth, faculty, admin, adminController.updateFaculty);
router.delete('/faculty/students/:id', auth, faculty, admin, adminController.deleteStudent);

module.exports = router;
