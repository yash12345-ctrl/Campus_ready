'use strict';
const crypto = require('crypto');
const os = require('os');
const path = require('path');
const { Worker } = require('worker_threads');
const bcrypt = require('bcryptjs');
const { DATA_ENCRYPTION_KEY, SESSION_SECRET, IS_PROD } = require('../config/env');

const ENC_PREFIX = 'enc:v1:';
const SCRYPT_PREFIX = 'scrypt:v1:';
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 };
const SCRYPT_KEYLEN = 64;
const BCRYPT_ROUNDS = 12;
const USER_ENCRYPTED_FIELDS = ['display_name', 'email', 'phone', 'college'];

// Lazy persistent worker-thread pool for legacy bcrypt verification so it never blocks Node's event loop
const WORKER_POOL_SIZE = Math.min(6, Math.max(2, os.cpus().length - 1));
const bcryptWorkers = [];
let bcryptWorkerCursor = 0;
let bcryptReqSeq = 1;

function getBcryptWorker() {
  if (bcryptWorkers.length < WORKER_POOL_SIZE) {
    const workerPath = path.join(__dirname, 'bcrypt.worker.js');
    const pending = new Map();
    const worker = new Worker(workerPath);
    worker.unref();
    worker.on('message', ({ id, ok, result, error }) => {
      const job = pending.get(id);
      if (!job) return;
      pending.delete(id);
      if (pending.size === 0) worker.unref();
      if (ok) job.resolve(result);
      else job.reject(new Error(error || 'bcrypt worker error'));
    });
    worker.on('error', (err) => {
      for (const [, job] of pending) job.reject(err);
      pending.clear();
      worker.unref();
    });
    const entry = { worker, pending };
    bcryptWorkers.push(entry);
    return entry;
  }
  const entry = bcryptWorkers[bcryptWorkerCursor % bcryptWorkers.length];
  bcryptWorkerCursor = (bcryptWorkerCursor + 1) % bcryptWorkers.length;
  return entry;
}

function bcryptCompareAsync(plainPassword, passwordHash) {
  try {
    const { worker, pending } = getBcryptWorker();
    const id = bcryptReqSeq++;
    worker.ref();
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      worker.postMessage({ id, op: 'compare', password: plainPassword, hash: passwordHash });
    });
  } catch {
    return bcrypt.compare(String(plainPassword), String(passwordHash));
  }
}

function deriveKey(purpose) {
  const raw = (DATA_ENCRYPTION_KEY || '').trim();
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    const master = Buffer.from(raw, 'hex');
    return crypto.createHmac('sha256', master).update(purpose).digest();
  }
  if (IS_PROD) {
    throw new Error('FATAL: Valid 64-hex DATA_ENCRYPTION_KEY is required in production.');
  }
  const fallbackSecret = raw || SESSION_SECRET || 'dev-fallback-key';
  return crypto.createHmac('sha256', fallbackSecret).update(purpose).digest();
}

function deriveLegacyFallbackKey(purpose) {
  const raw = (DATA_ENCRYPTION_KEY || '').trim();
  if (/^[0-9a-fA-F]{64}$/.test(raw)) return null;
  const fallbackSecret = raw || SESSION_SECRET || 'dev-fallback-key';
  return crypto.createHash('sha256').update(`${purpose}:${fallbackSecret}`).digest();
}

const AES_KEY = deriveKey('campusready:aes-256-gcm:v1');
const LEGACY_AES_KEY = deriveLegacyFallbackKey('campusready:aes-256-gcm:v1');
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

  const iv = Buffer.from(parts[0], 'base64url');
  const tag = Buffer.from(parts[1], 'base64url');
  const ciphertext = Buffer.from(parts[2], 'base64url');

  const tryKey = (key) => {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  };

  try {
    return tryKey(AES_KEY);
  } catch (err) {
    if (LEGACY_AES_KEY) {
      try {
        return tryKey(LEGACY_AES_KEY);
      } catch {}
    }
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
 * One-way password hashing using Node's native multi-threaded OpenSSL scrypt
 * (non-blocking on the event loop and OWASP-recommended).
 */
async function hashPassword(plainPassword) {
  const salt = crypto.randomBytes(16);
  const derived = await new Promise((resolve, reject) => {
    crypto.scrypt(String(plainPassword), salt, SCRYPT_KEYLEN, SCRYPT_PARAMS, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `${SCRYPT_PREFIX}${salt.toString('base64url')}:${derived.toString('base64url')}`;
}

function needsPasswordRehash(passwordHash) {
  return typeof passwordHash === 'string' && !passwordHash.startsWith(SCRYPT_PREFIX);
}

async function verifyPassword(plainPassword, passwordHash) {
  if (!plainPassword || !passwordHash) return false;
  const hashStr = String(passwordHash);

  if (hashStr.startsWith(SCRYPT_PREFIX)) {
    const parts = hashStr.slice(SCRYPT_PREFIX.length).split(':');
    if (parts.length !== 2) return false;
    const salt = Buffer.from(parts[0], 'base64url');
    const expected = Buffer.from(parts[1], 'base64url');
    const actual = await new Promise((resolve, reject) => {
      crypto.scrypt(String(plainPassword), salt, expected.length, SCRYPT_PARAMS, (err, key) => {
        if (err) reject(err);
        else resolve(key);
      });
    });
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  }

  // Legacy bcrypt ($2a$/$2b$/$2y$) verified off the event loop via worker_threads pool
  return bcryptCompareAsync(String(plainPassword), hashStr);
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
  needsPasswordRehash,
  hashSecretCode,
  verifySecretCode,
  encryptUserWriteData,
  decryptResultDeep
};
