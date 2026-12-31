'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { WebSocketServer } = require('ws');
const { ALLOW_LOCAL_COMPILER, DAILY_COMPILE_LIMIT } = require('../../config/env');
const { verifyActiveSession } = require('../../middlewares/auth.middleware');
const { limited } = require('../../middlewares/rateLimiter');
const { today } = require('../../utils/validators');
const { auditLog } = require('../../utils/auditLogger');
const compiler = require('./compiler.service');

const MAX_SESSION_MS = 60000;
const AUTH_TIMEOUT_MS = 5000;
const MAX_WS_PER_USER = 2;
const MAX_WS_GLOBAL = 12;

const PTY_BRIDGE_PY = `
import os, sys, pty, select, signal, struct, fcntl, termios

cols = int(os.environ.get("CQ_COLS", "80"))
rows = int(os.environ.get("CQ_ROWS", "24"))
cmd = sys.argv[1:]

master, slave = pty.openpty()
fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))

pid = os.fork()
if pid == 0:
    os.close(master)
    os.setsid()
    fcntl.ioctl(slave, termios.TIOCSCTTY, 0)
    os.dup2(slave, 0)
    os.dup2(slave, 1)
    os.dup2(slave, 2)
    if slave > 2:
        os.close(slave)
    os.execvp(cmd[0], cmd)

os.close(slave)

def handle_term(signum, frame):
    try:
        os.killpg(pid, signal.SIGKILL)
    except Exception:
        pass
    os._exit(1)

signal.signal(signal.SIGTERM, handle_term)

stdin_fd = sys.stdin.fileno()
stdout_fd = sys.stdout.fileno()
stdin_open = True

try:
    while True:
        rfds = [master] + ([stdin_fd] if stdin_open else [])
        r, _, _ = select.select(rfds, [], [], 0.05)
        if master in r:
            try:
                data = os.read(master, 4096)
            except OSError:
                data = b""
            if not data:
                break
            os.write(stdout_fd, data)
        if stdin_fd in r:
            data = os.read(stdin_fd, 4096)
            if not data:
                stdin_open = False
            else:
                os.write(master, data)
        wpid, st = os.waitpid(pid, os.WNOHANG)
        if wpid != 0:
            while True:
                try:
                    r2, _, _ = select.select([master], [], [], 0.02)
                    if not r2:
                        break
                    tail = os.read(master, 4096)
                    if not tail:
                        break
                    os.write(stdout_fd, tail)
                except OSError:
                    break
            if os.WIFEXITED(st):
                sys.exit(os.WEXITSTATUS(st))
            elif os.WIFSIGNALED(st):
                sys.exit(128 + os.WTERMSIG(st))
            sys.exit(1)
finally:
    try:
        os.close(master)
    except Exception:
        pass
`;

function parseDiagnostics(output, lang) {
  const items = [];
  if (!output) return items;
  const lines = output.split(/\r?\n/);

  for (const line of lines) {
    if (lang === 'c' || lang === 'cpp') {
      // e.g. main.c:4:5: error: expected ';' before 'return'
      const m = line.match(/:(\d+):(\d+):\s*(error|warning|note):\s*(.+)$/i);
      if (m) {
        items.push({
          line: Number(m[1]),
          column: Number(m[2]),
          severity: m[3].toLowerCase() === 'warning' ? 'warning' : m[3].toLowerCase() === 'note' ? 'info' : 'error',
          message: m[4].trim()
        });
      }
    } else if (lang === 'java') {
      // e.g. Main.java:4: error: ';' expected
      const m = line.match(/:(\d+):\s*(error|warning):\s*(.+)$/i);
      if (m) {
        items.push({
          line: Number(m[1]),
          column: 1,
          severity: m[2].toLowerCase() === 'warning' ? 'warning' : 'error',
          message: m[3].trim()
        });
      }
    } else if (lang === 'python') {
      const m = line.match(/File\s+".*?",\s+line\s+(\d+)/);
      if (m) {
        items.push({
          line: Number(m[1]),
          column: 1,
          severity: 'error',
          message: lines[lines.length - 1] || 'SyntaxError'
        });
      }
    }
  }
  return items;
}

function attachTerminalWs(server) {
  const wss = new WebSocketServer({ server, path: '/ws/terminal', maxPayload: 64 * 1024 });
  const userSockets = new Map();
  let totalSockets = 0;

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '/', 'http://localhost');
    if (url.searchParams.has('token')) {
      auditLog('ws_token_in_query_rejected', { path: '/ws/terminal' }, 'warn');
      ws.close(4001, 'Send auth token via first WebSocket message, not URL query');
      return;
    }

    if (!ALLOW_LOCAL_COMPILER) {
      ws.close(4003, 'Interactive local terminal is disabled in this environment');
      return;
    }

    let authedUser = null;
    let activeProc = null;
    let activeDir = null;
    let sessionTimer = null;
    let countedSlot = false;

    const send = (payload) => {
      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify(payload));
      }
    };

    const authTimer = setTimeout(() => {
      if (!authedUser) {
        auditLog('ws_auth_timeout', { path: '/ws/terminal' }, 'warn');
        ws.close(4001, 'Authentication timeout');
      }
    }, AUTH_TIMEOUT_MS);

    const cleanup = () => {
      if (sessionTimer) {
        clearTimeout(sessionTimer);
        sessionTimer = null;
      }
      if (activeProc) {
        try { activeProc.kill('SIGTERM'); } catch {}
        activeProc = null;
      }
      if (activeDir) {
        const dir = activeDir;
        activeDir = null;
        fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {});
      }
    };

    ws.on('close', () => {
      clearTimeout(authTimer);
      cleanup();
      if (countedSlot && authedUser) {
        countedSlot = false;
        totalSockets = Math.max(0, totalSockets - 1);
        const current = userSockets.get(authedUser.id) || 1;
        if (current <= 1) userSockets.delete(authedUser.id);
        else userSockets.set(authedUser.id, current - 1);
      }
    });

    ws.on('message', async (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString('utf8'));
      } catch {
        return;
      }

      if (!authedUser) {
        if (msg.type !== 'auth' || typeof msg.token !== 'string' || !msg.token.trim()) {
          ws.close(4001, 'Unauthorized');
          return;
        }
        try {
          const user = await verifyActiveSession(msg.token.trim());
          const perUser = userSockets.get(user.id) || 0;
          if (totalSockets >= MAX_WS_GLOBAL || perUser >= MAX_WS_PER_USER) {
            auditLog('ws_concurrency_limit', { userId: user.id, perUser, totalSockets }, 'warn');
            ws.close(4029, 'Too many active terminal sessions');
            return;
          }
          clearTimeout(authTimer);
          authedUser = user;
          ws.user = user;
          countedSlot = true;
          totalSockets++;
          userSockets.set(user.id, perUser + 1);
          send({ type: 'auth_ok' });
        } catch (err) {
          auditLog('ws_auth_failed', { reason: err?.code || 'UNAUTHORIZED' }, 'warn');
          ws.close(4001, 'Unauthorized');
        }
        return;
      }

      if (msg.type === 'input' && activeProc && activeProc.stdin && !activeProc.stdin.destroyed) {
        activeProc.stdin.write(String(msg.data || ''));
        return;
      }

      if (msg.type === 'kill') {
        if (activeProc) {
          send({ type: 'output', data: '\r\n\x1b[33m[Process terminated by user]\x1b[0m\r\n' });
          cleanup();
          send({ type: 'exit', code: 137, phase: 'killed' });
        }
        return;
      }

      if (msg.type !== 'run') return;

      if (
        limited('wsrun:' + authedUser.id, 1, 3000) ||
        limited('day:' + authedUser.id + ':' + today(), DAILY_COMPILE_LIMIT, 86400000)
      ) {
        send({ type: 'output', data: '\x1b[33mRate limit exceeded. Please wait before running again.\x1b[0m\r\n' });
        send({ type: 'exit', code: 1, phase: 'ratelimit' });
        return;
      }

      cleanup();

      const lang = compiler.langOf(msg.lang);
      const source = typeof msg.source_code === 'string' ? msg.source_code : '';
      const cols = Math.max(20, Math.min(240, Number(msg.cols) || 80));
      const rows = Math.max(5, Math.min(80, Number(msg.rows) || 24));

      if (!source.trim() || source.length > 20000) {
        send({ type: 'output', data: '\x1b[31mInvalid or empty source code.\x1b[0m\r\n' });
        send({ type: 'exit', code: 1, phase: 'compile' });
        return;
      }

      try {
        activeDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'cq-ide-'));
        const safeEnv = compiler.buildSafeExecEnv(activeDir);
        const L = compiler.LANGS[lang];
        const srcPath = path.join(activeDir, L.file);
        await fs.promises.writeFile(srcPath, source, 'utf8');

        let runCmdArgs;

        if (lang === 'c' || lang === 'cpp') {
          const binPath = path.join(activeDir, 'main');
          const cc = lang === 'c' ? 'gcc' : 'g++';
          const ccArgs = lang === 'c'
            ? ['-std=gnu17', '-O2', '-fdiagnostics-color=always', srcPath, '-o', binPath, '-lm']
            : ['-std=gnu++17', '-O2', '-fdiagnostics-color=always', srcPath, '-o', binPath];

          send({ type: 'status', status: 'compiling' });
          const comp = await new Promise((resolve, reject) => {
            const p = spawn(cc, ccArgs, { cwd: activeDir, env: safeEnv });
            let out = '';
            p.stdout.on('data', (d) => { out += d.toString('utf8'); });
            p.stderr.on('data', (d) => { out += d.toString('utf8'); });
            p.on('error', reject);
            p.on('close', (code) => resolve({ code: code ?? 1, out }));
          });

          const plainOut = comp.out.replace(/\x1b\[[0-9;]*m/g, '');
          const diags = parseDiagnostics(plainOut, lang);
          send({ type: 'diagnostics', items: diags });

          if (comp.out) {
            send({ type: 'output', data: comp.out.replace(/\n/g, '\r\n') });
          }
          if (comp.code !== 0) {
            send({ type: 'exit', code: comp.code, phase: 'compile' });
            cleanup();
            return;
          }
          runCmdArgs = [binPath];
        } else if (lang === 'python') {
          send({ type: 'diagnostics', items: [] });
          runCmdArgs = ['python3', '-u', srcPath];
        } else if (lang === 'java') {
          send({ type: 'status', status: 'compiling' });
          const comp = await new Promise((resolve, reject) => {
            const p = spawn('javac', [srcPath], { cwd: activeDir, env: safeEnv });
            let out = '';
            p.stdout.on('data', (d) => { out += d.toString('utf8'); });
            p.stderr.on('data', (d) => { out += d.toString('utf8'); });
            p.on('error', reject);
            p.on('close', (code) => resolve({ code: code ?? 1, out }));
          });
          send({ type: 'diagnostics', items: parseDiagnostics(comp.out, lang) });
          if (comp.out) send({ type: 'output', data: comp.out.replace(/\n/g, '\r\n') });
          if (comp.code !== 0) {
            send({ type: 'exit', code: comp.code, phase: 'compile' });
            cleanup();
            return;
          }
          const clsMatch = source.match(/public\s+(?:final\s+)?class\s+([A-Za-z_]\w*)/) || source.match(/class\s+([A-Za-z_]\w*)/);
          runCmdArgs = ['java', '-cp', activeDir, clsMatch ? clsMatch[1] : 'Main'];
        } else {
          send({ type: 'output', data: `\x1b[31mUnsupported language: ${lang}\x1b[0m\r\n` });
          send({ type: 'exit', code: 1, phase: 'compile' });
          cleanup();
          return;
        }

        send({ type: 'status', status: 'running' });
        const proc = spawn('python3', ['-u', '-c', PTY_BRIDGE_PY, ...runCmdArgs], {
          cwd: activeDir,
          env: compiler.buildSafeExecEnv(activeDir, {
            TERM: 'xterm-256color',
            CQ_COLS: String(cols),
            CQ_ROWS: String(rows)
          }),
          stdio: ['pipe', 'pipe', 'pipe']
        });
        activeProc = proc;

        sessionTimer = setTimeout(() => {
          if (activeProc === proc) {
            send({ type: 'output', data: '\r\n\x1b[31m[Execution timed out after 60s]\x1b[0m\r\n' });
            cleanup();
            send({ type: 'exit', code: 124, phase: 'timeout' });
          }
        }, MAX_SESSION_MS);

        proc.stdout.on('data', (chunk) => {
          send({ type: 'output', data: chunk.toString('utf8') });
        });
        proc.stderr.on('data', (chunk) => {
          send({ type: 'output', data: chunk.toString('utf8') });
        });
        proc.on('error', (err) => {
          send({ type: 'output', data: `\r\n\x1b[31mRuntime error: ${err.message}\x1b[0m\r\n` });
          cleanup();
          send({ type: 'exit', code: 1, phase: 'run' });
        });
        proc.on('close', (code) => {
          if (activeProc === proc) {
            activeProc = null;
            cleanup();
            send({ type: 'exit', code: code ?? 0, phase: 'run' });
          }
        });
      } catch (err) {
        send({ type: 'output', data: `\r\n\x1b[31m${err.message}\x1b[0m\r\n` });
        cleanup();
        send({ type: 'exit', code: 1, phase: 'error' });
      }
    });
  });

  return wss;
}

module.exports = { attachTerminalWs };

