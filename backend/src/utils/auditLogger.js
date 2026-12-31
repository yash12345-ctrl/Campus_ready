'use strict';

const REDACTED_KEYS = new Set([
  'password',
  'current_password',
  'new_password',
  'password_hash',
  'token',
  'reset_token',
  'code',
  'otp',
  'authorization',
  'secret'
]);

function sanitizeMeta(meta) {
  if (!meta || typeof meta !== 'object') return {};
  const out = {};
  for (const [k, v] of Object.entries(meta)) {
    if (REDACTED_KEYS.has(k.toLowerCase())) {
      out[k] = '[REDACTED]';
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

/**
 * Emit structured JSON security audit log entries for SIEM/log aggregation.
 */
function auditLog(event, meta = {}, level = 'info') {
  const entry = {
    ts: new Date().toISOString(),
    channel: 'security_audit',
    level,
    event: String(event),
    ...sanitizeMeta(meta)
  };
  const line = JSON.stringify(entry);
  if (level === 'error' || level === 'warn') {
    console.warn(line);
  } else {
    console.info(line);
  }
  return entry;
}

module.exports = {
  auditLog,
  sanitizeMeta
};
