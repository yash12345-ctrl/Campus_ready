import React, { useState, useMemo, useEffect } from 'react';
import './StudentTab.css';
import { apiRequest } from '../../api/client';
import {
  Search,
  Download,
  Flame,
  Users,
  ShieldCheck,
  ShieldAlert,
  FileCheck2,
  Zap,
  CheckCircle2,
  X,
  RefreshCw,
  ArrowUpDown,
  ChevronRight,
  Building2,
  Mail,
  Phone,
  Clock,
  Code2,
  AlertTriangle,
  BookOpen,
  ChevronDown,
  ChevronUp
} from 'lucide-react';

interface StudentSummary {
  id: string;
  reg_no: string;
  name: string;
  email?: string;
  college?: string;
  year?: number | null;
  section?: string;
  class_code?: string;
  class_name?: string;
  xp: number;
  solved: number;
  attempts: number;
  streak: number;
  best_streak?: number;
  lastSeen?: string | null;
  lastLogin?: string | null;
  online: boolean;
  rank?: number;
  exam_count?: number;
  exam_submitted?: number;
  avg_exam_pct?: number | null;
  exam_flags?: number;
  practice_flags?: number;
  cheating_flags?: number;
  risk_score?: number;
}

interface StudentAuditData {
  student: {
    id: string;
    reg_no: string;
    name: string;
    email: string;
    phone: string;
    college: string;
    year: number | null;
    section: string;
    class_code: string;
    class_name: string;
    created_at: string;
    last_login_at: string | null;
    last_seen: string | null;
    online: boolean;
  };
  stats: {
    xp: number;
    solved: number;
    total_questions: number;
    attempts: number;
    accuracy_pct: number;
    streak: number;
    best_streak: number;
    exams_taken: number;
    cheating_count: number;
    risk_score: number;
  };
  topicBreakdown: Array<{
    id: string;
    name: string;
    solved: number;
    total: number;
    pct: number;
  }>;
  examAttempts: Array<{
    id: number;
    exam_id: number;
    title: string;
    duration_min: number;
    status: string;
    score: number;
    max_score: number;
    pct: number;
    answered: number;
    total_questions: number;
    started_at: string;
    submitted_at: string | null;
    message: string | null;
    risk_score: number;
    flags_count: number;
    flags: Array<{
      id: number;
      type: string;
      detail: string;
      weight: number;
      created_at: string;
    }>;
  }>;
  cheatingTimeline: Array<{
    id: string;
    source: 'exam' | 'practice' | 'code-attempt';
    context: string;
    type: string;
    detail: string;
    weight: number;
    created_at: string;
  }>;
  attempts: Array<{
    id: number;
    activity_id: string;
    title: string;
    topic: string;
    kind: string;
    result: string;
    score: number;
    paste_count: number;
    lang: string;
    source_code: string;
    stdout: string;
    stderr: string;
    created_at: string;
  }>;
}

interface StudentTabProps {
  students: StudentSummary[];
  onRefresh?: () => void;
}

type StatusFilter = 'all' | 'online' | 'flagged';
type SortKey = 'xp' | 'solved' | 'flags' | 'name';
type DossierTab = 'progress' | 'exams' | 'cheating' | 'attempts';

const VIOLATION_TITLES: Record<string, string> = {
  'tab-switch': 'Switched Browser Tab',
  'tab-hidden': 'Tab Hidden / Minimized',
  'window-blur': 'Switched Window / App (Alt+Tab)',
  'fullscreen-exit': 'Exited Full-Screen Mode',
  'split-screen': 'Split-Screen / Window Resize',
  devtools: 'Developer Tools Detected',
  'multi-tab': 'Opened Duplicate Exam Tab',
  'multi-monitor': 'Multiple Monitors Detected',
  shortcut: 'Blocked Shortcut / Screenshot Key',
  clipboard: 'Clipboard Copy / Paste Blocked',
  'copy-blocked': 'Copy Attempt Blocked',
  paste: 'Paste Attempt Detected',
  'code-paste': 'Code Paste Detected',
  navigation: 'Browser Back Navigation Blocked',
  'auto-terminated': 'Exam Auto-Terminated (Max Violations)'
};

function getInitials(name?: string, fallback?: string): string {
  const src = (name || fallback || '?').trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

function formatDateTime(iso?: string | null, withSeconds = false): string {
  if (!iso) return 'Never';
  try {
    return new Date(iso).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      ...(withSeconds ? { second: '2-digit' } : {})
    });
  } catch {
    return '—';
  }
}

export const StudentTab: React.FC<StudentTabProps> = ({ students, onRefresh }) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortBy, setSortBy] = useState<SortKey>('xp');

  // Selected student detail modal state
  const [selectedStudent, setSelectedStudent] = useState<StudentSummary | null>(null);
  const [audit, setAudit] = useState<StudentAuditData | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [dossierTab, setDossierTab] = useState<DossierTab>('progress');
  const [expandedAttemptId, setExpandedAttemptId] = useState<number | null>(null);
  const [collapsedCheatGroups, setCollapsedCheatGroups] = useState<Record<string, boolean>>({});

  const groupedCheating = useMemo(() => {
    if (!audit?.cheatingTimeline?.length) return [];
    const map = new Map<
      string,
      {
        key: string;
        context: string;
        source: 'exam' | 'practice' | 'code-attempt';
        totalWeight: number;
        latestAt: string;
        typeCounts: Record<string, number>;
        events: StudentAuditData['cheatingTimeline'];
      }
    >();

    for (const item of audit.cheatingTimeline) {
      const key = `${item.source}::${item.context}`;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          key,
          context: item.context,
          source: item.source,
          totalWeight: item.weight || 1,
          latestAt: item.created_at,
          typeCounts: { [item.type]: 1 },
          events: [item]
        });
      } else {
        existing.totalWeight += item.weight || 1;
        existing.typeCounts[item.type] = (existing.typeCounts[item.type] || 0) + 1;
        existing.events.push(item);
        if (new Date(item.created_at).getTime() > new Date(existing.latestAt).getTime()) {
          existing.latestAt = item.created_at;
        }
      }
    }

    return Array.from(map.values()).sort(
      (a, b) => new Date(b.latestAt).getTime() - new Date(a.latestAt).getTime()
    );
  }, [audit]);

  const toggleCheatGroup = (key: string) => {
    setCollapsedCheatGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const openStudentDossier = async (student: StudentSummary) => {
    setSelectedStudent(student);
    setDossierTab('progress');
    setExpandedAttemptId(null);
    setCollapsedCheatGroups({});
    setAudit(null);
    setAuditError(null);
    setAuditLoading(true);
    try {
      const data = await apiRequest<StudentAuditData>(`/faculty/student/${student.id}`);
      setAudit(data);
    } catch (err: any) {
      setAuditError(err.message || 'Failed to load student details');
    } finally {
      setAuditLoading(false);
    }
  };

  useEffect(() => {
    if (!selectedStudent) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedStudent(null);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [selectedStudent]);

  const summary = useMemo(() => {
    const list = students || [];
    const online = list.filter((s) => s.online).length;
    const totalExams = list.reduce((acc, s) => acc + (s.exam_count || 0), 0);
    const totalFlags = list.reduce((acc, s) => acc + (s.cheating_flags || 0), 0);
    const flaggedStudents = list.filter((s) => (s.cheating_flags || 0) > 0).length;
    return { total: list.length, online, totalExams, totalFlags, flaggedStudents };
  }, [students]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (students || []).filter((s) => {
      if (statusFilter === 'online' && !s.online) return false;
      if (statusFilter === 'flagged' && (s.cheating_flags || 0) === 0) return false;
      if (!q) return true;
      return (
        (s.reg_no || '').toLowerCase().includes(q) ||
        (s.name || '').toLowerCase().includes(q) ||
        (s.email || '').toLowerCase().includes(q) ||
        (s.class_code || '').toLowerCase().includes(q) ||
        (s.college || '').toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'solved') return (b.solved || 0) - (a.solved || 0) || (b.xp || 0) - (a.xp || 0);
      if (sortBy === 'flags') return (b.cheating_flags || 0) - (a.cheating_flags || 0) || (b.risk_score || 0) - (a.risk_score || 0);
      if (sortBy === 'name') return (a.name || a.reg_no).localeCompare(b.name || b.reg_no);
      return (b.xp || 0) - (a.xp || 0) || (b.solved || 0) - (a.solved || 0);
    });
  }, [students, search, statusFilter, sortBy]);

  const exportCsv = () => {
    const headers = 'Reg No,Name,Email,Section,College,XP,Solved,Attempts,Streak,Exams,Cheating Flags,Status\n';
    const rows = filtered
      .map(
        (s) =>
          `"${s.reg_no}","${s.name || ''}","${s.email || ''}","${s.class_code || ''}","${s.college || ''}",${s.xp},${s.solved},${s.attempts},${s.streak},${s.exam_count || 0},${s.cheating_flags || 0},${s.online ? 'online' : 'offline'}`
      )
      .join('\n');
    const blob = new Blob([headers + rows], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'campusready-students.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="st">
      {/* Header & KPI Card */}
      <section className="st-header-card">
        <div className="st-header-top">
          <div>
            <span className="st-eyebrow">Management · Student Roster</span>
            <h1 className="st-title">Students &amp; Integrity Overview</h1>
            <p className="st-subtitle">
              Click any student box below to inspect their complete topic progress, exam attempts, scores, submissions, and cheating logs.
            </p>
          </div>

          <div className="st-header-actions">
            {onRefresh && (
              <button type="button" className="st-btn st-btn-secondary" onClick={onRefresh}>
                <RefreshCw size={14} />
                <span>Refresh</span>
              </button>
            )}
            <button
              type="button"
              className="st-btn st-btn-secondary"
              onClick={exportCsv}
              disabled={filtered.length === 0}
            >
              <Download size={14} />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        <div className="st-kpi-strip">
          <div className="st-kpi">
            <div className="st-kpi-label">
              <Users size={13} />
              <span>Registered Students</span>
            </div>
            <div className="st-kpi-value">{summary.total}</div>
            <div className="st-kpi-meta">Real student accounts</div>
          </div>

          <div className="st-kpi">
            <div className="st-kpi-label">
              <span className="st-kpi-dot" />
              <span>Active Online</span>
            </div>
            <div className="st-kpi-value green">{summary.online}</div>
            <div className="st-kpi-meta">Active in last 2 minutes</div>
          </div>

          <div className="st-kpi">
            <div className="st-kpi-label">
              <FileCheck2 size={13} />
              <span>Exam Attempts</span>
            </div>
            <div className="st-kpi-value">{summary.totalExams}</div>
            <div className="st-kpi-meta">Proctored assessments recorded</div>
          </div>

          <div className="st-kpi">
            <div className="st-kpi-label">
              <ShieldAlert size={13} />
              <span>Integrity Flags</span>
            </div>
            <div className={`st-kpi-value ${summary.totalFlags > 0 ? 'danger' : ''}`}>
              {summary.totalFlags}
            </div>
            <div className="st-kpi-meta">
              {summary.flaggedStudents === 0
                ? 'All students clean'
                : `${summary.flaggedStudents} ${summary.flaggedStudents === 1 ? 'student' : 'students'} flagged`}
            </div>
          </div>
        </div>
      </section>

      {/* Toolbar & Student Card Grid */}
      <section className="st-board-card">
        <div className="st-toolbar">
          <div className="st-search-wrap">
            <Search size={15} className="st-search-icon" />
            <input
              type="text"
              className="st-search-input"
              placeholder="Search by name, reg no, section, or email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                type="button"
                className="st-search-clear"
                onClick={() => setSearch('')}
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="st-toolbar-right">
            <div className="st-segment" role="tablist" aria-label="Filter students">
              <button
                type="button"
                role="tab"
                aria-selected={statusFilter === 'all'}
                className={`st-seg-btn ${statusFilter === 'all' ? 'active' : ''}`}
                onClick={() => setStatusFilter('all')}
              >
                All <span className="st-seg-count">{summary.total}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={statusFilter === 'online'}
                className={`st-seg-btn ${statusFilter === 'online' ? 'active' : ''}`}
                onClick={() => setStatusFilter('online')}
              >
                Online <span className="st-seg-count">{summary.online}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={statusFilter === 'flagged'}
                className={`st-seg-btn ${statusFilter === 'flagged' ? 'active' : ''}`}
                onClick={() => setStatusFilter('flagged')}
              >
                Flagged <span className="st-seg-count">{summary.flaggedStudents}</span>
              </button>
            </div>

            <label className="st-sort-wrap">
              <ArrowUpDown size={13} className="st-sort-icon" />
              <select
                className="st-sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                aria-label="Sort students"
              >
                <option value="xp">Sort: XP</option>
                <option value="solved">Sort: Solved</option>
                <option value="flags">Sort: Integrity Flags</option>
                <option value="name">Sort: Name A–Z</option>
              </select>
            </label>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="st-empty">
            <div className="st-empty-icon">
              <Users size={20} />
            </div>
            <h3>{summary.total === 0 ? 'No students registered yet' : 'No matching students'}</h3>
            <p>
              {summary.total === 0
                ? 'Real student accounts will appear here automatically as students register and start practicing.'
                : 'Try adjusting your search query or status filter.'}
            </p>
            {(search || statusFilter !== 'all') && (
              <button
                type="button"
                className="st-btn st-btn-secondary"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('all');
                }}
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <div className="st-grid">
            {filtered.map((s) => {
              const flags = s.cheating_flags || 0;
              return (
                <button
                  key={s.id || s.reg_no}
                  type="button"
                  className={`st-student-box ${flags > 0 ? 'has-flags' : ''}`}
                  onClick={() => void openStudentDossier(s)}
                >
                  <div className="st-box-head">
                    <div className="st-box-identity">
                      <div className={`st-avatar ${s.online ? 'online' : ''}`}>
                        {getInitials(s.name, s.reg_no)}
                        <span className={`st-presence-dot ${s.online ? 'on' : 'off'}`} />
                      </div>
                      <div className="st-box-title-wrap">
                        <div className="st-box-name">{s.name || s.reg_no}</div>
                        <div className="st-box-reg">{s.reg_no}</div>
                      </div>
                    </div>

                    <span className={`st-integrity-pill ${flags > 0 ? 'flagged' : 'clean'}`}>
                      {flags > 0 ? (
                        <>
                          <ShieldAlert size={12} />
                          <span>
                            {flags} {flags === 1 ? 'Flag' : 'Flags'}
                          </span>
                        </>
                      ) : (
                        <>
                          <ShieldCheck size={12} />
                          <span>Clean</span>
                        </>
                      )}
                    </span>
                  </div>

                  <div className="st-box-tags">
                    {s.class_code && <span className="st-meta-chip">{s.class_code}</span>}
                    {s.college && (
                      <span className="st-meta-chip muted" title={s.college}>
                        {s.college}
                      </span>
                    )}
                  </div>

                  <div className="st-box-metrics">
                    <div className="st-metric-cell">
                      <span className="st-metric-val accent">{s.xp}</span>
                      <span className="st-metric-lbl">XP</span>
                    </div>
                    <div className="st-metric-cell">
                      <span className="st-metric-val">{s.solved}</span>
                      <span className="st-metric-lbl">Solved</span>
                    </div>
                    <div className="st-metric-cell">
                      <span className="st-metric-val">{s.exam_count || 0}</span>
                      <span className="st-metric-lbl">
                        {s.avg_exam_pct !== null && s.avg_exam_pct !== undefined
                          ? `Exams (${s.avg_exam_pct}%)`
                          : 'Exams'}
                      </span>
                    </div>
                    <div className="st-metric-cell">
                      <span className="st-metric-val">
                        <Flame size={12} className={s.streak > 0 ? 'st-flame-on' : 'st-flame-off'} />{' '}
                        {s.streak}
                      </span>
                      <span className="st-metric-lbl">Streak</span>
                    </div>
                  </div>

                  <div className="st-box-footer">
                    <span className="st-last-seen">
                      {s.online ? 'Online now' : `Last active ${formatDateTime(s.lastSeen || s.lastLogin)}`}
                    </span>
                    <span className="st-inspect-link">
                      <span>View Report</span>
                      <ChevronRight size={14} />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {filtered.length > 0 && (
          <div className="st-footer">
            <span>
              Showing <strong>{filtered.length}</strong> of <strong>{summary.total}</strong>{' '}
              {summary.total === 1 ? 'student' : 'students'}
            </span>
            <span>Click any student box for full progress, exam results &amp; cheating audit</span>
          </div>
        )}
      </section>

      {/* Complete Student Dossier Modal */}
      {selectedStudent && (
        <div className="st-dossier-backdrop" onClick={() => setSelectedStudent(null)}>
          <div
            className="st-dossier"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={`Student report for ${selectedStudent.name || selectedStudent.reg_no}`}
          >
            {/* Dossier Header */}
            <div className="st-dossier-head">
              <div className="st-dossier-user">
                <div className={`st-avatar lg ${selectedStudent.online ? 'online' : ''}`}>
                  {getInitials(selectedStudent.name, selectedStudent.reg_no)}
                </div>
                <div>
                  <div className="st-dossier-name-row">
                    <h2>{audit?.student.name || selectedStudent.name || selectedStudent.reg_no}</h2>
                    <span className={`st-status-pill ${(audit?.student.online ?? selectedStudent.online) ? 'online' : 'offline'}`}>
                      <span className="st-status-dot" />
                      {(audit?.student.online ?? selectedStudent.online) ? 'Online' : 'Offline'}
                    </span>
                  </div>
                  <div className="st-dossier-meta">
                    <span className="st-mono">{audit?.student.reg_no || selectedStudent.reg_no}</span>
                    {(audit?.student.class_code || selectedStudent.class_code) && (
                      <>
                        <span>·</span>
                        <span>{audit?.student.class_code || selectedStudent.class_code}</span>
                      </>
                    )}
                    {(audit?.student.email || selectedStudent.email) && (
                      <>
                        <span>·</span>
                        <span className="st-inline-meta">
                          <Mail size={12} /> {audit?.student.email || selectedStudent.email}
                        </span>
                      </>
                    )}
                    {audit?.student.phone && (
                      <>
                        <span>·</span>
                        <span className="st-inline-meta">
                          <Phone size={12} /> {audit.student.phone}
                        </span>
                      </>
                    )}
                    {(audit?.student.college || selectedStudent.college) && (
                      <>
                        <span>·</span>
                        <span className="st-inline-meta">
                          <Building2 size={12} /> {audit?.student.college || selectedStudent.college}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="st-close-btn"
                onClick={() => setSelectedStudent(null)}
                aria-label="Close student report"
              >
                <X size={16} />
              </button>
            </div>

            {auditLoading ? (
              <div className="st-dossier-loading">Loading complete student progress &amp; integrity report...</div>
            ) : auditError ? (
              <div className="st-dossier-error">{auditError}</div>
            ) : audit ? (
              <>
                {/* 5 Summary Stat Tiles */}
                <div className="st-dossier-kpis">
                  <div className="st-dkpi">
                    <span className="st-dkpi-lbl"><Zap size={12} /> XP Earned</span>
                    <strong className="accent">{audit.stats.xp.toLocaleString()} XP</strong>
                  </div>
                  <div className="st-dkpi">
                    <span className="st-dkpi-lbl"><CheckCircle2 size={12} /> Problems Solved</span>
                    <strong>
                      {audit.stats.solved}
                      <span className="st-dkpi-sub"> / {audit.stats.total_questions}</span>
                    </strong>
                  </div>
                  <div className="st-dkpi">
                    <span className="st-dkpi-lbl"><Code2 size={12} /> Practice Accuracy</span>
                    <strong>
                      {audit.stats.accuracy_pct}%
                      <span className="st-dkpi-sub"> ({audit.attempts.length} runs)</span>
                    </strong>
                  </div>
                  <div className="st-dkpi">
                    <span className="st-dkpi-lbl"><FileCheck2 size={12} /> Exams Taken</span>
                    <strong>{audit.stats.exams_taken}</strong>
                  </div>
                  <div className={`st-dkpi ${audit.stats.cheating_count > 0 ? 'warn' : 'ok'}`}>
                    <span className="st-dkpi-lbl"><ShieldAlert size={12} /> Integrity Flags</span>
                    <strong>
                      {audit.stats.cheating_count}
                      <span className="st-dkpi-sub"> (Risk {audit.stats.risk_score})</span>
                    </strong>
                  </div>
                </div>

                {/* Dossier Tabs */}
                <div className="st-dossier-tabs" role="tablist">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={dossierTab === 'progress'}
                    className={`st-dtab ${dossierTab === 'progress' ? 'active' : ''}`}
                    onClick={() => setDossierTab('progress')}
                  >
                    <BookOpen size={14} />
                    <span>Topic Progress</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={dossierTab === 'exams'}
                    className={`st-dtab ${dossierTab === 'exams' ? 'active' : ''}`}
                    onClick={() => setDossierTab('exams')}
                  >
                    <FileCheck2 size={14} />
                    <span>Exam Attempts &amp; Results</span>
                    <span className="st-dtab-count">{audit.examAttempts.length}</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={dossierTab === 'cheating'}
                    className={`st-dtab ${dossierTab === 'cheating' ? 'active' : ''}`}
                    onClick={() => setDossierTab('cheating')}
                  >
                    <ShieldAlert size={14} />
                    <span>Cheating &amp; Integrity Log</span>
                    <span className={`st-dtab-count ${audit.cheatingTimeline.length > 0 ? 'danger' : ''}`}>
                      {audit.cheatingTimeline.length}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={dossierTab === 'attempts'}
                    className={`st-dtab ${dossierTab === 'attempts' ? 'active' : ''}`}
                    onClick={() => setDossierTab('attempts')}
                  >
                    <Code2 size={14} />
                    <span>All Submissions</span>
                    <span className="st-dtab-count">{audit.attempts.length}</span>
                  </button>
                </div>

                {/* Dossier Tab Content */}
                <div className="st-dossier-body">
                  {/* TAB 1: Topic Progress */}
                  {dossierTab === 'progress' && (
                    <div className="st-topic-grid">
                      {[...audit.topicBreakdown]
                        .sort((a, b) => b.solved - a.solved || b.pct - a.pct || a.name.localeCompare(b.name))
                        .map((t) => (
                          <div key={t.id} className="st-topic-row-card">
                            <div className="st-topic-row-top">
                              <span className="st-topic-name">{t.name}</span>
                              <span className="st-topic-pct">{t.pct}%</span>
                            </div>
                            <div className="st-topic-sub">
                              {t.solved} of {t.total} problems solved
                            </div>
                            <div className="st-bar-track">
                              <div
                                className={`st-bar-fill ${t.pct >= 50 ? 'high' : t.pct > 0 ? 'mid' : ''}`}
                                style={{ width: `${t.pct}%` }}
                              />
                            </div>
                          </div>
                        ))}
                    </div>
                  )}

                  {/* TAB 2: Proctored Exam Attempts & Results */}
                  {dossierTab === 'exams' && (
                    audit.examAttempts.length === 0 ? (
                      <div className="st-sub-empty">
                        <FileCheck2 size={22} />
                        <h4>No proctored exam attempts yet</h4>
                        <p>When this student takes an exam, their score, completion time, and per-exam cheating flags will appear here.</p>
                      </div>
                    ) : (
                      <div className="st-exam-list">
                        {audit.examAttempts.map((ex) => (
                          <div key={ex.id} className="st-exam-card">
                            <div className="st-exam-top">
                              <div>
                                <h4>{ex.title}</h4>
                                <div className="st-exam-times">
                                  <span><Clock size={12} /> Started: {formatDateTime(ex.started_at)}</span>
                                  {ex.submitted_at && <span>Submitted: {formatDateTime(ex.submitted_at)}</span>}
                                </div>
                              </div>
                              <div className="st-exam-badges">
                                <span className={`st-status-pill ${ex.status === 'submitted' ? 'online' : 'offline'}`}>
                                  {ex.status === 'submitted' ? 'Submitted' : 'In Progress'}
                                </span>
                                <span className={`st-integrity-pill ${ex.flags_count > 0 ? 'flagged' : 'clean'}`}>
                                  {ex.flags_count > 0 ? `${ex.flags_count} Flags (Risk ${ex.risk_score})` : 'No Flags'}
                                </span>
                              </div>
                            </div>

                            <div className="st-exam-scores">
                              <div>
                                <span className="st-es-lbl">Score</span>
                                <strong className="st-es-val">
                                  {ex.score} / {ex.max_score} ({ex.pct}%)
                                </strong>
                              </div>
                              <div>
                                <span className="st-es-lbl">Answered</span>
                                <strong className="st-es-val">
                                  {ex.answered} / {ex.total_questions}
                                </strong>
                              </div>
                              <div>
                                <span className="st-es-lbl">Duration</span>
                                <strong className="st-es-val">{ex.duration_min} min</strong>
                              </div>
                            </div>

                            {ex.message && (
                              <div className="st-exam-msg">
                                <strong>System / Invigilator Note:</strong> {ex.message}
                              </div>
                            )}

                            {ex.flags.length > 0 && (
                              <div className="st-exam-flags-box">
                                <div className="st-exam-flags-title">Violations Recorded in This Exam</div>
                                <ul>
                                  {ex.flags.map((f) => (
                                    <li key={f.id}>
                                      <span>
                                        <strong>{VIOLATION_TITLES[f.type] || f.type}</strong>
                                        {f.detail && f.detail !== f.type ? ` — ${f.detail}` : ''}
                                      </span>
                                      <span className="st-flag-meta">
                                        {f.weight > 0 ? `Weight +${f.weight} · ` : ''}
                                        {formatDateTime(f.created_at)}
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )
                  )}

                  {/* TAB 3: Cheating & Integrity Timeline (Grouped by Question / Exam) */}
                  {dossierTab === 'cheating' && (
                    groupedCheating.length === 0 ? (
                      <div className="st-clean-card">
                        <ShieldCheck size={24} />
                        <h4>Clean Integrity Record</h4>
                        <p>No tab switches, fullscreen exits, DevTools openings, duplicate tabs, or suspicious paste events have been recorded for this student.</p>
                      </div>
                    ) : (
                      <div className="st-cheat-groups">
                        {groupedCheating.map((group) => {
                          const isCollapsed = Boolean(collapsedCheatGroups[group.key]);
                          const typeBreakdown = Object.entries(group.typeCounts);
                          return (
                            <div key={group.key} className="st-cheat-group-card">
                              <button
                                type="button"
                                className="st-cheat-group-head"
                                onClick={() => toggleCheatGroup(group.key)}
                                aria-expanded={!isCollapsed}
                              >
                                <div className="st-cheat-group-left">
                                  <div className="st-cheat-icon">
                                    <AlertTriangle size={16} />
                                  </div>
                                  <div className="st-cheat-group-title-wrap">
                                    <div className="st-cheat-group-title-row">
                                      <strong className="st-cheat-group-title">{group.context}</strong>
                                      <span className={`st-source-pill ${group.source}`}>
                                        {group.source === 'exam'
                                          ? 'Proctored Exam'
                                          : group.source === 'code-attempt'
                                            ? 'Code Paste'
                                            : 'Practice Guard'}
                                      </span>
                                    </div>
                                    <div className="st-cheat-summary-chips">
                                      {typeBreakdown.map(([type, count]) => (
                                        <span key={type} className="st-cheat-type-chip">
                                          {VIOLATION_TITLES[type] || type}
                                          {count > 1 ? ` ×${count}` : ''}
                                        </span>
                                      ))}
                                    </div>
                                  </div>
                                </div>

                                <div className="st-cheat-group-right">
                                  <span className="st-cheat-count-pill">
                                    {group.events.length}{' '}
                                    {group.events.length === 1 ? 'Violation' : 'Violations'}
                                  </span>
                                  <span className="st-weight-pill">Risk +{group.totalWeight}</span>
                                  <span className="st-cheat-chevron">
                                    {isCollapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
                                  </span>
                                </div>
                              </button>

                              {!isCollapsed && (
                                <div className="st-cheat-events-box">
                                  {group.events.map((ev, idx) => (
                                    <div key={ev.id} className="st-cheat-event-row">
                                      <div className="st-cheat-event-left">
                                        <span className="st-cheat-step">#{group.events.length - idx}</span>
                                        <div className="st-cheat-event-copy">
                                          <span className="st-cheat-event-name">
                                            {VIOLATION_TITLES[ev.type] || ev.type}
                                          </span>
                                          {ev.detail && ev.detail !== ev.type && (
                                            <span className="st-cheat-event-detail"> — {ev.detail}</span>
                                          )}
                                        </div>
                                      </div>

                                      <div className="st-cheat-event-right">
                                        <span className="st-cheat-event-weight">+{ev.weight}</span>
                                        <span className="st-cheat-event-time">
                                          {formatDateTime(ev.created_at, true)}
                                        </span>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )
                  )}

                  {/* TAB 4: All Submissions & Code */}
                  {dossierTab === 'attempts' && (
                    audit.attempts.length === 0 ? (
                      <div className="st-sub-empty">
                        <Code2 size={22} />
                        <h4>No practice submissions yet</h4>
                        <p>MCQ and coding attempts by this student will appear here with results and source code.</p>
                      </div>
                    ) : (
                      <div className="st-attempt-list">
                        {audit.attempts.map((a) => {
                          const isPass = ['pass', 'passed', 'correct', 'ok', 'solved'].includes(
                            String(a.result).toLowerCase()
                          );
                          const isOpen = expandedAttemptId === a.id;
                          return (
                            <div key={a.id} className="st-attempt-card">
                              <div className="st-attempt-row">
                                <div className="st-attempt-main">
                                  <span className={`st-res-pill ${isPass ? 'pass' : 'fail'}`}>
                                    {a.result}
                                  </span>
                                  <strong>{a.title}</strong>
                                  <span className="st-kind-tag">
                                    {a.kind.toUpperCase()}
                                    {a.lang ? ` · ${a.lang.toUpperCase()}` : ''}
                                  </span>
                                  {a.paste_count > 0 && (
                                    <span className="st-paste-pill">
                                      Pasted {a.paste_count}×
                                    </span>
                                  )}
                                </div>

                                <div className="st-attempt-right">
                                  <span className="st-attempt-time">{formatDateTime(a.created_at)}</span>
                                  {a.source_code && (
                                    <button
                                      type="button"
                                      className="st-code-toggle"
                                      onClick={() => setExpandedAttemptId(isOpen ? null : a.id)}
                                    >
                                      <span>{isOpen ? 'Hide Code' : 'View Code'}</span>
                                      {isOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                                    </button>
                                  )}
                                </div>
                              </div>

                              {isOpen && a.source_code && (
                                <pre className="st-code-block">
                                  <code>{a.source_code}</code>
                                </pre>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )
                  )}
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};
