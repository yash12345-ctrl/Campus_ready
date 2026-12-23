'use strict';
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });

const PORT = Number(process.env.PORT || 3000);
const DATABASE_URL = process.env.DATABASE_URL;
const SESSION_SECRET = process.env.SESSION_SECRET || 'dev-secret-key-at-least-32-characters-long';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';
const DATA_ENCRYPTION_KEY = process.env.DATA_ENCRYPTION_KEY || '';
const APP_TIMEZONE = process.env.APP_TIMEZONE || 'Asia/Kolkata';
const DAILY_COMPILE_LIMIT = Number(process.env.DAILY_COMPILE_LIMIT || 250);
const JUDGE0_URL = process.env.JUDGE0_URL || '';
const PISTON_URL = process.env.PISTON_URL || '';
const COMPILERS = process.env.COMPILERS || '';

module.exports = {
  PORT,
  DATABASE_URL,
  SESSION_SECRET,
  JWT_EXPIRES_IN,
  DATA_ENCRYPTION_KEY,
  APP_TIMEZONE,
  DAILY_COMPILE_LIMIT,
  JUDGE0_URL,
  PISTON_URL,
  COMPILERS
};
