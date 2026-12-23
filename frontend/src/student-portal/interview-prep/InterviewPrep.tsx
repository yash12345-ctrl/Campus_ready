import React, { useMemo, useState } from 'react';
import './InterviewPrep.css';
import { Progress, Question, Topic } from '../../types';
import {
  Play,
  Search,
  Check,
  ChevronRight,
  ChevronLeft,
  Shuffle,
  Code2,
  Cpu,
  Calculator,
  Layers,
  X
} from 'lucide-react';

interface InterviewPrepProps {
  questions: Question[];
  progress?: Progress;
  topics?: Topic[];
  onStartMock: () => void;
  onSelectQuestion: (questionId: string) => void;
}

type TrackFilter = 'all' | 'dsa' | 'core-cs' | 'aptitude';
type TypeFilter = 'all' | 'code' | 'mcq';
type DiffFilter = 'all' | 1 | 2 | 3;
type StatusFilter = 'all' | 'unsolved' | 'solved';
type SortMode = 'recommended' | 'easy-first' | 'hard-first' | 'title';

const DSA_TOPICS = new Set(['arrays', 'strings', 'functions', 'bits', 'pointers', 'structs', 'loops', 'conditions', 'patterns', 'operators', 'basics']);
const CORE_CS_TOPICS = new Set(['os', 'dbms', 'networks']);
const APTITUDE_TOPICS = new Set(['quant', 'logical', 'verbal']);

const TOPIC_PRIORITY: Record<string, number> = {
  arrays: 1,
  strings: 2,
  functions: 3,
  bits: 4,
  os: 5,
  dbms: 6,
  networks: 7,
  pointers: 8,
  structs: 9,
  quant: 10,
  logical: 11,
  verbal: 12,
  loops: 13,
  conditions: 14,
  patterns: 15,
  operators: 16,
  basics: 17
};

const TOPIC_FALLBACK_LABELS: Record<string, string> = {
  arrays: 'Arrays',
  strings: 'Strings',
  functions: 'Recursion & DP',
  bits: 'Bit Manipulation',
  pointers: 'Pointers',
  structs: 'Structs & Memory',
  os: 'Operating Systems',
  dbms: 'DBMS & SQL',
  networks: 'Computer Networks',
  quant: 'Quantitative',
  logical: 'Logical Reasoning',
  verbal: 'Verbal Ability',
  loops: 'Loops',
  conditions: 'Conditionals',
  patterns: 'Patterns',
  operators: 'Operators',
  basics: 'C Basics'
};

const DIFF_META: Record<number, { label: string; cls: string }> = {
  1: { label: 'Easy', cls: 'easy' },
  2: { label: 'Medium', cls: 'medium' },
  3: { label: 'Hard', cls: 'hard' }
};

const PAGE_SIZE = 18;

export const InterviewPrep: React.FC<InterviewPrepProps> = ({
  questions,
  progress,
  topics = [],
  onStartMock,
  onSelectQuestion
}) => {
  const [track, setTrack] = useState<TrackFilter>('all');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [diffFilter, setDiffFilter] = useState<DiffFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [topicFilter, setTopicFilter] = useState<string>('all');
  const [sortMode, setSortMode] = useState<SortMode>('recommended');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const completedSet = useMemo(() => new Set(progress?.completed || []), [progress]);

  const topicLabel = (id: string) => {
    const found = topics.find((t) => t.id === id);
    return found?.name || TOPIC_FALLBACK_LABELS[id] || id;
  };

  const interviewQuestions = useMemo(
    () => questions.filter((q) => q.interview),
    [questions]
  );

  // Track-level statistics
  const stats = useMemo(() => {
    const isInTrack = (q: Question, t: TrackFilter) => {
      if (t === 'all') return true;
      if (t === 'dsa') return DSA_TOPICS.has(q.topic);
      if (t === 'core-cs') return CORE_CS_TOPICS.has(q.topic);
      return APTITUDE_TOPICS.has(q.topic);
    };

    const countTrack = (t: TrackFilter) => {
      const list = interviewQuestions.filter((q) => isInTrack(q, t));
      const solved = list.filter((q) => completedSet.has(q.id)).length;
      return { total: list.length, solved };
    };

    const codeList = interviewQuestions.filter((q) => q.type === 'code');
    const mcqList = interviewQuestions.filter((q) => q.type === 'mcq');

    return {
      all: countTrack('all'),
      dsa: countTrack('dsa'),
      coreCs: countTrack('core-cs'),
      aptitude: countTrack('aptitude'),
      codeTotal: codeList.length,
      codeSolved: codeList.filter((q) => completedSet.has(q.id)).length,
      mcqTotal: mcqList.length,
      mcqSolved: mcqList.filter((q) => completedSet.has(q.id)).length,
      easy: interviewQuestions.filter((q) => (q.level || 1) === 1).length,
      medium: interviewQuestions.filter((q) => q.level === 2).length,
      hard: interviewQuestions.filter((q) => q.level === 3).length
    };
  }, [interviewQuestions, completedSet]);

  // Available topics inside the currently selected track
  const trackTopics = useMemo(() => {
    const set = new Set<string>();
    for (const q of interviewQuestions) {
      if (track === 'dsa' && !DSA_TOPICS.has(q.topic)) continue;
      if (track === 'core-cs' && !CORE_CS_TOPICS.has(q.topic)) continue;
      if (track === 'aptitude' && !APTITUDE_TOPICS.has(q.topic)) continue;
      set.add(q.topic);
    }
    return Array.from(set).sort((a, b) => (TOPIC_PRIORITY[a] ?? 99) - (TOPIC_PRIORITY[b] ?? 99));
  }, [interviewQuestions, track]);

  // Filtered and sorted question list
  const filtered = useMemo(() => {
    const qText = search.trim().toLowerCase();

    const list = interviewQuestions.filter((q) => {
      if (track === 'dsa' && !DSA_TOPICS.has(q.topic)) return false;
      if (track === 'core-cs' && !CORE_CS_TOPICS.has(q.topic)) return false;
      if (track === 'aptitude' && !APTITUDE_TOPICS.has(q.topic)) return false;
      if (typeFilter !== 'all' && q.type !== typeFilter) return false;
      if (diffFilter !== 'all' && (q.level || 1) !== diffFilter) return false;
      if (topicFilter !== 'all' && q.topic !== topicFilter) return false;
      const isSolved = completedSet.has(q.id);
      if (statusFilter === 'solved' && !isSolved) return false;
      if (statusFilter === 'unsolved' && isSolved) return false;
      if (qText) {
        const matchTitle = q.title.toLowerCase().includes(qText);
        const matchTopic = topicLabel(q.topic).toLowerCase().includes(qText) || q.topic.toLowerCase().includes(qText);
        if (!matchTitle && !matchTopic) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortMode === 'recommended') {
      sorted.sort((a, b) => {
        // Surface newly curated Blind 75 / Core CS interview questions & coding problems first
        const aCurated = a.id.startsWith('c-iv-') || a.id.startsWith('q-iv-') || a.id.startsWith('c-arr-') ? 0 : 1;
        const bCurated = b.id.startsWith('c-iv-') || b.id.startsWith('q-iv-') || b.id.startsWith('c-arr-') ? 0 : 1;
        if (aCurated !== bCurated) return aCurated - bCurated;

        const pa = TOPIC_PRIORITY[a.topic] ?? 99;
        const pb = TOPIC_PRIORITY[b.topic] ?? 99;
        if (pa !== pb) return pa - pb;

        if (a.type !== b.type) return a.type === 'code' ? -1 : 1;
        return (a.level || 1) - (b.level || 1);
      });
    } else if (sortMode === 'easy-first') {
      sorted.sort((a, b) => (a.level || 1) - (b.level || 1) || a.title.localeCompare(b.title));
    } else if (sortMode === 'hard-first') {
      sorted.sort((a, b) => (b.level || 1) - (a.level || 1) || a.title.localeCompare(b.title));
    } else if (sortMode === 'title') {
      sorted.sort((a, b) => a.title.localeCompare(b.title));
    }

    return sorted;
  }, [interviewQuestions, track, typeFilter, diffFilter, statusFilter, topicFilter, search, sortMode, completedSet]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const hasActiveFilters =
    typeFilter !== 'all' ||
    diffFilter !== 'all' ||
    statusFilter !== 'all' ||
    topicFilter !== 'all' ||
    search.trim().length > 0;

  const resetFilters = () => {
    setTypeFilter('all');
    setDiffFilter('all');
    setStatusFilter('all');
    setTopicFilter('all');
    setSearch('');
    setPage(1);
  };

  const handleTrackChange = (next: TrackFilter) => {
    setTrack(next);
    setTopicFilter('all');
    setPage(1);
  };

  const handlePickRandom = () => {
    const pool = filtered.filter((q) => !completedSet.has(q.id));
    const source = pool.length > 0 ? pool : filtered;
    if (!source.length) return;
    const pick = source[Math.floor(Math.random() * source.length)];
    onSelectQuestion(pick.id);
  };

  const overallPct = stats.all.total ? Math.round((stats.all.solved / stats.all.total) * 100) : 0;

  return (
    <div className="ip">
      {/* Clean Editorial Header */}
      <section className="ip-header-card">
        <div className="ip-header-top">
          <div className="ip-header-copy">
            <span className="ip-eyebrow">Campus Placement Preparation</span>
            <h1 className="ip-title">Technical Interview Prep</h1>
            <p className="ip-subtitle">
              High-frequency DSA coding rounds, core CS fundamentals (OS, DBMS, Networks), and placement screening problems — organized by track and difficulty.
            </p>
          </div>

          <div className="ip-header-actions">
            <button
              type="button"
              className="ip-btn ip-btn-secondary"
              onClick={handlePickRandom}
              disabled={filtered.length === 0}
              title="Open a random unsolved question from your current filter"
            >
              <Shuffle size={14} />
              <span>Pick random</span>
            </button>
            <button type="button" className="ip-btn ip-btn-primary" onClick={onStartMock}>
              <Play size={14} fill="currentColor" />
              <span className="ip-mock-full">Timed Mock Test (30 min)</span>
              <span className="ip-mock-short">Mock Test (30m)</span>
            </button>
          </div>
        </div>

        {/* Readiness Summary Strip */}
        <div className="ip-metrics-strip">
          <div className="ip-metric">
            <span className="ip-metric-label">Overall readiness</span>
            <div className="ip-metric-row">
              <strong>
                {stats.all.solved}
                <span> / {stats.all.total}</span>
              </strong>
              <span className="ip-metric-pct">{overallPct}%</span>
            </div>
            <div className="ip-bar">
              <span style={{ width: `${overallPct}%` }} />
            </div>
          </div>

          <div className="ip-metric">
            <span className="ip-metric-label">Coding rounds</span>
            <div className="ip-metric-row">
              <strong>
                {stats.codeSolved}
                <span> / {stats.codeTotal}</span>
              </strong>
              <span className="ip-metric-sub">C · C++ · Java · Py</span>
            </div>
          </div>

          <div className="ip-metric">
            <span className="ip-metric-label">Core CS &amp; MCQs</span>
            <div className="ip-metric-row">
              <strong>
                {stats.mcqSolved}
                <span> / {stats.mcqTotal}</span>
              </strong>
              <span className="ip-metric-sub">OS · DBMS · CN · Logic</span>
            </div>
          </div>

          <div className="ip-metric">
            <span className="ip-metric-label">Difficulty mix</span>
            <div className="ip-diff-summary">
              <span className="ip-ds easy">{stats.easy} Easy</span>
              <span className="ip-ds medium">{stats.medium} Med</span>
              <span className="ip-ds hard">{stats.hard} Hard</span>
            </div>
          </div>
        </div>
      </section>

      {/* Structured Study Tracks */}
      <section className="ip-tracks" role="tablist" aria-label="Interview preparation tracks">
        {[
          {
            id: 'all' as TrackFilter,
            icon: <Layers size={15} />,
            name: 'All Placement Problems',
            desc: 'Complete technical interview question bank',
            data: stats.all
          },
          {
            id: 'dsa' as TrackFilter,
            icon: <Code2 size={15} />,
            name: 'DSA & Coding Rounds',
            desc: 'Arrays, Strings, DP, Bits, Pointers',
            data: stats.dsa
          },
          {
            id: 'core-cs' as TrackFilter,
            icon: <Cpu size={15} />,
            name: 'Core CS Fundamentals',
            desc: 'Operating Systems, DBMS & Networks',
            data: stats.coreCs
          },
          {
            id: 'aptitude' as TrackFilter,
            icon: <Calculator size={15} />,
            name: 'Aptitude & Screening',
            desc: 'Quantitative, Logical & Verbal rounds',
            data: stats.aptitude
          }
        ].map((item) => {
          const pct = item.data.total ? Math.round((item.data.solved / item.data.total) * 100) : 0;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={track === item.id}
              className={`ip-track-card ${track === item.id ? 'active' : ''}`}
              onClick={() => handleTrackChange(item.id)}
            >
              <div className="ip-track-head">
                <span className="ip-track-ico">{item.icon}</span>
                <span className="ip-track-count">
                  {item.data.solved}/{item.data.total}
                </span>
              </div>
              <strong className="ip-track-name">{item.name}</strong>
              <span className="ip-track-desc">{item.desc}</span>
              <div className="ip-track-bar">
                <span style={{ width: `${pct}%` }} />
              </div>
            </button>
          );
        })}
      </section>

      {/* Filter Bar + Problem Table */}
      <section className="ip-panel">
        <div className="ip-toolbar">
          <div className="ip-search-wrap">
            <Search size={14} className="ip-search-ico" />
            <input
              type="text"
              className="ip-search"
              placeholder={`Search ${stats.all.total} interview questions...`}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
            {search && (
              <button
                type="button"
                className="ip-search-clear"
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

          <div className="ip-filters">
            <div className="ip-seg" role="group" aria-label="Question type">
              {(['all', 'code', 'mcq'] as TypeFilter[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`ip-seg-btn ${typeFilter === t ? 'active' : ''}`}
                  onClick={() => {
                    setTypeFilter(t);
                    setPage(1);
                  }}
                >
                  {t === 'all' ? 'All' : t === 'code' ? 'Coding' : 'MCQ'}
                </button>
              ))}
            </div>

            <div className="ip-select-grid">
              <select
                className="ip-select"
                value={String(diffFilter)}
                onChange={(e) => {
                  const v = e.target.value;
                  setDiffFilter(v === 'all' ? 'all' : (Number(v) as 1 | 2 | 3));
                  setPage(1);
                }}
                aria-label="Filter by difficulty"
              >
                <option value="all">All difficulties</option>
                <option value="1">Easy</option>
                <option value="2">Medium</option>
                <option value="3">Hard</option>
              </select>

              <select
                className="ip-select"
                value={topicFilter}
                onChange={(e) => {
                  setTopicFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by topic"
              >
                <option value="all">All topics</option>
                {trackTopics.map((tid) => (
                  <option key={tid} value={tid}>
                    {topicLabel(tid)}
                  </option>
                ))}
              </select>

              <select
                className="ip-select"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as StatusFilter);
                  setPage(1);
                }}
                aria-label="Filter by status"
              >
                <option value="all">All status</option>
                <option value="unsolved">Unsolved</option>
                <option value="solved">Solved</option>
              </select>

              <select
                className="ip-select"
                value={sortMode}
                onChange={(e) => {
                  setSortMode(e.target.value as SortMode);
                  setPage(1);
                }}
                aria-label="Sort problems"
              >
                <option value="recommended">Recommended</option>
                <option value="easy-first">Difficulty: Easy → Hard</option>
                <option value="hard-first">Difficulty: Hard → Easy</option>
                <option value="title">Title: A → Z</option>
              </select>
            </div>

            {hasActiveFilters && (
              <button type="button" className="ip-clear-btn" onClick={resetFilters}>
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Results Meta */}
        <div className="ip-table-meta">
          <span>
            Showing <strong>{filtered.length}</strong>{' '}
            {filtered.length === 1 ? 'problem' : 'problems'}
          </span>
          {totalPages > 1 && (
            <span>
              Page {safePage} of {totalPages}
            </span>
          )}
        </div>

        {/* Problem Table */}
        {pageItems.length === 0 ? (
          <div className="ip-empty">
            <p>No interview questions match your current filters.</p>
            <button type="button" className="ip-btn ip-btn-secondary" onClick={resetFilters}>
              Clear filters
            </button>
          </div>
        ) : (
          <>
            <table className="ip-table">
              <thead>
                <tr>
                  <th className="ip-col-status" aria-label="Status" />
                  <th>Problem</th>
                  <th className="ip-col-hide">Topic</th>
                  <th>Format</th>
                  <th>Difficulty</th>
                  <th className="ip-col-num">XP</th>
                  <th className="ip-col-act" aria-label="Action" />
                </tr>
              </thead>
              <tbody>
                {pageItems.map((q) => {
                  const solved = completedSet.has(q.id);
                  const d = DIFF_META[q.level || 1] || DIFF_META[1];
                  return (
                    <tr key={q.id} onClick={() => onSelectQuestion(q.id)}>
                      <td className="ip-col-status">
                        <span className={`ip-check ${solved ? 'done' : ''}`}>
                          {solved && <Check size={10} strokeWidth={3} />}
                        </span>
                      </td>
                      <td className="ip-cell-title">{q.title}</td>
                      <td className="ip-col-hide ip-cell-topic">{topicLabel(q.topic)}</td>
                      <td>
                        <span className={`ip-type ${q.type}`}>
                          {q.type === 'code' ? 'Coding' : 'MCQ'}
                        </span>
                      </td>
                      <td>
                        <span className={`ip-diff ${d.cls}`}>{d.label}</span>
                      </td>
                      <td className="ip-col-num">{q.xp || (q.type === 'code' ? 20 : 10)}</td>
                      <td className="ip-col-act">
                        <span className="ip-solve-link">
                          {solved ? 'Review' : 'Solve'}
                          <ChevronRight size={14} />
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Mobile Problem List */}
            <ul className="ip-mobile-list" aria-label="Interview problems">
              {pageItems.map((q) => {
                const solved = completedSet.has(q.id);
                const d = DIFF_META[q.level || 1] || DIFF_META[1];
                const xpVal = q.xp || (q.type === 'code' ? 20 : 10);
                return (
                  <li
                    key={q.id}
                    className="ip-m-row"
                    onClick={() => onSelectQuestion(q.id)}
                  >
                    <span className={`ip-check ${solved ? 'done' : ''}`}>
                      {solved && <Check size={10} strokeWidth={3} />}
                    </span>

                    <div className="ip-m-body">
                      <div className="ip-m-title">{q.title}</div>
                      <div className="ip-m-meta">
                        <span className={`ip-type ${q.type}`}>
                          {q.type === 'code' ? 'Coding' : 'MCQ'}
                        </span>
                        <span className={`ip-diff ${d.cls}`}>{d.label}</span>
                        <span className="ip-m-topic">{topicLabel(q.topic)}</span>
                        <span className="ip-m-xp">+{xpVal} XP</span>
                      </div>
                    </div>

                    <ChevronRight size={16} className="ip-m-chev" />
                  </li>
                );
              })}
            </ul>
          </>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="ip-pagination">
            <button
              type="button"
              className="ip-page-btn"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft size={14} />
              <span>Previous</span>
            </button>

            <span className="ip-page-info">
              Page <strong>{safePage}</strong> of {totalPages}
            </span>

            <button
              type="button"
              className="ip-page-btn"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              <span>Next</span>
              <ChevronRight size={14} />
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
