'use strict';
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { DATA_ENCRYPTION_KEY, SESSION_SECRET } = require('../config/env');

const ENC_PREFIX = 'enc:v1:';
const BCRYPT_ROUNDS = 12;
const USER_ENCRYPTED_FIELDS = ['display_name', 'email', 'phone', 'college'];

function deriveKey(purpose) {
  const raw = (DATA_ENCRYPTION_KEY || '').trim();
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    const master = Buffer.from(raw, 'hex');
    return crypto.createHmac('sha256', master).update(purpose).digest();
  }
  const fallbackSecret = raw || SESSION_SECRET || 'dev-fallback-key';
  return crypto.createHash('sha256').update(`${purpose}:${fallbackSecret}`).digest();
}

const AES_KEY = deriveKey('campusready:aes-256-gcm:v1');
const HMAC_KEY = deriveKey('campusready:hmac-blind-index:v1');

function isEncrypted(value) {
  return typeof value === 'string' && value.startsWith(ENC_PREFIX);
}

/**
 * Encrypt a plaintext string using AES-256-GCM with a unique random 96-bit IV.
 * Idempotent: returns null/empty as-is and will not double-encrypt enc:v1: values.
 */
function encryptField(value) {
  if (value === null || value === undefined || value === '') return value;
  const str = String(value);
  if (isEncrypted(str)) return str;

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', AES_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(str, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${ENC_PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

/**
 * Decrypt an AES-256-GCM encrypted string.
 * Gracefully passes through unencrypted legacy values without crashing.
 */
function decryptField(value) {
  if (value === null || value === undefined || value === '') return value;
  const str = String(value);
  if (!isEncrypted(str)) return str;

  const parts = str.slice(ENC_PREFIX.length).split(':');
  if (parts.length !== 3) return str;

  try {
    const iv = Buffer.from(parts[0], 'base64url');
    const tag = Buffer.from(parts[1], 'base64url');
    const ciphertext = Buffer.from(parts[2], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', AES_KEY, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch (err) {
    console.error('[crypto] Failed to decrypt field (key mismatch or tampered ciphertext):', err.message);
    return '[Encrypted]';
  }
}

/**
 * Deterministic HMAC-SHA256 blind index for exact email lookups without storing plaintext email.
 */
function hashEmail(email) {
  if (!email) return null;
  const normalized = String(email).trim().toLowerCase();
  if (!normalized) return null;
  return crypto.createHmac('sha256', HMAC_KEY).update(`email:${normalized}`).digest('hex');
}

/**
 * Deterministic HMAC-SHA256 blind index for normalized phone lookups (last 10 digits if >=10).
 */
function hashPhone(phone) {
  if (!phone) return null;
  const digits = String(phone).replace(/\D/g, '');
  if (!digits) return null;
  const normalized = digits.length >= 10 ? digits.slice(-10) : digits;
  return crypto.createHmac('sha256', HMAC_KEY).update(`phone:${normalized}`).digest('hex');
}

/**
 * One-way password hashing with bcrypt (cost factor 12).
 */
async function hashPassword(plainPassword) {
  return bcrypt.hash(String(plainPassword), BCRYPT_ROUNDS);
}

async function verifyPassword(plainPassword, passwordHash) {
  if (!plainPassword || !passwordHash) return false;
  return bcrypt.compare(String(plainPassword), String(passwordHash));
}

/**
 * Constant-time SHA-256 hashing/verification for short-lived OTP codes.
 */
function hashSecretCode(code) {
  return crypto.createHmac('sha256', HMAC_KEY).update(`otp:${String(code).trim()}`).digest('hex');
}

function verifySecretCode(code, expectedHex) {
  if (!code || !expectedHex) return false;
  const actual = Buffer.from(hashSecretCode(code), 'hex');
  const expected = Buffer.from(String(expectedHex), 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

/**
 * Encrypt sensitive fields & attach HMAC blind indexes on a User write payload.
 */
function encryptUserWriteData(data) {
  if (!data || typeof data !== 'object') return data;
  const out = { ...data };

  if (Object.prototype.hasOwnProperty.call(out, 'email')) {
    const rawEmail = out.email;
    if (rawEmail === null || rawEmail === '') {
      out.email = null;
      out.email_hash = null;
    } else if (typeof rawEmail === 'string') {
      const plain = isEncrypted(rawEmail) ? decryptField(rawEmail) : rawEmail.trim().toLowerCase();
      out.email_hash = hashEmail(plain);
      out.email = encryptField(plain);
    }
  }

  if (Object.prototype.hasOwnProperty.call(out, 'phone')) {
    const rawPhone = out.phone;
    if (rawPhone === null || rawPhone === '') {
      out.phone = null;
      out.phone_hash = null;
    } else if (typeof rawPhone === 'string') {
      const plain = isEncrypted(rawPhone) ? decryptField(rawPhone) : rawPhone.trim();
      out.phone_hash = hashPhone(plain);
      out.phone = encryptField(plain);
    }
  }

  if (Object.prototype.hasOwnProperty.call(out, 'display_name') && typeof out.display_name === 'string') {
    out.display_name = out.display_name === '' ? '' : encryptField(out.display_name);
  }

  if (Object.prototype.hasOwnProperty.call(out, 'college')) {
    if (out.college === null || out.college === '') {
      out.college = null;
    } else if (typeof out.college === 'string') {
      out.college = encryptField(out.college);
    }
  }

  return out;
}

/**
 * Recursively decrypt encrypted user fields on returned Prisma results (including nested author/user relations).
 */
function decryptResultDeep(node, seen = new WeakSet()) {
  if (!node || typeof node !== 'object') return node;
  if (node instanceof Date || Buffer.isBuffer(node)) return node;
  if (seen.has(node)) return node;
  seen.add(node);

  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      decryptResultDeep(node[i], seen);
    }
    return node;
  }

  for (const field of USER_ENCRYPTED_FIELDS) {
    if (typeof node[field] === 'string' && isEncrypted(node[field])) {
      node[field] = decryptField(node[field]);
    }
  }

  for (const key of Object.keys(node)) {
    const val = node[key];
    if (val && typeof val === 'object') {
      decryptResultDeep(val, seen);
    }
  }

  return node;
}

module.exports = {
  ENC_PREFIX,
  BCRYPT_ROUNDS,
  USER_ENCRYPTED_FIELDS,
  isEncrypted,
  encryptField,
  decryptField,
  hashEmail,
  hashPhone,
  hashPassword,
  verifyPassword,
  hashSecretCode,
  verifySecretCode,
  encryptUserWriteData,
  decryptResultDeep
};
