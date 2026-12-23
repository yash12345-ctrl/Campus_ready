'use strict';
const crypto = require('crypto');
const prisma = require('../../db/prisma');
const jwt = require('jsonwebtoken');
const { SESSION_SECRET, JWT_EXPIRES_IN } = require('../../config/env');
const { validRegNo } = require('../../utils/validators');
const { hits, limited } = require('../../middlewares/rateLimiter');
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

function signSessionToken(u) {
  return jwt.sign(
    { id: u.id, reg_no: u.reg_no, role: u.role, cls: u.class_id ?? null },
    SESSION_SECRET,
    { expiresIn: JWT_EXPIRES_IN, algorithm: 'HS256' }
  );
}

const resetStore = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [key, val] of resetStore.entries()) {
    if (val.expiresAt < now) resetStore.delete(key);
  }
}, 5 * 60 * 1000).unref();

async function login(regNo, password, clientIp) {
  if (!validRegNo(regNo) || typeof password !== 'string') {
    const err = new Error('Invalid credentials');
    err.status = 400;
    throw err;
  }

  const k1 = 'login:' + regNo.toLowerCase();
  const k2 = 'loginip:' + clientIp;
  if ((hits.get(k1)?.n || 0) >= 8 || (hits.get(k2)?.n || 0) >= 30) {
    const err = new Error('Too many failed attempts. Try again in 15 minutes.');
    err.status = 429;
    throw err;
  }

  const u = await prisma.user.findUnique({
    where: { reg_no: regNo }
  });

  if (u && u.active === false) {
    const err = new Error('This account is disabled. Contact your faculty.');
    err.status = 403;
    throw err;
  }

  if (!u || !(await verifyPassword(password, u.password_hash))) {
    limited(k1, 1e9, 900000);
    limited(k2, 1e9, 900000);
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

  const token = signSessionToken(u);

  return {
    token,
    user: {
      reg_no: u.reg_no,
      display_name: u.display_name,
      role: u.role,
      must_change_password: u.must_change_password
    }
  };
}

async function changePassword(userId, currentPassword, newPassword) {
  if (typeof newPassword !== 'string' || newPassword.length < 10 || newPassword.length > 128) {
    const err = new Error('New password must have 10–128 characters');
    err.status = 400;
    throw err;
  }

  const u = await prisma.user.findUnique({ where: { id: userId } });
  if (!u || typeof currentPassword !== 'string' || !(await verifyPassword(currentPassword, u.password_hash))) {
    const err = new Error('Incorrect current password');
    err.status = 403;
    throw err;
  }

  const newHash = await hashPassword(newPassword);
  await prisma.user.update({
    where: { id: userId },
    data: { password_hash: newHash, must_change_password: false }
  });

  return { ok: true };
}

async function refreshSession(userId) {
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

  const token = signSessionToken(u);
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

async function register(data) {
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

  if (!cleanName || cleanName.length < 2) {
    const err = new Error('Please enter your full name (at least 2 characters).');
    err.status = 400;
    throw err;
  }

  if (!password || typeof password !== 'string' || password.length < 6) {
    const err = new Error('Password must be at least 6 characters.');
    err.status = 400;
    throw err;
  }

  if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    const err = new Error('Please enter a valid email address.');
    err.status = 400;
    throw err;
  }

  // Check if reg_no already exists
  const existingUser = await prisma.user.findUnique({
    where: { reg_no: cleanRegNo }
  });
  if (existingUser) {
    const err = new Error(`An account with registration number ${cleanRegNo} already exists.`);
    err.status = 409;
    throw err;
  }

  // Check if email already taken (via HMAC-SHA256 blind index)
  if (cleanEmail) {
    const existingEmail = await prisma.user.findFirst({
      where: { email_hash: hashEmail(cleanEmail) },
      select: { id: true }
    });
    if (existingEmail) {
      const err = new Error('An account with this email address already exists.');
      err.status = 409;
      throw err;
    }
  }

  // Find or create matching Class if college / year / section are provided
  let classId = null;
  if (cleanCollege || cleanSection || numYear) {
    const classCode = `${cleanCollege.replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase() || 'COL'}-${numYear || 1}-${cleanSection || 'GEN'}`;
    let cls = await prisma.class.findUnique({ where: { code: classCode } });
    if (!cls) {
      cls = await prisma.class.create({
        data: {
          code: classCode,
          name: `${cleanCollege || 'Campus'} - Y${numYear || 1} Sec ${cleanSection || 'General'}`,
          institution: cleanCollege || 'Institution',
          year: numYear || 1,
          sec: cleanSection || 'A'
        }
      }).catch(() => null);
    }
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

async function requestResetCode(email, phone) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPhoneDigits = String(phone || '').replace(/\D/g, '');

  if (!cleanEmail || !cleanPhoneDigits) {
    const err = new Error('Please enter both your registered email and mobile number.');
    err.status = 400;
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

  if (!matchedUser) {
    const err = new Error('No registered account was found matching this email and phone number.');
    err.status = 404;
    throw err;
  }

  const code = Math.floor(100000 + Math.random() * 900000).toString();
  const resetToken = crypto.randomUUID();

  resetStore.set(resetToken, {
    userId: matchedUser.id,
    codeHash: hashSecretCode(code),
    verified: false,
    expiresAt: Date.now() + 10 * 60 * 1000 // 10 minutes
  });

  // Dispatch real email to user's registered inbox
  await sendPasswordResetEmail(matchedUser.email, code, matchedUser.display_name).catch((err) => {
    console.error('[MAILER FAILED]', err.message);
  });

  return {
    ok: true,
    message: `Verification code sent to ${matchedUser.email}. Please check your inbox.`,
    reset_token: resetToken
  };
}

async function verifyResetCode(resetToken, code) {
  const entry = resetStore.get(resetToken);
  if (!entry || entry.expiresAt < Date.now()) {
    const err = new Error('Verification session has expired. Please request a new code.');
    err.status = 400;
    throw err;
  }

  if (!verifySecretCode(code, entry.codeHash)) {
    const err = new Error('Invalid 6-digit verification code. Please check your email and try again.');
    err.status = 400;
    throw err;
  }

  entry.verified = true;
  return { ok: true, message: 'Verification successful. Please enter your new password.' };
}

async function resetPassword(resetToken, newPassword) {
  const entry = resetStore.get(resetToken);
  if (!entry || !entry.verified || entry.expiresAt < Date.now()) {
    const err = new Error('Reset session has expired or is invalid. Please request a new verification code.');
    err.status = 400;
    throw err;
  }

  if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 6) {
    const err = new Error('New password must have at least 6 characters.');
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

  resetStore.delete(resetToken);

  return {
    ok: true,
    message: 'Your password has been successfully updated! You can now sign in.'
  };
}

module.exports = {
  login,
  register,
  refreshSession,
  changePassword,
  getMe,
  updateProfile,
  requestResetCode,
  verifyResetCode,
  resetPassword
};
