'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const prisma = require('../../db/prisma');

const RECORDINGS_DIR = path.resolve(__dirname, '../../../uploads/exam-recordings');
const MAX_RECORDING_BYTES_PER_ATTEMPT = Number(process.env.EXAM_RECORDING_MAX_ATTEMPT_MB || 40) * 1024 * 1024;
const MAX_TOTAL_RECORDINGS_BYTES = Number(process.env.EXAM_RECORDINGS_MAX_TOTAL_MB || 4096) * 1024 * 1024;
const LIVE_FRAME_TTL_MS = 5 * 60 * 1000;
const MAX_LIVE_FRAMES = 2500;
const DB_SNAPSHOT_PERSIST_INTERVAL_MS = 60 * 1000; // Persist snapshot to Postgres at most once per 60s

// =========================================================================
// 1. BOUNDED IN-MEMORY LIVE FRAME STORE (Zero PostgreSQL write pressure!)
// =========================================================================
const liveFrames = new Map(); // attemptId -> { image, at, lastDbPersistAt }

function setLiveFrame(attemptId, image) {
  const key = Number(attemptId);
  const now = Date.now();
  const prev = liveFrames.get(key);
  if (!prev && liveFrames.size >= MAX_LIVE_FRAMES) {
    const oldestKey = liveFrames.keys().next().value;
    if (oldestKey !== undefined) liveFrames.delete(oldestKey);
  }
  const shouldPersistDb = !prev || now - prev.lastDbPersistAt >= DB_SNAPSHOT_PERSIST_INTERVAL_MS;
  liveFrames.set(key, {
    image,
    at: now,
    lastDbPersistAt: shouldPersistDb ? now : prev.lastDbPersistAt
  });
  return { shouldPersistDb, at: new Date(now) };
}

function getLiveFrame(attemptId) {
  const entry = liveFrames.get(Number(attemptId));
  if (!entry) return null;
  if (Date.now() - entry.at > LIVE_FRAME_TTL_MS) {
    liveFrames.delete(Number(attemptId));
    return null;
  }
  return { image: entry.image, at: new Date(entry.at) };
}

function clearLiveFrame(attemptId) {
  liveFrames.delete(Number(attemptId));
}

// Sweep stale live frames every 2 minutes
setInterval(() => {
  const cutoff = Date.now() - LIVE_FRAME_TTL_MS;
  for (const [k, v] of liveFrames.entries()) {
    if (v.at < cutoff) liveFrames.delete(k);
  }
}, 120_000).unref();

// =========================================================================
// 2. DISK QUOTA GUARD (Prevents disk-full crashes during large exams)
// =========================================================================
async function enforceDiskBudget() {
  try {
    if (!fs.existsSync(RECORDINGS_DIR)) return;
    const names = await fs.promises.readdir(RECORDINGS_DIR);
    const stats = [];
    let totalBytes = 0;
    for (const name of names) {
      if (name.endsWith('.tmp.webm')) continue;
      const fp = path.join(RECORDINGS_DIR, name);
      try {
        const st = await fs.promises.stat(fp);
        if (st.isFile()) {
          totalBytes += st.size;
          stats.push({ name, fp, size: st.size, mtimeMs: st.mtimeMs });
        }
      } catch {
        // ignore race
      }
    }
    if (totalBytes <= MAX_TOTAL_RECORDINGS_BYTES) return;
    // Evict oldest recordings first until below 85% of budget
    const target = Math.floor(MAX_TOTAL_RECORDINGS_BYTES * 0.85);
    stats.sort((a, b) => a.mtimeMs - b.mtimeMs);
    for (const item of stats) {
      if (totalBytes <= target) break;
      await fs.promises.unlink(item.fp).catch(() => {});
      totalBytes -= item.size;
    }
  } catch {
    // non-fatal
  }
}

// =========================================================================
// 3. SINGLE-WORKER BACKGROUND FFMPEG COMPRESSION QUEUE
//    Strict concurrency = 1, single CPU thread -> 200 simultaneous submits
//    never spike CPU or crash Node.js!
// =========================================================================
const compressionQueue = [];
const queuedAttemptIds = new Set();
let compressionRunning = false;

function runFfmpegCompress(inputPath, outputPath) {
  return new Promise((resolve, reject) => {
    // Ultra-compact proctoring profile: 320px wide, 6 fps, VP8 CRF 38 (max 80 kbps) + 16 kbps mono Opus
    const args = [
      '-y',
      '-hide_banner',
      '-loglevel', 'error',
      '-threads', '1',
      '-i', inputPath,
      '-vf', "scale='min(320,iw)':-2,fps=6",
      '-c:v', 'libvpx',
      '-crf', '38',
      '-b:v', '80k',
      '-maxrate', '96k',
      '-bufsize', '192k',
      '-deadline', 'realtime',
      '-cpu-used', '8',
      '-c:a', 'libopus',
      '-b:a', '16k',
      '-ac', '1',
      '-f', 'webm',
      outputPath
    ];

    const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    const killTimer = setTimeout(() => {
      try { proc.kill('SIGKILL'); } catch {}
    }, 120_000);

    proc.stderr.on('data', (d) => {
      if (stderr.length < 1000) stderr += d.toString();
    });
    proc.on('error', (err) => {
      clearTimeout(killTimer);
      reject(err);
    });
    proc.on('close', (code) => {
      clearTimeout(killTimer);
      if (code === 0) resolve();
      else reject(new Error(stderr.trim() || `ffmpeg exited with code ${code}`));
    });
  });
}

async function compressAttemptRecordingNow(attemptId) {
  const id = Number(attemptId);
  const attempt = await prisma.examAttempt.findUnique({
    where: { id },
    select: { id: true, recording_path: true, recording_bytes: true }
  });
  if (!attempt?.recording_path) return { skipped: true, reason: 'no_recording' };

  const safeBase = path.basename(attempt.recording_path);
  const fullPath = path.join(RECORDINGS_DIR, safeBase);
  if (!fs.existsSync(fullPath)) return { skipped: true, reason: 'file_missing' };

  const origStat = await fs.promises.stat(fullPath);
  if (origStat.size < 25 * 1024) {
    return { skipped: true, reason: 'already_tiny', bytes: origStat.size };
  }

  const tmpPath = `${fullPath}.compressed.tmp.webm`;
  try {
    await runFfmpegCompress(fullPath, tmpPath);
    const compStat = await fs.promises.stat(tmpPath);
    if (compStat.size > 1024 && compStat.size < origStat.size) {
      await fs.promises.rename(tmpPath, fullPath);
      await prisma.examAttempt.update({
        where: { id: attempt.id },
        data: { recording_bytes: compStat.size, recording_mime: 'video/webm' }
      });
      await enforceDiskBudget();
      return {
        compressed: true,
        beforeBytes: origStat.size,
        afterBytes: compStat.size,
        savedPct: Math.round(((origStat.size - compStat.size) / origStat.size) * 100)
      };
    }
    await fs.promises.unlink(tmpPath).catch(() => {});
    return { compressed: false, beforeBytes: origStat.size, afterBytes: origStat.size };
  } catch (err) {
    await fs.promises.unlink(tmpPath).catch(() => {});
    console.warn(`[video-compress] attempt ${id} skipped:`, err.message);
    return { compressed: false, error: err.message };
  }
}

async function processQueue() {
  if (compressionRunning) return;
  compressionRunning = true;
  try {
    while (compressionQueue.length > 0) {
      const nextId = compressionQueue.shift();
      queuedAttemptIds.delete(nextId);
      await compressAttemptRecordingNow(nextId);
    }
  } finally {
    compressionRunning = false;
  }
}

function enqueueRecordingCompression(attemptId) {
  const id = Number(attemptId);
  if (!Number.isInteger(id) || id <= 0) return;
  if (queuedAttemptIds.has(id)) return;
  queuedAttemptIds.add(id);
  compressionQueue.push(id);
  // Delay 4s so final client flush chunk lands before ffmpeg starts
  setTimeout(() => {
    void processQueue();
  }, 4000).unref();
}

function getCompressionQueueStatus() {
  return { queued: compressionQueue.length, running: compressionRunning, liveFramesInRam: liveFrames.size };
}

module.exports = {
  RECORDINGS_DIR,
  MAX_RECORDING_BYTES_PER_ATTEMPT,
  setLiveFrame,
  getLiveFrame,
  clearLiveFrame,
  enforceDiskBudget,
  enqueueRecordingCompression,
  compressAttemptRecordingNow,
  getCompressionQueueStatus
};
