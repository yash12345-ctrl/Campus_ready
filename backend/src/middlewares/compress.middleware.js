'use strict';
const zlib = require('zlib');

const COMPRESSIBLE_RE =
  /^(text\/|application\/(json|javascript|ecmascript|xml|wasm)|image\/svg\+xml)/i;
const MIN_BYTES = 1024;

/**
 * Lightweight zero-dependency gzip/brotli response compression middleware.
 * Safely skips HEAD, 204/304, range requests, tiny payloads, and already-encoded responses.
 */
function compressMiddleware(req, res, next) {
  if (req.method === 'HEAD' || req.headers.range) return next();

  const ae = String(req.headers['accept-encoding'] || '');
  const encoding = /\bbr\b/i.test(ae) ? 'br' : /\bgzip\b/i.test(ae) ? 'gzip' : null;
  if (!encoding) return next();

  res.vary('Accept-Encoding');

  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);
  const origWriteHead = res.writeHead.bind(res);
  const origOn = res.on.bind(res);

  let stream = null;
  let decided = false;
  let ended = false;
  let emittingDrain = false;

  const finishRaw = () => {
    if (ended) return;
    ended = true;
    origEnd();
  };

  const shouldCompress = () => {
    if (res.statusCode < 200 || res.statusCode === 204 || res.statusCode === 304) return false;
    if (res.getHeader('Content-Encoding')) return false;
    const ct = String(res.getHeader('Content-Type') || '');
    if (!COMPRESSIBLE_RE.test(ct)) return false;
    const len = Number(res.getHeader('Content-Length'));
    if (!Number.isNaN(len) && len > 0 && len < MIN_BYTES) return false;
    return true;
  };

  const initStream = (singleEndChunk) => {
    decided = true;
    if (!shouldCompress()) return false;

    // If Content-Length wasn't set and entire response is a single tiny chunk, skip compression
    if (
      singleEndChunk !== undefined &&
      !res.getHeader('Content-Length') &&
      Buffer.byteLength(singleEndChunk) < MIN_BYTES
    ) {
      return false;
    }

    res.removeHeader('Content-Length');
    res.setHeader('Content-Encoding', encoding);

    stream =
      encoding === 'br'
        ? zlib.createBrotliCompress({
            params: {
              [zlib.constants.BROTLI_PARAM_QUALITY]: 4
            }
          })
        : zlib.createGzip({ level: 6 });

    stream.on('data', (chunk) => {
      if (origWrite(chunk) === false) {
        stream.pause();
      }
    });

    // Forward upstream backpressure drain to callers piping into `res` (e.g. express.static)
    stream.on('drain', () => {
      emittingDrain = true;
      try {
        res.emit('drain');
      } finally {
        emittingDrain = false;
      }
    });

    // Resume compressor when downstream HTTP socket drains
    origOn('drain', () => {
      if (!emittingDrain && stream) {
        stream.resume();
      }
    });

    stream.on('end', finishRaw);
    stream.on('error', finishRaw);

    origOn('close', () => {
      if (stream && !res.writableEnded) {
        stream.destroy();
      }
    });

    return true;
  };

  res.writeHead = function writeHead(statusCode, reasonPhrase, headers) {
    let hdrs = headers;
    if (typeof reasonPhrase === 'object' && reasonPhrase !== null) {
      hdrs = reasonPhrase;
      reasonPhrase = undefined;
    }
    if (hdrs) {
      for (const [k, v] of Object.entries(hdrs)) {
        res.setHeader(k, v);
      }
    }
    res.statusCode = statusCode;
    if (!decided) {
      initStream();
    }
    return reasonPhrase !== undefined
      ? origWriteHead(statusCode, reasonPhrase)
      : origWriteHead(statusCode);
  };

  res.write = function write(chunk, enc, cb) {
    if (!decided) initStream();
    if (stream) return stream.write(chunk, enc, cb);
    return origWrite(chunk, enc, cb);
  };

  res.end = function end(chunk, enc, cb) {
    if (typeof chunk === 'function') {
      cb = chunk;
      chunk = undefined;
      enc = undefined;
    } else if (typeof enc === 'function') {
      cb = enc;
      enc = undefined;
    }

    if (!decided) {
      if (chunk !== undefined && chunk !== null) {
        initStream(chunk);
      } else {
        decided = true;
      }
    }

    if (stream) {
      if (cb) origOn('finish', cb);
      return chunk !== undefined && chunk !== null
        ? stream.end(chunk, enc)
        : stream.end();
    }

    ended = true;
    return origEnd(chunk, enc, cb);
  };

  next();
}

module.exports = compressMiddleware;
