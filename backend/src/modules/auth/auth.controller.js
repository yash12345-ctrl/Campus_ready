'use strict';
const authService = require('./auth.service');
const { clientIp } = require('../../utils/network');

async function login(req, res) {
  try {
    const { reg_no, password } = req.body || {};
    const ip = clientIp(req);
    const result = await authService.login(reg_no, password, ip);
    res.json(result);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
}

async function register(req, res) {
  try {
    const result = await authService.register(req.body);
    res.status(201).json(result);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
}

async function refresh(req, res) {
  try {
    const result = await authService.refreshSession(req.user.id);
    res.json(result);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
}

async function changePassword(req, res) {
  try {
    const { current_password, new_password } = req.body || {};
    const result = await authService.changePassword(req.user.id, current_password, new_password);
    res.json(result);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
}

async function getMe(req, res) {
  try {
    const user = await authService.getMe(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function updateProfile(req, res) {
  try {
    const updated = await authService.updateProfile(req.user.id, req.body || {});
    res.json(updated);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
}

async function forgotPasswordRequest(req, res) {
  try {
    const { email, phone } = req.body || {};
    const result = await authService.requestResetCode(email, phone);
    res.json(result);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
}

async function forgotPasswordVerify(req, res) {
  try {
    const { reset_token, code } = req.body || {};
    const result = await authService.verifyResetCode(reset_token, code);
    res.json(result);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
}

async function forgotPasswordReset(req, res) {
  try {
    const { reset_token, new_password } = req.body || {};
    const result = await authService.resetPassword(reset_token, new_password);
    res.json(result);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
}

module.exports = {
  login,
  register,
  refresh,
  changePassword,
  getMe,
  updateProfile,
  forgotPasswordRequest,
  forgotPasswordVerify,
  forgotPasswordReset
};
