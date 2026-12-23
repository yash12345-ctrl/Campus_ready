import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Play,
  Square,
  RotateCcw,
  Sun,
  Moon,
  Terminal as TerminalIcon,
  ListChecks,
  AlertTriangle,
  Trash2,
  Bookmark,
  Plus,
  Copy,
  Check,
  Download,
  Columns2,
  Rows2,
  FileCode2,
  Sparkles,
  ChevronDown,
  X,
  Code2,
  MoreHorizontal
} from 'lucide-react';
import { IdeEditor, IdeEditorHandle } from '../../ide/IdeEditor';
import { IdeTerminal, IdeTerminalHandle } from '../../ide/IdeTerminal';
import { IdeDiagnostic, IdeLanguage, TerminalStatus } from '../../ide/types';
import './Playground.css';

interface PlaygroundProps {
  onBack?: () => void;
}

interface CodeTemplate {
  id: string;
  name: string;
  desc: string;
  stdin?: string;
  code: Record<IdeLanguage, string>;
}

interface SavedSnippet {
  id: string;
  title: string;
  lang: IdeLanguage;
  code: string;
  stdin: string;
  updatedAt: string;
}

const LANG_META: Record<IdeLanguage, { label: string; badge: string; file: string; runtime: string }> = {
  c: { label: 'C', badge: 'C', file: 'main.c', runtime: 'GCC gnu17' },
  cpp: { label: 'C++', badge: 'C++', file: 'main.cpp', runtime: 'G++ gnu++17' },
  java: { label: 'Java', badge: 'Java', file: 'Main.java', runtime: 'OpenJDK 22' },
  python: { label: 'Python', badge: 'Py', file: 'main.py', runtime: 'Python 3.12' }
};

const TEMPLATES: CodeTemplate[] = [
  {
    id: 'hello',
    name: 'Hello World',
    desc: 'Minimal runnable starter',
    stdin: '',
    code: {
      c: `#include <stdio.h>\n\nint main(void) {\n    printf("Hello from CampusReady C!\\n");\n    return 0;\n}\n`,
      cpp: `#include <iostream>\nusing namespace std;\n\nint main() {\n    cout << "Hello from CampusReady C++!" << endl;\n    return 0;\n}\n`,
      java: `public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello from CampusReady Java!");\n    }\n}\n`,
      python: `print("Hello from CampusReady Python!")\n`
    }
  },
  {
    id: 'array-io',
    name: 'Array Input & Stats',
    desc: 'Read N integers, compute sum & max',
    stdin: '5\n12 45 -3 28 19\n',
    code: {
      c: `#include <stdio.h>\n\nint main(void) {\n    int n;\n    if (scanf("%d", &n) != 1) return 0;\n    int mx = 0;\n    long long sum = 0;\n    for (int i = 0; i < n; i++) {\n        int x;\n        scanf("%d", &x);\n        sum += x;\n        if (i == 0 || x > mx) mx = x;\n    }\n    printf("Sum = %lld, Max = %d\\n", sum, mx);\n    return 0;\n}\n`,
      cpp: `#include <iostream>\n#include <vector>\n#include <algorithm>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n\n    int n;\n    if (!(cin >> n)) return 0;\n    vector<int> a(n);\n    long long sum = 0;\n    for (int i = 0; i < n; i++) {\n        cin >> a[i];\n        sum += a[i];\n    }\n    int mx = *max_element(a.begin(), a.end());\n    cout << "Sum = " << sum << ", Max = " << mx << "\\n";\n    return 0;\n}\n`,
      java: `import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        if (!sc.hasNextInt()) return;\n        int n = sc.nextInt();\n        long sum = 0;\n        int mx = Integer.MIN_VALUE;\n        for (int i = 0; i < n; i++) {\n            int x = sc.nextInt();\n            sum += x;\n            mx = Math.max(mx, x);\n        }\n        System.out.println("Sum = " + sum + ", Max = " + mx);\n    }\n}\n`,
      python: `import sys\n\ndata = list(map(int, sys.stdin.read().split()))\nif data:\n    n = data[0]\n    arr = data[1:1 + n]\n    print(f"Sum = {sum(arr)}, Max = {max(arr)}")\n`
    }
  },
  {
    id: 'binary-search',
    name: 'Binary Search',
    desc: 'O(log N) search in a sorted array',
    stdin: '6 23\n4 8 15 16 23 42\n',
    code: {
      c: `#include <stdio.h>\n#include <stdlib.h>\n\nint binarySearch(const int *a, int n, int target) {\n    int l = 0, r = n - 1;\n    while (l <= r) {\n        int mid = l + (r - l) / 2;\n        if (a[mid] == target) return mid;\n        if (a[mid] < target) l = mid + 1;\n        else r = mid - 1;\n    }\n    return -1;\n}\n\nint main(void) {\n    int n, target;\n    if (scanf("%d %d", &n, &target) != 2) return 0;\n    int *a = (int *)malloc((size_t)n * sizeof(int));\n    for (int i = 0; i < n; i++) scanf("%d", &a[i]);\n    printf("Index: %d\\n", binarySearch(a, n, target));\n    free(a);\n    return 0;\n}\n`,
      cpp: `#include <iostream>\n#include <vector>\nusing namespace std;\n\nint binarySearch(const vector<int>& a, int target) {\n    int l = 0, r = (int)a.size() - 1;\n    while (l <= r) {\n        int mid = l + (r - l) / 2;\n        if (a[mid] == target) return mid;\n        if (a[mid] < target) l = mid + 1;\n        else r = mid - 1;\n    }\n    return -1;\n}\n\nint main() {\n    int n, target;\n    if (!(cin >> n >> target)) return 0;\n    vector<int> a(n);\n    for (int i = 0; i < n; i++) cin >> a[i];\n    cout << "Index: " << binarySearch(a, target) << "\\n";\n    return 0;\n}\n`,
      java: `import java.util.*;\n\npublic class Main {\n    static int binarySearch(int[] a, int target) {\n        int l = 0, r = a.length - 1;\n        while (l <= r) {\n            int mid = l + (r - l) / 2;\n            if (a[mid] == target) return mid;\n            if (a[mid] < target) l = mid + 1;\n            else r = mid - 1;\n        }\n        return -1;\n    }\n\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        if (!sc.hasNextInt()) return;\n        int n = sc.nextInt(), target = sc.nextInt();\n        int[] a = new int[n];\n        for (int i = 0; i < n; i++) a[i] = sc.nextInt();\n        System.out.println("Index: " + binarySearch(a, target));\n    }\n}\n`,
      python: `import sys\n\ndef binary_search(arr, target):\n    l, r = 0, len(arr) - 1\n    while l <= r:\n        mid = (l + r) // 2\n        if arr[mid] == target:\n            return mid\n        if arr[mid] < target:\n            l = mid + 1\n        else:\n            r = mid - 1\n    return -1\n\ndata = list(map(int, sys.stdin.read().split()))\nif len(data) >= 2:\n    n, target = data[0], data[1]\n    arr = data[2:2 + n]\n    print("Index:", binary_search(arr, target))\n`
    }
  },
  {
    id: 'kadane',
    name: 'Max Subarray (Kadane)',
    desc: 'O(N) maximum contiguous subarray sum',
    stdin: '9\n-2 1 -3 4 -1 2 1 -5 4\n',
    code: {
      c: `#include <stdio.h>\n\nint main(void) {\n    int n;\n    if (scanf("%d", &n) != 1) return 0;\n    long long x, cur = 0, best = 0;\n    for (int i = 0; i < n; i++) {\n        scanf("%lld", &x);\n        if (i == 0) cur = best = x;\n        else {\n            cur = (x > cur + x) ? x : cur + x;\n            if (cur > best) best = cur;\n        }\n    }\n    printf("Max Subarray Sum = %lld\\n", best);\n    return 0;\n}\n`,
      cpp: `#include <iostream>\n#include <algorithm>\nusing namespace std;\n\nint main() {\n    int n;\n    if (!(cin >> n)) return 0;\n    long long x, cur = 0, best = 0;\n    for (int i = 0; i < n; i++) {\n        cin >> x;\n        if (i == 0) cur = best = x;\n        else {\n            cur = max(x, cur + x);\n            best = max(best, cur);\n        }\n    }\n    cout << "Max Subarray Sum = " << best << "\\n";\n    return 0;\n}\n`,
      java: `import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        if (!sc.hasNextInt()) return;\n        int n = sc.nextInt();\n        long cur = 0, best = 0;\n        for (int i = 0; i < n; i++) {\n            long x = sc.nextLong();\n            if (i == 0) cur = best = x;\n            else {\n                cur = Math.max(x, cur + x);\n                best = Math.max(best, cur);\n            }\n        }\n        System.out.println("Max Subarray Sum = " + best);\n    }\n}\n`,
      python: `import sys\n\ndata = list(map(int, sys.stdin.read().split()))\nif data:\n    arr = data[1:1 + data[0]]\n    cur = best = arr[0]\n    for x in arr[1:]:\n        cur = max(x, cur + x)\n        best = max(best, cur)\n    print("Max Subarray Sum =", best)\n`
    }
  }
];

const DRAFT_KEY = 'cr_playground_drafts_v1';
const SNIPPETS_KEY = 'cr_playground_snippets_v1';

const loadDrafts = (): Record<IdeLanguage, string> => {
  const defaults: Record<IdeLanguage, string> = {
    c: TEMPLATES[0].code.c,
    cpp: TEMPLATES[0].code.cpp,
    java: TEMPLATES[0].code.java,
    python: TEMPLATES[0].code.python
  };
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return { ...defaults, ...parsed };
  } catch {
    return defaults;
  }
};

const loadSnippets = (): SavedSnippet[] => {
  try {
    const raw = localStorage.getItem(SNIPPETS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

type OutputTab = 'terminal' | 'input' | 'problems';
type LayoutMode = 'split' | 'stacked';
type MobilePane = 'code' | 'output' | 'input' | 'problems';

export const Playground: React.FC<PlaygroundProps> = ({ onBack }) => {
  const editorRef = useRef<IdeEditorHandle | null>(null);
  const terminalRef = useRef<IdeTerminalHandle | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const tplMenuRef = useRef<HTMLDivElement | null>(null);

  const [lang, setLang] = useState<IdeLanguage>('c');
  const [drafts, setDrafts] = useState<Record<IdeLanguage, string>>(loadDrafts);
  const [snippets, setSnippets] = useState<SavedSnippet[]>(loadSnippets);
  const [activeSnippetId, setActiveSnippetId] = useState<string | null>(null);
  const [snippetTitle, setSnippetTitle] = useState('');
  const [showSnippets, setShowSnippets] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [showMobileTools, setShowMobileTools] = useState(false);
  const [mobilePane, setMobilePane] = useState<MobilePane>('code');

  const [theme, setTheme] = useState<'vs-dark' | 'light'>('vs-dark');
  const [layout, setLayout] = useState<LayoutMode>('split');
  const [outputTab, setOutputTab] = useState<OutputTab>('terminal');
  const [customStdin, setCustomStdin] = useState('');

  const [splitPct, setSplitPct] = useState<number>(60);
  const [isDragging, setIsDragging] = useState(false);

  const [termStatus, setTermStatus] = useState<TerminalStatus>('idle');
  const [exitCode, setExitCode] = useState<number | undefined>(undefined);
  const [diagnostics, setDiagnostics] = useState<IdeDiagnostic[]>([]);
  const [copied, setCopied] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const code = drafts[lang];
  const isBusy = termStatus === 'compiling' || termStatus === 'running';
  const lineCount = code.split('\n').length;

  // Persist drafts automatically
  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(drafts));
    } catch {
      // Ignore storage quota errors
    }
  }, [drafts]);

  // Persist snippets
  useEffect(() => {
    try {
      localStorage.setItem(SNIPPETS_KEY, JSON.stringify(snippets));
    } catch {
      // Ignore
    }
  }, [snippets]);

  // Close template menu on outside click
  useEffect(() => {
    if (!showTemplates) return;
    const onDocClick = (e: MouseEvent) => {
      if (tplMenuRef.current && !tplMenuRef.current.contains(e.target as Node)) {
        setShowTemplates(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [showTemplates]);

  // Draggable splitter (horizontal in split mode, vertical in stacked mode)
  useEffect(() => {
    if (!isDragging) return;
    const onMove = (e: MouseEvent) => {
      const container = bodyRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (layout === 'split') {
        const pct = ((e.clientX - rect.left) / rect.width) * 100;
        setSplitPct(Math.max(32, Math.min(76, pct)));
      } else {
        const pct = ((e.clientY - rect.top) / rect.height) * 100;
        setSplitPct(Math.max(30, Math.min(78, pct)));
      }
    };
    const onUp = () => setIsDragging(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isDragging, layout]);

  const updateCode = (val: string) => {
    setDrafts((prev) => ({ ...prev, [lang]: val }));
  };

  const selectMobilePane = (pane: MobilePane) => {
    setMobilePane(pane);
    if (pane === 'output') setOutputTab('terminal');
    else if (pane === 'input') setOutputTab('input');
    else if (pane === 'problems') setOutputTab('problems');
    // Ensure xterm / Monaco recalculate dimensions after becoming visible
    window.setTimeout(() => window.dispatchEvent(new Event('resize')), 40);
  };

  const handleRun = (stdinOverride?: string) => {
    setOutputTab('terminal');
    setMobilePane('output');
    setDiagnostics([]);
    const inputToUse = stdinOverride !== undefined ? stdinOverride : customStdin.trim() ? customStdin : undefined;
    window.setTimeout(() => window.dispatchEvent(new Event('resize')), 40);
    terminalRef.current?.run(lang, code, inputToUse);
  };

  const handleStop = () => {
    terminalRef.current?.kill();
  };

  const handleApplyTemplate = (tpl: CodeTemplate) => {
    updateCode(tpl.code[lang]);
    if (tpl.stdin !== undefined) {
      setCustomStdin(tpl.stdin);
    }
    setActiveSnippetId(null);
    setShowTemplates(false);
    setShowMobileTools(false);
    setMobilePane('code');
  };

  const handleReset = () => {
    updateCode(TEMPLATES[0].code[lang]);
    setCustomStdin('');
    setActiveSnippetId(null);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownload = () => {
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = LANG_META[lang].file;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveSnippet = () => {
    const trimmed = snippetTitle.trim() || `${LANG_META[lang].label} Practice #${snippets.length + 1}`;
    const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    if (activeSnippetId) {
      setSnippets((prev) =>
        prev.map((s) =>
          s.id === activeSnippetId
            ? { ...s, title: trimmed, lang, code, stdin: customStdin, updatedAt: nowLabel }
            : s
        )
      );
    } else {
      const next: SavedSnippet = {
        id: `snip-${Date.now()}`,
        title: trimmed,
        lang,
        code,
        stdin: customStdin,
        updatedAt: nowLabel
      };
      setSnippets((prev) => [next, ...prev]);
      setActiveSnippetId(next.id);
    }
    setSnippetTitle('');
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1600);
  };

  const handleLoadSnippet = (snip: SavedSnippet) => {
    setLang(snip.lang);
    setDrafts((prev) => ({ ...prev, [snip.lang]: snip.code }));
    setCustomStdin(snip.stdin || '');
    setActiveSnippetId(snip.id);
    setSnippetTitle(snip.title);
    if (window.innerWidth <= 768) {
      setShowSnippets(false);
      setMobilePane('code');
    }
  };

  const handleDeleteSnippet = (id: string) => {
    setSnippets((prev) => prev.filter((s) => s.id !== id));
    if (activeSnippetId === id) {
      setActiveSnippetId(null);
    }
  };

  const statusLabel =
    termStatus === 'compiling'
      ? 'Compiling...'
      : termStatus === 'running'
        ? 'Running'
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
    <div className={`pg-studio ${theme === 'light' ? 'pg-light' : ''}`}>
      {/* Slim Top Studio Bar */}
      <header className="pg-header">
        <div className="pg-header-left">
          {onBack && (
            <button type="button" className="pg-back-btn" onClick={onBack} title="Back to Dashboard">
              <ArrowLeft size={15} />
              <span>Dashboard</span>
            </button>
          )}

          <div className="pg-brand">
            <FileCode2 size={15} className="pg-brand-icon" />
            <span className="pg-brand-name">Code Playground</span>
            <span className="pg-file-pill">{LANG_META[lang].file}</span>
          </div>

          <div className="pg-lang-tabs" role="tablist" aria-label="Programming language">
            {(['c', 'cpp', 'java', 'python'] as IdeLanguage[]).map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={lang === key}
                className={`pg-lang-tab ${lang === key ? 'active' : ''}`}
                onClick={() => setLang(key)}
              >
                {LANG_META[key].label}
              </button>
            ))}
          </div>

          <select
            className="pg-lang-select-mobile"
            value={lang}
            onChange={(e) => setLang(e.target.value as IdeLanguage)}
            aria-label="Programming language"
          >
            {(['c', 'cpp', 'java', 'python'] as IdeLanguage[]).map((key) => (
              <option key={key} value={key}>
                {LANG_META[key].label} · {LANG_META[key].file}
              </option>
            ))}
          </select>
        </div>

        <div className="pg-header-right">
          {/* Desktop Tools */}
          <div className="pg-desktop-tools">
            {/* Templates dropdown */}
            <div className="pg-menu-anchor" ref={tplMenuRef}>
              <button
                type="button"
                className={`pg-tool-btn ${showTemplates ? 'active' : ''}`}
                onClick={() => setShowTemplates((v) => !v)}
              >
                <Sparkles size={14} />
                <span>Templates</span>
                <ChevronDown size={13} />
              </button>

              {showTemplates && (
                <div className="pg-dropdown" role="menu">
                  <div className="pg-dropdown-head">Starter Templates ({LANG_META[lang].label})</div>
                  {TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      className="pg-dropdown-item"
                      onClick={() => handleApplyTemplate(tpl)}
                    >
                      <strong>{tpl.name}</strong>
                      <span>{tpl.desc}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Snippets drawer toggle */}
            <button
              type="button"
              className={`pg-tool-btn ${showSnippets ? 'active' : ''}`}
              onClick={() => setShowSnippets((v) => !v)}
              title="Saved code snippets"
            >
              <Bookmark size={14} />
              <span>Snippets</span>
              {snippets.length > 0 && <span className="pg-count-pill">{snippets.length}</span>}
            </button>

            <span className="pg-sep" />

            <button
              type="button"
              className="pg-icon-btn"
              onClick={() => setLayout((l) => (l === 'split' ? 'stacked' : 'split'))}
              title={layout === 'split' ? 'Switch to stacked layout' : 'Switch to side-by-side layout'}
            >
              {layout === 'split' ? <Rows2 size={15} /> : <Columns2 size={15} />}
            </button>

            <button
              type="button"
              className="pg-icon-btn"
              onClick={() => setTheme((t) => (t === 'vs-dark' ? 'light' : 'vs-dark'))}
              title="Toggle dark / light editor theme"
            >
              {theme === 'vs-dark' ? <Sun size={15} /> : <Moon size={15} />}
            </button>

            <button type="button" className="pg-icon-btn" onClick={handleCopy} title="Copy code">
              {copied ? <Check size={15} color="#3fb950" /> : <Copy size={15} />}
            </button>

            <button type="button" className="pg-icon-btn" onClick={handleDownload} title={`Download ${LANG_META[lang].file}`}>
              <Download size={15} />
            </button>

            <button type="button" className="pg-icon-btn" onClick={handleReset} title="Reset to Hello World">
              <RotateCcw size={15} />
            </button>

            <span className="pg-sep" />
          </div>

          {/* Mobile Tools Button */}
          <button
            type="button"
            className={`pg-icon-btn pg-mobile-tools-btn ${showMobileTools ? 'active' : ''}`}
            onClick={() => setShowMobileTools(true)}
            aria-label="Playground tools"
            title="Templates, snippets & actions"
          >
            <MoreHorizontal size={17} />
          </button>

          {isBusy ? (
            <button type="button" className="pg-run-btn stop" onClick={handleStop}>
              <Square size={13} fill="currentColor" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="button"
              className="pg-run-btn"
              onClick={() => handleRun()}
              title="Run code (Ctrl+Enter)"
            >
              <Play size={13} fill="currentColor" />
              <span>Run</span>
            </button>
          )}
        </div>
      </header>

      {/* Mobile Pane Switcher (visible ≤ 768px) */}
      <nav className="pg-mobile-tabs" aria-label="Workspace view">
        <button
          type="button"
          className={`pg-mtab ${mobilePane === 'code' ? 'active' : ''}`}
          onClick={() => selectMobilePane('code')}
        >
          <Code2 size={14} />
          <span>Code</span>
        </button>
        <button
          type="button"
          className={`pg-mtab ${mobilePane === 'output' ? 'active' : ''}`}
          onClick={() => selectMobilePane('output')}
        >
          <TerminalIcon size={14} />
          <span>Output</span>
          <span className={`pg-status-dot ${statusDotClass}`} />
        </button>
        <button
          type="button"
          className={`pg-mtab ${mobilePane === 'input' ? 'active' : ''}`}
          onClick={() => selectMobilePane('input')}
        >
          <ListChecks size={14} />
          <span>Input</span>
          {customStdin.trim().length > 0 && <span className="pg-dot-ind" />}
        </button>
        <button
          type="button"
          className={`pg-mtab ${mobilePane === 'problems' ? 'active' : ''}`}
          onClick={() => selectMobilePane('problems')}
        >
          <AlertTriangle size={14} />
          <span>Issues</span>
          {diagnostics.length > 0 && <span className="pg-err-badge">{diagnostics.length}</span>}
        </button>
      </nav>

      {/* Main Workspace: Optional Snippets Drawer + Resizable Editor/Output Split */}
      <div className="pg-main">
        {showSnippets && (
          <div className="pg-snippets-backdrop" onClick={() => setShowSnippets(false)}>
            <aside
              className="pg-snippets-drawer"
              aria-label="Saved snippets"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="pg-drawer-head">
                <span>Saved Snippets</span>
                <button
                  type="button"
                  className="pg-drawer-close"
                  onClick={() => setShowSnippets(false)}
                  aria-label="Close snippets"
                >
                  <X size={14} />
                </button>
              </div>

              <div className="pg-snippet-save">
                <input
                  type="text"
                  className="pg-snippet-input"
                  placeholder="Snippet title..."
                  value={snippetTitle}
                  onChange={(e) => setSnippetTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveSnippet();
                  }}
                />
                <button type="button" className="pg-snippet-add" onClick={handleSaveSnippet}>
                  {savedNotice ? <Check size={13} /> : <Plus size={13} />}
                  <span>{savedNotice ? 'Saved' : activeSnippetId ? 'Update' : 'Save'}</span>
                </button>
              </div>

              <div className="pg-snippet-list">
                {snippets.length === 0 ? (
                  <p className="pg-snippet-empty">
                    Save your favorite practice solutions or boilerplate snippets here for quick reuse.
                  </p>
                ) : (
                  snippets.map((snip) => (
                    <div
                      key={snip.id}
                      className={`pg-snippet-card ${activeSnippetId === snip.id ? 'active' : ''}`}
                      onClick={() => handleLoadSnippet(snip)}
                    >
                      <div className="pg-snippet-top">
                        <span className="pg-snippet-lang">{LANG_META[snip.lang].badge}</span>
                        <strong className="pg-snippet-title">{snip.title}</strong>
                        <button
                          type="button"
                          className="pg-snippet-del"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteSnippet(snip.id);
                          }}
                          title="Delete snippet"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                      <span className="pg-snippet-time">Updated {snip.updatedAt}</span>
                    </div>
                  ))
                )}
              </div>
            </aside>
          </div>
        )}

        <div className={`pg-workspace ${layout} pg-mpane-${mobilePane}`} ref={bodyRef}>
          {/* Code Editor Pane */}
          <section
            className="pg-editor-pane"
            style={layout === 'split' ? { width: `${splitPct}%` } : { height: `${splitPct}%` }}
          >
            <IdeEditor
              ref={editorRef}
              value={code}
              lang={lang}
              theme={theme}
              diagnostics={diagnostics}
              onChange={updateCode}
              onRun={() => handleRun()}
            />
          </section>

          {/* Draggable Splitter */}
          <div
            className={`pg-splitter ${layout} ${isDragging ? 'dragging' : ''}`}
            onMouseDown={() => setIsDragging(true)}
            title="Drag to resize editor and output"
          >
            <div className="pg-splitter-grip" />
          </div>

          {/* Live Output, Test Input & Problems Pane */}
          <section className="pg-output-pane">
            <div className="pg-output-bar">
              <div className="pg-output-tabs">
                <button
                  type="button"
                  className={`pg-out-tab ${outputTab === 'terminal' ? 'active' : ''}`}
                  onClick={() => setOutputTab('terminal')}
                >
                  <TerminalIcon size={13} />
                  <span>Output</span>
                </button>
                <button
                  type="button"
                  className={`pg-out-tab ${outputTab === 'input' ? 'active' : ''}`}
                  onClick={() => setOutputTab('input')}
                >
                  <ListChecks size={13} />
                  <span>Input (stdin)</span>
                  {customStdin.trim().length > 0 && <span className="pg-dot-ind" />}
                </button>
                <button
                  type="button"
                  className={`pg-out-tab ${outputTab === 'problems' ? 'active' : ''}`}
                  onClick={() => setOutputTab('problems')}
                >
                  <AlertTriangle size={13} />
                  <span>Problems</span>
                  {diagnostics.length > 0 && <span className="pg-err-badge">{diagnostics.length}</span>}
                </button>
              </div>

              <div className="pg-output-actions">
                <span className="pg-status-pill">
                  <span className={`pg-status-dot ${statusDotClass}`} />
                  {statusLabel}
                </span>
                {outputTab === 'terminal' && (
                  <button
                    type="button"
                    className="pg-clear-btn"
                    onClick={() => terminalRef.current?.clear()}
                    title="Clear terminal output"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>

            <div className="pg-output-body">
              <div style={{ width: '100%', height: '100%', display: outputTab === 'terminal' ? 'block' : 'none' }}>
                <IdeTerminal
                  ref={terminalRef}
                  onStatusChange={(s, codeVal) => {
                    setTermStatus(s);
                    setExitCode(codeVal);
                  }}
                  onDiagnostics={(items) => {
                    setDiagnostics(items);
                    if (items.length > 0 && items.some((d) => d.severity === 'error')) {
                      // Keep terminal visible so user sees compiler output, badge highlights Problems tab
                    }
                  }}
                />
              </div>

              {outputTab === 'input' && (
                <div className="pg-stdin-panel">
                  <div className="pg-stdin-head">
                    <div>
                      <strong>Standard Input (stdin)</strong>
                      <p>Automatically passed when you click Run, or leave empty for live typing in Output.</p>
                    </div>
                    <div className="pg-stdin-btns">
                      {customStdin && (
                        <button type="button" className="pg-tool-btn" onClick={() => setCustomStdin('')}>
                          Clear
                        </button>
                      )}
                      <button type="button" className="pg-run-btn sm" onClick={() => handleRun(customStdin)}>
                        <Play size={12} fill="currentColor" />
                        <span>Run with Input</span>
                      </button>
                    </div>
                  </div>
                  <textarea
                    className="pg-stdin-textarea"
                    value={customStdin}
                    onChange={(e) => setCustomStdin(e.target.value)}
                    placeholder={`Example:\n5\n10 20 30 40 50`}
                    spellCheck={false}
                  />
                </div>
              )}

              {outputTab === 'problems' && (
                <div className="pg-problems-panel">
                  {diagnostics.length === 0 ? (
                    <div className="pg-problems-empty">No compiler errors or warnings.</div>
                  ) : (
                    diagnostics.map((d, i) => (
                      <button
                        key={i}
                        type="button"
                        className="pg-diag-item"
                        onClick={() => {
                          selectMobilePane('code');
                          window.setTimeout(() => editorRef.current?.jumpToLine(d.line, d.column), 60);
                        }}
                      >
                        <AlertTriangle
                          size={14}
                          color={d.severity === 'warning' ? '#d29922' : '#ff7b72'}
                          style={{ flexShrink: 0, marginTop: '2px' }}
                        />
                        <div className="pg-diag-text">
                          <div>{d.message}</div>
                          <span>
                            {LANG_META[lang].file}:{d.line}:{d.column}
                          </span>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Mobile Tools Bottom Sheet */}
      {showMobileTools && (
        <div className="pg-sheet-backdrop" onClick={() => setShowMobileTools(false)}>
          <div
            className="pg-mobile-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Playground tools"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pg-sheet-handle" aria-hidden="true" />
            <div className="pg-sheet-head">
              <span>Playground Tools · {LANG_META[lang].label}</span>
              <button
                type="button"
                className="pg-drawer-close"
                onClick={() => setShowMobileTools(false)}
                aria-label="Close tools"
              >
                <X size={16} />
              </button>
            </div>

            <div className="pg-sheet-body">
              <div className="pg-sheet-section-title">Quick Actions</div>
              <div className="pg-sheet-actions">
                <button
                  type="button"
                  className="pg-sheet-act-btn"
                  onClick={() => {
                    setShowMobileTools(false);
                    setShowSnippets(true);
                  }}
                >
                  <Bookmark size={16} />
                  <span>Snippets {snippets.length > 0 ? `(${snippets.length})` : ''}</span>
                </button>
                <button
                  type="button"
                  className="pg-sheet-act-btn"
                  onClick={() => {
                    void handleCopy();
                    setShowMobileTools(false);
                  }}
                >
                  {copied ? <Check size={16} color="#3fb950" /> : <Copy size={16} />}
                  <span>{copied ? 'Copied' : 'Copy Code'}</span>
                </button>
                <button
                  type="button"
                  className="pg-sheet-act-btn"
                  onClick={() => {
                    handleDownload();
                    setShowMobileTools(false);
                  }}
                >
                  <Download size={16} />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  className="pg-sheet-act-btn"
                  onClick={() => {
                    setTheme((t) => (t === 'vs-dark' ? 'light' : 'vs-dark'));
                    setShowMobileTools(false);
                  }}
                >
                  {theme === 'vs-dark' ? <Sun size={16} /> : <Moon size={16} />}
                  <span>{theme === 'vs-dark' ? 'Light Theme' : 'Dark Theme'}</span>
                </button>
                <button
                  type="button"
                  className="pg-sheet-act-btn"
                  onClick={() => {
                    terminalRef.current?.clear();
                    setShowMobileTools(false);
                  }}
                >
                  <Trash2 size={16} />
                  <span>Clear Output</span>
                </button>
                <button
                  type="button"
                  className="pg-sheet-act-btn danger"
                  onClick={() => {
                    handleReset();
                    setShowMobileTools(false);
                  }}
                >
                  <RotateCcw size={16} />
                  <span>Reset Code</span>
                </button>
              </div>

              <div className="pg-sheet-section-title">Starter Templates ({LANG_META[lang].label})</div>
              <div className="pg-sheet-tpls">
                {TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    className="pg-dropdown-item"
                    onClick={() => handleApplyTemplate(tpl)}
                  >
                    <strong>{tpl.name}</strong>
                    <span>{tpl.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Slim Bottom Status Bar */}
      <footer className="pg-footer">
        <div className="pg-footer-left">
          <span>{LANG_META[lang].runtime}</span>
          <span>·</span>
          <span>{lineCount} lines</span>
          <span>·</span>
          <span>Auto-saved locally</span>
        </div>
        <div className="pg-footer-right">
          <span>
            <kbd>Ctrl</kbd> + <kbd>Enter</kbd> Run
          </span>
        </div>
      </footer>
    </div>
  );
};
