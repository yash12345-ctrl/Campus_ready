'use strict';
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });

const NODE_ENV = process.env.NODE_ENV || 'development';
const IS_PROD = NODE_ENV === 'production';
const DEV_DEFAULT_SECRET = 'dev-secret-key-at-least-32-characters-long';

const PORT = Number(process.env.PORT || 3000);
const DATABASE_URL = process.env.DATABASE_URL;
const SESSION_SECRET = process.env.SESSION_SECRET || (IS_PROD ? '' : DEV_DEFAULT_SECRET);
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';
const DATA_ENCRYPTION_KEY = process.env.DATA_ENCRYPTION_KEY || '';
const APP_TIMEZONE = process.env.APP_TIMEZONE || 'Asia/Kolkata';
const DAILY_COMPILE_LIMIT = Number(process.env.DAILY_COMPILE_LIMIT || 250);
const JUDGE0_URL = process.env.JUDGE0_URL || '';
const PISTON_URL = process.env.PISTON_URL || '';
const COMPILERS = process.env.COMPILERS || '';
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const ALLOW_LOCAL_COMPILER =
  process.env.ALLOW_LOCAL_COMPILER !== undefined
    ? process.env.ALLOW_LOCAL_COMPILER === '1'
    : !IS_PROD && process.env.LOCAL_COMPILER !== '0';

function assertProductionSecrets() {
  if (!IS_PROD) return;
  if (!SESSION_SECRET || SESSION_SECRET === DEV_DEFAULT_SECRET || SESSION_SECRET.length < 32) {
    throw new Error('FATAL: SESSION_SECRET must be explicitly set (>= 32 chars) in production.');
  }
  if (!/^[0-9a-fA-F]{64}$/.test((DATA_ENCRYPTION_KEY || '').trim())) {
    throw new Error('FATAL: DATA_ENCRYPTION_KEY must be a 64-character hex string in production.');
  }
}

assertProductionSecrets();

module.exports = {
  NODE_ENV,
  IS_PROD,
  PORT,
  DATABASE_URL,
  SESSION_SECRET,
  JWT_EXPIRES_IN,
  DATA_ENCRYPTION_KEY,
  APP_TIMEZONE,
  DAILY_COMPILE_LIMIT,
  JUDGE0_URL,
  PISTON_URL,
  COMPILERS,
  ALLOWED_ORIGINS,
  ALLOW_LOCAL_COMPILER,
  assertProductionSecrets
};
