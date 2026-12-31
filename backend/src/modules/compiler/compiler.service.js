'use strict';
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { JUDGE0_URL, PISTON_URL, COMPILERS, ALLOW_LOCAL_COMPILER } = require('../../config/env');

const SAFE_PATH = process.env.SAFE_EXEC_PATH || '/usr/local/bin:/usr/bin:/bin';
function buildSafeExecEnv(dir, extra = {}) {
  return {
    PATH: SAFE_PATH,
    HOME: dir,
    TMPDIR: dir,
    LANG: 'C.UTF-8',
    ...extra
  };
}

const TIMEOUT_MS = 25000;
const LANGS = {
  c:      { label: 'C',      judge0: 50, piston: 'c',      file: 'main.c',    wandbox: process.env.WANDBOX_C || 'gcc-13.2.0-c',      opts: '-std=gnu17\n-O2\n-lm' },
  cpp:    { label: 'C++',    judge0: 54, piston: 'c++',    file: 'main.cpp',  wandbox: process.env.WANDBOX_CPP || 'gcc-13.2.0',      opts: '-std=gnu++17\n-O2' },
  java:   { label: 'Java',   judge0: 62, piston: 'java',   file: 'Main.java', wandbox: process.env.WANDBOX_JAVA || 'openjdk-jdk-22+36', opts: '' },
  python: { label: 'Python', judge0: 71, piston: 'python', file: 'main.py',   wandbox: process.env.WANDBOX_PYTHON || 'cpython-3.12.7', opts: '' },
};
const langOf = (l) => (LANGS[l] ? l : 'c');
const b64 = (s) => Buffer.from(String(s ?? ''), 'utf8').toString('base64');
const unb64 = (s) => (s ? Buffer.from(s, 'base64').toString('utf8') : '');

function result(partial) {
  return { backend: '', status: 'ok', compile_output: '', stdout: '', stderr: '', exit_code: 0, signal: '', message: '', ...partial };
}

function exitStatus(out, lang) {
  if (out.status === 'ok' && (lang === 'java' || lang === 'python') && out.exit_code && out.exit_code !== 0) {
    out.status = 'runtime_error';
    const lines = out.stderr.trim().split('\n');
    out.message = out.message || (lines.find((l) => /(Exception|Error)\b/.test(l) && !/^\s+at /.test(l)) || lines.pop() || 'non-zero exit').trim().slice(0, 200);
  }
  return out;
}

async function post(url, body, headers = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ctrl.signal });
    const text = await r.text();
    if (!r.ok) { const e = new Error(`${url} -> HTTP ${r.status}: ${text.slice(0, 160)}`); e.retryable = true; throw e; }
    try { return JSON.parse(text); } catch { const e = new Error('Compiler returned non-JSON'); e.retryable = true; throw e; }
  } catch (e) {
    if (e.name === 'AbortError') { const t = new Error('Compiler request timed out'); t.retryable = true; throw t; }
    if (e.retryable === undefined) e.retryable = true;
    throw e;
  } finally { clearTimeout(timer); }
}

function wandboxJava(source) {
  const pub = source.match(/public\s+(?:final\s+)?class\s+([A-Za-z_]\w*)/);
  const name = pub ? pub[1] : (source.match(/class\s+([A-Za-z_]\w*)[^{]*\{[\s\S]*?static\s+void\s+main/) || [])[1] || 'Main';
  let src = source.replace(/public(\s+(?:final\s+)?class\s+[A-Za-z_]\w*)/, '$1');
  if (name !== 'prog') src += `\nclass prog { public static void main(String[] a) throws Exception { ${name}.main(a); } }\n`;
  return src;
}

async function judge0(source, stdin, { cpu = 2, wall = 5, lang = 'c' } = {}) {
  const base = JUDGE0_URL.replace(/\/$/, '');
  const headers = {};
  if (process.env.JUDGE0_API_KEY) headers['X-Auth-Token'] = process.env.JUDGE0_API_KEY;
  if (process.env.JUDGE0_RAPIDAPI_KEY) { headers['X-RapidAPI-Key'] = process.env.JUDGE0_RAPIDAPI_KEY; headers['X-RapidAPI-Host'] = new URL(base).host; }
  const x = await post(`${base}/submissions?base64_encoded=true&wait=true`, {
    language_id: Number(process.env['JUDGE0_LANGUAGE_' + lang.toUpperCase()] || LANGS[lang].judge0), source_code: b64(source), stdin: b64(stdin),
    cpu_time_limit: lang === 'java' ? cpu + 2 : cpu, wall_time_limit: lang === 'java' ? wall + 5 : wall, memory_limit: 256000, max_file_size: 1024,
  }, headers);
  const id = x.status?.id;
  if (id === 13 || id === 14 || (!id && x.error)) { const e = new Error('Judge0 internal error: ' + (x.message || x.error || '')); e.retryable = true; throw e; }
  const out = result({ backend: 'judge0', stdout: unb64(x.stdout), stderr: unb64(x.stderr), compile_output: unb64(x.compile_output), message: unb64(x.message) || x.status?.description || '', exit_code: x.exit_code ?? 0, signal: x.exit_signal ? String(x.exit_signal) : '' });
  if (id === 6) out.status = 'compile_error';
  else if (id === 5) out.status = 'timeout';
  else if (id >= 7 && id <= 12) out.status = 'runtime_error';
  return out;
}

async function wandbox(source, stdin, { lang = 'c' } = {}) {
  const L = LANGS[lang];
  const x = await post((process.env.WANDBOX_URL || 'https://wandbox.org').replace(/\/$/, '') + '/api/compile.json', {
    compiler: L.wandbox, code: lang === 'java' ? wandboxJava(source) : source, stdin,
    ...(L.opts ? { 'compiler-option-raw': L.opts } : {}), save: false,
  });
  const cerr = String(x.compiler_error || '');
  const out = result({ backend: 'wandbox', stdout: x.program_output || '', stderr: x.program_error || '', compile_output: cerr, exit_code: Number(x.status || 0), signal: x.signal || '' });
  const ranProgram = x.program_output !== undefined || x.program_error !== undefined || x.signal;
  if (/:\s*error:|undefined reference|ld returned|\d+ errors?$/im.test(cerr) || (!ranProgram && Number(x.status) !== 0)) out.status = 'compile_error';
  else if (/kill/i.test(out.signal) || /Signal 9|SIGXCPU|SIGKILL/i.test(out.signal)) out.status = 'timeout';
  else if (out.signal) out.status = 'runtime_error';
  if (out.status === 'compile_error' && !cerr && lang === 'python') out.compile_output = out.stderr;
  if (out.status !== 'compile_error') out.compile_output = '';
  return exitStatus(out, lang);
}

async function piston(source, stdin, { lang = 'c' } = {}) {
  const L = LANGS[lang];
  const x = await post(PISTON_URL.replace(/\/$/, '') + '/api/v2/execute', {
    language: L.piston, version: '*', files: [{ name: L.file, content: source }], stdin, compile_timeout: 15000, run_timeout: lang === 'java' ? 8000 : 5000,
  });
  if (x.message && !x.run) { const e = new Error('Piston: ' + x.message); e.retryable = true; throw e; }
  const out = result({ backend: 'piston', stdout: x.run?.stdout || '', stderr: x.run?.stderr || '', compile_output: x.compile?.code ? (x.compile.stderr || x.compile.output || '') : '', exit_code: x.run?.code ?? 0, signal: x.run?.signal || '' });
  if (x.compile && x.compile.code) out.status = 'compile_error';
  else if (out.signal === 'SIGKILL') out.status = 'timeout';
  else if (out.signal) out.status = 'runtime_error';
  return exitStatus(out, lang);
}

const MAX_LOCAL_OUTPUT = 256 * 1024;

function runCmd(cmd, args, { cwd, stdin = '', timeoutMs = 5000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd,
      env: buildSafeExecEnv(cwd),
      stdio: ['pipe', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      if (stdout.length < MAX_LOCAL_OUTPUT) stdout += chunk.toString('utf8').slice(0, MAX_LOCAL_OUTPUT - stdout.length);
    });
    child.stderr.on('data', (chunk) => {
      if (stderr.length < MAX_LOCAL_OUTPUT) stderr += chunk.toString('utf8').slice(0, MAX_LOCAL_OUTPUT - stderr.length);
    });
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      err.retryable = true;
      reject(err);
    });
    child.on('close', (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ stdout, stderr, code: code ?? 0, signal: signal || '', timedOut });
    });

    if (stdin) child.stdin.write(stdin);
    child.stdin.end();
  });
}

const RESERVED_EXEC_FILES = new Set(['main.c', 'main.cpp', 'Main.java', 'main.py', 'main', 'Main.class']);

function safeFileName(raw) {
  const base = path.basename(String(raw || '').trim());
  if (!base || base === '.' || base === '..' || !/^[A-Za-z0-9._-]{1,64}$/.test(base) || RESERVED_EXEC_FILES.has(base)) {
    return null;
  }
  return base;
}

async function local(source, stdin, { wall = 5, lang = 'c', files = null } = {}) {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'cq-local-'));
  try {
    const L = LANGS[lang];
    const srcPath = path.join(dir, L.file);
    await fs.promises.writeFile(srcPath, source, 'utf8');

    // Stage any input files required by file-handling questions
    if (files && Array.isArray(files.input_files)) {
      for (const f of files.input_files.slice(0, 10)) {
        const fname = safeFileName(f?.name);
        if (fname) {
          await fs.promises.writeFile(path.join(dir, fname), String(f.content ?? '').slice(0, 65536), 'utf8');
        }
      }
    }

    const runMs = (lang === 'java' ? wall + 5 : wall) * 1000;
    let cmd;
    let args;

    if (lang === 'c' || lang === 'cpp') {
      const binPath = path.join(dir, 'main');
      const cc = lang === 'c' ? 'gcc' : 'g++';
      const ccArgs = lang === 'c' ? ['-std=gnu17', '-O2', srcPath, '-o', binPath, '-lm'] : ['-std=gnu++17', '-O2', srcPath, '-o', binPath];
      const comp = await runCmd(cc, ccArgs, { cwd: dir, timeoutMs: 10000 });
      if (comp.timedOut || comp.code !== 0) {
        return result({
          backend: 'local',
          status: 'compile_error',
          compile_output: comp.timedOut ? 'Compilation timed out' : (comp.stderr || comp.stdout || 'Compilation failed'),
          exit_code: comp.code
        });
      }
      cmd = binPath;
      args = [];
    } else if (lang === 'python') {
      cmd = 'python3';
      args = [srcPath];
    } else if (lang === 'java') {
      const comp = await runCmd('javac', [srcPath], { cwd: dir, timeoutMs: 12000 });
      if (comp.timedOut || comp.code !== 0) {
        return result({
          backend: 'local',
          status: 'compile_error',
          compile_output: comp.timedOut ? 'Compilation timed out' : (comp.stderr || comp.stdout || 'Compilation failed'),
          exit_code: comp.code
        });
      }
      const clsMatch = source.match(/public\s+(?:final\s+)?class\s+([A-Za-z_]\w*)/) || source.match(/class\s+([A-Za-z_]\w*)/);
      cmd = 'java';
      args = ['-cp', dir, clsMatch ? clsMatch[1] : 'Main'];
    } else {
      const e = new Error(`Unsupported local language: ${lang}`);
      e.retryable = true;
      throw e;
    }

    const run = await runCmd(cmd, args, { cwd: dir, stdin, timeoutMs: runMs });
    const out = result({
      backend: 'local',
      stdout: run.stdout,
      stderr: run.stderr,
      exit_code: run.code,
      signal: run.signal
    });
    if (files && files.output_file) {
      const outName = safeFileName(files.output_file);
      if (outName) {
        try {
          out.file_output = await fs.promises.readFile(path.join(dir, outName), 'utf8');
        } catch {
          out.file_missing = true;
          out.file_output = '';
        }
      }
    }
    if (run.timedOut) out.status = 'timeout';
    else if (run.signal) out.status = 'runtime_error';
    return exitStatus(out, lang);
  } finally {
    await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

const BACKENDS = { local, judge0, wandbox, piston };

function order() {
  if (COMPILERS) {
    return COMPILERS.split(',')
      .map((s) => s.trim())
      .filter((s) => BACKENDS[s] && (s !== 'local' || ALLOW_LOCAL_COMPILER));
  }
  const list = [];
  if (ALLOW_LOCAL_COMPILER) list.push('local');
  if (JUDGE0_URL) list.push('judge0');
  if (PISTON_URL) list.push('piston');
  if (process.env.WANDBOX_DISABLED !== '1') list.push('wandbox');
  return list;
}

const MAX_CONCURRENT = Number(
  process.env.COMPILER_CONCURRENCY || Math.min(10, Math.max(4, Math.floor(os.cpus().length * 0.75)))
);
let active = 0; const queue = [];
async function gate(fn) {
  if (active >= MAX_CONCURRENT) await new Promise((r) => queue.push(r));
  active++;
  try { return await fn(); } finally { active--; const next = queue.shift(); if (next) next(); }
}

async function execute(source, stdin = '', opts = {}) {
  const names = order();
  if (!names.length) { const e = new Error('Compiler not configured'); e.code = 'NO_COMPILER'; throw e; }
  const o = { ...opts, lang: langOf(opts.lang) };
  let last;
  for (const name of names) {
    try { return await gate(() => BACKENDS[name](source, stdin, o)); }
    catch (e) { last = e; console.warn(`[compiler] ${name} failed: ${e.message}`); if (!e.retryable) break; }
  }
  const e = new Error('All compiler services are busy or unreachable. Try again in a minute.');
  e.code = 'COMPILER_DOWN'; e.cause = last; throw e;
}

const norm = (s) => String(s ?? '').replace(/\r\n/g, '\n').split('\n').map((l) => l.replace(/[ \t]+$/, '')).join('\n').replace(/\n+$/, '');

// Lenient comparison: ignores interactive prompts ("Enter n:", "Output:", etc.), case, and extra spacing
const PROMPT_RE = /(?:^|(?<=\s))(?:(?:please\s+)?(?:enter|input|type|give|provide|output|result|answer|value|sum|total|number|string|array|elements?|size|choice|menu|option|count|name|file|data|read|write)[^:\n]{0,60}:\s*)/gi;

function lenientNormalize(str, expectedHasColon = false) {
  let s = norm(str);
  if (!expectedHasColon) {
    s = s
      .split('\n')
      .map((line) => {
        let cleaned = line.replace(PROMPT_RE, ' ');
        // If line still begins with a short interactive label "Something: value", strip the label
        cleaned = cleaned.replace(/^\s*[A-Za-z][A-Za-z0-9 _()[\]-]{0,40}:\s+/, '');
        return cleaned;
      })
      .join(' ');
  }
  return s.toLowerCase().replace(/\s+/g, ' ').trim();
}

function matchesOutput(expected, actual, compareMode = 'exact') {
  if (compareMode !== 'lenient') {
    return norm(actual) === norm(expected);
  }
  const expNorm = norm(expected);
  const expHasColon = expNorm.includes(':');
  const expClean = expNorm.toLowerCase().replace(/\s+/g, ' ').trim();
  const gotSimple = norm(actual).toLowerCase().replace(/\s+/g, ' ').trim();
  if (gotSimple === expClean) return true;
  const gotStripped = lenientNormalize(actual, expHasColon);
  if (gotStripped === expClean) return true;
  // Also allow matching when prompt sits right before value without trailing space (e.g., "Enter n:42")
  if (!expHasColon) {
    const colonTail = norm(actual)
      .split('\n')
      .map((l) => (l.includes(':') ? l.slice(l.lastIndexOf(':') + 1) : l))
      .join(' ')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
    if (colonTail === expClean) return true;
  }
  return false;
}

function cString(s) {
  let out = '"';
  for (const byte of Buffer.from(s, 'utf8')) {
    if (byte === 0x22 || byte === 0x5c) out += '\\' + String.fromCharCode(byte);
    else if (byte >= 0x20 && byte < 0x7f && byte !== 0x3f) out += String.fromCharCode(byte);
    else out += '\\' + byte.toString(8).padStart(3, '0');
  }
  return out + '"';
}

function buildHarness(source, inputs, token) {
  const arr = inputs.map(cString).join(',\n  ');
  const lens = inputs.map((s) => Buffer.byteLength(s, 'utf8')).join(', ');
  return `${source}
#include <stdio.h>
#include <unistd.h>
#include <sys/wait.h>
static const char *cq_in[] = {
  ${arr}
};
static const unsigned long cq_len[] = { ${lens} };
__attribute__((constructor(101))) static void cq_harness(void) {
  char cq_buf[96];
  for (int i = 0; i < ${inputs.length}; i++) {
    int fd[2];
    if (pipe(fd) != 0) _exit(3);
    if (cq_len[i] && write(fd[1], cq_in[i], cq_len[i]) < 0) _exit(4);
    close(fd[1]);
    pid_t pid = fork();
    if (pid < 0) _exit(5);
    if (pid == 0) { dup2(fd[0], 0); close(fd[0]); alarm(2); return; }
    close(fd[0]);
    int st = 0;
    waitpid(pid, &st, 0);
    int n = snprintf(cq_buf, sizeof cq_buf, "\\n${token}|%d|%d|\\n", i, st);
    if (write(1, cq_buf, n) < 0) _exit(6);
  }
  _exit(0);
}
`;
}

function buildPythonHarness(source, inputs, token) {
  return `import os as _cq_os, sys as _cq_sys, io as _cq_io, signal as _cq_signal, traceback as _cq_tb, base64 as _cq_b64
_cq_src = ${JSON.stringify(source)}
_cq_inputs = ${JSON.stringify(inputs)}
try:
    _cq_code = compile(_cq_src, "main.py", "exec")
except SyntaxError:
    print("\\n${token}|SYNTAX|" + _cq_b64.b64encode(_cq_tb.format_exc(limit=0).encode()).decode(), flush=True)
    _cq_sys.exit(0)
for _cq_i, _cq_data in enumerate(_cq_inputs):
    _cq_sys.stdout.flush(); _cq_sys.stderr.flush()
    _cq_r, _cq_w = _cq_os.pipe()
    _cq_os.write(_cq_w, _cq_data.encode()); _cq_os.close(_cq_w)
    _cq_detail = _cq_os.pipe()
    _cq_pid = _cq_os.fork()
    if _cq_pid == 0:
        _cq_os.dup2(_cq_r, 0); _cq_os.close(_cq_r); _cq_os.close(_cq_detail[0])
        _cq_sys.stdin = _cq_io.TextIOWrapper(_cq_io.FileIO(0, "r", closefd=False))
        _cq_signal.alarm(2)
        _cq_rc = 0
        try:
            exec(_cq_code, {"__name__": "__main__", "__builtins__": __builtins__})
        except SystemExit:
            pass
        except BaseException as _cq_e:
            _cq_os.write(_cq_detail[1], (type(_cq_e).__name__ + ": " + str(_cq_e))[:300].encode())
            _cq_rc = 3
        try:
            _cq_sys.stdout.flush()
        except BaseException:
            pass
        _cq_os._exit(_cq_rc)
    _cq_os.close(_cq_r); _cq_os.close(_cq_detail[1])
    _, _cq_st = _cq_os.waitpid(_cq_pid, 0)
    _cq_msg = _cq_os.read(_cq_detail[0], 400); _cq_os.close(_cq_detail[0])
    print("\\n${token}|%d|%d|%s" % (_cq_i, _cq_st, _cq_b64.b64encode(_cq_msg).decode()), flush=True)
`;
}

const SIGNALS = { 6: 'Aborted', 8: 'Floating point exception (division by zero?)', 11: 'Segmentation fault (invalid memory access)', 14: 'Time limit exceeded', 9: 'Killed' };

function verdict(test, got, statusInfo, opts = {}) {
  const compareMode = opts.compareMode === 'lenient' ? 'lenient' : 'exact';
  if (statusInfo.status === 'timeout') return { pass: false, verdict: 'Time limit exceeded', got: norm(got) };
  if (statusInfo.status === 'runtime_error') return { pass: false, verdict: 'Runtime error: ' + (statusInfo.detail || 'crashed'), got: norm(got) };
  if (opts.fileMissing) {
    return { pass: false, verdict: `Missing output file: ${opts.outputFile}`, got: '' };
  }
  const pass = matchesOutput(test.out, got, compareMode);
  return { pass, verdict: pass ? 'Passed' : 'Wrong answer', got: norm(got) };
}

function mergeFiles(questionFiles, testFiles) {
  if (!questionFiles && !testFiles) return null;
  const qIn = Array.isArray(questionFiles?.input_files) ? questionFiles.input_files : [];
  const tIn = Array.isArray(testFiles?.input_files) ? testFiles.input_files : [];
  const byName = new Map();
  for (const f of [...qIn, ...tIn]) {
    if (f?.name) byName.set(f.name, f);
  }
  const output_file = testFiles?.output_file || questionFiles?.output_file || null;
  if (!byName.size && !output_file) return null;
  return { input_files: Array.from(byName.values()), output_file };
}

async function perTest(source, tests, lang, opts = {}) {
  const compareMode = opts.compareMode === 'lenient' ? 'lenient' : 'exact';
  const results = new Array(tests.length);

  const runOne = async (t) => {
    const files = mergeFiles(opts.files, t.files);
    const x = await execute(source, t.in, { lang, files });
    if (x.status === 'compile_error') return { compileError: x.compile_output || x.stderr, backend: x.backend };
    const useFile = Boolean(files?.output_file);
    const got = useFile ? (x.file_output ?? '') : x.stdout;
    return {
      backend: x.backend,
      res: verdict(t, got, { status: x.status, detail: x.message || x.signal }, {
        compareMode,
        outputFile: files?.output_file,
        fileMissing: useFile && x.file_missing
      })
    };
  };

  const first = await runOne(tests[0]);
  if (first.compileError !== undefined) return { compile_output: first.compileError, results: [], backend: first.backend };
  results[0] = first.res;
  let i = 1;
  async function worker() {
    while (i < tests.length) {
      const k = i++;
      const r = await runOne(tests[k]);
      results[k] = r.res || { pass: false, verdict: 'Error', got: '' };
    }
  }
  await Promise.all([worker(), worker()]);
  return { compile_output: '', results, backend: first.backend, mode: 'per-test' };
}

const HARNESS_SENSITIVE_C_RE = /__attribute__|#pragma|\bconstructor\b|\bcq_harness\b|\bcq_in\b|\bcq_len\b/;

async function runTests(source, tests, lang = 'c', opts = {}) {
  lang = langOf(lang);
  const compareMode = opts.compareMode === 'lenient' ? 'lenient' : 'exact';
  const hasFiles = Boolean(
    opts.files?.input_files?.length ||
    opts.files?.output_file ||
    tests.some((t) => t?.files?.input_files?.length || t?.files?.output_file)
  );
  if (
    hasFiles ||
    process.env.HARNESS === 'off' ||
    lang === 'java' ||
    ((lang === 'c' || lang === 'cpp') && HARNESS_SENSITIVE_C_RE.test(String(source || '')))
  ) {
    return perTest(source, tests, lang, { compareMode, files: opts.files });
  }
  const token = 'CQ' + crypto.randomBytes(8).toString('hex');
  const inputs = tests.map((t) => t.in);
  const harness = lang === 'python' ? buildPythonHarness(source, inputs, token) : buildHarness(source, inputs, token);
  const x = await execute(harness, '', { cpu: 6, wall: 15, lang });
  if (x.status === 'compile_error') return perTest(source, tests, lang, { compareMode, files: opts.files });
  const syntax = x.stdout.match(new RegExp(`${token}\\|SYNTAX\\|([A-Za-z0-9+/=]*)`));
  if (syntax) return { compile_output: unb64(syntax[1]).replace(/^Traceback[^\n]*\n/, ''), results: [], backend: x.backend, mode: 'harness' };
  const re = new RegExp(`(?:^|\\n)${token}\\|(\\d+)\\|(-?\\d+)\\|([A-Za-z0-9+/=]*)\\n`, 'g');
  const results = []; let lastEnd = 0; let m;
  while ((m = re.exec(x.stdout))) {
    const k = Number(m[1]), st = Number(m[2]), detail = unb64(m[3]);
    const chunk = x.stdout.slice(lastEnd, m.index);
    lastEnd = re.lastIndex;
    const sig = st & 0x7f, code = (st >> 8) & 0xff;
    const info = sig === 0 ? (lang === 'python' && code === 3 ? { status: 'runtime_error', detail: detail || 'exception' } : { status: 'ok' })
      : sig === 14 || sig === 9 || sig === 24 ? { status: 'timeout' } : { status: 'runtime_error', detail: SIGNALS[sig] || `signal ${sig}` };
    results[k] = verdict(tests[k], chunk, info, { compareMode });
  }
  const done = results.filter(Boolean).length;
  if (done === tests.length) return { compile_output: '', results, backend: x.backend, mode: 'harness' };
  if (x.status === 'timeout' || done > 0) {
    for (let k = 0; k < tests.length; k++) if (!results[k]) results[k] = { pass: false, verdict: 'Time limit exceeded', got: '' };
    return { compile_output: '', results, backend: x.backend, mode: 'harness' };
  }
  return perTest(source, tests, lang, { compareMode, files: opts.files });
}

function registerBackend(name, fn) { BACKENDS[name] = fn; }
const LANGUAGE_LIST = Object.entries(LANGS).map(([id, l]) => ({ id, label: l.label }));

module.exports = {
  execute,
  runTests,
  buildHarness,
  buildPythonHarness,
  buildSafeExecEnv,
  wandboxJava,
  norm,
  matchesOutput,
  order,
  LANGS,
  LANGUAGE_LIST,
  langOf,
  registerBackend
};

