import { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { getToken } from '../api/client';
import { IdeDiagnostic, IdeLanguage, TerminalStatus } from './types';

export interface IdeTerminalHandle {
  run: (lang: IdeLanguage, sourceCode: string, initialStdin?: string) => void;
  kill: () => void;
  clear: () => void;
  focus: () => void;
}

interface IdeTerminalProps {
  onStatusChange?: (status: TerminalStatus, exitCode?: number) => void;
  onDiagnostics?: (items: IdeDiagnostic[]) => void;
}

export const IdeTerminal = forwardRef<IdeTerminalHandle, IdeTerminalProps>(
  ({ onStatusChange, onDiagnostics }, ref) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const termRef = useRef<Terminal | null>(null);
    const fitRef = useRef<FitAddon | null>(null);
    const wsRef = useRef<WebSocket | null>(null);
    const pendingStdinRef = useRef<string | undefined>(undefined);
    const onStatusRef = useRef(onStatusChange);
    const onDiagRef = useRef(onDiagnostics);

    onStatusRef.current = onStatusChange;
    onDiagRef.current = onDiagnostics;

    const ensureSocket = (): Promise<WebSocket> => {
      const existing = wsRef.current;
      if (existing && existing.readyState === WebSocket.OPEN) {
        return Promise.resolve(existing);
      }
      if (existing && existing.readyState === WebSocket.CONNECTING) {
        return new Promise((resolve, reject) => {
          existing.addEventListener('open', () => resolve(existing), { once: true });
          existing.addEventListener('error', () => reject(new Error('Terminal connection failed')), { once: true });
        });
      }

      return new Promise((resolve, reject) => {
        const token = getToken() || '';
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${proto}//${window.location.host}/ws/terminal`);
        wsRef.current = ws;
        let settled = false;

        ws.onopen = () => {
          ws.send(JSON.stringify({ type: 'auth', token }));
        };

        ws.onerror = () => {
          onStatusRef.current?.('disconnected');
          if (!settled) {
            settled = true;
            reject(new Error('Unable to connect to terminal server'));
          }
        };

        ws.onclose = () => {
          if (wsRef.current === ws) wsRef.current = null;
          onStatusRef.current?.('disconnected');
          if (!settled) {
            settled = true;
            reject(new Error('Terminal authentication closed'));
          }
        };

        ws.onmessage = (ev) => {
          let msg: any;
          try {
            msg = JSON.parse(ev.data);
          } catch {
            return;
          }
          if (msg.type === 'auth_ok') {
            if (!settled) {
              settled = true;
              onStatusRef.current?.('idle');
              resolve(ws);
            }
            return;
          }
          const term = termRef.current;
          if (!term) return;

          if (msg.type === 'status') {
            if (msg.status === 'compiling') {
              onStatusRef.current?.('compiling');
            } else if (msg.status === 'running') {
              onStatusRef.current?.('running');
              term.focus();
              if (pendingStdinRef.current) {
                const payload = pendingStdinRef.current.endsWith('\n')
                  ? pendingStdinRef.current
                  : `${pendingStdinRef.current}\n`;
                pendingStdinRef.current = undefined;
                ws.send(JSON.stringify({ type: 'input', data: payload }));
              }
            }
          } else if (msg.type === 'diagnostics') {
            onDiagRef.current?.(Array.isArray(msg.items) ? msg.items : []);
          } else if (msg.type === 'output') {
            term.write(String(msg.data || ''));
          } else if (msg.type === 'exit') {
            const code = Number(msg.code ?? 0);
            const color = code === 0 ? '\x1b[32m' : '\x1b[31m';
            term.write(`\r\n${color}[Process exited with code ${code}]\x1b[0m\r\n`);
            onStatusRef.current?.('exited', code);
          }
        };
      });
    };

    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;

      const term = new Terminal({
        cursorBlink: true,
        fontSize: 13,
        fontFamily: "'JetBrains Mono', 'Fira Code', Menlo, Monaco, Consolas, monospace",
        convertEol: false,
        theme: {
          background: '#0d1117',
          foreground: '#e6edf3',
          cursor: '#58a6ff',
          selectionBackground: 'rgba(88, 166, 255, 0.3)',
          black: '#484f58',
          red: '#ff7b72',
          green: '#3fb950',
          yellow: '#d29922',
          blue: '#58a6ff',
          magenta: '#bc8cff',
          cyan: '#39c5cf',
          white: '#b1bac4'
        }
      });

      const fitAddon = new FitAddon();
      term.loadAddon(fitAddon);
      term.open(el);
      fitAddon.fit();

      term.writeln('\x1b[90mCampusReady Interactive Terminal — click Run (Ctrl+Enter) to execute.\x1b[0m');

      const dataSub = term.onData((data) => {
        const ws = wsRef.current;
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'input', data }));
        }
      });

      const ro = new ResizeObserver(() => {
        try {
          fitAddon.fit();
        } catch {
          // ignore hidden container
        }
      });
      ro.observe(el);

      termRef.current = term;
      fitRef.current = fitAddon;

      return () => {
        ro.disconnect();
        dataSub.dispose();
        wsRef.current?.close();
        wsRef.current = null;
        term.dispose();
        termRef.current = null;
        fitRef.current = null;
      };
    }, []);

    useImperativeHandle(ref, () => ({
      async run(lang: IdeLanguage, sourceCode: string, initialStdin?: string) {
        const term = termRef.current;
        const fit = fitRef.current;
        if (!term) return;
        try { fit?.fit(); } catch {}

        term.clear();
        term.writeln(`\x1b[36m$ running ${lang}...\x1b[0m`);
        pendingStdinRef.current = initialStdin || undefined;

        try {
          const ws = await ensureSocket();
          ws.send(
            JSON.stringify({
              type: 'run',
              lang,
              source_code: sourceCode,
              cols: term.cols || 80,
              rows: term.rows || 24
            })
          );
        } catch (err: any) {
          term.writeln(`\x1b[31m${err?.message || 'Terminal connection failed'}\x1b[0m`);
        }
      },
      kill() {
        const ws = wsRef.current;
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'kill' }));
        }
      },
      clear() {
        termRef.current?.clear();
      },
      focus() {
        termRef.current?.focus();
      }
    }));

    return <div ref={containerRef} style={{ width: '100%', height: '100%', padding: '6px 8px', background: '#0d1117' }} />;
  }
);

