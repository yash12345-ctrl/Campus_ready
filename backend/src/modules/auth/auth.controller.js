'use strict';
const authService = require('./auth.service');
const { clientIp } = require('../../utils/network');

function sendError(res, err, fallback = 'Request failed') {
  const status = err?.status && err.status >= 400 && err.status < 600 ? err.status : 500;
  if (status >= 500) {
    console.error('[authController error]', err);
    return res.status(status).json({ error: fallback });
  }
  return res.status(status).json({ error: err.message || fallback });
}

async function login(req, res) {
  try {
    const { reg_no, password } = req.body || {};
    const ip = clientIp(req);
    const ua = req.headers['user-agent'] || '';
    const result = await authService.login(reg_no, password, ip, ua);
    res.json(result);
  } catch (err) {
    sendError(res, err, 'Login failed');
  }
}

async function register(req, res) {
  try {
    const ip = clientIp(req);
    const result = await authService.register(req.body, ip);
    res.status(201).json(result);
  } catch (err) {
    sendError(res, err, 'Registration failed');
  }
}

async function refresh(req, res) {
  try {
    const result = await authService.refreshSession(req.user.id, req.user.sid || null);
    res.json(result);
  } catch (err) {
    sendError(res, err, 'Session refresh failed');
  }
}

async function logout(req, res) {
  try {
    const ip = clientIp(req);
    const result = await authService.logout(req.user.id, ip, req.user.sid || null);
    res.json(result);
  } catch (err) {
    sendError(res, err, 'Logout failed');
  }
}

async function changePassword(req, res) {
  try {
    const { current_password, new_password } = req.body || {};
    const ip = clientIp(req);
    const result = await authService.changePassword(req.user.id, current_password, new_password, ip);
    res.json(result);
  } catch (err) {
    sendError(res, err, 'Password change failed');
  }
}

async function getMe(req, res) {
  try {
    const user = await authService.getMe(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  } catch (err) {
    sendError(res, err, 'Failed to load profile');
  }
}

async function updateProfile(req, res) {
  try {
    const updated = await authService.updateProfile(req.user.id, req.body || {});
    res.json(updated);
  } catch (err) {
    sendError(res, err, 'Failed to update profile');
  }
}

async function forgotPasswordRequest(req, res) {
  try {
    const { email, phone } = req.body || {};
    const ip = clientIp(req);
    const result = await authService.requestResetCode(email, phone, ip);
    res.json(result);
  } catch (err) {
    sendError(res, err, 'Failed to process password reset request');
  }
}

async function forgotPasswordVerify(req, res) {
  try {
    const { reset_token, code } = req.body || {};
    const ip = clientIp(req);
    const result = await authService.verifyResetCode(reset_token, code, ip);
    res.json(result);
  } catch (err) {
    sendError(res, err, 'Failed to verify reset code');
  }
}

async function forgotPasswordReset(req, res) {
  try {
    const { reset_token, new_password } = req.body || {};
    const ip = clientIp(req);
    const result = await authService.resetPassword(reset_token, new_password, ip);
    res.json(result);
  } catch (err) {
    sendError(res, err, 'Failed to reset password');
  }
}

module.exports = {
  login,
  register,
  refresh,
  logout,
  changePassword,
  getMe,
  updateProfile,
  forgotPasswordRequest,
  forgotPasswordVerify,
  forgotPasswordReset
};
