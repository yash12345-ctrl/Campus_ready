'use strict';
const express = require('express');
const router = express.Router();
const authController = require('./auth.controller');
const auth = require('../../middlewares/auth.middleware');

router.post('/login', authController.login);
router.post('/register', authController.register);
router.post('/refresh', auth, authController.refresh);
router.post('/logout', auth, authController.logout);
router.post('/forgot-password/request', authController.forgotPasswordRequest);
router.post('/forgot-password/verify', authController.forgotPasswordVerify);
router.post('/forgot-password/reset', authController.forgotPasswordReset);
router.post('/change-password', auth, authController.changePassword);
router.patch('/profile', auth, authController.updateProfile);

module.exports = router;
