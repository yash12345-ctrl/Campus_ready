import React, { useCallback, useEffect, useMemo, useState } from 'react';
import './MySubmissions.css';
import { apiRequest } from '../../api/client';
import { fetchTabSWR, getTabCacheAsync, getTabCacheSync } from '../../api/cache';
import { Progress, Question, Topic } from '../../types';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  RefreshCw,
  Search,
  Terminal,
  X,
  XCircle
} from 'lucide-react';

interface MySubmissionsProps {
  progress: Progress;
  questions: Question[];
  topics: Topic[];
  onSelectQuestion: (questionId: string) => void;
  onOpenMaze: () => void;
  onOpenPlayground: () => void;
  onNavigateTab: (tab: string) => void;
}

interface SubmissionItem {
  id: string;
  activity_id: string;
  title: string;
  topic: string;
  level: number | null;
  kind: 'code' | 'quiz' | 'maze';
  result: string;
  passed: boolean;
  score: number;
  lang: string | null;
  source_code: string | null;
  answer: string | null;
  stdout: string | null;
  stderr: string | null;
  created_at: string | null;
}

interface SubmissionsResponse {
  items: SubmissionItem[];
  summary: {
    total: number;
    passed: number;
    failed: number;
    acceptancePct: number;
  };
}

type KindFilter = 'all' | 'code' | 'quiz' | 'maze';
type VerdictFilter = 'all' | 'passed' | 'failed';

const LANG_LABELS: Record<string, string> = {
  c: 'C',
  cpp: 'C++',
  java: 'Java',
  python: 'Python'
};

const PAGE_SIZE = 14;

const formatRelative = (iso: string | null) => {
  if (!iso) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  const days = Math.floor(diffSec / 86400);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

const formatFullDate = (iso: string | null) => {
  if (!iso) return 'Completed';
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

const formatVerdict = (result: string, passed: boolean) => {
  const clean = String(result || '').trim();
  if (!clean) return passed ? 'Accepted' : 'Failed';
  if (clean.toLowerCase() === 'ok' || clean.toLowerCase() === 'passed') return 'Accepted';
  if (clean.toLowerCase() === 'correct') return 'Correct';
  if (clean.toLowerCase() === 'incorrect') return 'Incorrect';
  return clean
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (m) => m.toUpperCase());
};

export const MySubmissions: React.FC<MySubmissionsProps> = ({
  progress,
  questions,
  topics,
  onSelectQuestion,
  onOpenMaze,
  onOpenPlayground,
  onNavigateTab
}) => {
  const cachedSub = getTabCacheSync<SubmissionsResponse>('submissions');
  const [items, setItems] = useState<SubmissionItem[]>(() => cachedSub?.items || []);
  const [usingFallback, setUsingFallback] = useState(false);
  const [loading, setLoading] = useState(() => !cachedSub);
  const [refreshing, setRefreshing] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(() => cachedSub?.items?.[0]?.id || null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [verdictFilter, setVerdictFilter] = useState<VerdictFilter>('all');
  const [langFilter, setLangFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [copied, setCopied] = useState(false);

  const questionMap = useMemo(() => {
    const m = new Map<string, Question>();
    for (const q of questions) m.set(q.id, q);
    return m;
  }, [questions]);

  const topicLabel = useCallback(
    (id: string) => {
      if (id === 'robot-maze') return 'Robot Maze';
      if (id === 'playground') return 'Playground';
      const found = topics.find((t) => t.id === id);
      return found?.name || id;
    },
    [topics]
  );

  // Fallback builder if backend hasn't restarted yet to register /api/submissions
  const buildFallbackItems = useCallback((): SubmissionItem[] => {
    return [...(progress.completed || [])]
      .reverse()
      .filter((id) => !id.startsWith('daily-'))
      .map((id, idx) => {
        const isMaze = /^maze-(10|[1-9])$/.test(id);
        const q = questionMap.get(id);
        return {
          id: `completed-${idx}-${id}`,
          activity_id: id,
          title: isMaze ? `Robot Maze · Level ${id.replace('maze-', '')}` : q?.title || id,
          topic: isMaze ? 'robot-maze' : q?.topic || 'general',
          level: q?.level || null,
          kind: isMaze ? 'maze' : q?.type === 'mcq' ? 'quiz' : 'code',
          result: isMaze ? 'passed' : q?.type === 'mcq' ? 'correct' : 'accepted',
          passed: true,
          score: isMaze ? 20 : q?.xp || 10,
          lang: null,
          source_code: null,
          answer: null,
          stdout: null,
          stderr: null,
          created_at: null
        };
      });
  }, [progress.completed, questionMap]);

  const loadSubmissions = useCallback(
    async (isManual = false) => {
      const hasCached = Boolean(getTabCacheSync<SubmissionsResponse>('submissions'));
      if (isManual) setRefreshing(true);
      else if (!hasCached) setLoading(true);

      try {
        if (!isManual && !hasCached) {
          const l2 = await getTabCacheAsync<SubmissionsResponse>('submissions');
          if (l2 && Array.isArray(l2.items)) {
            setItems(l2.items);
            setSelectedId((prev) =>
              prev && l2.items.some((x) => x.id === prev) ? prev : l2.items[0]?.id || null
            );
            setLoading(false);
          }
        }

        const res = await fetchTabSWR<SubmissionsResponse>(
          'submissions',
          () => apiRequest<SubmissionsResponse>('/submissions'),
          { force: isManual, freshMs: 20_000 }
        );
        if (res && Array.isArray(res.items)) {
          setItems(res.items);
          setUsingFallback(false);
          setSelectedId((prev) =>
            prev && res.items.some((x) => x.id === prev) ? prev : res.items[0]?.id || null
          );
        } else {
          const fb = buildFallbackItems();
          setItems(fb);
          setUsingFallback(true);
          setSelectedId(fb[0]?.id || null);
        }
      } catch {
        const fb = buildFallbackItems();
        setItems(fb);
        setUsingFallback(true);
        setSelectedId(fb[0]?.id || null);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [buildFallbackItems]
  );

  useEffect(() => {
    void loadSubmissions(false);
  }, [loadSubmissions]);

  const summary = useMemo(() => {
    const total = items.length;
    const passed = items.filter((i) => i.passed).length;
    const failed = total - passed;
    return {
      total,
      passed,
      failed,
      acceptancePct: total > 0 ? Math.round((passed / total) * 100) : 0
    };
  }, [items]);

  const availableLangs = useMemo(() => {
    const set = new Set<string>();
    for (const it of items) {
      if (it.lang) set.add(it.lang.toLowerCase());
    }
    return Array.from(set);
  }, [items]);

  const filtered = useMemo(() => {
    const qText = search.trim().toLowerCase();
    return items.filter((it) => {
      if (kindFilter !== 'all' && it.kind !== kindFilter) return false;
      if (verdictFilter === 'passed' && !it.passed) return false;
      if (verdictFilter === 'failed' && it.passed) return false;
      if (langFilter !== 'all' && (it.lang || '').toLowerCase() !== langFilter) return false;
      if (qText) {
        const matchTitle = it.title.toLowerCase().includes(qText);
        const matchTopic = topicLabel(it.topic).toLowerCase().includes(qText);
        const matchResult = it.result.toLowerCase().includes(qText);
        if (!matchTitle && !matchTopic && !matchResult) return false;
      }
      return true;
    });
  }, [items, kindFilter, verdictFilter, langFilter, search, topicLabel]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const selected = useMemo(
    () => items.find((i) => i.id === selectedId) || pageItems[0] || null,
    [items, selectedId, pageItems]
  );

  useEffect(() => {
    if (!mobileDetailOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMobileDetailOpen(false);
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [mobileDetailOpen]);

  const handleSelectSubmission = (id: string, openSheet = false) => {
    setSelectedId(id);
    if (openSheet) setMobileDetailOpen(true);
  };

  const handleCopyCode = async () => {
    if (!selected?.source_code) return;
    try {
      await navigator.clipboard.writeText(selected.source_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  const handleOpenTarget = (item: SubmissionItem) => {
    if (item.kind === 'maze') {
      onOpenMaze();
      return;
    }
    if (item.activity_id === 'playground') {
      onOpenPlayground();
      return;
    }
    if (questionMap.has(item.activity_id)) {
      onSelectQuestion(item.activity_id);
    }
  };

  const canOpenTarget = (item: SubmissionItem) =>
    item.kind === 'maze' || item.activity_id === 'playground' || questionMap.has(item.activity_id);

  const hasFilters =
    kindFilter !== 'all' || verdictFilter !== 'all' || langFilter !== 'all' || search.trim().length > 0;

  const resetFilters = () => {
    setKindFilter('all');
    setVerdictFilter('all');
    setLangFilter('all');
    setSearch('');
    setPage(1);
  };

  return (
    <div className="ms">
      {/* Header & Summary Strip */}
      <header className="ms-header-card">
        <div className="ms-header-top">
          <div>
            <span className="ms-eyebrow">Submission History</span>
            <h1 className="ms-title">My Submissions</h1>
            <p className="ms-subtitle">
              Inspect every coding submission, MCQ answer, and Robot Maze run — including submitted source code and compiler output.
            </p>
          </div>

          <div className="ms-header-actions">
            <button
              type="button"
              className="ms-btn ms-btn-secondary ms-refresh-btn"
              onClick={() => void loadSubmissions(true)}
              disabled={refreshing}
              aria-label="Refresh submissions"
              title="Refresh submissions"
            >
              <RefreshCw size={14} className={refreshing ? 'ms-spin' : ''} />
              <span className="ms-btn-label">{refreshing ? 'Syncing...' : 'Refresh'}</span>
            </button>
            <button
              type="button"
              className="ms-btn ms-btn-primary"
              onClick={() => onNavigateTab('practice-topics')}
            >
              <span className="ms-cta-full">Solve more</span>
              <span className="ms-cta-short">Practice</span>
              <ArrowUpRight size={14} />
            </button>
          </div>
        </div>

        <div className="ms-kpi-grid">
          <div className="ms-kpi">
            <span className="ms-kpi-label">Total submissions</span>
            <strong className="ms-kpi-val">{summary.total}</strong>
          </div>
          <div className="ms-kpi">
            <span className="ms-kpi-label">Accepted / Passed</span>
            <strong className="ms-kpi-val ok">{summary.passed}</strong>
          </div>
          <div className="ms-kpi">
            <span className="ms-kpi-label">Failed / Errors</span>
            <strong className="ms-kpi-val bad">{summary.failed}</strong>
          </div>
          <div className="ms-kpi">
            <span className="ms-kpi-label">Acceptance rate</span>
            <strong className="ms-kpi-val">{summary.total > 0 ? `${summary.acceptancePct}%` : '—'}</strong>
          </div>
        </div>
      </header>

      {usingFallback && (
        <div className="ms-notice">
          Showing completed problems from your profile. Restart the backend server to enable full source-code and attempt history via <code>/api/submissions</code>.
        </div>
      )}

      {/* Main Master-Detail Workspace */}
      <div className="ms-workspace">
        {/* Left: Filterable Submissions Table */}
        <section className="ms-list-panel">
          <div className="ms-toolbar">
            <div className="ms-search-wrap">
              <Search size={14} className="ms-search-ico" />
              <input
                type="text"
                className="ms-search"
                placeholder="Search by problem, topic, verdict..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
              {search && (
                <button
                  type="button"
                  className="ms-search-clear"
                  onClick={() => {
                    setSearch('');
                    setPage(1);
                  }}
                  aria-label="Clear search"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <div className="ms-filters">
              <div className="ms-seg" role="group" aria-label="Activity type">
                {(
                  [
                    ['all', 'All'],
                    ['code', 'Coding'],
                    ['quiz', 'MCQ'],
                    ['maze', 'Maze']
                  ] as [KindFilter, string][]
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    className={`ms-seg-btn ${kindFilter === k ? 'active' : ''}`}
                    onClick={() => {
                      setKindFilter(k);
                      setPage(1);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="ms-filter-selects">
                <select
                  className="ms-select"
                  value={verdictFilter}
                  onChange={(e) => {
                    setVerdictFilter(e.target.value as VerdictFilter);
                    setPage(1);
                  }}
                  aria-label="Filter by verdict"
                >
                  <option value="all">All verdicts</option>
                  <option value="passed">Accepted / Passed</option>
                  <option value="failed">Failed / Errors</option>
                </select>

                {availableLangs.length > 0 && (
                  <select
                    className="ms-select"
                    value={langFilter}
                    onChange={(e) => {
                      setLangFilter(e.target.value);
                      setPage(1);
                    }}
                    aria-label="Filter by language"
                  >
                    <option value="all">All languages</option>
                    {availableLangs.map((l) => (
                      <option key={l} value={l}>
                        {LANG_LABELS[l] || l.toUpperCase()}
                      </option>
                    ))}
                  </select>
                )}

                {hasFilters && (
                  <button type="button" className="ms-reset-btn" onClick={resetFilters}>
                    Reset
                  </button>
                )}
              </div>
            </div>
          </div>

          {loading ? (
            <div className="cr-skel-list">
              {[0, 1, 2, 3, 4, 5].map((k) => (
                <div key={k} className="cr-skel-row">
                  <span className="cr-skel cr-skel-pill" style={{ width: '66px' }} />
                  <div className="cr-skel-stack">
                    <span className="cr-skel cr-skel-line" style={{ width: `${54 + (k % 3) * 14}%` }} />
                    <span className="cr-skel cr-skel-line-sm" />
                  </div>
                  <span className="cr-skel cr-skel-pill" />
                </div>
              ))}
            </div>
          ) : pageItems.length === 0 ? (
            <div className="ms-empty">
              <p>
                {items.length === 0
                  ? 'No submissions yet. Solve a problem in Practice or Robot Maze to see your history here.'
                  : 'No submissions match your current filters.'}
              </p>
              {hasFilters ? (
                <button type="button" className="ms-btn ms-btn-secondary" onClick={resetFilters}>
                  Clear filters
                </button>
              ) : (
                <button
                  type="button"
                  className="ms-btn ms-btn-primary"
                  onClick={() => onNavigateTab('practice-topics')}
                >
                  Browse problems
                </button>
              )}
            </div>
          ) : (
            <>
              <table className="ms-table">
                <thead>
                  <tr>
                    <th>Verdict</th>
                    <th>Problem</th>
                    <th className="ms-hide-sm">Format</th>
                    <th className="ms-hide-sm">Lang</th>
                    <th className="ms-col-right">Time</th>
                  </tr>
                </thead>
                <tbody>
                  {pageItems.map((it) => {
                    const isActive = selected?.id === it.id;
                    return (
                      <tr
                        key={it.id}
                        className={isActive ? 'selected' : ''}
                        onClick={() => handleSelectSubmission(it.id, true)}
                      >
                        <td>
                          <span className={`ms-verdict ${it.passed ? 'ok' : 'bad'}`}>
                            {it.passed ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                            <span>{formatVerdict(it.result, it.passed)}</span>
                          </span>
                        </td>
                        <td>
                          <div className="ms-prob-title">{it.title}</div>
                          <div className="ms-prob-topic">{topicLabel(it.topic)}</div>
                        </td>
                        <td className="ms-hide-sm">
                          <span className="ms-kind-tag">
                            {it.kind === 'code' ? 'Coding' : it.kind === 'quiz' ? 'MCQ' : 'Maze'}
                          </span>
                        </td>
                        <td className="ms-hide-sm ms-muted">
                          {it.lang ? LANG_LABELS[it.lang.toLowerCase()] || it.lang.toUpperCase() : '—'}
                        </td>
                        <td className="ms-col-right ms-muted">{formatRelative(it.created_at)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Mobile Submission Cards */}
              <ul className="ms-mobile-list" aria-label="Submissions list">
                {pageItems.map((it) => {
                  const isActive = selected?.id === it.id;
                  const kindText = it.kind === 'code' ? 'Coding' : it.kind === 'quiz' ? 'MCQ' : 'Maze';
                  const langText = it.lang
                    ? LANG_LABELS[it.lang.toLowerCase()] || it.lang.toUpperCase()
                    : null;

                  return (
                    <li
                      key={it.id}
                      className={`ms-m-row ${isActive ? 'selected' : ''}`}
                      onClick={() => handleSelectSubmission(it.id, true)}
                    >
                      <div className="ms-m-main">
                        <div className="ms-m-top">
                          <span className={`ms-verdict ${it.passed ? 'ok' : 'bad'}`}>
                            {it.passed ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                            <span>{formatVerdict(it.result, it.passed)}</span>
                          </span>
                          <span className="ms-m-time">{formatRelative(it.created_at)}</span>
                        </div>
                        <div className="ms-m-title">{it.title}</div>
                        <div className="ms-m-meta">
                          <span>{topicLabel(it.topic)}</span>
                          <span className="ms-m-sep">·</span>
                          <span>{kindText}</span>
                          {langText && (
                            <>
                              <span className="ms-m-sep">·</span>
                              <span>{langText}</span>
                            </>
                          )}
                          {it.score > 0 && (
                            <>
                              <span className="ms-m-sep">·</span>
                              <span className="ms-m-xp">+{it.score} XP</span>
                            </>
                          )}
                        </div>
                      </div>
                      <ChevronRight size={16} className="ms-m-chev" />
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          {totalPages > 1 && (
            <div className="ms-pagination">
              <button
                type="button"
                className="ms-page-btn"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft size={14} /> Prev
              </button>
              <span className="ms-page-info">
                Page <strong>{safePage}</strong> of {totalPages} ({filtered.length})
              </span>
              <button
                type="button"
                className="ms-page-btn"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next <ChevronRight size={14} />
              </button>
            </div>
          )}
        </section>

        {/* Right: Submission Code & Output Inspector (slide-up sheet on mobile/tablet) */}
        <div
          className={`ms-detail-backdrop ${mobileDetailOpen ? 'open' : ''}`}
          onClick={() => setMobileDetailOpen(false)}
        >
          <aside
            className={`ms-detail-panel ${mobileDetailOpen ? 'open' : ''}`}
            aria-label="Submission details"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ms-sheet-handle" aria-hidden="true" />
            {!selected ? (
              <div className="ms-detail-empty">
                <Code2 size={24} />
                <p>Select a submission to inspect source code and output.</p>
              </div>
            ) : (
              <>
                <div className="ms-detail-head">
                  <div className="ms-detail-top-row">
                    <div className="ms-detail-meta">
                      <span className={`ms-verdict ${selected.passed ? 'ok' : 'bad'}`}>
                        {selected.passed ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                        <span>{formatVerdict(selected.result, selected.passed)}</span>
                      </span>
                      {selected.score > 0 && <span className="ms-xp-chip">+{selected.score} XP</span>}
                      {selected.lang && (
                        <span className="ms-kind-tag">
                          {LANG_LABELS[selected.lang.toLowerCase()] || selected.lang.toUpperCase()}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="ms-sheet-close"
                      onClick={() => setMobileDetailOpen(false)}
                      aria-label="Close submission details"
                    >
                      <X size={17} />
                    </button>
                  </div>

                  <h2 className="ms-detail-title">{selected.title}</h2>
                  <p className="ms-detail-sub">
                    {topicLabel(selected.topic)} · {formatFullDate(selected.created_at)}
                  </p>

                  <div className="ms-detail-actions">
                    {canOpenTarget(selected) && (
                      <button
                        type="button"
                        className="ms-btn ms-btn-primary sm"
                        onClick={() => {
                          setMobileDetailOpen(false);
                          handleOpenTarget(selected);
                        }}
                      >
                        <span>Open problem</span>
                        <ArrowUpRight size={13} />
                      </button>
                    )}
                    {selected.source_code && (
                      <button type="button" className="ms-btn ms-btn-secondary sm" onClick={handleCopyCode}>
                        {copied ? <Check size={13} /> : <Copy size={13} />}
                        <span>{copied ? 'Copied' : 'Copy code'}</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="ms-detail-body">
                  {selected.source_code ? (
                    <div className="ms-code-section">
                      <div className="ms-section-label">
                        <Code2 size={13} /> Submitted Source Code
                      </div>
                      <pre className="ms-code-block">
                        {selected.source_code.split('\n').map((line, i) => (
                          <div key={i} className="ms-code-line">
                            <span className="ms-line-num">{i + 1}</span>
                            <span className="ms-line-text">{line || ' '}</span>
                          </div>
                        ))}
                      </pre>
                    </div>
                  ) : selected.kind === 'quiz' ? (
                    <div className="ms-quiz-answer">
                      <div className="ms-section-label">Selected Answer</div>
                      <div className="ms-answer-box">{selected.answer || 'Recorded in attempt log'}</div>
                    </div>
                  ) : (
                    <div className="ms-no-code">
                      No source code snapshot stored for this entry.
                    </div>
                  )}

                  {selected.stdout && (
                    <div className="ms-io-section">
                      <div className="ms-section-label">
                        <Terminal size={13} /> Output (stdout)
                      </div>
                      <pre className="ms-io-block">{selected.stdout}</pre>
                    </div>
                  )}

                  {selected.stderr && (
                    <div className="ms-io-section">
                      <div className="ms-section-label err">Compiler / Error Output</div>
                      <pre className="ms-io-block err">{selected.stderr}</pre>
                    </div>
                  )}
                </div>
              </>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
};
