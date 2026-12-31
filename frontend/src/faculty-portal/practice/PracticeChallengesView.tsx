import React, { useState, useEffect, useMemo, useRef } from 'react';
import { apiRequest, getToken } from '../../api/client';
import { User } from '../../types';
import {
  PageHeader,
  Modal,
  SearchInput,
  SegmentedControl,
  EmptyState,
  Field,
  Toast,
  Alert
} from '../shared/FacultyUI';
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  Eye,
  FileUp,
  Pencil,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
  Users,
  XCircle
} from 'lucide-react';

interface ChallengeRow {
  id: string;
  db_id: number;
  slug: string;
  title: string;
  topic: string;
  level: number;
  lang: string;
  compare_mode: 'exact' | 'lenient';
  test_only: boolean;
  has_files: boolean;
  is_function_only: boolean;
  custom: boolean;
  class_id: number | null;
  class_code: string | null;
  sample_count: number;
  hidden_count: number;
  attempts_count: number;
  attempted_students: number;
  solved_count: number;
  total_students: number;
  solve_rate_pct: number;
  preview: string;
  created_at: string;
}

interface TestCase {
  in: string;
  out: string;
}

interface EdgeCaseSuggestion {
  label: string;
  reason: string;
  in: string;
  out: string;
  status: string;
  ok: boolean;
  selected: boolean;
}

interface PracticeChallengesViewProps {
  user: User;
  classes: any[];
  selectedClassId: string;
  topics: Array<{ id: string; name: string }>;
  onRefreshOverview?: () => void;
}

const LEVEL_MAP: Record<number, [string, string]> = {
  1: ['Easy', 'green'],
  2: ['Medium', 'amber'],
  3: ['Hard', 'red']
};

export const PracticeChallengesView: React.FC<PracticeChallengesViewProps> = ({
  user,
  classes,
  selectedClassId,
  topics,
  onRefreshOverview
}) => {
  const [challenges, setChallenges] = useState<ChallengeRow[]>([]);
  const [summary, setSummary] = useState({ total: 0, custom: 0, library: 0, total_attempts: 0, total_students: 0 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'custom' | 'library'>('all');
  const [topicFilter, setTopicFilter] = useState('all');
  const [toast, setToast] = useState('');

  // Selected challenge for Submissions & Copy Check detail workspace
  const [activeChallenge, setActiveChallenge] = useState<ChallengeRow | null>(null);
  const [detailTab, setDetailTab] = useState<'submissions' | 'copy-check'>('submissions');
  const [subView, setSubView] = useState<'attempts' | 'report'>('attempts');
  const [subData, setSubData] = useState<any>(null);
  const [subLoading, setSubLoading] = useState(false);
  const [inspectAttempt, setInspectAttempt] = useState<any>(null);
  const [acceptingId, setAcceptingId] = useState<number | null>(null);

  // Copy check state
  const [copyData, setCopyData] = useState<any>(null);
  const [copyLoading, setCopyLoading] = useState(false);
  const [minSim, setMinSim] = useState(55);
  const [showDismissed, setShowDismissed] = useState(false);
  const [comparePair, setComparePair] = useState<any>(null);

  // Create / Edit modal state
  const [showEditor, setShowEditor] = useState(false);
  const [editorTab, setEditorTab] = useState<'details' | 'tests' | 'code'>('details');
  const [editingSlug, setEditingSlug] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editorErr, setEditorErr] = useState('');
  const [form, setForm] = useState({
    title: '',
    topic: 'custom',
    level: 1,
    lang: 'c',
    compare_mode: 'exact' as 'exact' | 'lenient',
    class_id: selectedClassId && selectedClassId !== 'all' ? selectedClassId : user.is_admin ? '' : String(classes[0]?.id || ''),
    question: '',
    code: '',
    solution: '',
    hint: '',
    explain: '',
    samples: [{ in: '', out: '' }] as TestCase[],
    tests: [{ in: '', out: '' }] as TestCase[]
  });

  // Edge case suggestion state
  const [suggestingEdges, setSuggestingEdges] = useState(false);
  const [edgePreview, setEdgePreview] = useState<{ compile_output: string; has_solution: boolean; suggestions: EdgeCaseSuggestion[] } | null>(null);

  // Import from Library modal & File upload ref
  const [showLibraryImport, setShowLibraryImport] = useState(false);
  const [libSearch, setLibSearch] = useState('');
  const [libTargetClass, setLibTargetClass] = useState(
    selectedClassId && selectedClassId !== 'all' ? selectedClassId : String(classes[0]?.id || '')
  );
  const [importingLibId, setImportingLibId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((c) => (c === msg ? '' : c)), 3800);
  };

  const loadChallenges = async () => {
    setLoading(true);
    try {
      const qs = selectedClassId && selectedClassId !== 'all' ? `?class_id=${selectedClassId}` : '';
      const res = await apiRequest<{ challenges: ChallengeRow[]; summary: typeof summary }>(`/faculty/challenges${qs}`);
      setChallenges(res.challenges || []);
      setSummary(res.summary || { total: 0, custom: 0, library: 0, total_attempts: 0, total_students: 0 });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadChallenges();
  }, [selectedClassId]);

  const loadSubmissions = async (slug: string) => {
    setSubLoading(true);
    try {
      const qs = selectedClassId && selectedClassId !== 'all' ? `?class_id=${selectedClassId}` : '';
      setSubData(await apiRequest(`/faculty/challenges/${encodeURIComponent(slug)}/submissions${qs}`));
    } finally {
      setSubLoading(false);
    }
  };

  const loadCopyCheck = async (slug: string, threshold = minSim, incDismissed = showDismissed) => {
    setCopyLoading(true);
    try {
      const params = new URLSearchParams({ min_similarity: String(threshold), include_dismissed: incDismissed ? '1' : '0' });
      if (selectedClassId && selectedClassId !== 'all') params.set('class_id', selectedClassId);
      setCopyData(await apiRequest(`/faculty/challenges/${encodeURIComponent(slug)}/copy-check?${params.toString()}`));
    } finally {
      setCopyLoading(false);
    }
  };

  const openChallengeWorkspace = (c: ChallengeRow, tab: 'submissions' | 'copy-check' = 'submissions') => {
    setActiveChallenge(c);
    setDetailTab(tab);
    void loadSubmissions(c.slug);
    void loadCopyCheck(c.slug, minSim, showDismissed);
  };

  const openCreateModal = () => {
    setEditingSlug(null);
    setEditorTab('details');
    setEditorErr('');
    setEdgePreview(null);
    setForm({
      title: '',
      topic: topics[0]?.id || 'custom',
      level: 1,
      lang: 'c',
      compare_mode: 'exact',
      class_id: selectedClassId && selectedClassId !== 'all' ? selectedClassId : user.is_admin ? '' : String(classes[0]?.id || ''),
      question: '',
      code: '',
      solution: '',
      hint: '',
      explain: '',
      samples: [{ in: '', out: '' }],
      tests: [{ in: '', out: '' }]
    });
    setShowEditor(true);
  };

  const openEditModal = async (c: ChallengeRow) => {
    setEditorErr('');
    setEdgePreview(null);
    try {
      const detail = await apiRequest<any>(`/faculty/questions/${encodeURIComponent(c.slug)}`);
      setEditingSlug(c.slug);
      setEditorTab('details');
      setForm({
        title: detail.title || '',
        topic: detail.topic || 'custom',
        level: detail.level || 1,
        lang: detail.lang || 'c',
        compare_mode: detail.compare_mode === 'lenient' ? 'lenient' : 'exact',
        class_id: detail.class_id ? String(detail.class_id) : '',
        question: detail.question || '',
        code: detail.code || '',
        solution: detail.solution || '',
        hint: detail.hint || '',
        explain: detail.explain || '',
        samples: detail.samples?.length ? detail.samples : [{ in: '', out: '' }],
        tests: detail.tests?.length ? detail.tests : [{ in: '', out: '' }]
      });
      setShowEditor(true);
    } catch (e: any) {
      notify(e.message || 'Could not load challenge details.');
    }
  };

  const handleSaveChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setEditorErr('');
    const payload = {
      title: form.title.trim(),
      topic: form.topic || 'custom',
      level: form.level,
      lang: form.lang,
      compare_mode: form.compare_mode,
      class_id: form.class_id ? Number(form.class_id) : null,
      question: form.question.trim(),
      code: form.code,
      solution: form.solution,
      hint: form.hint,
      explain: form.explain,
      samples: form.samples.filter((t) => t.in.trim() !== '' || t.out.trim() !== ''),
      tests: form.tests.filter((t) => t.in.trim() !== '' || t.out.trim() !== '')
    };
    try {
      if (editingSlug) {
        const updated = await apiRequest<any>(`/faculty/challenges/${encodeURIComponent(editingSlug)}`, { method: 'PATCH', body: JSON.stringify(payload) });
        if (activeChallenge && activeChallenge.slug === editingSlug) {
          setActiveChallenge({
            ...activeChallenge,
            title: updated.title || payload.title,
            topic: updated.topic || payload.topic,
            level: updated.level || payload.level,
            lang: updated.lang || payload.lang,
            compare_mode: updated.compare_mode || payload.compare_mode,
            sample_count: (updated.samples || payload.samples || []).length,
            hidden_count: (updated.tests || payload.tests || []).length
          });
        }
        notify(`Updated challenge "${payload.title}".`);
      } else {
        await apiRequest('/faculty/challenges', { method: 'POST', body: JSON.stringify(payload) });
        notify(`Created challenge "${payload.title}".`);
      }
      setShowEditor(false);
      setEdgePreview(null);
      await loadChallenges();
      onRefreshOverview?.();
    } catch (err: any) {
      setEditorErr(err.message || 'Failed to save challenge');
    } finally {
      setSaving(false);
    }
  };

  const handleSuggestEdgeCases = async () => {
    setSuggestingEdges(true);
    setEditorErr('');
    setEdgePreview(null);
    try {
      const res = await apiRequest<{ compile_output: string; has_solution: boolean; suggestions: EdgeCaseSuggestion[] }>(
        '/faculty/challenges/suggest-edge-cases',
        {
          method: 'POST',
          body: JSON.stringify({
            question: form.question,
            samples: form.samples.filter((t) => t.in.trim() !== '' || t.out.trim() !== ''),
            tests: form.tests.filter((t) => t.in.trim() !== '' || t.out.trim() !== ''),
            solution: form.solution,
            lang: form.lang,
            compare_mode: form.compare_mode
          })
        }
      );
      setEdgePreview(res);
    } catch (err: any) {
      setEditorErr(err.message || 'Edge case suggestion failed');
    } finally {
      setSuggestingEdges(false);
    }
  };

  const handleApplySelectedEdges = () => {
    if (!edgePreview) return;
    const chosen = edgePreview.suggestions.filter((s) => s.selected).map((s) => ({ in: s.in, out: s.out }));
    if (!chosen.length) return;
    const existing = form.tests.filter((t) => t.in.trim() !== '' || t.out.trim() !== '');
    setForm({ ...form, tests: [...existing, ...chosen] });
    setEdgePreview(null);
    notify(`Added ${chosen.length} edge-case test(s) to hidden tests. Click Save to commit.`);
  };

  const handleCopyChallenge = async (c: ChallengeRow, targetClass?: string) => {
    try {
      setImportingLibId(c.slug);
      const cid = targetClass !== undefined ? targetClass : selectedClassId && selectedClassId !== 'all' ? selectedClassId : classes[0]?.id ? String(classes[0].id) : '';
      const copied = await apiRequest<any>(`/faculty/questions/${encodeURIComponent(c.slug)}/copy`, {
        method: 'POST',
        body: JSON.stringify({
          title: `${c.title} (Copy)`,
          class_id: cid ? Number(cid) : null
        })
      });
      await loadChallenges();
      onRefreshOverview?.();
      notify(`Copied "${copied.title}" into your section.`);
    } catch (e: any) {
      notify(e.message || 'Failed to copy challenge.');
    } finally {
      setImportingLibId(null);
    }
  };

  const handleDeleteChallenge = async (c: ChallengeRow) => {
    if (!confirm(`Delete challenge "${c.title}"?`)) return;
    try {
      await apiRequest(`/faculty/challenges/${encodeURIComponent(c.slug)}`, { method: 'DELETE' });
      if (activeChallenge?.slug === c.slug) setActiveChallenge(null);
      await loadChallenges();
      onRefreshOverview?.();
      notify(`Deleted "${c.title}".`);
    } catch (e: any) {
      notify(e.message || 'Failed to delete challenge.');
    }
  };

  const handleExport = async (c: ChallengeRow, format: 'json' | 'txt' = 'json') => {
    try {
      const token = getToken();
      const res = await fetch(`/api/faculty/challenges/${encodeURIComponent(c.slug)}/export?format=${format}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${c.slug}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      notify(`Exported "${c.title}" as .${format}.`);
    } catch (e: any) {
      notify(e.message || 'Export failed.');
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    e.target.value = '';
    try {
      const cid = selectedClassId && selectedClassId !== 'all' ? Number(selectedClassId) : user.is_admin ? null : Number(classes[0]?.id || 0) || null;
      const res = await apiRequest<{ imported_count: number }>('/faculty/challenges/import-file', {
        method: 'POST',
        body: JSON.stringify({ content: text, filename: file.name, class_id: cid })
      });
      await loadChallenges();
      onRefreshOverview?.();
      notify(`Imported ${res.imported_count} challenge(s) from ${file.name}.`);
    } catch (err: any) {
      notify(err.message || 'Failed to import file.');
    }
  };

  const handleAcceptByHand = async (attemptId: number) => {
    if (!activeChallenge) return;
    setAcceptingId(attemptId);
    try {
      const res = await apiRequest<{ awarded_xp: number }>(`/faculty/submissions/${attemptId}/accept`, {
        method: 'POST',
        body: JSON.stringify({ note: 'Accepted by faculty' })
      });
      setInspectAttempt(null);
      await loadSubmissions(activeChallenge.slug);
      await loadChallenges();
      notify(`Submission accepted by hand${res.awarded_xp ? ` (+${res.awarded_xp} XP awarded)` : ''}.`);
    } catch (e: any) {
      notify(e.message || 'Could not accept submission.');
    } finally {
      setAcceptingId(null);
    }
  };

  const handleDismissPair = async (pair: any) => {
    if (!activeChallenge) return;
    const reason = prompt('Optional reason for dismissing this similarity match (e.g., standard boilerplate):', '') ?? '';
    try {
      await apiRequest(`/faculty/challenges/${encodeURIComponent(activeChallenge.slug)}/copy-check/dismiss`, {
        method: 'POST',
        body: JSON.stringify({ student_a: pair.student_a.id, student_b: pair.student_b.id, reason })
      });
      setComparePair(null);
      await loadCopyCheck(activeChallenge.slug, minSim, showDismissed);
      notify('Similarity pair dismissed.');
    } catch (e: any) {
      notify(e.message || 'Failed to dismiss pair.');
    }
  };

  const handleUndismissPair = async (pairKey: string) => {
    if (!activeChallenge) return;
    try {
      await apiRequest(`/faculty/challenges/${encodeURIComponent(activeChallenge.slug)}/copy-check/dismiss/${encodeURIComponent(pairKey)}`, {
        method: 'DELETE'
      });
      await loadCopyCheck(activeChallenge.slug, minSim, showDismissed);
      notify('Restored similarity pair.');
    } catch (e: any) {
      notify(e.message || 'Failed to restore pair.');
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return challenges.filter((c) => {
      if (sourceFilter === 'custom' && !c.custom) return false;
      if (sourceFilter === 'library' && c.custom) return false;
      if (topicFilter !== 'all' && c.topic !== topicFilter) return false;
      if (q && !`${c.title} ${c.topic} ${c.preview} ${c.lang}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [challenges, search, sourceFilter, topicFilter]);

  const libraryChallenges = useMemo(() => {
    const q = libSearch.trim().toLowerCase();
    return challenges
      .filter((c) => !c.custom)
      .filter((c) => !q || `${c.title} ${c.topic} ${c.preview}`.toLowerCase().includes(q));
  }, [challenges, libSearch]);

  return (
    <div className="fp-page">
      <Toast message={toast} />
      <input ref={fileInputRef} type="file" accept=".json,.txt,.md" style={{ display: 'none' }} onChange={handleImportFile} />

      {activeChallenge ? (() => {
        const rep = subData?.report;
        return (
          <>
            <div>
              <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => setActiveChallenge(null)}>
                <ArrowLeft size={14} /> Back to Practice Challenges
              </button>
            </div>

        <PageHeader
          eyebrow={`Practice Challenge · ${activeChallenge.topic}`}
          title={activeChallenge.title}
          subtitle={`${activeChallenge.lang.toUpperCase()} · ${activeChallenge.sample_count} sample · ${activeChallenge.hidden_count} hidden tests · Compare: ${activeChallenge.compare_mode}`}
          actions={
            <>
              <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => void openEditModal(activeChallenge)}>
                <Pencil size={13} /> Edit Challenge
              </button>
              <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => void handleExport(activeChallenge, 'json')}>
                <Download size={13} /> Export JSON
              </button>
            </>
          }
          kpis={
            rep
              ? [
                  { label: <><CheckCircle2 size={13} /> Solved</>, value: `${rep.solved_students}/${rep.total_students}`, meta: `${rep.solve_rate_pct}% solve rate`, tone: 'green' },
                  { label: <><Users size={13} /> Attempted</>, value: rep.attempted_students, meta: `${rep.total_attempts} total submissions` },
                  { label: <><BarChart3 size={13} /> Avg Tries</>, value: rep.avg_attempts_per_solver, meta: `${rep.manually_accepted_count} accepted by hand`, tone: 'accent' },
                  { label: <><ShieldAlert size={13} /> Copy Check</>, value: copyData ? copyData.flagged_count : '…', meta: copyData ? `${copyData.dismissed_count} dismissed · ≥${minSim}%` : 'Checking pairs' }
                ]
              : undefined
          }
        />

        <SegmentedControl<'submissions' | 'copy-check'>
          value={detailTab}
          onChange={(v) => {
            setDetailTab(v);
            if (v === 'copy-check') void loadCopyCheck(activeChallenge.slug, minSim, showDismissed);
          }}
          options={[
            { value: 'submissions', label: <><BarChart3 size={13} /> Submissions &amp; Report</>, count: subData?.attempts?.length || 0 },
            { value: 'copy-check', label: <><ShieldAlert size={13} /> Copy Check</>, count: copyData?.flagged_count || 0 }
          ]}
        />

        {detailTab === 'submissions' ? (
          <section className="fp-card">
            <div className="fp-toolbar">
              <SegmentedControl<'attempts' | 'report'>
                value={subView}
                onChange={setSubView}
                options={[
                  { value: 'attempts', label: 'Every Attempt', count: subData?.attempts?.length || 0 },
                  { value: 'report', label: 'Challenge Report (By Student)', count: subData?.student_report?.length || 0 }
                ]}
              />
            </div>

            {subLoading ? (
              <EmptyState icon={<Code2 size={19} />} title="Loading submissions..." message="Fetching student attempts and challenge metrics." />
            ) : subView === 'attempts' ? (
              !subData?.attempts?.length ? (
                <EmptyState icon={<Code2 size={19} />} title="No attempts yet" message="Student coding submissions for this challenge will appear here." />
              ) : (
                <div className="fp-table-wrap" style={{ maxHeight: 540 }}>
                  <table className="fp-table">
                    <thead>
                      <tr>
                        <th>Student</th>
                        <th>Result</th>
                        <th>Lang &amp; Paste</th>
                        <th>Submitted</th>
                        <th style={{ textAlign: 'right' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {subData.attempts.map((a: any) => (
                        <tr key={a.id}>
                          <td>
                            <strong>{a.student_name}</strong>
                            <div className="fp-muted-text"><code>{a.reg_no}</code>{a.class_code ? ` · ${a.class_code}` : ''}</div>
                          </td>
                          <td>
                            <span className={`fp-pill ${a.passed ? 'green' : 'red'}`}>{a.result}</span>
                          </td>
                          <td>
                            <span className="fp-pill">{String(a.lang || 'c').toUpperCase()}</span>{' '}
                            {a.paste_count > 0 && <span className="fp-pill amber">{a.paste_count} paste</span>}
                          </td>
                          <td className="fp-muted-text">{new Date(a.created_at).toLocaleString()}</td>
                          <td>
                            <div className="fp-actions" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                              <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => setInspectAttempt(a)}>
                                <Eye size={12} /> Code
                              </button>
                              {!a.passed && (
                                <button
                                  type="button"
                                  className="fp-btn fp-btn-primary fp-btn-sm"
                                  disabled={acceptingId === a.id}
                                  onClick={() => void handleAcceptByHand(a.id)}
                                >
                                  <CheckCircle2 size={12} /> {acceptingId === a.id ? 'Accepting...' : 'Accept by Hand'}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : (
              <div className="fp-table-wrap" style={{ maxHeight: 540 }}>
                <table className="fp-table">
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>Status</th>
                      <th>Attempts</th>
                      <th>Paste Flags</th>
                      <th>Last Activity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(subData?.student_report || []).map((sr: any) => (
                      <tr key={sr.id}>
                        <td>
                          <strong>{sr.name}</strong>{' '}
                          <code className="fp-muted-text">{sr.reg_no}</code>
                        </td>
                        <td>
                          <span className={`fp-pill ${sr.status === 'solved' || sr.status === 'accepted_manual' ? 'green' : sr.status === 'attempted' ? 'amber' : ''}`}>
                            {sr.status === 'accepted_manual' ? 'Accepted (Manual)' : sr.status === 'solved' ? 'Solved' : sr.status === 'attempted' ? 'Attempted' : 'Not Started'}
                          </span>
                        </td>
                        <td>{sr.attempts_count}</td>
                        <td>{sr.paste_total > 0 ? <span className="fp-pill amber">{sr.paste_total}</span> : '0'}</td>
                        <td className="fp-muted-text">{sr.last_attempt_at ? new Date(sr.last_attempt_at).toLocaleString() : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ) : (
          <section className="fp-card">
            <div className="fp-toolbar">
              <div className="fp-actions" style={{ gap: 10 }}>
                <label style={{ fontSize: 13, fontWeight: 600 }}>Min Similarity:</label>
                <select
                  className="fp-select"
                  value={minSim}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setMinSim(next);
                    void loadCopyCheck(activeChallenge.slug, next, showDismissed);
                  }}
                >
                  <option value={45}>45%+</option>
                  <option value={55}>55%+ (Default)</option>
                  <option value={70}>70%+ (Medium/High)</option>
                  <option value={85}>85%+ (High only)</option>
                </select>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    style={{ width: 15, height: 15, margin: 0 }}
                    checked={showDismissed}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setShowDismissed(next);
                      void loadCopyCheck(activeChallenge.slug, minSim, next);
                    }}
                  />
                  Show dismissed ({copyData?.dismissed_count || 0})
                </label>
              </div>
              <span className="fp-pill">Compared {copyData?.compared_students || 0} students</span>
            </div>

            {copyLoading ? (
              <EmptyState icon={<ShieldAlert size={19} />} title="Analyzing student code..." message="Comparing normalized token structure across submissions." />
            ) : !copyData?.pairs?.length ? (
              <EmptyState
                icon={<CheckCircle2 size={19} />}
                title="No suspicious code matches found"
                message={`No student pairs exceeded ${minSim}% structural similarity for this challenge.`}
              />
            ) : (
              <div className="fp-table-wrap" style={{ maxHeight: 540 }}>
                <table className="fp-table">
                  <thead>
                    <tr>
                      <th>Student A</th>
                      <th>Student B</th>
                      <th>Similarity</th>
                      <th>Status</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {copyData.pairs.map((p: any) => (
                      <tr key={p.pair_key}>
                        <td>
                          <strong>{p.student_a.name}</strong>
                          <div className="fp-muted-text"><code>{p.student_a.reg_no}</code> · {p.student_a.result}</div>
                        </td>
                        <td>
                          <strong>{p.student_b.name}</strong>
                          <div className="fp-muted-text"><code>{p.student_b.reg_no}</code> · {p.student_b.result}</div>
                        </td>
                        <td>
                          <span className={`fp-pill ${p.severity === 'high' ? 'red' : p.severity === 'medium' ? 'amber' : ''}`}>
                            {p.similarity_pct}% match
                          </span>
                        </td>
                        <td>
                          {p.dismissed ? (
                            <span className="fp-pill">Dismissed{p.dismiss_reason ? ` · ${p.dismiss_reason}` : ''}</span>
                          ) : (
                            <span className="fp-pill amber">Needs Review</span>
                          )}
                        </td>
                        <td>
                          <div className="fp-actions" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                            <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => setComparePair(p)}>
                              <Eye size={12} /> Compare
                            </button>
                            {!p.dismissed ? (
                              <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => void handleDismissPair(p)}>
                                <XCircle size={12} /> Dismiss
                              </button>
                            ) : (
                              <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => void handleUndismissPair(p.pair_key)}>
                                Restore
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* Attempt Code Inspector Modal */}
        {inspectAttempt && (
          <Modal
            title={`${inspectAttempt.student_name} (${inspectAttempt.reg_no})`}
            subtitle={`${inspectAttempt.result} · ${String(inspectAttempt.lang || 'c').toUpperCase()} · ${new Date(inspectAttempt.created_at).toLocaleString()}`}
            wide
            onClose={() => setInspectAttempt(null)}
          >
            <div className="fp-form" style={{ gap: 14 }}>
              <pre className="fp-mono" style={{ margin: 0, padding: 14, borderRadius: 10, background: '#18181b', color: '#f4f4f5', overflowX: 'auto', fontSize: 12.5, maxHeight: '45vh' }}>
                {inspectAttempt.source_code || '(no source code saved)'}
              </pre>
              {(inspectAttempt.stdout || inspectAttempt.stderr) && (
                <div className="fp-card" style={{ padding: 12, fontSize: 12 }}>
                  <strong>Verdict / Output:</strong>
                  <pre className="fp-mono" style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>
                    {inspectAttempt.stderr || inspectAttempt.stdout}
                  </pre>
                </div>
              )}
              <div className="fp-modal-foot">
                {!inspectAttempt.passed && (
                  <button type="button" className="fp-btn fp-btn-primary" disabled={acceptingId === inspectAttempt.id} onClick={() => void handleAcceptByHand(inspectAttempt.id)}>
                    <CheckCircle2 size={14} /> Accept Submission by Hand
                  </button>
                )}
                <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setInspectAttempt(null)}>Close</button>
              </div>
            </div>
          </Modal>
        )}

        {/* Side-by-Side Copy Check Modal */}
        {comparePair && (
          <Modal
            title={`Code Similarity — ${comparePair.similarity_pct}% Match`}
            subtitle={`${comparePair.student_a.name} (${comparePair.student_a.reg_no}) vs ${comparePair.student_b.name} (${comparePair.student_b.reg_no})`}
            wide
            onClose={() => setComparePair(null)}
          >
            <div className="fp-form" style={{ gap: 14 }}>
              <div className="fp-form-grid">
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>
                    {comparePair.student_a.name} <code>{comparePair.student_a.reg_no}</code>
                  </div>
                  <pre className="fp-mono" style={{ margin: 0, padding: 12, borderRadius: 10, background: '#18181b', color: '#f4f4f5', overflowX: 'auto', fontSize: 12, maxHeight: '46vh' }}>
                    {comparePair.student_a.source_code}
                  </pre>
                </div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>
                    {comparePair.student_b.name} <code>{comparePair.student_b.reg_no}</code>
                  </div>
                  <pre className="fp-mono" style={{ margin: 0, padding: 12, borderRadius: 10, background: '#18181b', color: '#f4f4f5', overflowX: 'auto', fontSize: 12, maxHeight: '46vh' }}>
                    {comparePair.student_b.source_code}
                  </pre>
                </div>
              </div>
              <div className="fp-modal-foot">
                {!comparePair.dismissed && (
                  <button type="button" className="fp-btn fp-btn-secondary" onClick={() => void handleDismissPair(comparePair)}>
                    <XCircle size={13} /> Dismiss Match
                  </button>
                )}
                <button type="button" className="fp-btn fp-btn-primary" onClick={() => setComparePair(null)}>Close</button>
              </div>
            </div>
          </Modal>
        )}
          </>
        );
      })() : (
        <>
          <PageHeader
        eyebrow="Practice Challenges"
        title="Practice Challenges & Submissions"
        subtitle="Create, edit, copy, delete, export, and import coding challenges. Inspect student attempts, accept submissions by hand, run code copy-checks, and preview extra edge cases before saving."
        actions={
          <>
            <button type="button" className="fp-btn fp-btn-secondary" onClick={() => fileInputRef.current?.click()}>
              <FileUp size={14} /> Import File
            </button>
            <button type="button" className="fp-btn fp-btn-secondary" onClick={() => { setLibSearch(''); setShowLibraryImport(true); }}>
              <BookOpen size={14} /> Import from Library
            </button>
            <button type="button" className="fp-btn fp-btn-primary" onClick={openCreateModal}>
              <Plus size={14} /> New Challenge
            </button>
          </>
        }
        kpis={[
          { label: <><Code2 size={13} /> Practice Challenges</>, value: summary.total, meta: `${summary.custom} custom · ${summary.library} library` },
          { label: <><BarChart3 size={13} /> Code Submissions</>, value: summary.total_attempts, meta: `Across ${summary.total_students} students`, tone: 'accent' },
          { label: <><ShieldAlert size={13} /> Copy Check</>, value: 'Ready', meta: 'Token similarity + dismiss', tone: 'green' }
        ]}
      />

      <section className="fp-card">
        <div className="fp-toolbar">
          <SearchInput value={search} onChange={setSearch} placeholder="Search challenge title, topic, or language..." />
          <div className="fp-actions">
            <select className="fp-select" value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value as any)}>
              <option value="all">All Sources</option>
              <option value="custom">Custom Section ({summary.custom})</option>
              <option value="library">Shared Library ({summary.library})</option>
            </select>
            <select className="fp-select" value={topicFilter} onChange={(e) => setTopicFilter(e.target.value)}>
              <option value="all">All Topics</option>
              {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <span className="fp-pill">{filtered.length} shown</span>
          </div>
        </div>

        {loading ? (
          <EmptyState icon={<Code2 size={19} />} title="Loading practice challenges..." message="Fetching coding challenges and submission stats." />
        ) : !filtered.length ? (
          <EmptyState icon={<Code2 size={19} />} title="No matching challenges" message="Create a new challenge or import one from a file or the shared library." />
        ) : (
          <div className="fp-table-wrap" style={{ maxHeight: 620 }}>
            <table className="fp-table">
              <thead>
                <tr>
                  <th>Challenge</th>
                  <th>Topic &amp; Tests</th>
                  <th>Solve Rate</th>
                  <th>Attempts</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => {
                  const [lvlText, lvlTone] = LEVEL_MAP[c.level] || LEVEL_MAP[1];
                  return (
                    <tr key={c.slug} onClick={() => openChallengeWorkspace(c, 'submissions')} style={{ cursor: 'pointer' }}>
                      <td>
                        <strong>{c.title}</strong>
                        <div className="fp-muted-text" style={{ maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {c.preview}
                        </div>
                        <div className="fp-actions" style={{ gap: 5, marginTop: 4 }}>
                          <span className="fp-pill accent">{c.lang.toUpperCase()}</span>
                          <span className="fp-pill">{c.custom ? (c.class_code || 'Section') : 'Library'}</span>
                          {c.compare_mode === 'lenient' && <span className="fp-pill green">Lenient</span>}
                          {c.is_function_only && <span className="fp-pill">Function-only</span>}
                        </div>
                      </td>
                      <td>
                        <span className="fp-pill">{c.topic}</span>{' '}
                        <span className={`fp-pill ${lvlTone}`}>{lvlText}</span>
                        <div className="fp-muted-text" style={{ marginTop: 4 }}>
                          {c.sample_count} sample · {c.hidden_count} hidden
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div style={{ width: 64, height: 6, borderRadius: 999, background: '#f4f4f5', overflow: 'hidden' }}>
                            <div style={{ width: `${c.solve_rate_pct}%`, height: '100%', background: '#16a34a' }} />
                          </div>
                          <span style={{ fontSize: 12, fontWeight: 600 }}>{c.solved_count}/{c.total_students}</span>
                        </div>
                      </td>
                      <td><strong>{c.attempts_count}</strong></td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <div className="fp-actions" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap', gap: 5 }}>
                          <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => openChallengeWorkspace(c, 'submissions')} title="View attempts & challenge report">
                            <BarChart3 size={12} /> Report
                          </button>
                          <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => openChallengeWorkspace(c, 'copy-check')} title="Code similarity copy check">
                            <ShieldAlert size={12} /> Copy Check
                          </button>
                          {(c.custom || user.is_admin) && (
                            <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => void openEditModal(c)} title="Edit challenge & suggest edge cases">
                              <Pencil size={12} />
                            </button>
                          )}
                          <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => void handleCopyChallenge(c)} title="Duplicate challenge">
                            <Copy size={12} />
                          </button>
                          <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => void handleExport(c, 'json')} title="Export JSON">
                            <Download size={12} />
                          </button>
                          {(c.custom || user.is_admin) && (
                            <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => void handleDeleteChallenge(c)} title="Delete challenge">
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
        </>
      )}

      {/* Create / Edit Challenge Modal — Clean 3-Tab Layout (works from both Directory and Detail view) */}
      {showEditor && (
        <Modal
          title={editingSlug ? 'Edit Practice Challenge' : 'New Practice Challenge'}
          subtitle="Organize problem details, sample & hidden test cases with live edge-case suggestions, and reference code."
          wide
          onClose={() => { setShowEditor(false); setEdgePreview(null); }}
        >
          {editorErr && <Alert kind="error">{editorErr}</Alert>}
          <form className="fp-form" style={{ gap: 18 }} onSubmit={handleSaveChallenge}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <SegmentedControl<'details' | 'tests' | 'code'>
                value={editorTab}
                onChange={setEditorTab}
                options={[
                  { value: 'details', label: '1. Details & Statement' },
                  {
                    value: 'tests',
                    label: '2. Tests & Edge Cases',
                    count:
                      form.samples.filter((t) => t.in.trim() || t.out.trim()).length +
                      form.tests.filter((t) => t.in.trim() || t.out.trim()).length
                  },
                  { value: 'code', label: '3. Solution & Starter' }
                ]}
              />
            </div>

            {editorTab === 'details' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="fp-form-grid">
                  <Field label="Title *">
                    <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Maximum Subarray Sum" />
                  </Field>
                  <Field label="Target Section">
                    <select value={form.class_id} onChange={(e) => setForm({ ...form, class_id: e.target.value })} required={!user.is_admin}>
                      {user.is_admin && <option value="">Shared Library (All Sections)</option>}
                      {classes.map((c) => <option key={c.id} value={String(c.id)}>{c.code} — {c.name}</option>)}
                    </select>
                  </Field>
                </div>

                <div className="fp-form-grid">
                  <Field label="Topic">
                    <select value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })}>
                      <option value="custom">Custom</option>
                      {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </Field>
                  <Field label="Difficulty">
                    <select value={form.level} onChange={(e) => setForm({ ...form, level: Number(e.target.value) })}>
                      <option value={1}>Easy</option>
                      <option value={2}>Medium</option>
                      <option value={3}>Hard</option>
                    </select>
                  </Field>
                </div>

                <div className="fp-form-grid">
                  <Field label="Primary Language">
                    <select value={form.lang} onChange={(e) => setForm({ ...form, lang: e.target.value })}>
                      <option value="c">C (gnu17)</option>
                      <option value="cpp">C++ (gnu++17)</option>
                      <option value="java">Java</option>
                      <option value="python">Python 3</option>
                    </select>
                  </Field>
                  <Field label="Output Compare Mode">
                    <select value={form.compare_mode} onChange={(e) => setForm({ ...form, compare_mode: e.target.value as 'exact' | 'lenient' })}>
                      <option value="exact">Exact match</option>
                      <option value="lenient">Lenient (ignores prompts, case, spacing)</option>
                    </select>
                  </Field>
                </div>

                <Field label="Problem Statement *">
                  <textarea rows={5} required value={form.question} onChange={(e) => setForm({ ...form, question: e.target.value })} placeholder="Describe the task, input format, output format, and constraints..." />
                </Field>

                <div className="fp-form-grid">
                  <Field label="Hint (optional)">
                    <textarea rows={2} value={form.hint} onChange={(e) => setForm({ ...form, hint: e.target.value })} placeholder="Optional nudge for students..." />
                  </Field>
                  <Field label="Explanation (optional)">
                    <textarea rows={2} value={form.explain} onChange={(e) => setForm({ ...form, explain: e.target.value })} placeholder="Shown after students solve or review..." />
                  </Field>
                </div>
              </div>
            )}

            {editorTab === 'tests' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                {/* Sample Tests Section */}
                <div className="fp-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="fp-actions" style={{ justifyContent: 'space-between' }}>
                    <div>
                      <strong style={{ fontSize: 14 }}>Sample Tests ({form.samples.length})</strong>
                      <div className="fp-muted-text">Visible to students as worked examples.</div>
                    </div>
                    <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => setForm({ ...form, samples: [...form.samples, { in: '', out: '' }] })}>
                      <Plus size={12} /> Add Sample
                    </button>
                  </div>

                  {form.samples.map((s, idx) => (
                    <div key={idx} style={{ padding: 12, borderRadius: 10, background: '#fafafa', border: '1px solid #ececee', display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div className="fp-actions" style={{ justifyContent: 'space-between' }}>
                        <span style={{ fontSize: 12, fontWeight: 600, color: '#52525b' }}>Sample #{idx + 1}</span>
                        {form.samples.length > 1 && (
                          <button
                            type="button"
                            className="fp-link-btn"
                            style={{ color: '#b91c1c' }}
                            onClick={() => setForm({ ...form, samples: form.samples.filter((_, i) => i !== idx) })}
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      <div className="fp-form-grid">
                        <Field label="Input">
                          <textarea rows={2} className="fp-mono" placeholder="stdin..." value={s.in} onChange={(e) => {
                            const next = [...form.samples]; next[idx] = { ...next[idx], in: e.target.value }; setForm({ ...form, samples: next });
                          }} />
                        </Field>
                        <Field label="Expected Output">
                          <textarea rows={2} className="fp-mono" placeholder="stdout..." value={s.out} onChange={(e) => {
                            const next = [...form.samples]; next[idx] = { ...next[idx], out: e.target.value }; setForm({ ...form, samples: next });
                          }} />
                        </Field>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Hidden Tests & Edge Case Suggester Section */}
                <div className="fp-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="fp-actions" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                    <div>
                      <strong style={{ fontSize: 14 }}>Hidden Tests ({form.tests.length})</strong>
                      <div className="fp-muted-text">Private grading tests — never shown to students.</div>
                    </div>
                    <div className="fp-actions" style={{ gap: 8 }}>
                      <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" disabled={suggestingEdges} onClick={() => void handleSuggestEdgeCases()}>
                        <Sparkles size={13} /> {suggestingEdges ? 'Generating...' : 'Suggest Edge Cases'}
                      </button>
                      <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => setForm({ ...form, tests: [...form.tests, { in: '', out: '' }] })}>
                        <Plus size={12} /> Add Hidden
                      </button>
                    </div>
                  </div>

                  {/* Suggested Edge Cases Preview Panel */}
                  {edgePreview && (
                    <div style={{ padding: 14, borderRadius: 10, background: '#f8fafc', border: '1px solid #cbd5e1', display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <div className="fp-actions" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 13.5 }}><Sparkles size={13} style={{ verticalAlign: -2 }} /> Suggested Extra Edge Cases</strong>
                        <div className="fp-actions" style={{ gap: 8 }}>
                          <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => setEdgePreview(null)}>Dismiss</button>
                          <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" onClick={handleApplySelectedEdges}>
                            Add Selected ({edgePreview.suggestions.filter((s) => s.selected).length})
                          </button>
                        </div>
                      </div>
                      {edgePreview.compile_output ? (
                        <Alert kind="error">Reference solution compile error: {edgePreview.compile_output}</Alert>
                      ) : (
                        <div className="fp-form-grid">
                          {edgePreview.suggestions.map((s, idx) => (
                            <label key={idx} className="fp-card" style={{ padding: 11, display: 'flex', gap: 9, alignItems: 'flex-start', cursor: 'pointer', fontSize: 12 }}>
                              <input
                                type="checkbox"
                                style={{ width: 15, height: 15, margin: '2px 0 0', flexShrink: 0 }}
                                checked={s.selected}
                                onChange={(e) => {
                                  const next = [...edgePreview.suggestions];
                                  next[idx] = { ...next[idx], selected: e.target.checked };
                                  setEdgePreview({ ...edgePreview, suggestions: next });
                                }}
                              />
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <strong>{s.label}</strong>
                                <div className="fp-muted-text">{s.reason}</div>
                                <div style={{ marginTop: 5 }}><strong>In:</strong> <code>{s.in.replace(/\n/g, ' | ')}</code></div>
                                <div><strong>Out:</strong> <code>{s.out || (edgePreview.has_solution ? '(empty)' : '(add solution in Tab 3 to auto-compute)')}</code></div>
                              </div>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {form.tests.map((t, idx) => (
                    <div key={idx} style={{ padding: 12, borderRadius: 10, background: '#fafafa', border: '1px solid #ececee', display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div className="fp-actions" style={{ justifyContent: 'space-between' }}>
                        <span style={{ fontSize: 12, fontWeight: 600, color: '#52525b' }}>Hidden Test #{idx + 1}</span>
                        {form.tests.length > 1 && (
                          <button
                            type="button"
                            className="fp-link-btn"
                            style={{ color: '#b91c1c' }}
                            onClick={() => setForm({ ...form, tests: form.tests.filter((_, i) => i !== idx) })}
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      <div className="fp-form-grid">
                        <Field label="Input">
                          <textarea rows={2} className="fp-mono" placeholder="stdin..." value={t.in} onChange={(e) => {
                            const next = [...form.tests]; next[idx] = { ...next[idx], in: e.target.value }; setForm({ ...form, tests: next });
                          }} />
                        </Field>
                        <Field label="Expected Output">
                          <textarea rows={2} className="fp-mono" placeholder="stdout..." value={t.out} onChange={(e) => {
                            const next = [...form.tests]; next[idx] = { ...next[idx], out: e.target.value }; setForm({ ...form, tests: next });
                          }} />
                        </Field>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {editorTab === 'code' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <Field label="Reference Solution (used to auto-compute edge-case expected outputs)">
                  <textarea
                    rows={10}
                    className="fp-mono"
                    value={form.solution}
                    onChange={(e) => setForm({ ...form, solution: e.target.value })}
                    placeholder="Paste a working reference solution..."
                  />
                </Field>
                <Field label="Starter Code (optional — shown to students when they open the challenge)">
                  <textarea
                    rows={6}
                    className="fp-mono"
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    placeholder="#include <stdio.h>\n\nint main(void) {\n    return 0;\n}"
                  />
                </Field>
              </div>
            )}

            <div className="fp-modal-foot" style={{ justifyContent: 'space-between' }}>
              <div className="fp-actions" style={{ gap: 8 }}>
                {editorTab !== 'details' && (
                  <button
                    type="button"
                    className="fp-btn fp-btn-secondary"
                    onClick={() => setEditorTab(editorTab === 'code' ? 'tests' : 'details')}
                  >
                    Back
                  </button>
                )}
                {editorTab !== 'code' && (
                  <button
                    type="button"
                    className="fp-btn fp-btn-secondary"
                    onClick={() => setEditorTab(editorTab === 'details' ? 'tests' : 'code')}
                  >
                    Next: {editorTab === 'details' ? 'Tests & Edge Cases' : 'Solution & Starter'}
                  </button>
                )}
              </div>
              <div className="fp-actions" style={{ gap: 8 }}>
                <button type="button" className="fp-btn fp-btn-secondary" onClick={() => { setShowEditor(false); setEdgePreview(null); }}>Cancel</button>
                <button type="submit" className="fp-btn fp-btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : editingSlug ? 'Save Changes' : 'Create Challenge'}
                </button>
              </div>
            </div>
          </form>
        </Modal>
      )}

      {/* Import from Library Modal */}
      {showLibraryImport && (
        <Modal
          title="Import Practice Challenge from Library"
          subtitle="Pick any shared library coding challenge to copy into your section."
          wide
          onClose={() => setShowLibraryImport(false)}
        >
          <div className="fp-form" style={{ gap: 14 }}>
            <div className="fp-form-grid">
              <SearchInput value={libSearch} onChange={setLibSearch} placeholder="Filter library challenges..." />
              <select className="fp-select" value={libTargetClass} onChange={(e) => setLibTargetClass(e.target.value)}>
                {user.is_admin && <option value="">Shared Library</option>}
                {classes.map((c) => <option key={c.id} value={String(c.id)}>Target: {c.code} — {c.name}</option>)}
              </select>
            </div>
            <div className="fp-table-wrap" style={{ maxHeight: 380 }}>
              <table className="fp-table">
                <thead>
                  <tr>
                    <th>Library Challenge</th>
                    <th>Topic</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {libraryChallenges.slice(0, 40).map((c) => (
                    <tr key={c.slug}>
                      <td>
                        <strong>{c.title}</strong>
                        <div className="fp-muted-text">{c.preview}</div>
                      </td>
                      <td><span className="fp-pill">{c.topic}</span></td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          className="fp-btn fp-btn-primary fp-btn-sm"
                          disabled={importingLibId === c.slug}
                          onClick={() => void handleCopyChallenge(c, libTargetClass)}
                        >
                          <Copy size={12} /> {importingLibId === c.slug ? 'Importing...' : 'Import'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="fp-modal-foot">
              <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setShowLibraryImport(false)}>Done</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
