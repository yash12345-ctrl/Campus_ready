'use strict';
const crypto = require('crypto');
const prisma = require('../../db/prisma');
const jwt = require('jsonwebtoken');
const { SESSION_SECRET, JWT_EXPIRES_IN } = require('../../config/env');
const { validRegNo } = require('../../utils/validators');
const { hits, limited } = require('../../middlewares/rateLimiter');
const { revokeUserTokens, revokeSession } = require('../../middlewares/auth.middleware');
const { auditLog } = require('../../utils/auditLogger');
const { sendPasswordResetEmail } = require('../../utils/mailer');
const {
  hashEmail,
  hashPhone,
  hashPassword,
  verifyPassword,
  needsPasswordRehash,
  hashSecretCode,
  verifySecretCode
} = require('../../utils/crypto');

function detectBrowser(ua = '') {
  const s = String(ua || '');
  if (/Edg\//i.test(s)) return 'Edge';
  if (/OPR\/|Opera/i.test(s)) return 'Opera';
  if (/Chrome\/|CriOS/i.test(s) && !/Edg\//i.test(s)) return 'Chrome';
  if (/Firefox\/|FxiOS/i.test(s)) return 'Firefox';
  if (/Safari\//i.test(s) && !/Chrome\//i.test(s)) return 'Safari';
  return s ? 'Other' : 'Unknown';
}

function signSessionToken(u, sessionId = null) {
  return jwt.sign(
    {
      id: u.id,
      reg_no: u.reg_no,
      role: u.role,
      cls: u.class_id ?? null,
      ...(sessionId ? { sid: sessionId } : {})
    },
    SESSION_SECRET,
    { expiresIn: JWT_EXPIRES_IN, algorithm: 'HS256' }
  );
}

const MAX_RESET_SESSIONS = 10000;
const MAX_OTP_ATTEMPTS = 5;
const resetStore = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [key, val] of resetStore.entries()) {
    if (val.expiresAt < now) resetStore.delete(key);
  }
}, 5 * 60 * 1000).unref();

async function login(regNo, password, clientIp, userAgent = '') {
  if (!validRegNo(regNo) || typeof password !== 'string' || password.length === 0 || password.length > 128) {
    const err = new Error('Invalid credentials');
    err.status = 400;
    throw err;
  }

  const k1 = 'login:' + regNo.toLowerCase();
  const k2 = 'loginip:' + clientIp;
  if ((hits.get(k1)?.n || 0) >= 8 || (hits.get(k2)?.n || 0) >= 30) {
    auditLog('login_rate_limited', { reg_no: regNo, ip: clientIp }, 'warn');
    const err = new Error('Too many failed attempts. Try again in 15 minutes.');
    err.status = 429;
    throw err;
  }

  const u = await prisma.user.findUnique({
    where: { reg_no: regNo }
  });

  if (u && u.active === false) {
    auditLog('login_disabled_account', { userId: u.id, reg_no: regNo, ip: clientIp }, 'warn');
    const err = new Error('This account is disabled. Contact your faculty.');
    err.status = 403;
    throw err;
  }

  if (!u || !(await verifyPassword(password, u.password_hash))) {
    limited(k1, 1e9, 900000);
    limited(k2, 1e9, 900000);
    auditLog('login_failed', { reg_no: regNo, ip: clientIp }, 'warn');
    const err = new Error('Invalid credentials');
    err.status = 401;
    throw err;
  }

  hits.delete(k1);

  // Update last login and transparently upgrade legacy bcrypt hashes to native multi-threaded scrypt
  const updateLoginData = { last_login_at: new Date() };
  if (needsPasswordRehash(u.password_hash)) {
    hashPassword(password)
      .then((newHash) =>
        prisma.user.update({
          where: { id: u.id },
          data: { ...updateLoginData, password_hash: newHash }
        })
      )
      .catch(() => {});
  } else {
    prisma.user.update({
      where: { id: u.id },
      data: updateLoginData
    }).catch(() => {});
  }

  const session = await prisma.userSession
    .create({
      data: {
        user_id: u.id,
        ip: String(clientIp || '').slice(0, 64),
        user_agent: String(userAgent || '').slice(0, 300),
        browser: detectBrowser(userAgent)
      },
      select: { id: true }
    })
    .catch(() => null);

  const token = signSessionToken(u, session?.id || null);

  return {
    token,
    session_id: session?.id || null,
    user: {
      reg_no: u.reg_no,
      display_name: u.display_name,
      role: u.role,
      must_change_password: u.must_change_password
    }
  };
}

async function logout(userId, clientIp = '', sessionId = null) {
  if (sessionId) {
    revokeSession(sessionId);
    prisma.userSession.updateMany({ where: { id: String(sessionId), user_id: userId }, data: { revoked_at: new Date() } }).catch(() => {});
  } else {
    revokeUserTokens(userId, Date.now());
    prisma.userSession.updateMany({ where: { user_id: userId, revoked_at: null }, data: { revoked_at: new Date() } }).catch(() => {});
  }
  auditLog('logout', { userId, sessionId, ip: clientIp }, 'info');
  return { ok: true };
}

async function changePassword(userId, currentPassword, newPassword, clientIp = '') {
  if (typeof newPassword !== 'string' || newPassword.length < 10 || newPassword.length > 128) {
    const err = new Error('New password must have 10–128 characters');
    err.status = 400;
    throw err;
  }

  const u = await prisma.user.findUnique({ where: { id: userId } });
  if (
    !u ||
    typeof currentPassword !== 'string' ||
    currentPassword.length > 128 ||
    !(await verifyPassword(currentPassword, u.password_hash))
  ) {
    auditLog('password_change_failed', { userId, ip: clientIp }, 'warn');
    const err = new Error('Incorrect current password');
    err.status = 403;
    throw err;
  }

  const newHash = await hashPassword(newPassword);
  await prisma.user.update({
    where: { id: userId },
    data: { password_hash: newHash, must_change_password: false }
  });

  // Invalidate all previously issued tokens across other devices and issue a fresh token
  const revokeAt = Date.now() - 1000;
  revokeUserTokens(userId, revokeAt);
  const token = signSessionToken(u);
  auditLog('password_changed', { userId, ip: clientIp }, 'info');

  return { ok: true, token };
}

async function refreshSession(userId, sessionId = null) {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      reg_no: true,
      display_name: true,
      email: true,
      phone: true,
      college: true,
      year: true,
      section: true,
      avatar_url: true,
      role: true,
      active: true,
      must_change_password: true,
      is_admin: true,
      class_id: true,
      created_at: true,
      last_login_at: true,
      class: {
        select: {
          code: true,
          name: true
        }
      }
    }
  });

  if (!u) {
    const err = new Error('Session account not found. Please sign in again.');
    err.status = 401;
    throw err;
  }

  if (u.active === false) {
    const err = new Error('This account is disabled. Contact your faculty.');
    err.status = 401;
    throw err;
  }

  const token = signSessionToken(u, sessionId);
  const { active: _active, ...safeUser } = u;
  return { token, user: safeUser };
}

async function getMe(userId) {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      reg_no: true,
      display_name: true,
      email: true,
      phone: true,
      college: true,
      year: true,
      section: true,
      avatar_url: true,
      role: true,
      must_change_password: true,
      is_admin: true,
      class_id: true,
      created_at: true,
      last_login_at: true,
      class: {
        select: {
          code: true,
          name: true
        }
      }
    }
  });
  return u;
}

async function updateProfile(userId, data) {
  const display_name = String(data?.display_name || '').trim();
  const email = data?.email ? String(data.email).trim().toLowerCase() : null;
  const phone = data?.phone ? String(data.phone).trim().slice(0, 30) : null;
  const college = data?.college ? String(data.college).trim().slice(0, 140) : null;
  const section = data?.section ? String(data.section).trim().toUpperCase().slice(0, 20) : null;
  const rawYear = data?.year !== undefined && data?.year !== '' && data?.year !== null ? Number(data.year) : null;
  const year = rawYear && Number.isInteger(rawYear) && rawYear >= 1 && rawYear <= 6 ? rawYear : null;

  if (display_name.length < 2 || display_name.length > 80) {
    const err = new Error('Full name must be between 2 and 80 characters.');
    err.status = 400;
    throw err;
  }

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    const err = new Error('Please enter a valid email address.');
    err.status = 400;
    throw err;
  }

  if (email) {
    const emailOwner = await prisma.user.findFirst({
      where: {
        email_hash: hashEmail(email),
        NOT: { id: userId }
      },
      select: { id: true }
    });
    if (emailOwner) {
      const err = new Error('Another account is already using this email address.');
      err.status = 409;
      throw err;
    }
  }

  await prisma.user.update({
    where: { id: userId },
    data: {
      display_name,
      email,
      phone,
      college,
      year,
      section
    }
  });

  return getMe(userId);
}

async function register(data, clientIp = '') {
  if (clientIp && limited('regip:' + clientIp, 10, 3600000)) {
    auditLog('register_rate_limited', { ip: clientIp }, 'warn');
    const err = new Error('Too many registration attempts. Please try again later.');
    err.status = 429;
    throw err;
  }

  const {
    full_name,
    reg_no,
    college_name,
    year,
    section,
    password,
    phone,
    email
  } = data || {};

  const cleanRegNo = String(reg_no || '').trim().toUpperCase();
  const cleanName = String(full_name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPhone = String(phone || '').trim();
  const cleanCollege = String(college_name || '').trim();
  const cleanSection = String(section || '').trim().toUpperCase();
  const numYear = year ? parseInt(year, 10) : null;

  if (!cleanRegNo || !validRegNo(cleanRegNo)) {
    const err = new Error('Registration number must be 3-40 alphanumeric characters.');
    err.status = 400;
    throw err;
  }

  if (!cleanName || cleanName.length < 2 || cleanName.length > 80) {
    const err = new Error('Please enter your full name (2–80 characters).');
    err.status = 400;
    throw err;
  }

  if (!password || typeof password !== 'string' || password.length < 8 || password.length > 128) {
    const err = new Error('Password must be between 8 and 128 characters.');
    err.status = 400;
    throw err;
  }

  if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    const err = new Error('Please enter a valid email address.');
    err.status = 400;
    throw err;
  }

  // Check for existing reg_no or email without leaking which specific field conflicted
  const [existingUser, existingEmail] = await Promise.all([
    prisma.user.findUnique({ where: { reg_no: cleanRegNo }, select: { id: true } }),
    cleanEmail
      ? prisma.user.findFirst({ where: { email_hash: hashEmail(cleanEmail) }, select: { id: true } })
      : Promise.resolve(null)
  ]);
  if (existingUser || existingEmail) {
    const err = new Error('An account with these details already exists. Please sign in or reset your password.');
    err.status = 409;
    throw err;
  }

  // Only link to an existing institutional Class (do not allow unauthenticated callers to create arbitrary Class rows)
  let classId = null;
  if (cleanCollege || cleanSection || numYear) {
    const classCode = `${cleanCollege.replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase() || 'COL'}-${numYear || 1}-${cleanSection || 'GEN'}`;
    const cls = await prisma.class.findUnique({ where: { code: classCode }, select: { id: true } });
    if (cls) classId = cls.id;
  }

  // Hash password with bcrypt (cost 12)
  const password_hash = await hashPassword(password);

  // Create student user
  const newUser = await prisma.user.create({
    data: {
      reg_no: cleanRegNo,
      display_name: cleanName,
      email: cleanEmail || null,
      phone: cleanPhone || null,
      college: cleanCollege || null,
      year: numYear,
      section: cleanSection || null,
      password_hash,
      role: 'student',
      must_change_password: false,
      active: true,
      class_id: classId,
      last_login_at: new Date()
    }
  });

  // Initialize student progress record
  await prisma.progress.create({
    data: {
      user_id: newUser.id,
      xp: 0,
      completed: [],
      streak: 0,
      attempts: 0
    }
  }).catch(() => {});

  const token = signSessionToken(newUser);

  return {
    ok: true,
    message: 'Account created successfully!',
    token,
    user: {
      id: newUser.id,
      reg_no: newUser.reg_no,
      display_name: newUser.display_name,
      role: newUser.role,
      email: newUser.email,
      college: newUser.college,
      must_change_password: false
    }
  };
}

async function requestResetCode(email, phone, clientIp = '') {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPhoneDigits = String(phone || '').replace(/\D/g, '');

  if (!cleanEmail || !cleanPhoneDigits) {
    const err = new Error('Please enter both your registered email and mobile number.');
    err.status = 400;
    throw err;
  }

  if (
    (clientIp && limited('resetreqip:' + clientIp, 5, 900000)) ||
    limited('resetreqem:' + hashEmail(cleanEmail), 3, 900000)
  ) {
    auditLog('password_reset_rate_limited', { ip: clientIp }, 'warn');
    const err = new Error('Too many reset requests. Please try again in 15 minutes.');
    err.status = 429;
    throw err;
  }

  // Find candidate users via HMAC-SHA256 email blind index
  const targetEmailHash = hashEmail(cleanEmail);
  const targetPhoneHash = hashPhone(cleanPhoneDigits);
  const candidates = await prisma.user.findMany({
    where: {
      OR: [
        { email_hash: targetEmailHash },
        { email: { equals: cleanEmail, mode: 'insensitive' } }
      ]
    }
  });

  const matchedUser = candidates.find((u) => {
    if (u.phone_hash && targetPhoneHash && u.phone_hash === targetPhoneHash) return true;
    if (!u.phone) return false;
    const userPhoneDigits = u.phone.replace(/\D/g, '');
    return (
      userPhoneDigits === cleanPhoneDigits ||
      userPhoneDigits.endsWith(cleanPhoneDigits) ||
      cleanPhoneDigits.endsWith(userPhoneDigits)
    );
  });

  if (!matchedUser || matchedUser.active === false) {
    auditLog('password_reset_unmatched', { ip: clientIp }, 'warn');
    // Return uniform response structure without revealing account existence
    return {
      ok: true,
      message: 'If an account matches those details, a verification code has been sent to your registered email.',
      reset_token: crypto.randomUUID()
    };
  }

  const code = crypto.randomInt(100000, 1000000).toString();
  const resetToken = crypto.randomUUID();

  if (resetStore.size >= MAX_RESET_SESSIONS) {
    const oldest = resetStore.keys().next().value;
    if (oldest !== undefined) resetStore.delete(oldest);
  }

  resetStore.set(resetToken, {
    userId: matchedUser.id,
    codeHash: hashSecretCode(code),
    verified: false,
    attempts: 0,
    expiresAt: Date.now() + 10 * 60 * 1000 // 10 minutes
  });

  try {
    await sendPasswordResetEmail(matchedUser.email, code, matchedUser.display_name);
  } catch (mailErr) {
    resetStore.delete(resetToken);
    console.error('[MAILER FAILED]', mailErr.message);
    const err = new Error('Unable to send verification email right now. Please try again later.');
    err.status = 503;
    throw err;
  }

  auditLog('password_reset_requested', { userId: matchedUser.id, ip: clientIp }, 'info');

  return {
    ok: true,
    message: 'If an account matches those details, a verification code has been sent to your registered email.',
    reset_token: resetToken
  };
}

async function verifyResetCode(resetToken, code, clientIp = '') {
  if (clientIp && limited('resetverip:' + clientIp, 15, 900000)) {
    auditLog('password_reset_verify_rate_limited', { ip: clientIp }, 'warn');
    const err = new Error('Too many verification attempts. Please try again later.');
    err.status = 429;
    throw err;
  }

  if (typeof resetToken !== 'string' || typeof code !== 'string') {
    const err = new Error('Invalid verification request.');
    err.status = 400;
    throw err;
  }

  const entry = resetStore.get(resetToken);
  if (!entry || entry.expiresAt < Date.now()) {
    resetStore.delete(resetToken);
    const err = new Error('Verification session has expired. Please request a new code.');
    err.status = 400;
    throw err;
  }

  if (entry.attempts >= MAX_OTP_ATTEMPTS) {
    resetStore.delete(resetToken);
    auditLog('password_reset_otp_lockout', { userId: entry.userId, ip: clientIp }, 'warn');
    const err = new Error('Too many invalid verification codes. Please request a new code.');
    err.status = 429;
    throw err;
  }

  if (!verifySecretCode(code, entry.codeHash)) {
    entry.attempts += 1;
    if (entry.attempts >= MAX_OTP_ATTEMPTS) {
      resetStore.delete(resetToken);
      auditLog('password_reset_otp_lockout', { userId: entry.userId, ip: clientIp }, 'warn');
      const err = new Error('Too many invalid verification codes. Please request a new code.');
      err.status = 429;
      throw err;
    }
    auditLog('password_reset_otp_failed', { userId: entry.userId, attempts: entry.attempts, ip: clientIp }, 'warn');
    const err = new Error('Invalid 6-digit verification code. Please check your email and try again.');
    err.status = 400;
    throw err;
  }

  entry.verified = true;
  return { ok: true, message: 'Verification successful. Please enter your new password.' };
}

async function resetPassword(resetToken, newPassword, clientIp = '') {
  if (clientIp && limited('resetfinip:' + clientIp, 10, 900000)) {
    const err = new Error('Too many password reset attempts. Please try again later.');
    err.status = 429;
    throw err;
  }

  const entry = resetStore.get(resetToken);
  if (!entry || !entry.verified || entry.expiresAt < Date.now()) {
    const err = new Error('Reset session has expired or is invalid. Please request a new verification code.');
    err.status = 400;
    throw err;
  }

  if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 128) {
    const err = new Error('New password must have between 8 and 128 characters.');
    err.status = 400;
    throw err;
  }

  const hash = await hashPassword(newPassword);
  await prisma.user.update({
    where: { id: entry.userId },
    data: {
      password_hash: hash,
      must_change_password: false
    }
  });

  revokeUserTokens(entry.userId, Date.now());
  resetStore.delete(resetToken);
  auditLog('password_reset_completed', { userId: entry.userId, ip: clientIp }, 'info');

  return {
    ok: true,
    message: 'Your password has been successfully updated! You can now sign in.'
  };
}

module.exports = {
  login,
  register,
  refreshSession,
  logout,
  changePassword,
  getMe,
  updateProfile,
  requestResetCode,
  verifyResetCode,
  resetPassword
};
