'use strict';

function clientIp(req) {
  // Rely on Express's req.ip (which safely honors app.set('trust proxy', 1))
  // rather than blindly trusting a client-spoofable raw X-Forwarded-For header.
  const raw = req?.ip || req?.socket?.remoteAddress || '';
  return String(raw).trim().replace(/^::ffff:/, '');
}

function ipToLong(ip) {
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => isNaN(n) || n < 0 || n > 255)) return null;
  return ((p[0] << 24) >>> 0) + ((p[1] << 16) >>> 0) + ((p[2] << 8) >>> 0) + p[3];
}

function escapeRegexLiteral(str) {
  return str.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
}

function ipMatches(ip, pattern) {
  ip = (ip || '').trim();
  pattern = (pattern || '').trim();
  if (!ip || !pattern) return false;
  if (pattern === ip) return true;
  if (pattern.includes('*')) {
    const escaped = escapeRegexLiteral(pattern).replace(/\*/g, '[0-9]{1,3}');
    const rx = new RegExp(`^${escaped}$`);
    return rx.test(ip);
  }
  if (pattern.includes('/')) {
    const [net, bitsStr] = pattern.split('/');
    const bits = Number(bitsStr);
    const ipL = ipToLong(ip), netL = ipToLong(net);
    if (ipL === null || netL === null || isNaN(bits) || bits < 0 || bits > 32) return false;
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return (ipL & mask) === (netL & mask);
  }
  return false;
}

module.exports = {
  clientIp,
  ipMatches
};
