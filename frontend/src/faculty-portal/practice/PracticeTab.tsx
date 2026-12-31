import React, { useState, useMemo } from 'react';
import './PracticeTab.css';
import { Topic, Track, User } from '../../types';
import { apiRequest } from '../../api/client';
import { SegmentedControl } from '../shared/FacultyUI';
import { PracticeChallengesView } from './PracticeChallengesView';
import {
  Plus,
  Trash2,
  X,
  FolderPlus,
  Search,
  ArrowUpDown,
  Layers,
  Code2,
  Database,
  Cpu,
  Globe,
  GitBranch,
  Repeat,
  Binary,
  Calculator,
  Brain,
  Terminal,
  BookOpen,
  CheckCircle2,
  BarChart3,
  FileCode2
} from 'lucide-react';

interface PracticeTabProps {
  user: User;
  classes: any[];
  selectedClassId: string;
  overview: any;
  onRefresh: () => void;
}

type SortKey = 'name' | 'pct-desc' | 'pct-asc' | 'problems';

function getTopicIcon(topic: Topic): React.ReactNode {
  const key = `${topic.id} ${topic.name}`.toLowerCase();
  if (key.includes('array') || key.includes('list') || key.includes('stack') || key.includes('queue')) {
    return <Layers size={17} strokeWidth={1.85} />;
  }
  if (key.includes('basic') || key.includes('i/o') || key.includes('string')) {
    return <Terminal size={17} strokeWidth={1.85} />;
  }
  if (key.includes('bit')) {
    return <Binary size={17} strokeWidth={1.85} />;
  }
  if (key.includes('decision') || key.includes('if') || key.includes('tree') || key.includes('graph')) {
    return <GitBranch size={17} strokeWidth={1.85} />;
  }
  if (key.includes('dbms') || key.includes('database') || key.includes('sql')) {
    return <Database size={17} strokeWidth={1.85} />;
  }
  if (key.includes('function') || key.includes('recursion') || key.includes('pointer')) {
    return <Code2 size={17} strokeWidth={1.85} />;
  }
  if (key.includes('logic') || key.includes('reason') || key.includes('aptitude')) {
    return <Brain size={17} strokeWidth={1.85} />;
  }
  if (key.includes('loop') || key.includes('pattern')) {
    return <Repeat size={17} strokeWidth={1.85} />;
  }
  if (key.includes('network')) {
    return <Globe size={17} strokeWidth={1.85} />;
  }
  if (key.includes('operator') || key.includes('math') || key.includes('quant')) {
    return <Calculator size={17} strokeWidth={1.85} />;
  }
  if (key.includes('operating') || key.includes('system') || key.includes('os')) {
    return <Cpu size={17} strokeWidth={1.85} />;
  }
  return <BookOpen size={17} strokeWidth={1.85} />;
}

export const PracticeTab: React.FC<PracticeTabProps> = ({ user, classes, selectedClassId, overview, onRefresh }) => {
  const [view, setView] = useState<'challenges' | 'topics'>('challenges');
  const topics: Topic[] = overview?.topics || [];
  const tracks: Track[] = overview?.tracks || [
    { id: 'programming', name: 'Programming', icon: '' },
    { id: 'aptitude', name: 'Aptitude', icon: '' },
    { id: 'technical', name: 'Technical / IT', icon: '' }
  ];
  const items: any[] = overview?.items || [];
  const solveCount: Record<string, number> = overview?.solveCount || {};
  const totalStudents = overview?.students?.length || 1;

  // Filter & Sort State
  const [search, setSearch] = useState('');
  const [selectedTrack, setSelectedTrack] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortKey>('name');

  // Add Field (Topic) Modal State
  const [showAddField, setShowAddField] = useState(false);
  const [fieldName, setFieldName] = useState('');
  const [fieldTrack, setFieldTrack] = useState('programming');
  const [fieldNotes, setFieldNotes] = useState('');
  const [savingField, setSavingField] = useState(false);

  // Add Question in Topic Modal State
  const [targetTopic, setTargetTopic] = useState<Topic | null>(null);
  const [qType, setQType] = useState<'mcq' | 'code'>('mcq');
  const [qTitle, setQTitle] = useState('');
  const [qLevel, setQLevel] = useState(1);
  const [qText, setQText] = useState('');
  const [qOptions, setQOptions] = useState(['', '', '', '']);
  const [qAnswer, setQAnswer] = useState(0);
  const [sampleIn, setSampleIn] = useState('');
  const [sampleOut, setSampleOut] = useState('');
  const [testIn, setTestIn] = useState('');
  const [testOut, setTestOut] = useState('');
  const [savingQ, setSavingQ] = useState(false);

  const trackNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const tr of tracks) map.set(tr.id, tr.name);
    return map;
  }, [tracks]);

  const enrichedTopics = useMemo(() => {
    return topics.map((t) => {
      const topicItems = items.filter((i) => i.topic === t.id);
      const totalSolves = topicItems.reduce((acc, i) => acc + (solveCount[i.id] || 0), 0);
      const maxPossible = topicItems.length * totalStudents;
      const pct = maxPossible > 0 ? Math.round((totalSolves / maxPossible) * 100) : 0;
      const trackId = (t as any).track_id || (t as any).track || 'programming';
      const trackLabel = trackNameMap.get(trackId) || 'Curriculum';

      return {
        topic: t,
        trackId,
        trackLabel,
        problemCount: topicItems.length,
        totalSolves,
        pct
      };
    });
  }, [topics, items, solveCount, totalStudents, trackNameMap]);

  const summary = useMemo(() => {
    const totalProblems = enrichedTopics.reduce((acc, x) => acc + x.problemCount, 0);
    const totalSolves = enrichedTopics.reduce((acc, x) => acc + x.totalSolves, 0);
    const avgPct =
      enrichedTopics.length > 0
        ? Math.round(enrichedTopics.reduce((acc, x) => acc + x.pct, 0) / enrichedTopics.length)
        : 0;
    return {
      fieldCount: enrichedTopics.length,
      totalProblems,
      totalSolves,
      avgPct
    };
  }, [enrichedTopics]);

  const filteredTopics = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = enrichedTopics.filter((entry) => {
      if (selectedTrack !== 'all' && entry.trackId !== selectedTrack) return false;
      if (!q) return true;
      return (
        entry.topic.name.toLowerCase().includes(q) ||
        entry.trackLabel.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'pct-desc') return b.pct - a.pct || a.topic.name.localeCompare(b.topic.name);
      if (sortBy === 'pct-asc') return a.pct - b.pct || a.topic.name.localeCompare(b.topic.name);
      if (sortBy === 'problems') return b.problemCount - a.problemCount || a.topic.name.localeCompare(b.topic.name);
      return a.topic.name.localeCompare(b.topic.name);
    });
  }, [enrichedTopics, search, selectedTrack, sortBy]);

  const handleCreateField = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingField(true);
    try {
      await apiRequest('/faculty/topics', {
        method: 'POST',
        body: JSON.stringify({
          name: fieldName,
          track_id: fieldTrack,
          notes: fieldNotes
        })
      });
      setFieldName('');
      setFieldNotes('');
      setShowAddField(false);
      onRefresh();
    } catch (err: any) {
      alert(err.message || 'Failed to add field');
    } finally {
      setSavingField(false);
    }
  };

  const handleDeleteField = async (topic: Topic) => {
    if (!confirm(`Remove "${topic.name}" field? This will also remove it from the Student Practice view.`)) {
      return;
    }
    try {
      await apiRequest(`/faculty/topics/${encodeURIComponent(topic.id)}`, {
        method: 'DELETE'
      });
      onRefresh();
    } catch (err: any) {
      alert(err.message || 'Failed to remove field');
    }
  };

  const openAddQuestion = (topic: Topic) => {
    setTargetTopic(topic);
    setQType('mcq');
    setQTitle('');
    setQLevel(1);
    setQText('');
    setQOptions(['', '', '', '']);
    setQAnswer(0);
    setSampleIn('');
    setSampleOut('');
    setTestIn('');
    setTestOut('');
  };

  const handleCreateQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetTopic) return;
    setSavingQ(true);
    try {
      const payload: any = {
        title: qTitle,
        type: qType,
        topic: targetTopic.id,
        level: qLevel,
        question: qText
      };

      if (qType === 'mcq') {
        payload.options = qOptions.filter(Boolean);
        payload.answer = qAnswer;
      } else {
        payload.samples = [{ in: sampleIn, out: sampleOut }];
        payload.tests = [{ in: testIn || sampleIn, out: testOut || sampleOut }];
        payload.lang = 'c';
      }

      await apiRequest('/faculty/questions', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      setTargetTopic(null);
      onRefresh();
    } catch (err: any) {
      alert(err.message || 'Failed to add question');
    } finally {
      setSavingQ(false);
    }
  };

  if (view === 'challenges') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="fp-actions">
          <SegmentedControl<'challenges' | 'topics'>
            value={view}
            onChange={setView}
            options={[
              { value: 'challenges', label: <><Code2 size={13} /> Practice Challenges</> },
              { value: 'topics', label: <><Layers size={13} /> Topics &amp; Heatmap</>, count: topics.length }
            ]}
          />
        </div>
        <PracticeChallengesView
          user={user}
          classes={classes}
          selectedClassId={selectedClassId}
          topics={topics.map((t) => ({ id: t.id, name: t.name }))}
          onRefreshOverview={onRefresh}
        />
      </div>
    );
  }

  return (
    <div className="pt">
      <div className="fp-actions" style={{ marginBottom: 4 }}>
        <SegmentedControl<'challenges' | 'topics'>
          value={view}
          onChange={setView}
          options={[
            { value: 'challenges', label: <><Code2 size={13} /> Practice Challenges</> },
            { value: 'topics', label: <><Layers size={13} /> Topics &amp; Heatmap</>, count: topics.length }
          ]}
        />
      </div>
      {/* Header & KPI Strip */}
      <section className="pt-header-card">
        <div className="pt-header-top">
          <div>
            <span className="pt-eyebrow">Curriculum · Practice Analytics</span>
            <h1 className="pt-title">Section Topic Heatmap &amp; Fields</h1>
            <p className="pt-subtitle">
              Monitor section-wide problem mastery, manage visible practice fields, and author questions directly into any topic.
            </p>
          </div>

          <button
            type="button"
            className="pt-primary-btn"
            onClick={() => setShowAddField(true)}
          >
            <FolderPlus size={15} />
            <span>Add Field</span>
          </button>
        </div>

        <div className="pt-kpi-strip">
          <div className="pt-kpi">
            <div className="pt-kpi-label">
              <Layers size={13} />
              <span>Curriculum Fields</span>
            </div>
            <div className="pt-kpi-value">{summary.fieldCount}</div>
            <div className="pt-kpi-meta">Visible in Student Practice</div>
          </div>

          <div className="pt-kpi">
            <div className="pt-kpi-label">
              <FileCode2 size={13} />
              <span>Total Problems</span>
            </div>
            <div className="pt-kpi-value">{summary.totalProblems}</div>
            <div className="pt-kpi-meta">MCQ &amp; coding challenges</div>
          </div>

          <div className="pt-kpi">
            <div className="pt-kpi-label">
              <CheckCircle2 size={13} />
              <span>Section Solves</span>
            </div>
            <div className="pt-kpi-value">{summary.totalSolves.toLocaleString()}</div>
            <div className="pt-kpi-meta">Across {totalStudents} active students</div>
          </div>

          <div className="pt-kpi">
            <div className="pt-kpi-label">
              <BarChart3 size={13} />
              <span>Average Mastery</span>
            </div>
            <div className="pt-kpi-value accent">{summary.avgPct}%</div>
            <div className="pt-kpi-meta">Mean topic completion rate</div>
          </div>
        </div>
      </section>

      {/* Toolbar + Topic Cards Container */}
      <section className="pt-board-card">
        <div className="pt-toolbar">
          <div className="pt-search-wrap">
            <Search size={15} className="pt-search-icon" />
            <input
              type="text"
              className="pt-search-input"
              placeholder="Search topic or track..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search curriculum topics"
            />
            {search && (
              <button
                type="button"
                className="pt-search-clear"
                onClick={() => setSearch('')}
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="pt-toolbar-right">
            <div className="pt-segment" role="tablist" aria-label="Filter by track">
              <button
                type="button"
                role="tab"
                aria-selected={selectedTrack === 'all'}
                className={`pt-seg-btn ${selectedTrack === 'all' ? 'active' : ''}`}
                onClick={() => setSelectedTrack('all')}
              >
                All <span className="pt-seg-count">{enrichedTopics.length}</span>
              </button>
              {tracks.map((tr) => {
                const count = enrichedTopics.filter((x) => x.trackId === tr.id).length;
                return (
                  <button
                    key={tr.id}
                    type="button"
                    role="tab"
                    aria-selected={selectedTrack === tr.id}
                    className={`pt-seg-btn ${selectedTrack === tr.id ? 'active' : ''}`}
                    onClick={() => setSelectedTrack(tr.id)}
                  >
                    {tr.name} <span className="pt-seg-count">{count}</span>
                  </button>
                );
              })}
            </div>

            <label className="pt-sort-wrap">
              <ArrowUpDown size={13} className="pt-sort-icon" />
              <select
                className="pt-sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                aria-label="Sort topics"
              >
                <option value="name">Sort: A–Z</option>
                <option value="pct-desc">Mastery: High → Low</option>
                <option value="pct-asc">Mastery: Low → High</option>
                <option value="problems">Most Problems</option>
              </select>
            </label>
          </div>
        </div>

        {filteredTopics.length === 0 ? (
          <div className="pt-empty">
            <div className="pt-empty-icon">
              <Layers size={20} />
            </div>
            <h3>No matching curriculum fields</h3>
            <p>Try clearing your search filter or create a new practice field.</p>
            {(search || selectedTrack !== 'all') && (
              <button
                type="button"
                className="pt-secondary-btn"
                onClick={() => {
                  setSearch('');
                  setSelectedTrack('all');
                }}
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <div className="pt-grid">
            {filteredTopics.map(({ topic: t, trackLabel, problemCount, totalSolves, pct }) => {
              const tier = pct >= 50 ? 'high' : pct >= 15 ? 'mid' : 'low';
              return (
                <article key={t.id} className="pt-topic-card">
                  <div className="pt-card-body">
                    <div className="pt-card-top">
                      <div className="pt-icon-box" aria-hidden="true">
                        {getTopicIcon(t)}
                      </div>
                      <span className={`pt-pct-pill ${tier}`}>{pct}%</span>
                    </div>

                    <div className="pt-card-meta-row">
                      <span className="pt-track-tag">{trackLabel}</span>
                    </div>

                    <h3 className="pt-card-title">{t.name}</h3>

                    <div className="pt-card-stats">
                      <span>
                        <strong>{totalSolves}</strong> solves
                      </span>
                      <span className="pt-dot-sep">·</span>
                      <span>
                        <strong>{problemCount}</strong> {problemCount === 1 ? 'problem' : 'problems'}
                      </span>
                    </div>

                    <div className="pt-progress-track" aria-label={`${pct}% completion`}>
                      <div
                        className={`pt-progress-fill ${tier}`}
                        style={{ width: `${Math.min(100, Math.max(pct > 0 ? 4 : 0, pct))}%` }}
                      />
                    </div>
                  </div>

                  <div className="pt-card-actions">
                    <button
                      type="button"
                      className="pt-add-q-btn"
                      onClick={() => openAddQuestion(t)}
                    >
                      <Plus size={14} />
                      <span>Add Question</span>
                    </button>
                    <button
                      type="button"
                      className="pt-del-btn"
                      onClick={() => handleDeleteField(t)}
                      title={`Remove ${t.name}`}
                      aria-label={`Remove ${t.name}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <div className="pt-footer">
          <span>
            Showing <strong>{filteredTopics.length}</strong> of <strong>{enrichedTopics.length}</strong>{' '}
            curriculum {enrichedTopics.length === 1 ? 'field' : 'fields'}
          </span>
          <span>Completion % = total solves ÷ (problems × {totalStudents} students)</span>
        </div>
      </section>

      {/* Add Field Modal */}
      {showAddField && (
        <div className="pt-modal-backdrop" onClick={() => setShowAddField(false)}>
          <div className="pt-modal-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="pt-modal-header">
              <div>
                <h3>Add New Practice Field</h3>
                <p>Create a topic card that appears immediately in the Student Practice workspace.</p>
              </div>
              <button
                type="button"
                className="pt-modal-close"
                onClick={() => setShowAddField(false)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <form className="pt-form-stack" onSubmit={handleCreateField}>
              <div className="pt-field">
                <label>Field Name</label>
                <input
                  required
                  placeholder="e.g. Graph Algorithms, System Design"
                  value={fieldName}
                  onChange={(e) => setFieldName(e.target.value)}
                />
              </div>

              <div className="pt-field">
                <label>Curriculum Track</label>
                <select value={fieldTrack} onChange={(e) => setFieldTrack(e.target.value)}>
                  {tracks.map((tr) => (
                    <option key={tr.id} value={tr.id}>
                      {tr.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-field">
                <label>Key Concepts (optional, one per line)</label>
                <textarea
                  rows={3}
                  placeholder={'BFS & DFS traversal\nShortest path basics'}
                  value={fieldNotes}
                  onChange={(e) => setFieldNotes(e.target.value)}
                />
              </div>

              <div className="pt-modal-footer">
                <button
                  type="button"
                  className="pt-secondary-btn"
                  onClick={() => setShowAddField(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="pt-primary-btn"
                  disabled={savingField}
                >
                  {savingField ? 'Creating...' : 'Create Field'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Question to Field Modal */}
      {targetTopic && (
        <div className="pt-modal-backdrop" onClick={() => setTargetTopic(null)}>
          <div className="pt-modal-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="pt-modal-header">
              <div>
                <h3>Add Question to {targetTopic.name}</h3>
                <p>Publish a new MCQ or auto-graded coding challenge into this field.</p>
              </div>
              <button
                type="button"
                className="pt-modal-close"
                onClick={() => setTargetTopic(null)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <form className="pt-form-stack" onSubmit={handleCreateQuestion}>
              <div className="pt-form-grid">
                <div className="pt-field">
                  <label>Question Type</label>
                  <select value={qType} onChange={(e) => setQType(e.target.value as 'mcq' | 'code')}>
                    <option value="mcq">Multiple Choice (MCQ)</option>
                    <option value="code">Coding (Auto-graded)</option>
                  </select>
                </div>

                <div className="pt-field">
                  <label>Difficulty</label>
                  <select value={qLevel} onChange={(e) => setQLevel(Number(e.target.value))}>
                    <option value={1}>Easy</option>
                    <option value={2}>Medium</option>
                    <option value={3}>Hard</option>
                  </select>
                </div>
              </div>

              <div className="pt-field">
                <label>Question Title</label>
                <input
                  required
                  placeholder="e.g. Find Maximum Subarray Sum"
                  value={qTitle}
                  onChange={(e) => setQTitle(e.target.value)}
                />
              </div>

              <div className="pt-field">
                <label>Problem Statement</label>
                <textarea
                  rows={3}
                  required
                  placeholder="Describe the problem clearly..."
                  value={qText}
                  onChange={(e) => setQText(e.target.value)}
                />
              </div>

              {qType === 'mcq' ? (
                <div className="pt-field">
                  <label>Options (select the correct answer)</label>
                  <div className="pt-options-stack">
                    {qOptions.map((opt, idx) => (
                      <div key={idx} className={`pt-option-row ${qAnswer === idx ? 'correct' : ''}`}>
                        <input
                          type="radio"
                          name="correctOpt"
                          checked={qAnswer === idx}
                          onChange={() => setQAnswer(idx)}
                          aria-label={`Mark Option ${String.fromCharCode(65 + idx)} as correct`}
                        />
                        <span className="pt-opt-letter">{String.fromCharCode(65 + idx)}</span>
                        <input
                          placeholder={`Option ${String.fromCharCode(65 + idx)}`}
                          value={opt}
                          onChange={(e) => {
                            const next = [...qOptions];
                            next[idx] = e.target.value;
                            setQOptions(next);
                          }}
                          required={idx < 2}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="pt-form-grid">
                  <div className="pt-field">
                    <label>Sample Input</label>
                    <input
                      placeholder="e.g. 5"
                      value={sampleIn}
                      onChange={(e) => setSampleIn(e.target.value)}
                    />
                  </div>
                  <div className="pt-field">
                    <label>Sample Output</label>
                    <input
                      placeholder="e.g. 120"
                      value={sampleOut}
                      onChange={(e) => setSampleOut(e.target.value)}
                    />
                  </div>
                  <div className="pt-field">
                    <label>Test Case Input</label>
                    <input
                      placeholder="Defaults to Sample Input"
                      value={testIn}
                      onChange={(e) => setTestIn(e.target.value)}
                    />
                  </div>
                  <div className="pt-field">
                    <label>Test Case Output</label>
                    <input
                      placeholder="Defaults to Sample Output"
                      value={testOut}
                      onChange={(e) => setTestOut(e.target.value)}
                    />
                  </div>
                </div>
              )}

              <div className="pt-modal-footer">
                <button
                  type="button"
                  className="pt-secondary-btn"
                  onClick={() => setTargetTopic(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="pt-primary-btn"
                  disabled={savingQ}
                >
                  {savingQ ? 'Saving...' : 'Add Question'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
