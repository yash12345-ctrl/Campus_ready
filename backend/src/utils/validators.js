'use strict';

const isUuid = (x) => /^[a-f0-9-]{36}$/i.test(String(x));
const validRegNo = (x) => typeof x === 'string' && /^[A-Za-z0-9_-]{3,40}$/.test(x);
const today = (tz = 'Asia/Kolkata') => new Date().toLocaleDateString('en-CA', { timeZone: tz });

module.exports = {
  isUuid,
  validRegNo,
  today
};
