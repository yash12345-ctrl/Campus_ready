import React, { useState, useEffect, useMemo, useRef } from 'react';
import { apiRequest } from '../../api/client';
import { User } from '../../types';
import {
  PageHeader,
  Modal,
  SearchInput,
  EmptyState,
  Field,
  Toast,
  Alert,
  SegmentedControl
} from '../shared/FacultyUI';
import {
  BookOpen,
  CheckCircle2,
  Code2,
  Copy,
  Eye,
  FileCode,
  FileText,
  FlaskConical,
  Lock,
  Play,
  Plus,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  Wand2,
  XCircle
} from 'lucide-react';

interface BankQuestion {
  id: string;
  db_id: number;
  title: string;
  type: 'mcq' | 'code';
  topic: string;
  level: number;
  custom: boolean;
  class_id: number | null;
  test_only: boolean;
  compare_mode: 'exact' | 'lenient';
  has_files: boolean;
  is_function_only?: boolean;
  lang: string | null;
  hidden: number;
  preview: string;
}

interface QuestionDetail {
  id: string;
  db_id: number;
  slug: string;
  title: string;
  type: 'mcq' | 'code';
  topic: string;
  level: number;
  interview: boolean;
  test_only: boolean;
  compare_mode: 'exact' | 'lenient';
  files: { input_files?: Array<{ name: string; content: string }>; output_file?: string | null } | null;
  fn_spec?: { fn_name: string; return_type: string; params: Array<{ name: string; type: string }> } | null;
  question: string;
  code: string;
  options: string[];
  answer: number | null;
  hint: string;
  explain: string;
  samples: Array<{ in: string; out: string; files?: any }>;
  tests: Array<{ in: string; out: string; files?: any }>;
  solution: string;
  lang: string;
  class_id: number | null;
  class_code: string | null;
  is_library: boolean;
  created_at: string;
}

interface DryRunItem {
  index: number;
  type: 'mcq' | 'code';
  title: string;
  topic: string;
  level: number;
  lang: string;
  compare_mode: 'exact' | 'lenient';
  test_only: boolean;
  question: string;
  code: string;
  options: string[];
  answer: number | null;
  explain: string;
  samples: any[];
  tests: any[];
  files: { input_files?: Array<{ name: string; content: string }>; output_file?: string | null } | null;
  errors: string[];
  warnings: string[];
  dryRunCheck?: {
    ran: boolean;
    ok: boolean;
    passed?: number;
    total?: number;
    compile_output?: string;
    error?: string;
    results?: Array<{ kind: string; pass: boolean; verdict: string; expected: string; got: string }>;
  } | null;
}

interface DryRunReport {
  total: number;
  valid_count: number;
  error_count: number;
  ready_to_import: boolean;
  items: DryRunItem[];
}

interface QuestionTabProps {
  user: User;
  classes: any[];
  selectedClassId: string;
}

const LEVEL_LABEL: Record<number, { text: string; tone: string }> = {
  1: { text: 'Easy', tone: 'green' },
  2: { text: 'Medium', tone: 'amber' },
  3: { text: 'Hard', tone: 'red' }
};

const LANG_LABEL: Record<string, string> = {
  c: 'C',
  cpp: 'C++',
  java: 'Java',
  python: 'Python'
};

export const QuestionTab: React.FC<QuestionTabProps> = ({ user, classes, selectedClassId }) => {
  const [mode, setMode] = useState<'bank' | 'import' | 'function' | 'snippet'>('bank');
  const [items, setItems] = useState<BankQuestion[]>([]);
  const [topics, setTopics] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');

  // Bank filters
  const [search, setSearch] = useState('');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'library' | 'custom'>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'mcq' | 'code'>('all');
  const [topicFilter, setTopicFilter] = useState('all');
  const [optionFilter, setOptionFilter] = useState<'all' | 'test_only' | 'lenient' | 'files'>('all');

  // Preview modal
  const [previewing, setPreviewing] = useState<QuestionDetail | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [checkRun, setCheckRun] = useState<any>(null);
  const [checkingSolution, setCheckingSolution] = useState(false);

  // Copy from library modal
  const [copyTarget, setCopyTarget] = useState<BankQuestion | QuestionDetail | null>(null);
  const [copyTitle, setCopyTitle] = useState('');
  const [copyClassId, setCopyClassId] = useState('');
  const [copyTestOnly, setCopyTestOnly] = useState(false);
  const [copyCompare, setCopyCompare] = useState<'exact' | 'lenient'>('exact');
  const [copying, setCopying] = useState(false);
  const [copyErr, setCopyErr] = useState('');

  // Template import state
  const [templateText, setTemplateText] = useState('');
  const [importClassId, setImportClassId] = useState(() =>
    selectedClassId && selectedClassId !== 'all' ? selectedClassId : user.is_admin ? '' : String(classes[0]?.id || '')
  );
  const [runTestsOnDryRun, setRunTestsOnDryRun] = useState(true);
  const [dryRunning, setDryRunning] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importErr, setImportErr] = useState('');
  const [dryRun, setDryRun] = useState<DryRunReport | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Manual quick-create modal
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    type: 'mcq' as 'mcq' | 'code',
    title: '',
    topic: 'custom',
    level: 1,
    lang: 'c',
    class_id: selectedClassId && selectedClassId !== 'all' ? selectedClassId : user.is_admin ? '' : String(classes[0]?.id || ''),
    compare_mode: 'exact' as 'exact' | 'lenient',
    test_only: false,
    question: '',
    code: '',
    options: ['', '', '', ''],
    answer: 0,
    hint: '',
    explain: '',
    sampleIn: '',
    sampleOut: '',
    hiddenIn: '',
    hiddenOut: '',
    solution: ''
  });
  const [creating, setCreating] = useState(false);
  const [createErr, setCreateErr] = useState('');

  // Function-only (LeetCode-style) builder + test generator
  const [fnForm, setFnForm] = useState({
    title: 'Sum of Array Elements',
    topic: 'arrays',
    level: 1,
    lang: 'c',
    class_id: selectedClassId && selectedClassId !== 'all' ? selectedClassId : user.is_admin ? '' : String(classes[0]?.id || ''),
    test_only: false,
    fn_name: 'arraySum',
    return_type: 'int',
    params: [{ name: 'nums', type: 'int[]' }] as Array<{ name: string; type: string }>,
    question: 'Implement arraySum(nums, nums_len) to return the sum of all integers in the array.',
    solution: 'int arraySum(const int* nums, int nums_len) {\n    int s = 0;\n    for (int i = 0; i < nums_len; i++) s += nums[i];\n    return s;\n}\n',
    count: 6
  });
  const [fnGen, setFnGen] = useState<any>(null);
  const [fnGenerating, setFnGenerating] = useState(false);
  const [fnSaving, setFnSaving] = useState(false);
  const [fnErr, setFnErr] = useState('');

  // Try a Snippet (Run any C / C++ / Java / Python code directly on faculty page)
  const [snipLang, setSnipLang] = useState<'c' | 'cpp' | 'java' | 'python'>('c');
  const [snipCode, setSnipCode] = useState(
    '#include <stdio.h>\n\nint main(void) {\n    int n = 5, sum = 0;\n    for (int i = 1; i <= n; i++) sum += i;\n    printf("Sum 1..%d = %d\\n", n, sum);\n    return 0;\n}\n'
  );
  const [snipStdin, setSnipStdin] = useState('');
  const [snipRunning, setSnipRunning] = useState(false);
  const [snipOut, setSnipOut] = useState<any>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((c) => (c === msg ? '' : c)), 3800);
  };

  const loadBank = async () => {
    setLoading(true);
    try {
      const qs = selectedClassId && selectedClassId !== 'all' ? `?class_id=${selectedClassId}` : '';
      const res = await apiRequest<{ topics: Array<{ id: string; name: string }>; items: BankQuestion[] }>(
        `/faculty/question-bank${qs}`
      );
      setTopics(res.topics || []);
      setItems(res.items || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadBank();
  }, [selectedClassId]);

  useEffect(() => {
    if (selectedClassId && selectedClassId !== 'all') {
      setImportClassId(selectedClassId);
    } else if (!user.is_admin && !importClassId && classes[0]?.id) {
      setImportClassId(String(classes[0].id));
    }
  }, [selectedClassId, classes, user.is_admin]);

  const stats = useMemo(() => {
    let library = 0;
    let custom = 0;
    let mcq = 0;
    let code = 0;
    let testOnly = 0;
    let lenient = 0;
    let files = 0;
    for (const q of items) {
      if (q.custom) custom++;
      else library++;
      if (q.type === 'mcq') mcq++;
      else code++;
      if (q.test_only) testOnly++;
      if (q.compare_mode === 'lenient') lenient++;
      if (q.has_files) files++;
    }
    return { library, custom, mcq, code, testOnly, lenient, files };
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (scopeFilter === 'library' && it.custom) return false;
      if (scopeFilter === 'custom' && !it.custom) return false;
      if (typeFilter !== 'all' && it.type !== typeFilter) return false;
      if (topicFilter !== 'all' && it.topic !== topicFilter) return false;
      if (optionFilter === 'test_only' && !it.test_only) return false;
      if (optionFilter === 'lenient' && it.compare_mode !== 'lenient') return false;
      if (optionFilter === 'files' && !it.has_files) return false;
      if (q && !`${it.title} ${it.topic} ${it.id} ${it.preview} ${it.lang || ''}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [items, search, scopeFilter, typeFilter, topicFilter, optionFilter]);

  const classMap = useMemo(() => {
    const m = new Map<number, string>();
    for (const c of classes) m.set(Number(c.id), c.code || c.name);
    return m;
  }, [classes]);

  const openPreview = async (id: string) => {
    setLoadingPreview(true);
    setCheckRun(null);
    try {
      const detail = await apiRequest<QuestionDetail>(`/faculty/questions/${encodeURIComponent(id)}`);
      setPreviewing(detail);
    } catch (e: any) {
      notify(e.message || 'Unable to load question preview.');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleCheckPreviewSolution = async () => {
    if (!previewing || previewing.type !== 'code' || !previewing.solution) return;
    const allTests = [...(previewing.samples || []), ...(previewing.tests || [])];
    if (!allTests.length) return;
    setCheckingSolution(true);
    setCheckRun(null);
    try {
      const res = await apiRequest('/faculty/questions/check', {
        method: 'POST',
        body: JSON.stringify({
          solution: previewing.solution,
          tests: allTests,
          lang: previewing.lang || 'c',
          compare_mode: previewing.compare_mode,
          files: previewing.files,
          fn_spec: previewing.fn_spec || null
        })
      });
      setCheckRun(res);
    } catch (e: any) {
      setCheckRun({ compile_output: e.message || 'Solution check failed', results: [] });
    } finally {
      setCheckingSolution(false);
    }
  };

  const openCopyModal = (q: BankQuestion | QuestionDetail) => {
    setCopyTarget(q);
    setCopyTitle(`${q.title} (Copy)`);
    setCopyClassId(
      selectedClassId && selectedClassId !== 'all'
        ? selectedClassId
        : classes[0]?.id
          ? String(classes[0].id)
          : ''
    );
    setCopyTestOnly(Boolean(q.test_only));
    setCopyCompare(q.compare_mode === 'lenient' ? 'lenient' : 'exact');
    setCopyErr('');
  };

  const handleCopySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!copyTarget) return;
    setCopying(true);
    setCopyErr('');
    try {
      const copied = await apiRequest<QuestionDetail>(`/faculty/questions/${encodeURIComponent(copyTarget.id)}/copy`, {
        method: 'POST',
        body: JSON.stringify({
          title: copyTitle.trim() || `${copyTarget.title} (Copy)`,
          class_id: copyClassId ? Number(copyClassId) : null,
          test_only: copyTestOnly,
          compare_mode: copyCompare
        })
      });
      setCopyTarget(null);
      setPreviewing(null);
      await loadBank();
      notify(`Copied "${copied.title}" into your question bank.`);
    } catch (err: any) {
      setCopyErr(err.message || 'Copy failed');
    } finally {
      setCopying(false);
    }
  };

  const handleDelete = async (id: string, title: string) => {
    if (!confirm(`Delete custom question "${title}"?`)) return;
    try {
      await apiRequest(`/faculty/questions/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (previewing?.id === id) setPreviewing(null);
      await loadBank();
      notify(`Deleted "${title}".`);
    } catch (err: any) {
      notify(err.message || 'Failed to delete question.');
    }
  };

  const handleLoadExample = async () => {
    setImportErr('');
    setDryRun(null);
    try {
      const res = await apiRequest<{ template: string }>('/faculty/questions/template-example');
      setTemplateText(res.template || '');
    } catch (err: any) {
      setImportErr(err.message || 'Failed to load example template');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setTemplateText(String(reader.result || ''));
      setDryRun(null);
      setImportErr('');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDryRun = async () => {
    setImportErr('');
    setDryRun(null);
    if (!templateText.trim()) {
      setImportErr('Paste a question template or load the example first.');
      return;
    }
    setDryRunning(true);
    try {
      const res = await apiRequest<DryRunReport>('/faculty/questions/import', {
        method: 'POST',
        body: JSON.stringify({
          template: templateText,
          class_id: importClassId ? Number(importClassId) : null,
          dry_run: true,
          run_tests: runTestsOnDryRun
        })
      });
      setDryRun(res);
    } catch (err: any) {
      setImportErr(err.message || 'Dry-run check failed');
    } finally {
      setDryRunning(false);
    }
  };

  const handleConfirmImport = async () => {
    setImportErr('');
    setImporting(true);
    try {
      const res = await apiRequest<{ created_count: number }>('/faculty/questions/import', {
        method: 'POST',
        body: JSON.stringify({
          template: templateText,
          class_id: importClassId ? Number(importClassId) : null,
          dry_run: false,
          run_tests: false
        })
      });
      setTemplateText('');
      setDryRun(null);
      await loadBank();
      setMode('bank');
      notify(`Imported ${res.created_count} question${res.created_count === 1 ? '' : 's'} into the question bank.`);
    } catch (err: any) {
      setImportErr(err.message || 'Import failed');
    } finally {
      setImporting(false);
    }
  };

  const handleGenerateFnTests = async () => {
    setFnErr('');
    setFnGen(null);
    setFnGenerating(true);
    try {
      const res = await apiRequest('/faculty/questions/generate-tests', {
        method: 'POST',
        body: JSON.stringify({
          fn_spec: { fn_name: fnForm.fn_name, return_type: fnForm.return_type, params: fnForm.params },
          solution: fnForm.solution,
          lang: fnForm.lang,
          count: fnForm.count
        })
      });
      setFnGen(res);
      if (!res.ok && res.compile_output) setFnErr('Reference solution failed to compile.');
    } catch (err: any) {
      setFnErr(err.message || 'Failed to generate tests');
    } finally {
      setFnGenerating(false);
    }
  };

  const handleSaveFnQuestion = async () => {
    if (!fnGen?.ok) return;
    setFnSaving(true);
    setFnErr('');
    try {
      await apiRequest('/faculty/questions', {
        method: 'POST',
        body: JSON.stringify({
          type: 'code',
          title: fnForm.title.trim(),
          topic: fnForm.topic || 'custom',
          level: fnForm.level,
          lang: fnForm.lang,
          class_id: fnForm.class_id ? Number(fnForm.class_id) : null,
          test_only: fnForm.test_only,
          question: fnForm.question.trim(),
          code: fnGen.starter,
          solution: fnForm.solution,
          samples: fnGen.samples,
          tests: fnGen.tests,
          fn_spec: fnGen.fn_spec
        })
      });
      setFnGen(null);
      await loadBank();
      setMode('bank');
      notify(`Saved function-only question "${fnForm.title}" with ${fnGen.samples.length} sample + ${fnGen.tests.length} hidden generated tests.`);
    } catch (err: any) {
      setFnErr(err.message || 'Failed to save question');
    } finally {
      setFnSaving(false);
    }
  };

  const handleRunSnippet = async () => {
    setSnipRunning(true);
    setSnipOut(null);
    try {
      const res = await apiRequest('/faculty/snippet/run', {
        method: 'POST',
        body: JSON.stringify({ source_code: snipCode, stdin: snipStdin, lang: snipLang })
      });
      setSnipOut(res);
    } catch (err: any) {
      setSnipOut({ status: 'error', stderr: err.message || 'Execution failed' });
    } finally {
      setSnipRunning(false);
    }
  };

  const handleManualCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setCreateErr('');
    try {
      const payload: any = {
        type: createForm.type,
        title: createForm.title.trim(),
        topic: createForm.topic || 'custom',
        level: createForm.level,
        class_id: createForm.class_id ? Number(createForm.class_id) : null,
        compare_mode: createForm.compare_mode,
        test_only: createForm.test_only,
        question: createForm.question.trim(),
        code: createForm.code,
        hint: createForm.hint,
        explain: createForm.explain
      };
      if (createForm.type === 'mcq') {
        const opts = createForm.options.map((o) => o.trim()).filter(Boolean);
        if (opts.length < 2) throw new Error('Enter at least 2 MCQ options.');
        payload.options = opts;
        payload.answer = Math.min(createForm.answer, opts.length - 1);
      } else {
        payload.lang = createForm.lang;
        payload.solution = createForm.solution;
        payload.samples = createForm.sampleOut || createForm.sampleIn ? [{ in: createForm.sampleIn, out: createForm.sampleOut }] : [];
        payload.tests = createForm.hiddenOut || createForm.hiddenIn ? [{ in: createForm.hiddenIn, out: createForm.hiddenOut }] : [];
        if (!payload.samples.length && !payload.tests.length) {
          throw new Error('Provide at least one sample or hidden test case.');
        }
      }
      await apiRequest('/faculty/questions', { method: 'POST', body: JSON.stringify(payload) });
      setShowCreate(false);
      await loadBank();
      notify(`Created "${payload.title}".`);
    } catch (err: any) {
      setCreateErr(err.message || 'Failed to create question');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="fp-page">
      <Toast message={toast} />

      <PageHeader
        eyebrow="Questions & Content"
        title="Question Bank & Template Import"
        subtitle="Browse and preview every library or section question, copy from the shared library, or import MCQs and programs (C, C++, Java, Python) from a text template with a dry-run check."
        actions={
          <>
            <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setMode(mode === 'import' ? 'bank' : 'import')}>
              <Upload size={14} /> {mode === 'import' ? 'Back to Bank' : 'Import Template'}
            </button>
            <button type="button" className="fp-btn fp-btn-primary" onClick={() => { setCreateErr(''); setShowCreate(true); }}>
              <Plus size={14} /> New Question
            </button>
          </>
        }
        kpis={[
          { label: <><BookOpen size={13} /> Question Bank</>, value: items.length, meta: `${stats.library} library · ${stats.custom} section` },
          { label: <><Code2 size={13} /> MCQs &amp; Programs</>, value: `${stats.mcq} / ${stats.code}`, meta: 'MCQ vs Auto-graded Code', tone: 'accent' },
          { label: <><Lock size={13} /> Test-Only</>, value: stats.testOnly, meta: 'Hidden from student practice' },
          { label: <><FlaskConical size={13} /> Advanced Options</>, value: stats.lenient + stats.files, meta: `${stats.lenient} lenient · ${stats.files} file-handling`, tone: 'green' }
        ]}
      />

      <div className="fp-actions" style={{ justifyContent: 'space-between' }}>
        <SegmentedControl<'bank' | 'import' | 'function' | 'snippet'>
          value={mode}
          onChange={setMode}
          options={[
            { value: 'bank', label: <><BookOpen size={13} /> Question Bank</>, count: items.length },
            { value: 'import', label: <><Upload size={13} /> Import Template</> },
            { value: 'function', label: <><Wand2 size={13} /> Function-Only</> },
            { value: 'snippet', label: <><Terminal size={13} /> Try a Snippet</> }
          ]}
        />
      </div>

      {mode === 'bank' && (
        <section className="fp-card">
          <div className="fp-toolbar">
            <SearchInput value={search} onChange={setSearch} placeholder="Search by title, topic, snippet, or language..." />
            <div className="fp-actions">
              <select className="fp-select" value={scopeFilter} onChange={(e) => setScopeFilter(e.target.value as any)}>
                <option value="all">All Sources</option>
                <option value="library">Shared Library ({stats.library})</option>
                <option value="custom">My / Section ({stats.custom})</option>
              </select>
              <select className="fp-select" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as any)}>
                <option value="all">All Types</option>
                <option value="mcq">MCQ ({stats.mcq})</option>
                <option value="code">Coding ({stats.code})</option>
              </select>
              <select className="fp-select" value={topicFilter} onChange={(e) => setTopicFilter(e.target.value)}>
                <option value="all">All Topics</option>
                {topics.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
              <select className="fp-select" value={optionFilter} onChange={(e) => setOptionFilter(e.target.value as any)}>
                <option value="all">All Options</option>
                <option value="test_only">Test Only</option>
                <option value="lenient">Compare: Lenient</option>
                <option value="files">File Handling</option>
              </select>
              <span className="fp-pill">{filtered.length} shown</span>
            </div>
          </div>

          {loading ? (
            <EmptyState icon={<BookOpen size={19} />} title="Loading question bank..." message="Fetching library and section questions." />
          ) : !filtered.length ? (
            <EmptyState
              icon={<BookOpen size={19} />}
              title="No matching questions"
              message="Try adjusting your filters or import new questions from a text template."
            />
          ) : (
            <div className="fp-table-wrap" style={{ maxHeight: '640px' }}>
              <table className="fp-table">
                <thead>
                  <tr>
                    <th>Question</th>
                    <th>Type &amp; Options</th>
                    <th>Topic &amp; Level</th>
                    <th>Source</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((q) => {
                    const lvl = LEVEL_LABEL[q.level] || LEVEL_LABEL[1];
                    return (
                      <tr key={q.id} onClick={() => void openPreview(q.id)} style={{ cursor: 'pointer' }}>
                        <td>
                          <strong>{q.title}</strong>
                          {q.preview && (
                            <div className="fp-muted-text" style={{ maxWidth: 420, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {q.preview}
                            </div>
                          )}
                        </td>
                        <td>
                          <div className="fp-actions" style={{ gap: 5 }}>
                            <span className={`fp-pill ${q.type === 'code' ? 'accent' : ''}`}>
                              {q.type === 'code' ? `Code${q.lang ? ` · ${LANG_LABEL[q.lang] || q.lang}` : ''}` : 'MCQ'}
                            </span>
                            {q.test_only && <span className="fp-pill amber">Test only</span>}
                            {q.is_function_only && <span className="fp-pill accent">Function-only</span>}
                            {q.compare_mode === 'lenient' && <span className="fp-pill green">Lenient</span>}
                            {q.has_files && <span className="fp-pill">Files</span>}
                            {q.type === 'code' && q.hidden > 0 && <span className="fp-pill">{q.hidden} hidden</span>}
                          </div>
                        </td>
                        <td>
                          <span className="fp-pill">{q.topic}</span>{' '}
                          <span className={`fp-pill ${lvl.tone}`}>{lvl.text}</span>
                        </td>
                        <td>
                          {q.custom ? (
                            <span className="fp-pill accent">{q.class_id ? classMap.get(q.class_id) || `Sec #${q.class_id}` : 'Custom'}</span>
                          ) : (
                            <span className="fp-pill">Library</span>
                          )}
                        </td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <div className="fp-actions" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                            <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => void openPreview(q.id)}>
                              <Eye size={12} /> Preview
                            </button>
                            <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => openCopyModal(q)} title="Copy into your section">
                              <Copy size={12} /> Copy
                            </button>
                            {q.custom && (
                              <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => void handleDelete(q.id, q.title)} title="Delete custom question">
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {mode === 'import' && (
        <section className="fp-card" style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="fp-actions" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 16 }}>Import Questions from Text Template</h3>
              <p className="fp-muted-text" style={{ margin: '4px 0 0' }}>
                Paste one or more MCQs and coding problems (C, C++, Java, Python) separated by <code>---</code>. Always run <strong>Dry-Run Check</strong> first to validate syntax and execute reference solutions against sample &amp; hidden tests.
              </p>
            </div>
            <div className="fp-actions">
              <input ref={fileInputRef} type="file" accept=".txt,.md,.template" style={{ display: 'none' }} onChange={handleFileUpload} />
              <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => fileInputRef.current?.click()}>
                <FileText size={13} /> Upload .txt / .md
              </button>
              <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={handleLoadExample}>
                <Sparkles size={13} /> Insert Full Example
              </button>
              {templateText && (
                <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => { setTemplateText(''); setDryRun(null); setImportErr(''); }}>
                  Clear
                </button>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '10px 12px', borderRadius: 10, background: '#fafafa', border: '1px solid #ececee', fontSize: 12 }}>
            <span className="fp-muted-text" style={{ fontWeight: 600 }}>Supported options:</span>
            {['Type: mcq | code', 'Language: c | cpp | java | python', 'Compare: lenient', 'Test only: yes', 'Code:', 'Explain:', 'Sample:', 'Hidden:', 'File: name.txt', 'Output-File: out.txt', 'Solution:'].map((tag) => (
              <code key={tag} style={{ padding: '2px 7px', borderRadius: 6, background: '#ffffff', border: '1px solid #e4e4e7', fontSize: 11.5 }}>{tag}</code>
            ))}
          </div>

          <div className="fp-form-grid">
            <Field label="Target Section">
              <select value={importClassId} onChange={(e) => { setImportClassId(e.target.value); setDryRun(null); }}>
                {user.is_admin && <option value="">Shared Library (All Sections)</option>}
                {classes.map((c) => (
                  <option key={c.id} value={String(c.id)}>{c.code} — {c.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Dry-Run Verification">
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, height: 38, fontSize: 13, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  style={{ width: 16, height: 16, margin: 0 }}
                  checked={runTestsOnDryRun}
                  onChange={(e) => setRunTestsOnDryRun(e.target.checked)}
                />
                Compile &amp; test reference solutions against Sample + Hidden tests
              </label>
            </Field>
          </div>

          <Field label="Question Template">
            <textarea
              rows={14}
              className="fp-mono"
              placeholder={'Type: code\nTitle: Sum of Two Numbers\nLanguage: python\nCompare: lenient\nTest only: no\nQuestion: Read two integers and print their sum.\nSample:\nInput:\n2 3\nOutput:\n5\nHidden:\nInput:\n10 25\nOutput:\n35\nSolution:\nprint("Sum:", sum(map(int, input().split())))'}
              value={templateText}
              onChange={(e) => { setTemplateText(e.target.value); setDryRun(null); }}
            />
          </Field>

          {importErr && <Alert kind="error">{importErr}</Alert>}

          <div className="fp-actions" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="fp-btn fp-btn-secondary" disabled={dryRunning || !templateText.trim()} onClick={() => void handleDryRun()}>
              <Play size={14} /> {dryRunning ? 'Running Dry-Run Check...' : 'Dry-Run Check'}
            </button>
            <button
              type="button"
              className="fp-btn fp-btn-primary"
              disabled={importing || !dryRun?.ready_to_import}
              onClick={() => void handleConfirmImport()}
              title={!dryRun ? 'Run Dry-Run Check first' : !dryRun.ready_to_import ? 'Fix validation errors first' : 'Commit questions to database'}
            >
              <Upload size={14} /> {importing ? 'Importing...' : `Confirm & Import${dryRun?.valid_count ? ` (${dryRun.valid_count})` : ''}`}
            </button>
          </div>

          {dryRun && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 12, borderTop: '1px solid #e4e4e7' }}>
              <Alert kind={dryRun.ready_to_import ? 'success' : 'error'}>
                <strong>Dry-Run Summary:</strong> {dryRun.valid_count} valid, {dryRun.error_count} with errors out of {dryRun.total} parsed question(s).{' '}
                {dryRun.ready_to_import ? 'Click "Confirm & Import" to save them to the question bank.' : 'Fix the errors below and re-run Dry-Run Check.'}
              </Alert>

              {dryRun.items.map((item) => (
                <div key={item.index} className="fp-card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="fp-actions" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                    <div className="fp-actions" style={{ gap: 8 }}>
                      {item.errors.length === 0 ? <CheckCircle2 size={16} color="#15803d" /> : <XCircle size={16} color="#b91c1c" />}
                      <strong>#{item.index} {item.title || '(Untitled)'}</strong>
                    </div>
                    <div className="fp-actions" style={{ gap: 6 }}>
                      <span className="fp-pill accent">{item.type === 'code' ? `Code · ${LANG_LABEL[item.lang] || item.lang}` : 'MCQ'}</span>
                      <span className="fp-pill">{item.topic}</span>
                      {item.test_only && <span className="fp-pill amber">Test only</span>}
                      {item.compare_mode === 'lenient' && <span className="fp-pill green">Compare: lenient</span>}
                      {item.files && (
                        <span className="fp-pill">
                          <FileCode size={11} /> Files{item.files.output_file ? ` → ${item.files.output_file}` : ''}
                        </span>
                      )}
                      {item.code && <span className="fp-pill">Code block</span>}
                      {item.explain && <span className="fp-pill">Explanation</span>}
                      {item.type === 'code' && (
                        <span className="fp-pill">{item.samples.length} sample · {item.tests.length} hidden</span>
                      )}
                    </div>
                  </div>

                  {item.errors.length > 0 && (
                    <div style={{ color: '#b91c1c', fontSize: 12.5 }}>
                      {item.errors.map((e, i) => <div key={i}>• {e}</div>)}
                    </div>
                  )}
                  {item.warnings.length > 0 && (
                    <div style={{ color: '#b45309', fontSize: 12.5 }}>
                      {item.warnings.map((w, i) => <div key={i}>⚠ {w}</div>)}
                    </div>
                  )}

                  {item.dryRunCheck && (
                    <div style={{ padding: '10px 12px', borderRadius: 8, background: item.dryRunCheck.ok ? '#f0fdf4' : '#fef2f2', border: `1px solid ${item.dryRunCheck.ok ? '#bbf7d0' : '#fecaca'}`, fontSize: 12.5 }}>
                      {item.dryRunCheck.compile_output ? (
                        <>
                          <strong style={{ color: '#b91c1c' }}>Compile Error:</strong>
                          <pre style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap', fontSize: 12 }}>{item.dryRunCheck.compile_output}</pre>
                        </>
                      ) : item.dryRunCheck.ran ? (
                        <div className="fp-actions" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                          <strong style={{ color: item.dryRunCheck.ok ? '#15803d' : '#b91c1c' }}>
                            Solution Check: {item.dryRunCheck.passed}/{item.dryRunCheck.total} tests passed
                          </strong>
                          <div className="fp-actions" style={{ gap: 6 }}>
                            {(item.dryRunCheck.results || []).map((r, i) => (
                              <span key={i} className={`fp-pill ${r.pass ? 'green' : 'red'}`}>
                                {r.kind === 'hidden' ? 'Hidden' : 'Sample'} #{i + 1}: {r.verdict}
                              </span>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <span>{item.dryRunCheck.error}</span>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {mode === 'function' && (
        <section className="fp-card" style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 16 }}>Function-Only Question Builder (LeetCode-Style)</h3>
            <p className="fp-muted-text" style={{ margin: '4px 0 0' }}>
              Students write only a single function — CampusReady generates the starter stub, wraps submissions with an automatic I/O driver, and auto-generates sample &amp; hidden tests from your reference function.
            </p>
          </div>

          <div className="fp-form-grid">
            <Field label="Question Title *">
              <input value={fnForm.title} onChange={(e) => setFnForm({ ...fnForm, title: e.target.value })} />
            </Field>
            <div className="fp-form-grid">
              <Field label="Language">
                <select value={fnForm.lang} onChange={(e) => { setFnForm({ ...fnForm, lang: e.target.value }); setFnGen(null); }}>
                  <option value="c">C</option>
                  <option value="cpp">C++</option>
                  <option value="java">Java</option>
                  <option value="python">Python</option>
                </select>
              </Field>
              <Field label="Target Section">
                <select value={fnForm.class_id} onChange={(e) => setFnForm({ ...fnForm, class_id: e.target.value })}>
                  {user.is_admin && <option value="">Shared Library</option>}
                  {classes.map((c) => <option key={c.id} value={String(c.id)}>{c.code} — {c.name}</option>)}
                </select>
              </Field>
            </div>
          </div>

          <div className="fp-form-grid">
            <Field label="Function Name *">
              <input className="fp-mono" placeholder="e.g. arraySum" value={fnForm.fn_name} onChange={(e) => { setFnForm({ ...fnForm, fn_name: e.target.value }); setFnGen(null); }} />
            </Field>
            <div className="fp-form-grid">
              <Field label="Return Type">
                <select value={fnForm.return_type} onChange={(e) => { setFnForm({ ...fnForm, return_type: e.target.value }); setFnGen(null); }}>
                  <option value="int">int</option>
                  <option value="long">long</option>
                  <option value="double">double</option>
                  <option value="bool">bool</option>
                  <option value="string">string</option>
                  <option value="int[]">int[]</option>
                </select>
              </Field>
              <Field label="Auto-Generated Tests">
                <input type="number" min={2} max={12} value={fnForm.count} onChange={(e) => setFnForm({ ...fnForm, count: Number(e.target.value) })} />
              </Field>
            </div>
          </div>

          <Field
            label="Parameters"
            right={
              <button
                type="button"
                className="fp-link-btn"
                onClick={() => setFnForm({ ...fnForm, params: [...fnForm.params, { name: `arg${fnForm.params.length + 1}`, type: 'int' }] })}
              >
                + Add parameter
              </button>
            }
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {fnForm.params.map((p, idx) => (
                <div key={idx} className="fp-actions" style={{ gap: 8, flexWrap: 'nowrap' }}>
                  <select
                    className="fp-select"
                    value={p.type}
                    onChange={(e) => {
                      const next = [...fnForm.params];
                      next[idx] = { ...next[idx], type: e.target.value };
                      setFnForm({ ...fnForm, params: next });
                      setFnGen(null);
                    }}
                  >
                    <option value="int">int</option>
                    <option value="long">long</option>
                    <option value="double">double</option>
                    <option value="bool">bool</option>
                    <option value="string">string</option>
                    <option value="int[]">int[]</option>
                  </select>
                  <input
                    className="fp-mono"
                    placeholder="paramName"
                    value={p.name}
                    onChange={(e) => {
                      const next = [...fnForm.params];
                      next[idx] = { ...next[idx], name: e.target.value };
                      setFnForm({ ...fnForm, params: next });
                      setFnGen(null);
                    }}
                  />
                  {fnForm.params.length > 1 && (
                    <button
                      type="button"
                      className="fp-btn fp-btn-secondary fp-btn-sm"
                      onClick={() => setFnForm({ ...fnForm, params: fnForm.params.filter((_, i) => i !== idx) })}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </Field>

          <Field label="Problem Statement *">
            <textarea rows={2} value={fnForm.question} onChange={(e) => setFnForm({ ...fnForm, question: e.target.value })} />
          </Field>

          <Field label={`Reference Function Solution (${LANG_LABEL[fnForm.lang] || fnForm.lang}) *`}>
            <textarea rows={6} className="fp-mono" value={fnForm.solution} onChange={(e) => { setFnForm({ ...fnForm, solution: e.target.value }); setFnGen(null); }} />
          </Field>

          {fnErr && <Alert kind="error">{fnErr}</Alert>}

          <div className="fp-actions" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
              <input type="checkbox" style={{ width: 16, height: 16, margin: 0 }} checked={fnForm.test_only} onChange={(e) => setFnForm({ ...fnForm, test_only: e.target.checked })} />
              Test-only (hide from student practice)
            </label>
            <div className="fp-actions">
              <button type="button" className="fp-btn fp-btn-secondary" disabled={fnGenerating} onClick={() => void handleGenerateFnTests()}>
                <Wand2 size={14} /> {fnGenerating ? 'Generating & Running...' : 'Generate Starter & Tests'}
              </button>
              <button type="button" className="fp-btn fp-btn-primary" disabled={!fnGen?.ok || fnSaving} onClick={() => void handleSaveFnQuestion()}>
                <Plus size={14} /> {fnSaving ? 'Saving...' : 'Save Function-Only Question'}
              </button>
            </div>
          </div>

          {fnGen && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 12, borderTop: '1px solid #e4e4e7' }}>
              {fnGen.compile_output ? (
                <Alert kind="error">
                  <strong>Compile Error:</strong>
                  <pre style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap', fontSize: 12 }}>{fnGen.compile_output}</pre>
                </Alert>
              ) : (
                <>
                  <Alert kind="success">
                    Generated <strong>{fnGen.samples.length} sample</strong> and <strong>{fnGen.tests.length} hidden</strong> test cases from your reference function!
                  </Alert>
                  <div className="fp-card" style={{ padding: 14 }}>
                    <div className="fp-muted-text" style={{ fontWeight: 600, marginBottom: 6 }}>Student Starter Code</div>
                    <pre className="fp-mono" style={{ margin: 0, padding: 12, borderRadius: 8, background: '#18181b', color: '#f4f4f5', fontSize: 12 }}>{fnGen.starter}</pre>
                  </div>
                  <div className="fp-form-grid">
                    {(fnGen.generated || []).map((g: any, idx: number) => (
                      <div key={idx} className="fp-card" style={{ padding: 10, fontSize: 12 }}>
                        <div className="fp-actions" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                          <strong>{idx < 2 ? `Sample #${idx + 1}` : `Hidden #${idx - 1}`}</strong>
                          <span className={`fp-pill ${g.ok ? 'green' : 'red'}`}>{g.ok ? 'OK' : g.status}</span>
                        </div>
                        <div><strong>In:</strong> <code>{g.in.replace(/\n/g, ' | ')}</code></div>
                        <div><strong>Out:</strong> <code>{g.out}</code></div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </section>
      )}

      {mode === 'snippet' && (
        <section className="fp-card" style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="fp-actions" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 16 }}>Try a Snippet — Run C Code Live</h3>
              <p className="fp-muted-text" style={{ margin: '4px 0 0' }}>
                Compile and run any C (or C++, Java, Python) snippet directly inside the faculty workspace to verify edge cases or lecture demos.
              </p>
            </div>
            <div className="fp-actions" style={{ gap: 8 }}>
              <select className="fp-select" value={snipLang} onChange={(e) => setSnipLang(e.target.value as any)}>
                <option value="c">C (gcc gnu17)</option>
                <option value="cpp">C++ (g++ 17)</option>
                <option value="java">Java</option>
                <option value="python">Python 3</option>
              </select>
              <button
                type="button"
                className="fp-btn fp-btn-secondary fp-btn-sm"
                onClick={() => {
                  setSnipLang('c');
                  setSnipCode('#include <stdio.h>\n\nint main(void) {\n    int a = 10, b = 20;\n    int *p = &a, *q = &b;\n    int tmp = *p; *p = *q; *q = tmp;\n    printf("Swapped: a=%d, b=%d\\n", a, b);\n    return 0;\n}\n');
                  setSnipStdin('');
                }}
              >
                Pointer Demo
              </button>
              <button type="button" className="fp-btn fp-btn-primary" disabled={snipRunning} onClick={() => void handleRunSnippet()}>
                <Play size={14} /> {snipRunning ? 'Running...' : 'Run Code'}
              </button>
            </div>
          </div>

          <div className="fp-form-grid">
            <Field label="Source Code">
              <textarea rows={12} className="fp-mono" value={snipCode} onChange={(e) => setSnipCode(e.target.value)} />
            </Field>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Field label="Standard Input (stdin)">
                <textarea rows={4} className="fp-mono" placeholder="Optional input lines..." value={snipStdin} onChange={(e) => setSnipStdin(e.target.value)} />
              </Field>
              <div className="fp-card" style={{ padding: 14, flex: 1, background: '#fafafa' }}>
                <div className="fp-actions" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                  <strong style={{ fontSize: 13 }}>Output</strong>
                  {snipOut && (
                    <span className={`fp-pill ${snipOut.status === 'ok' ? 'green' : 'red'}`}>
                      {snipOut.status} {snipOut.duration_ms ? `· ${snipOut.duration_ms}ms` : ''}
                    </span>
                  )}
                </div>
                {!snipOut ? (
                  <div className="fp-muted-text">Click "Run Code" to compile and execute your snippet.</div>
                ) : snipOut.compile_output ? (
                  <pre className="fp-mono" style={{ margin: 0, color: '#b91c1c', whiteSpace: 'pre-wrap', fontSize: 12.5 }}>{snipOut.compile_output}</pre>
                ) : (
                  <>
                    <pre className="fp-mono" style={{ margin: 0, whiteSpace: 'pre-wrap', fontSize: 13 }}>{snipOut.stdout || '(no stdout)'}</pre>
                    {snipOut.stderr && (
                      <pre className="fp-mono" style={{ margin: '8px 0 0', color: '#b91c1c', whiteSpace: 'pre-wrap', fontSize: 12 }}>{snipOut.stderr}</pre>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Question Preview Modal */}
      {(previewing || loadingPreview) && (
        <Modal
          title={previewing ? previewing.title : 'Loading preview...'}
          subtitle={
            previewing
              ? `${previewing.is_library ? 'Shared Library' : previewing.class_code || `Section #${previewing.class_id}`} · Topic: ${previewing.topic} · ${LEVEL_LABEL[previewing.level]?.text || 'Easy'}`
              : ''
          }
          wide
          onClose={() => { setPreviewing(null); setCheckRun(null); }}
        >
          {loadingPreview || !previewing ? (
            <EmptyState icon={<Eye size={18} />} title="Loading question..." message="Fetching full details, tests, and explanation." />
          ) : (
            <div className="fp-form" style={{ gap: 16 }}>
              <div className="fp-actions" style={{ gap: 6, flexWrap: 'wrap' }}>
                <span className="fp-pill accent">{previewing.type === 'code' ? `Program · ${LANG_LABEL[previewing.lang] || previewing.lang}` : 'MCQ'}</span>
                <span className="fp-pill">{previewing.is_library ? 'Library' : 'Custom Section'}</span>
                {previewing.fn_spec && (
                  <span className="fp-pill accent">
                    <Wand2 size={11} /> Function: {previewing.fn_spec.return_type} {previewing.fn_spec.fn_name}({previewing.fn_spec.params.map((p) => `${p.type} ${p.name}`).join(', ')})
                  </span>
                )}
                {previewing.test_only && <span className="fp-pill amber"><Lock size={11} /> Test only (hidden from practice)</span>}
                {previewing.compare_mode === 'lenient' && <span className="fp-pill green">Compare: lenient</span>}
                {previewing.files && <span className="fp-pill"><FileCode size={11} /> File-handling</span>}
              </div>

              <div className="fp-card" style={{ padding: 14 }}>
                <div className="fp-muted-text" style={{ fontWeight: 600, marginBottom: 6 }}>Statement</div>
                <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6, fontSize: 14 }}>{previewing.question}</div>
              </div>

              {previewing.code && (
                <div className="fp-card" style={{ padding: 14 }}>
                  <div className="fp-muted-text" style={{ fontWeight: 600, marginBottom: 6 }}>
                    {previewing.type === 'mcq' ? 'Code Block' : 'Starter Code'}
                  </div>
                  <pre className="fp-mono" style={{ margin: 0, padding: 12, borderRadius: 8, background: '#18181b', color: '#f4f4f5', overflowX: 'auto', fontSize: 12.5 }}>
                    {previewing.code}
                  </pre>
                </div>
              )}

              {previewing.type === 'mcq' && previewing.options.length > 0 && (
                <div className="fp-card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="fp-muted-text" style={{ fontWeight: 600 }}>Options</div>
                  {previewing.options.map((opt, idx) => {
                    const isAns = previewing.answer === idx;
                    return (
                      <div
                        key={idx}
                        style={{
                          padding: '9px 12px',
                          borderRadius: 8,
                          border: `1px solid ${isAns ? '#86efac' : '#e4e4e7'}`,
                          background: isAns ? '#f0fdf4' : '#fafafa',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          fontSize: 13.5
                        }}
                      >
                        <span><strong>{String.fromCharCode(65 + idx)}.</strong> {opt}</span>
                        {isAns && <span className="fp-pill green">Correct Answer</span>}
                      </div>
                    );
                  })}
                </div>
              )}

              {previewing.type === 'code' && (
                <>
                  {previewing.files && (
                    <div className="fp-card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div className="fp-actions" style={{ justifyContent: 'space-between' }}>
                        <span className="fp-muted-text" style={{ fontWeight: 600 }}>File-Handling Specification</span>
                        {previewing.files.output_file && (
                          <span className="fp-pill accent">Output file: {previewing.files.output_file}</span>
                        )}
                      </div>
                      {(previewing.files.input_files || []).map((f, i) => (
                        <div key={i}>
                          <code style={{ fontSize: 12, fontWeight: 600 }}>{f.name}</code>
                          <pre className="fp-mono" style={{ margin: '4px 0 0', padding: 10, borderRadius: 8, background: '#fafafa', border: '1px solid #e4e4e7', fontSize: 12 }}>
                            {f.content}
                          </pre>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="fp-form-grid">
                    <div className="fp-card" style={{ padding: 14 }}>
                      <div className="fp-muted-text" style={{ fontWeight: 600, marginBottom: 8 }}>
                        Sample Tests ({previewing.samples.length})
                      </div>
                      {!previewing.samples.length ? (
                        <div className="fp-muted-text">None</div>
                      ) : (
                        previewing.samples.map((t, i) => (
                          <div key={i} style={{ marginBottom: 8, padding: 8, borderRadius: 8, background: '#fafafa', border: '1px solid #ececee', fontSize: 12 }}>
                            <div><strong>In:</strong> <code>{t.in || '(empty)'}</code></div>
                            <div><strong>Out:</strong> <code>{t.out}</code></div>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="fp-card" style={{ padding: 14 }}>
                      <div className="fp-muted-text" style={{ fontWeight: 600, marginBottom: 8 }}>
                        Hidden Tests ({previewing.tests.length})
                      </div>
                      {!previewing.tests.length ? (
                        <div className="fp-muted-text">None</div>
                      ) : (
                        previewing.tests.map((t, i) => (
                          <div key={i} style={{ marginBottom: 8, padding: 8, borderRadius: 8, background: '#fafafa', border: '1px solid #ececee', fontSize: 12 }}>
                            <div><strong>In:</strong> <code>{t.in || '(empty)'}</code></div>
                            <div><strong>Out:</strong> <code>{t.out}</code></div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {previewing.solution && (
                    <div className="fp-card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div className="fp-actions" style={{ justifyContent: 'space-between' }}>
                        <span className="fp-muted-text" style={{ fontWeight: 600 }}>Reference Solution ({LANG_LABEL[previewing.lang] || previewing.lang})</span>
                        <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" disabled={checkingSolution} onClick={() => void handleCheckPreviewSolution()}>
                          <Play size={12} /> {checkingSolution ? 'Running...' : 'Run Solution Check'}
                        </button>
                      </div>
                      <pre className="fp-mono" style={{ margin: 0, padding: 12, borderRadius: 8, background: '#18181b', color: '#f4f4f5', overflowX: 'auto', fontSize: 12 }}>
                        {previewing.solution}
                      </pre>
                      {checkRun && (
                        <Alert kind={!checkRun.compile_output && checkRun.results?.every((r: any) => r.pass) ? 'success' : 'error'}>
                          {checkRun.compile_output
                            ? `Compile error: ${checkRun.compile_output}`
                            : `Passed ${checkRun.results?.filter((r: any) => r.pass).length || 0}/${checkRun.results?.length || 0} test cases.`}
                        </Alert>
                      )}
                    </div>
                  )}
                </>
              )}

              {(previewing.hint || previewing.explain) && (
                <div className="fp-card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {previewing.hint && (
                    <div style={{ fontSize: 13 }}><strong>Hint:</strong> {previewing.hint}</div>
                  )}
                  {previewing.explain && (
                    <div style={{ fontSize: 13, lineHeight: 1.55 }}><strong>Explanation:</strong> {previewing.explain}</div>
                  )}
                </div>
              )}

              <div className="fp-modal-foot">
                {!previewing.is_library && (
                  <button type="button" className="fp-btn fp-btn-secondary" onClick={() => void handleDelete(previewing.id, previewing.title)}>
                    <Trash2 size={13} /> Delete
                  </button>
                )}
                <button type="button" className="fp-btn fp-btn-secondary" onClick={() => openCopyModal(previewing)}>
                  <Copy size={13} /> Copy to Section
                </button>
                <button type="button" className="fp-btn fp-btn-primary" onClick={() => { setPreviewing(null); setCheckRun(null); }}>
                  Close
                </button>
              </div>
            </div>
          )}
        </Modal>
      )}

      {/* Copy from Library Modal */}
      {copyTarget && (
        <Modal
          title="Copy Question from Library"
          subtitle={`Duplicate "${copyTarget.title}" into your section with customizable options.`}
          onClose={() => setCopyTarget(null)}
        >
          {copyErr && <Alert kind="error">{copyErr}</Alert>}
          <form className="fp-form" onSubmit={handleCopySubmit}>
            <Field label="New Title">
              <input required value={copyTitle} onChange={(e) => setCopyTitle(e.target.value)} />
            </Field>
            <Field label="Target Section">
              <select value={copyClassId} onChange={(e) => setCopyClassId(e.target.value)} required={!user.is_admin}>
                {user.is_admin && <option value="">Shared Library (All Sections)</option>}
                {classes.map((c) => (
                  <option key={c.id} value={String(c.id)}>{c.code} — {c.name}</option>
                ))}
              </select>
            </Field>
            <div className="fp-form-grid">
              <Field label="Compare Mode (Coding)">
                <select value={copyCompare} onChange={(e) => setCopyCompare(e.target.value as 'exact' | 'lenient')}>
                  <option value="exact">Exact match</option>
                  <option value="lenient">Lenient (ignores prompts, case, spacing)</option>
                </select>
              </Field>
              <Field label="Visibility">
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, height: 38, fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" style={{ width: 16, height: 16, margin: 0 }} checked={copyTestOnly} onChange={(e) => setCopyTestOnly(e.target.checked)} />
                  Test-only (hide from student practice)
                </label>
              </Field>
            </div>
            <div className="fp-modal-foot">
              <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setCopyTarget(null)}>Cancel</button>
              <button type="submit" className="fp-btn fp-btn-primary" disabled={copying}>
                <Copy size={13} /> {copying ? 'Copying...' : 'Copy Question'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Manual Quick-Create Modal */}
      {showCreate && (
        <Modal title="New Question" subtitle="Create an MCQ or auto-graded program directly." wide onClose={() => setShowCreate(false)}>
          {createErr && <Alert kind="error">{createErr}</Alert>}
          <form className="fp-form" onSubmit={handleManualCreate}>
            <div className="fp-form-grid">
              <Field label="Type">
                <select value={createForm.type} onChange={(e) => setCreateForm({ ...createForm, type: e.target.value as 'mcq' | 'code' })}>
                  <option value="mcq">Multiple Choice (MCQ)</option>
                  <option value="code">Coding Program</option>
                </select>
              </Field>
              <Field label="Target Section">
                <select value={createForm.class_id} onChange={(e) => setCreateForm({ ...createForm, class_id: e.target.value })} required={!user.is_admin}>
                  {user.is_admin && <option value="">Shared Library (All Sections)</option>}
                  {classes.map((c) => (
                    <option key={c.id} value={String(c.id)}>{c.code} — {c.name}</option>
                  ))}
                </select>
              </Field>
            </div>

            <div className="fp-form-grid">
              <Field label="Title *">
                <input required placeholder="e.g. Reverse Array In-Place" value={createForm.title} onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })} />
              </Field>
              <div className="fp-form-grid">
                <Field label="Topic">
                  <select value={createForm.topic} onChange={(e) => setCreateForm({ ...createForm, topic: e.target.value })}>
                    <option value="custom">custom</option>
                    {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </Field>
                <Field label="Difficulty">
                  <select value={createForm.level} onChange={(e) => setCreateForm({ ...createForm, level: Number(e.target.value) })}>
                    <option value={1}>Easy</option>
                    <option value={2}>Medium</option>
                    <option value={3}>Hard</option>
                  </select>
                </Field>
              </div>
            </div>

            <Field label="Question / Problem Statement *">
              <textarea rows={3} required value={createForm.question} onChange={(e) => setCreateForm({ ...createForm, question: e.target.value })} />
            </Field>

            <Field label={createForm.type === 'mcq' ? 'Code Block (optional)' : 'Starter Code (optional)'}>
              <textarea rows={3} className="fp-mono" value={createForm.code} onChange={(e) => setCreateForm({ ...createForm, code: e.target.value })} />
            </Field>

            {createForm.type === 'mcq' ? (
              <Field label="Options (select correct answer)">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {createForm.options.map((opt, idx) => (
                    <div key={idx} className="fp-actions" style={{ flexWrap: 'nowrap', gap: 8 }}>
                      <input
                        type="radio"
                        name="mcq-correct"
                        style={{ width: 16, height: 16, margin: 0, flexShrink: 0 }}
                        checked={createForm.answer === idx}
                        onChange={() => setCreateForm({ ...createForm, answer: idx })}
                      />
                      <input
                        placeholder={`Option ${String.fromCharCode(65 + idx)}`}
                        value={opt}
                        onChange={(e) => {
                          const next = [...createForm.options];
                          next[idx] = e.target.value;
                          setCreateForm({ ...createForm, options: next });
                        }}
                      />
                    </div>
                  ))}
                </div>
              </Field>
            ) : (
              <>
                <div className="fp-form-grid">
                  <Field label="Language">
                    <select value={createForm.lang} onChange={(e) => setCreateForm({ ...createForm, lang: e.target.value })}>
                      <option value="c">C</option>
                      <option value="cpp">C++</option>
                      <option value="java">Java</option>
                      <option value="python">Python</option>
                    </select>
                  </Field>
                  <Field label="Compare Mode">
                    <select value={createForm.compare_mode} onChange={(e) => setCreateForm({ ...createForm, compare_mode: e.target.value as 'exact' | 'lenient' })}>
                      <option value="exact">Exact</option>
                      <option value="lenient">Lenient (ignores prompts, case, spacing)</option>
                    </select>
                  </Field>
                </div>
                <div className="fp-form-grid">
                  <Field label="Sample Input"><textarea rows={2} className="fp-mono" value={createForm.sampleIn} onChange={(e) => setCreateForm({ ...createForm, sampleIn: e.target.value })} /></Field>
                  <Field label="Sample Expected Output"><textarea rows={2} className="fp-mono" value={createForm.sampleOut} onChange={(e) => setCreateForm({ ...createForm, sampleOut: e.target.value })} /></Field>
                </div>
                <div className="fp-form-grid">
                  <Field label="Hidden Test Input (optional)"><textarea rows={2} className="fp-mono" value={createForm.hiddenIn} onChange={(e) => setCreateForm({ ...createForm, hiddenIn: e.target.value })} /></Field>
                  <Field label="Hidden Expected Output (optional)"><textarea rows={2} className="fp-mono" value={createForm.hiddenOut} onChange={(e) => setCreateForm({ ...createForm, hiddenOut: e.target.value })} /></Field>
                </div>
                <Field label="Reference Solution (optional)">
                  <textarea rows={3} className="fp-mono" value={createForm.solution} onChange={(e) => setCreateForm({ ...createForm, solution: e.target.value })} />
                </Field>
              </>
            )}

            <div className="fp-form-grid">
              <Field label="Explanation (optional)">
                <textarea rows={2} value={createForm.explain} onChange={(e) => setCreateForm({ ...createForm, explain: e.target.value })} />
              </Field>
              <Field label="Visibility">
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, height: 38, fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" style={{ width: 16, height: 16, margin: 0 }} checked={createForm.test_only} onChange={(e) => setCreateForm({ ...createForm, test_only: e.target.checked })} />
                  Test-only question (hide from student practice)
                </label>
              </Field>
            </div>

            <div className="fp-modal-foot">
              <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setShowCreate(false)}>Cancel</button>
              <button type="submit" className="fp-btn fp-btn-primary" disabled={creating}>{creating ? 'Saving...' : 'Save Question'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
