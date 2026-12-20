import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Square,
  Send,
  RotateCcw,
  Terminal as TerminalIcon,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Sun,
  Moon,
  Trash2,
  ListChecks
} from 'lucide-react';
import { IdeEditor, IdeEditorHandle } from './IdeEditor';
import { IdeTerminal, IdeTerminalHandle } from './IdeTerminal';
import { IdeDiagnostic, IdeLanguage, SampleCase, SubmitResult, TerminalStatus } from './types';
import './IdeWorkspace.css';

interface IdeWorkspaceProps {
  sourceCode: string;
  lang: IdeLanguage;
  samples?: SampleCase[];
  isSubmitting?: boolean;
  submitResults?: SubmitResult | null;
  fullHeight?: boolean;
  disableContextMenu?: boolean;
  disableClipboard?: boolean;
  onCodeChange: (code: string) => void;
  onLangChange: (lang: IdeLanguage) => void;
  onReset?: () => void;
  onSubmit?: () => void;
}

type BottomTab = 'terminal' | 'input' | 'problems' | 'results';

export const IdeWorkspace: React.FC<IdeWorkspaceProps> = ({
  sourceCode,
  lang,
  samples = [],
  isSubmitting = false,
  submitResults = null,
  fullHeight = false,
  disableContextMenu = false,
  disableClipboard = false,
  onCodeChange,
  onLangChange,
  onReset,
  onSubmit
}) => {
  const editorRef = useRef<IdeEditorHandle | null>(null);
  const terminalRef = useRef<IdeTerminalHandle | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);

  const [theme, setTheme] = useState<'vs-dark' | 'light'>('vs-dark');
  const [activeTab, setActiveTab] = useState<BottomTab>('terminal');
  const [bottomHeight, setBottomHeight] = useState<number>(230);
  const [isDragging, setIsDragging] = useState(false);

  const [termStatus, setTermStatus] = useState<TerminalStatus>('idle');
  const [exitCode, setExitCode] = useState<number | undefined>(undefined);
  const [diagnostics, setDiagnostics] = useState<IdeDiagnostic[]>([]);
  const [customStdin, setCustomStdin] = useState('');

  useEffect(() => {
    if (submitResults) {
      setActiveTab('results');
    }
  }, [submitResults]);

  useEffect(() => {
    if (!isDragging) return;
    const onMove = (e: MouseEvent) => {
      const shell = shellRef.current;
      if (!shell) return;
      const rect = shell.getBoundingClientRect();
      const next = rect.bottom - e.clientY;
      setBottomHeight(Math.max(140, Math.min(rect.height - 180, next)));
    };
    const onUp = () => setIsDragging(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isDragging]);

  const isBusy = termStatus === 'compiling' || termStatus === 'running';

  const handleRunInteractive = () => {
    setActiveTab('terminal');
    setDiagnostics([]);
    terminalRef.current?.run(lang, sourceCode);
  };

  const handleRunWithStdin = (stdinValue: string) => {
    setActiveTab('terminal');
    setDiagnostics([]);
    terminalRef.current?.run(lang, sourceCode, stdinValue);
  };

  const handleStop = () => {
    terminalRef.current?.kill();
  };

  const statusLabel =
    termStatus === 'compiling'
      ? 'Compiling...'
      : termStatus === 'running'
        ? 'Running (interactive)'
        : termStatus === 'exited'
          ? `Exited (${exitCode ?? 0})`
          : termStatus === 'disconnected'
            ? 'Disconnected'
            : 'Ready';

  const statusDotClass =
    termStatus === 'running'
      ? 'running'
      : termStatus === 'compiling'
        ? 'compiling'
        : termStatus === 'exited' && exitCode && exitCode !== 0
          ? 'error'
          : '';

  return (
    <div className={`ide-shell ${fullHeight ? 'full-height' : ''}`} ref={shellRef}>
      <div className="ide-toolbar">
        <div className="ide-toolbar-group">
          <select
            className="ide-lang-select"
            value={lang}
            onChange={(e) => onLangChange(e.target.value as IdeLanguage)}
          >
            <option value="c">C (gnu17)</option>
            <option value="cpp">C++ (gnu++17)</option>
            <option value="java">Java (OpenJDK 22)</option>
            <option value="python">Python (3.12)</option>
          </select>

          {onReset && (
            <button className="ide-btn" onClick={onReset} title="Reset to starter code">
              <RotateCcw size={14} /> Reset
            </button>
          )}

          <button
            className="ide-btn"
            onClick={() => setTheme((t) => (t === 'vs-dark' ? 'light' : 'vs-dark'))}
            title="Toggle editor theme"
          >
            {theme === 'vs-dark' ? <Sun size={14} /> : <Moon size={14} />}
          </button>
        </div>

        <div className="ide-toolbar-group">
          {isBusy ? (
            <button className="ide-btn ide-btn-stop" onClick={handleStop}>
              <Square size={14} /> Stop
            </button>
          ) : (
            <button className="ide-btn ide-btn-run" onClick={handleRunInteractive} title="Run in interactive terminal (Ctrl+Enter)">
              <Play size={14} /> Run
            </button>
          )}

          {onSubmit && (
            <button
              className="ide-btn ide-btn-submit"
              onClick={onSubmit}
              disabled={isSubmitting}
              title="Submit against all test cases (Ctrl+Shift+Enter)"
            >
              <Send size={14} /> {isSubmitting ? 'Evaluating...' : 'Submit'}
            </button>
          )}
        </div>
      </div>

      <div className="ide-editor-pane">
        <IdeEditor
          ref={editorRef}
          value={sourceCode}
          lang={lang}
          theme={theme}
          diagnostics={diagnostics}
          disableContextMenu={disableContextMenu}
          disableClipboard={disableClipboard}
          onChange={onCodeChange}
          onRun={handleRunInteractive}
          onSubmit={onSubmit}
        />
      </div>

      <div
        className={`ide-resizer ${isDragging ? 'dragging' : ''}`}
        onMouseDown={() => setIsDragging(true)}
        title="Drag to resize terminal"
      >
        <div className="ide-resizer-grip" />
      </div>

      <div className="ide-bottom-pane" style={{ height: `${bottomHeight}px` }}>
        <div className="ide-tabs-bar">
          <div className="ide-tabs">
            <button
              className={`ide-tab ${activeTab === 'terminal' ? 'active' : ''}`}
              onClick={() => setActiveTab('terminal')}
            >
              <TerminalIcon size={13} /> Terminal
            </button>
            <button
              className={`ide-tab ${activeTab === 'input' ? 'active' : ''}`}
              onClick={() => setActiveTab('input')}
            >
              <ListChecks size={13} /> Test Input
            </button>
            <button
              className={`ide-tab ${activeTab === 'problems' ? 'active' : ''}`}
              onClick={() => setActiveTab('problems')}
            >
              <AlertTriangle size={13} /> Problems
              {diagnostics.length > 0 && <span className="ide-badge">{diagnostics.length}</span>}
            </button>
            {submitResults && (
              <button
                className={`ide-tab ${activeTab === 'results' ? 'active' : ''}`}
                onClick={() => setActiveTab('results')}
              >
                {submitResults.success ? <CheckCircle2 size={13} /> : <XCircle size={13} />} Results
                <span className={`ide-badge ${submitResults.success ? 'ok' : ''}`}>
                  {submitResults.passed}/{submitResults.total}
                </span>
              </button>
            )}
          </div>

          <div className="ide-toolbar-group">
            <span className="ide-status-pill">
              <span className={`ide-status-dot ${statusDotClass}`} />
              {statusLabel}
            </span>
            {activeTab === 'terminal' && (
              <button
                className="ide-tab"
                style={{ padding: '0 6px' }}
                onClick={() => terminalRef.current?.clear()}
                title="Clear terminal"
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
        </div>

        <div className="ide-panel-body">
          <div style={{ width: '100%', height: '100%', display: activeTab === 'terminal' ? 'block' : 'none' }}>
            <IdeTerminal
              ref={terminalRef}
              onStatusChange={(s, code) => {
                setTermStatus(s);
                setExitCode(code);
              }}
              onDiagnostics={setDiagnostics}
            />
          </div>

          {activeTab === 'input' && (
            <div className="ide-panel-scroll">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: '#8b949e' }}>Custom Standard Input (stdin)</span>
                    <button
                      className="ide-btn ide-btn-run"
                      style={{ padding: '4px 10px', fontSize: '12px' }}
                      onClick={() => handleRunWithStdin(customStdin)}
                    >
                      <Play size={12} /> Run with Stdin
                    </button>
                  </div>
                  <textarea
                    className="ide-stdin-area"
                    value={customStdin}
                    onChange={(e) => setCustomStdin(e.target.value)}
                    placeholder="Enter input lines here, or type directly in the Terminal tab..."
                  />
                </div>

                {samples.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: '#8b949e' }}>Sample Cases</span>
                    {samples.map((s, idx) => (
                      <div key={idx} className="ide-sample-card">
                        <div style={{ fontFamily: 'monospace', color: '#c9d1d9' }}>
                          <strong>#{idx + 1}</strong> Input: <code>{s.in || '(empty)'}</code> | Expected: <code>{s.out}</code>
                        </div>
                        <button
                          className="ide-btn"
                          style={{ padding: '4px 8px', fontSize: '11.5px', background: '#21262d', color: '#e6edf3', borderColor: '#30363d' }}
                          onClick={() => {
                            setCustomStdin(s.in);
                            handleRunWithStdin(s.in);
                          }}
                        >
                          <Play size={11} /> Run Sample
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'problems' && (
            <div className="ide-panel-scroll">
              {diagnostics.length === 0 ? (
                <p style={{ color: '#8b949e', fontSize: '13px', margin: 0 }}>
                  No compiler errors or warnings detected.
                </p>
              ) : (
                diagnostics.map((d, i) => (
                  <button
                    key={i}
                    className="ide-diag-row"
                    onClick={() => editorRef.current?.jumpToLine(d.line, d.column)}
                  >
                    <AlertTriangle size={15} color={d.severity === 'warning' ? '#d29922' : '#ff7b72'} style={{ flexShrink: 0, marginTop: '2px' }} />
                    <div>
                      <div>{d.message}</div>
                      <div style={{ fontSize: '11.5px', color: '#8b949e' }}>
                        Line {d.line}, Col {d.column}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          )}

          {activeTab === 'results' && submitResults && (
            <div className="ide-panel-scroll">
              {submitResults.compile_output && (
                <pre style={{ background: 'rgba(248, 81, 73, 0.12)', color: '#ff7b72', padding: '10px', borderRadius: '8px', fontSize: '12.5px', marginBottom: '10px', whiteSpace: 'pre-wrap' }}>
                  {submitResults.compile_output}
                </pre>
              )}
              <div className="ide-results-grid">
                {submitResults.results?.map((r, idx) => (
                  <div key={idx} className={`ide-result-row ${r.pass ? 'pass' : 'fail'}`}>
                    <span>
                      Test Case #{idx + 1} {r.sample ? '(Sample)' : ''}
                    </span>
                    <strong style={{ color: r.pass ? '#3fb950' : '#ff7b72' }}>{r.verdict}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

