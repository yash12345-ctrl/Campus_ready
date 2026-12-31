import React, { useState, useEffect, useMemo } from 'react';
import { apiRequest } from '../../api/client';
import { PageHeader, Modal, SearchInput, SegmentedControl, EmptyState, Field, Toast, Alert } from '../shared/FacultyUI';
import { TestBuilderModal, EditableCourseTest } from './TestBuilderModal';
import {
  GraduationCap, Plus, Calendar, ArrowLeft, Pencil, Trash2, ClipboardList, Gamepad2,
  HeartHandshake, Clock, Users, Layers, Eye, Unlink, CheckSquare, Square, Sparkles, Lock
} from 'lucide-react';

type CourseStatus = 'current' | 'upcoming' | 'finished';
type StatusFilter = 'all' | CourseStatus;
type SubTab = 'tests' | 'games' | 'remedial';

interface CourseSummary {
  id: number; code: string; name: string; semester: string; description: string;
  start_date: string; end_date: string; status: CourseStatus; class_id: number | null;
  class: { id: number; code: string; name: string } | null;
  counts: { tests: number; games: number; remedial_plans: number };
}

interface CourseDetail {
  course: CourseSummary;
  topics?: { id: string; name: string; question_count?: number }[];
  tests: {
    id: number; title: string; instructions: string; opens_at: string; closes_at: string;
    duration_min: number; config?: any; status: 'live' | 'upcoming' | 'closed'; attempts_count: number;
    marks?: { attempt_id: number; student_id: string; reg_no: string; display_name: string; status: string; score: number; max_score: number }[];
  }[];
  games: {
    id: number; title: string; game_type: string; topic: string; difficulty: number; level_range: string;
    description: string; due_date: string | null; active: boolean; participants: number; completed_count?: number; total_students: number;
    student_progress?: { id: string; reg_no: string; display_name: string; cleared: number; total: number; pct: number; cleared_levels: number[]; completed: boolean }[];
  }[];
  remedial_plans: {
    id: number; title: string; target_topic: string; resolved_topic_id?: string | null; resolved_topic_name?: string | null;
    available_count?: number; required_count?: number;
    description: string; action_items: { text: string; done: boolean }[];
    target_students: { id: string; reg_no: string; display_name: string }[];
    student_progress?: { id: string; reg_no: string; display_name: string; solved: number; required: number; available: number; pct: number; unlocked: boolean; completed: boolean }[];
    threshold_pct: number; due_date: string | null; status: 'active' | 'completed' | 'draft';
  }[];
  section_students: { id: string; reg_no: string; display_name: string; solved: number }[];
  available_exams: { id: number; title: string; duration_min: number; status: string }[];
}

const fmtDate = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—');
const fmtDT = (iso?: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const toDateIn = (iso?: string | null) => (iso ? new Date(iso).toISOString().slice(0, 10) : '');

const STATUS_TONE: Record<string, string> = { current: 'green', live: 'green', completed: 'green', upcoming: 'blue', active: 'amber', closed: '', finished: '', draft: '' };
const GAME_LABELS: Record<string, string> = { robot_maze: 'Robot Maze' };
const MAZE_RANGES = ['Levels 1–3', 'Levels 1–5', 'Levels 1–10', 'Levels 4–7', 'Levels 6–10'];
const DIFF_MAP: Record<number, [string, string]> = { 1: ['Easy', 'green'], 2: ['Medium', 'amber'], 3: ['Hard', 'red'] };

export const CourseTab: React.FC<{
  classes: any[];
  selectedClassId: string;
  onMonitorExam?: (examId: number) => void;
  onRefresh?: () => void;
}> = ({ classes, selectedClassId, onMonitorExam, onRefresh }) => {
  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const [counts, setCounts] = useState({ all: 0, current: 0, upcoming: 0, finished: 0 });
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [semesterFilter, setSemesterFilter] = useState('all');
  const [search, setSearch] = useState('');

  const [pickedId, setPickedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<CourseDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [subTab, setSubTab] = useState<SubTab>('tests');
  const [expandedMarksId, setExpandedMarksId] = useState<number | null>(null);
  const [expandedGameId, setExpandedGameId] = useState<number | null>(null);
  const [toast, setToast] = useState('');

  // Active modal: 'course' | 'test' | 'game' | 'plan' | null
  const [modal, setModal] = useState<'course' | 'test' | 'game' | 'plan' | null>(null);
  const [editingCourse, setEditingCourse] = useState<CourseSummary | null>(null);
  const [editingTest, setEditingTest] = useState<EditableCourseTest | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  // Modal form bags
  const [cForm, setCForm] = useState({ code: '', name: '', semester: 'Odd 2026-27', start_date: '', end_date: '', class_id: '', description: '' });
  const [gForm, setGForm] = useState({ title: '', game_type: 'robot_maze', topic: 'loops', difficulty: 1, level_range: 'Levels 1–5', due_date: '', description: '' });
  const [pForm, setPForm] = useState({ title: '', target_topic: '', required_count: 5, due_date: '', description: '', action_items: '', target_student_ids: [] as string[] });

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3800);
  };

  const loadCourses = async () => {
    setLoading(true);
    try {
      const qs = selectedClassId && selectedClassId !== 'all' ? `?class_id=${selectedClassId}` : '';
      const res = await apiRequest<{ courses: CourseSummary[]; counts: typeof counts }>(`/faculty/courses${qs}`);
      setCourses(res.courses || []);
      setCounts(res.counts || { all: 0, current: 0, upcoming: 0, finished: 0 });
    } finally {
      setLoading(false);
    }
  };

  const loadDetail = async (id: number) => {
    setDetailLoading(true);
    try {
      setDetail(await apiRequest<CourseDetail>(`/faculty/courses/${id}`));
    } catch {
      setPickedId(null);
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  };

  useEffect(() => { void loadCourses(); }, [selectedClassId]);
  useEffect(() => { if (pickedId) void loadDetail(pickedId); else setDetail(null); }, [pickedId]);

  const semesters = useMemo(() => [...new Set(courses.map((c) => c.semester).filter(Boolean))].sort(), [courses]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses.filter((c) =>
      (statusFilter === 'all' || c.status === statusFilter) &&
      (semesterFilter === 'all' || c.semester === semesterFilter) &&
      (!q || `${c.code} ${c.name} ${c.semester} ${c.class?.code || ''}`.toLowerCase().includes(q))
    );
  }, [courses, statusFilter, semesterFilter, search]);

  const runAction = async (fn: () => Promise<void>, successMsg?: string) => {
    setSaving(true);
    setErr('');
    try {
      await fn();
      setModal(null);
      if (pickedId) await loadDetail(pickedId);
      await loadCourses();
      onRefresh?.();
      if (successMsg) notify(successMsg);
    } catch (e: any) {
      setErr(e.message || 'Operation failed');
    } finally {
      setSaving(false);
    }
  };

  const openCourseModal = (target: CourseSummary | null) => {
    const now = new Date();
    setEditingCourse(target);
    setErr('');
    setCForm(
      target
        ? { code: target.code, name: target.name, semester: target.semester, start_date: toDateIn(target.start_date), end_date: toDateIn(target.end_date), class_id: target.class_id ? String(target.class_id) : '', description: target.description || '' }
        : { code: '', name: '', semester: 'Odd 2026-27', start_date: now.toISOString().slice(0, 10), end_date: new Date(now.getTime() + 90 * 86400000).toISOString().slice(0, 10), class_id: selectedClassId !== 'all' ? selectedClassId : classes[0]?.id ? String(classes[0].id) : '', description: '' }
    );
    setModal('course');
  };

  const openTestModal = (target: EditableCourseTest | null = null) => {
    setEditingTest(target);
    setModal('test');
  };

  const openGameModal = () => {
    setErr('');
    setGForm({ title: '', game_type: 'robot_maze', topic: 'loops', difficulty: 1, level_range: 'Levels 1–5', due_date: '', description: '' });
    setModal('game');
  };

  const openPlanModal = () => {
    setErr('');
    const firstTopic = detail?.topics?.find((t) => (t.question_count || 0) > 0) || detail?.topics?.[0];
    const maxQ = firstTopic?.question_count || 5;
    setPForm({
      title: '',
      target_topic: firstTopic?.id || '',
      required_count: Math.min(5, Math.max(1, maxQ)),
      due_date: '',
      description: '',
      action_items: 'Review concept notes\nSolve required practice problems\nConfirm understanding',
      target_student_ids: []
    });
    setModal('plan');
  };

  const removeItem = async (url: string, confirmMsg: string, toastMsg: string) => {
    if (!confirm(confirmMsg)) return;
    try {
      await apiRequest(url, { method: 'DELETE' });
      if (pickedId) await loadDetail(pickedId);
      await loadCourses();
      onRefresh?.();
      notify(toastMsg);
    } catch (e: any) {
      alert(e.message || 'Delete failed');
    }
  };

  return (
    <div className="fp-page">
      <Toast message={toast} />

      {!pickedId ? (
        <>
          <PageHeader
            eyebrow="Curriculum · Course Per Semester"
            title="Semester Courses"
            subtitle="Add courses with dates, view current, upcoming, and finished courses, and open any course to see its tests, games, and remedial plans."
            actions={<button type="button" className="fp-btn fp-btn-primary" onClick={() => openCourseModal(null)}><Plus size={14} /> Add Course</button>}
            kpis={[
              { label: <><GraduationCap size={13} /> Total Courses</>, value: counts.all, meta: 'Across semesters' },
              { label: <><span className="fp-dot green" /> Current</>, value: counts.current, meta: 'Running now', tone: 'green' },
              { label: <><span className="fp-dot blue" /> Upcoming</>, value: counts.upcoming, meta: 'Scheduled next', tone: 'accent' },
              { label: <><span className="fp-dot gray" /> Finished</>, value: counts.finished, meta: 'Completed terms' }
            ]}
          />

          <section className="fp-card">
            <div className="fp-toolbar">
              <SearchInput value={search} onChange={setSearch} placeholder="Search courses by code, name, or semester..." />
              <div className="fp-actions">
                <SegmentedControl<StatusFilter>
                  value={statusFilter}
                  onChange={setStatusFilter}
                  options={(['all', 'current', 'upcoming', 'finished'] as StatusFilter[]).map((s) => ({
                    value: s, label: s[0].toUpperCase() + s.slice(1), count: counts[s]
                  }))}
                />
                {semesters.length > 0 && (
                  <select className="fp-select" value={semesterFilter} onChange={(e) => setSemesterFilter(e.target.value)}>
                    <option value="all">All Semesters</option>
                    {semesters.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                )}
              </div>
            </div>

            {loading ? (
              <EmptyState icon={<GraduationCap size={19} />} title="Loading courses..." message="Fetching semester courses." />
            ) : !filtered.length ? (
              <EmptyState
                icon={<GraduationCap size={19} />}
                title={`No ${statusFilter === 'all' ? '' : statusFilter} courses found`}
                message="Add a course with start and end dates to organize its tests, games, and remedial plans."
                action={<button className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => openCourseModal(null)}><Plus size={13} /> Add Course</button>}
              />
            ) : (
              <div className="fp-grid">
                {filtered.map((c) => (
                  <article key={c.id} className="fp-item clickable" onClick={() => { setSubTab('tests'); setPickedId(c.id); }}>
                    <div className="fp-item-body">
                      <div className="fp-row-between">
                        <span className="fp-code">{c.code}</span>
                        <span className={`fp-pill ${STATUS_TONE[c.status]}`}>{c.status[0].toUpperCase() + c.status.slice(1)}</span>
                      </div>
                      <div className="fp-meta-tags">
                        <span>{c.semester}</span>
                        {c.class && <span><Layers size={11} /> {c.class.code}</span>}
                      </div>
                      <h3 className="fp-item-title">{c.name}</h3>
                      {c.description && <p className="fp-muted-text">{c.description}</p>}
                      <div className="fp-muted-text" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                        <Calendar size={12} /> {fmtDate(c.start_date)} — {fmtDate(c.end_date)}
                      </div>
                      <div className="fp-actions" style={{ paddingTop: 8, borderTop: '1px solid var(--fp-line-soft)', fontSize: 12, color: 'var(--fp-muted)' }}>
                        <span><ClipboardList size={12} style={{ verticalAlign: -2 }} /> <strong>{c.counts.tests}</strong> Tests</span>
                        <span><Gamepad2 size={12} style={{ verticalAlign: -2 }} /> <strong>{c.counts.games}</strong> Games</span>
                        <span><HeartHandshake size={12} style={{ verticalAlign: -2 }} /> <strong>{c.counts.remedial_plans}</strong> Remedial</span>
                      </div>
                    </div>
                    <div className="fp-item-foot" onClick={(e) => e.stopPropagation()}>
                      <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" style={{ flex: 1 }} onClick={() => { setSubTab('tests'); setPickedId(c.id); }}>Open Course</button>
                      <button type="button" className="fp-icon-btn" title="Edit" onClick={() => openCourseModal(c)}><Pencil size={13} /></button>
                      <button type="button" className="fp-icon-btn danger" title="Delete" onClick={() => removeItem(`/faculty/courses/${c.id}`, `Delete course "${c.code}"?`, `Deleted "${c.code}".`)}><Trash2 size={13} /></button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      ) : (
        <>
          <div>
            <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => { setPickedId(null); setDetail(null); }}>
              <ArrowLeft size={14} /> All Courses
            </button>
          </div>

          {detailLoading || !detail ? (
            <div className="fp-card"><EmptyState icon={<GraduationCap size={19} />} title="Loading course..." message="Fetching tests, games, and remedial plans." /></div>
          ) : (
            <>
              <PageHeader
                badges={
                  <>
                    <span className="fp-code">{detail.course.code}</span>
                    <span className={`fp-pill ${STATUS_TONE[detail.course.status]}`}>{detail.course.status[0].toUpperCase() + detail.course.status.slice(1)}</span>
                    <span className="fp-pill">{detail.course.semester}</span>
                    {detail.course.class && <span className="fp-pill"><Layers size={11} /> {detail.course.class.code}</span>}
                  </>
                }
                title={detail.course.name}
                subtitle={
                  <div className="fp-actions" style={{ marginTop: 4 }}>
                    <span><Calendar size={13} style={{ verticalAlign: -2 }} /> {fmtDate(detail.course.start_date)} — {fmtDate(detail.course.end_date)}</span>
                    <span>·</span>
                    <span><Users size={13} style={{ verticalAlign: -2 }} /> {detail.section_students.length} students</span>
                    {detail.course.description && <><span>·</span><span>{detail.course.description}</span></>}
                  </div>
                }
                actions={<button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => openCourseModal(detail.course)}><Pencil size={13} /> Edit Course</button>}
                footer={
                  <div className="fp-subtabs">
                    {([
                      ['tests', 'Tests', ClipboardList, detail.tests.length],
                      ['games', 'Games', Gamepad2, detail.games.length],
                      ['remedial', 'Remedial Plans', HeartHandshake, detail.remedial_plans.length]
                    ] as const).map(([key, label, Icon, count]) => (
                      <button key={key} type="button" className={`fp-subtab ${subTab === key ? 'active' : ''}`} onClick={() => setSubTab(key)}>
                        <Icon size={15} /> {label} <span className="fp-pill">{count}</span>
                      </button>
                    ))}
                  </div>
                }
              />

              {detail.course.status === 'finished' && (
                <Alert kind="success">
                  <strong>Course Ended ({fmtDate(detail.course.end_date)}):</strong> Students no longer see this course&apos;s labs, marks, remedial plans, or finished tests. Faculty retain full read &amp; archive access below.
                </Alert>
              )}

              {subTab === 'tests' && (
                <section className="fp-card">
                  <div className="fp-toolbar">
                    <div><h2 className="fp-item-title">Course Tests</h2><p className="fp-muted-text">Prepare, schedule, and monitor tests linked to {detail.course.code}.</p></div>
                    <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => openTestModal(null)}><Plus size={13} /> Prepare &amp; Add Test</button>
                  </div>
                  {!detail.tests.length ? (
                    <EmptyState icon={<ClipboardList size={19} />} title="No tests yet" message="Prepare a new test with custom/bank questions or attach an existing exam." action={<button className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => openTestModal(null)}><Plus size={13} /> Prepare &amp; Add Test</button>} />
                  ) : (
                    <div className="fp-rows">
                      {detail.tests.map((t) => {
                        const cfg = t.config || {};
                        const qTotal = Array.isArray(cfg.questionIds) && cfg.questionIds.length
                          ? `${cfg.questionIds.length} prepared Qs`
                          : `${cfg.mcqCount ?? 5} MCQ + ${cfg.codeCount ?? 2} Code`;
                        return (
                        <div key={t.id} className="fp-row-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                          <div className="fp-row-between">
                            <div>
                              <div className="fp-actions">
                                <h4 className="fp-item-title">{t.title}</h4>
                                <span className={`fp-pill ${STATUS_TONE[t.status]}`}>{t.status.toUpperCase()}</span>
                                <span className="fp-pill">{qTotal}</span>
                              </div>
                              <div className="fp-muted-text" style={{ marginTop: 4 }}>
                                <Clock size={12} style={{ verticalAlign: -2 }} /> {t.duration_min} min · Opens {fmtDT(t.opens_at)} · Closes {fmtDT(t.closes_at)} · {t.attempts_count} attempts
                              </div>
                            </div>
                            <div className="fp-actions">
                              <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => openTestModal(t)}>
                                <Pencil size={13} /> Prepare / Edit
                              </button>
                              {Boolean(t.marks?.length) && (
                                <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => setExpandedMarksId(expandedMarksId === t.id ? null : t.id)}>
                                  {expandedMarksId === t.id ? 'Hide Marks' : `Marks (${t.marks?.length})`}
                                </button>
                              )}
                              {onMonitorExam && <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => onMonitorExam(t.id)}><Eye size={13} /> Monitor</button>}
                              <button type="button" className="fp-icon-btn" title="Unlink from course" onClick={() => removeItem(`/faculty/courses/${detail.course.id}/tests/${t.id}?mode=unlink`, 'Unlink this test from the course?', 'Test unlinked.')}><Unlink size={13} /></button>
                              <button type="button" className="fp-icon-btn danger" title="Delete test" onClick={() => removeItem(`/faculty/courses/${detail.course.id}/tests/${t.id}?mode=delete`, 'Permanently delete this test?', 'Test deleted.')}><Trash2 size={13} /></button>
                            </div>
                          </div>
                          {expandedMarksId === t.id && t.marks && (
                            <div className="fp-table-wrap" style={{ marginTop: 8, border: '1px solid var(--fp-line)', borderRadius: 8 }}>
                              <table className="fp-table">
                                <thead><tr><th>Student ID</th><th>Name</th><th>Status</th><th>Marks</th></tr></thead>
                                <tbody>
                                  {t.marks.map((m) => (
                                    <tr key={m.attempt_id}>
                                      <td><code className="fp-code">{m.reg_no}</code></td>
                                      <td>{m.display_name}</td>
                                      <td><span className="fp-pill">{m.status}</span></td>
                                      <td><strong>{m.score} / {m.max_score}</strong></td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      );})}
                    </div>
                  )}
                </section>
              )}

              {subTab === 'games' && (
                <section className="fp-card">
                  <div className="fp-toolbar">
                    <div><h2 className="fp-item-title">Robot Maze Games</h2><p className="fp-muted-text">Assign Robot Maze level ranges to {detail.course.code} and track student progress.</p></div>
                    <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" onClick={openGameModal}><Plus size={13} /> Add Robot Maze</button>
                  </div>
                  {!detail.games.length ? (
                    <EmptyState icon={<Gamepad2 size={19} />} title="No Robot Maze games yet" message="Assign Robot Maze levels to track student completion across this course." action={<button className="fp-btn fp-btn-primary fp-btn-sm" onClick={openGameModal}><Plus size={13} /> Add Robot Maze</button>} />
                  ) : (
                    <div className="fp-list" style={{ maxHeight: 'none', padding: 18 }}>
                      {detail.games.map((g) => {
                        const [diffLabel, diffTone] = DIFF_MAP[g.difficulty] || ['Easy', 'green'];
                        const showProg = expandedGameId === g.id;
                        return (
                          <article key={g.id} className={`fp-item ${!g.active ? 'muted' : ''}`}>
                            <div className="fp-item-body">
                              <div className="fp-row-between">
                                <div className="fp-actions">
                                  <span className="fp-pill blue"><Sparkles size={11} /> Robot Maze</span>
                                  <h4 className="fp-item-title">{g.title}</h4>
                                  <span className={`fp-pill ${diffTone}`}>{diffLabel}</span>
                                </div>
                                <div className="fp-actions">
                                  {Boolean(g.student_progress?.length) && (
                                    <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => setExpandedGameId(showProg ? null : g.id)}>
                                      {showProg ? 'Hide Progress' : `Progress (${g.participants}/${g.total_students})`}
                                    </button>
                                  )}
                                  <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => runAction(() => apiRequest(`/faculty/courses/${detail.course.id}/games/${g.id}`, { method: 'PATCH', body: JSON.stringify({ active: !g.active }) }))}>
                                    {g.active ? 'Active · Pause' : 'Paused · Resume'}
                                  </button>
                                  <button type="button" className="fp-icon-btn danger" onClick={() => removeItem(`/faculty/courses/${detail.course.id}/games/${g.id}`, 'Remove this game?', 'Game removed.')}><Trash2 size={13} /></button>
                                </div>
                              </div>
                              {g.description && <p className="fp-muted-text">{g.description}</p>}
                              <div className="fp-meta-tags">
                                {g.level_range && <span>{g.level_range}</span>}
                                {g.topic && <span>Topic: {g.topic}</span>}
                                {g.due_date && <span>Due: {fmtDate(g.due_date)}</span>}
                                <span>{g.participants}/{g.total_students} started</span>
                                <span>{g.completed_count || 0}/{g.total_students} completed</span>
                              </div>
                              {showProg && g.student_progress && (
                                <div className="fp-table-wrap" style={{ marginTop: 6, border: '1px solid var(--fp-line)', borderRadius: 8 }}>
                                  <table className="fp-table">
                                    <thead>
                                      <tr><th>Student</th><th>Maze Levels Cleared</th><th>Status</th></tr>
                                    </thead>
                                    <tbody>
                                      {g.student_progress.map((sp) => (
                                        <tr key={sp.id}>
                                          <td><code className="fp-code">{sp.reg_no}</code> {sp.display_name}</td>
                                          <td>
                                            <strong>{sp.cleared} / {sp.total}</strong> ({sp.pct}%)
                                            {sp.cleared_levels.length > 0 && <span className="fp-muted-text"> · L{sp.cleared_levels.join(', L')}</span>}
                                          </td>
                                          <td>
                                            <span className={`fp-pill ${sp.completed ? 'green' : sp.cleared > 0 ? 'blue' : 'amber'}`}>
                                              {sp.completed ? 'Completed' : sp.cleared > 0 ? 'In Progress' : 'Not Started'}
                                            </span>
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {subTab === 'remedial' && (
                <section className="fp-card">
                  <div className="fp-toolbar">
                    <div><h2 className="fp-item-title">Remedial Plans</h2><p className="fp-muted-text">Recovery steps and student assignments for {detail.course.code}.</p></div>
                    <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" onClick={openPlanModal}><Plus size={13} /> Add Remedial Plan</button>
                  </div>
                  {!detail.remedial_plans.length ? (
                    <EmptyState icon={<HeartHandshake size={19} />} title="No remedial plans yet" message="Create targeted support plans with action checklists and assigned students." action={<button className="fp-btn fp-btn-primary fp-btn-sm" onClick={openPlanModal}><Plus size={13} /> Add Remedial Plan</button>} />
                  ) : (
                    <div className="fp-list" style={{ maxHeight: 'none', padding: 18 }}>
                      {detail.remedial_plans.map((plan) => (
                        <article key={plan.id} className="fp-item">
                          <div className="fp-item-body">
                            <div className="fp-row-between">
                              <div>
                                <div className="fp-actions">
                                  <h4 className="fp-item-title">{plan.title}</h4>
                                  <span className={`fp-pill ${STATUS_TONE[plan.status]}`}>{plan.status[0].toUpperCase() + plan.status.slice(1)}</span>
                                </div>
                                <div className="fp-muted-text" style={{ marginTop: 4 }}>
                                  {[
                                    (plan.resolved_topic_name || plan.target_topic) && `Topic: ${plan.resolved_topic_name || plan.target_topic}`,
                                    plan.resolved_topic_id && `Lock: solve ${plan.required_count ?? 5} / ${plan.available_count ?? 0} available`,
                                    plan.due_date && `Due ${fmtDate(plan.due_date)}`,
                                    `${plan.action_items.filter((a) => a.done).length}/${plan.action_items.length} steps done`
                                  ].filter(Boolean).join(' · ')}
                                </div>
                              </div>
                              <div className="fp-actions">
                                <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => runAction(() => apiRequest(`/faculty/courses/${detail.course.id}/remedial-plans/${plan.id}`, { method: 'PATCH', body: JSON.stringify({ status: plan.status === 'completed' ? 'active' : 'completed' }) }), 'Updated plan status.')}>
                                  {plan.status === 'completed' ? 'Reopen' : 'Mark Completed'}
                                </button>
                                <button type="button" className="fp-icon-btn danger" onClick={() => removeItem(`/faculty/courses/${detail.course.id}/remedial-plans/${plan.id}`, 'Delete this remedial plan?', 'Remedial plan deleted.')}><Trash2 size={13} /></button>
                              </div>
                            </div>

                            {plan.description && <p className="fp-muted-text">{plan.description}</p>}

                            {plan.action_items.length > 0 && (
                              <div className="fp-checklist">
                                {plan.action_items.map((item, idx) => (
                                  <button key={idx} type="button" className={`fp-check-btn ${item.done ? 'done' : ''}`} onClick={() => runAction(() => apiRequest(`/faculty/courses/${detail.course.id}/remedial-plans/${plan.id}`, { method: 'PATCH', body: JSON.stringify({ action_items: plan.action_items.map((a, i) => (i === idx ? { ...a, done: !a.done } : a)) }) }))}>
                                    {item.done ? <CheckSquare size={14} /> : <Square size={14} />}
                                    <span>{item.text}</span>
                                  </button>
                                ))}
                              </div>
                            )}

                            {plan.student_progress && plan.student_progress.length > 0 && plan.resolved_topic_id && (
                              <div className="fp-table-wrap" style={{ marginTop: 6, border: '1px solid var(--fp-line)', borderRadius: 8 }}>
                                <table className="fp-table">
                                  <thead>
                                    <tr>
                                      <th>Student</th>
                                      <th>{plan.resolved_topic_name || plan.target_topic} Practice</th>
                                      <th>Status</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {plan.student_progress.map((sp) => (
                                      <tr key={sp.id}>
                                        <td><code className="fp-code">{sp.reg_no}</code> {sp.display_name}</td>
                                        <td><strong>{sp.solved} / {sp.required}</strong> required ({sp.pct}% · {sp.available} available)</td>
                                        <td>
                                          <span className={`fp-pill ${sp.completed ? 'green' : sp.solved > 0 ? 'blue' : 'amber'}`}>
                                            {sp.completed ? 'Completed' : <><Lock size={10} /> Locked ({sp.solved}/{sp.required})</>}
                                          </span>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}

                            {plan.target_students.length > 0 && !plan.resolved_topic_id && (
                              <div className="fp-actions" style={{ paddingTop: 6, borderTop: '1px solid var(--fp-line-soft)' }}>
                                <span className="fp-muted-text">Assigned:</span>
                                {plan.target_students.map((st) => <span key={st.id} className="fp-pill"><code>{st.reg_no}</code> {st.display_name}</span>)}
                              </div>
                            )}
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </>
      )}

      {/* Course Modal */}
      {modal === 'course' && (
        <Modal title={editingCourse ? 'Edit Course' : 'Add Semester Course'} subtitle="Status (current, upcoming, finished) is computed from start and end dates." onClose={() => setModal(null)}>
          {err && <Alert kind="error">{err}</Alert>}
          <form className="fp-form" onSubmit={(e) => {
            e.preventDefault();
            const payload = { ...cForm, class_id: cForm.class_id ? Number(cForm.class_id) : null };
            void runAction(
              () => apiRequest(editingCourse ? `/faculty/courses/${editingCourse.id}` : '/faculty/courses', { method: editingCourse ? 'PATCH' : 'POST', body: JSON.stringify(payload) }),
              editingCourse ? 'Course updated.' : 'Course added.'
            );
          }}>
            <div className="fp-form-grid">
              <Field label="Course Code *"><input required placeholder="e.g. CS301" value={cForm.code} onChange={(e) => setCForm({ ...cForm, code: e.target.value })} /></Field>
              <Field label="Semester *"><input required placeholder="e.g. Odd 2026-27" value={cForm.semester} onChange={(e) => setCForm({ ...cForm, semester: e.target.value })} /></Field>
            </div>
            <Field label="Course Name *"><input required placeholder="e.g. Data Structures & Algorithms" value={cForm.name} onChange={(e) => setCForm({ ...cForm, name: e.target.value })} /></Field>
            <div className="fp-form-grid">
              <Field label="Start Date *"><input type="date" required value={cForm.start_date} onChange={(e) => setCForm({ ...cForm, start_date: e.target.value })} /></Field>
              <Field label="End Date *"><input type="date" required value={cForm.end_date} onChange={(e) => setCForm({ ...cForm, end_date: e.target.value })} /></Field>
            </div>
            <Field label="Assigned Section">
              <select value={cForm.class_id} onChange={(e) => setCForm({ ...cForm, class_id: e.target.value })}>
                <option value="">All Accessible Sections</option>
                {classes.map((cls: any) => <option key={cls.id} value={cls.id}>{cls.code} — {cls.name}</option>)}
              </select>
            </Field>
            <Field label="Description"><textarea rows={2} value={cForm.description} onChange={(e) => setCForm({ ...cForm, description: e.target.value })} /></Field>
            <div className="fp-modal-foot">
              <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setModal(null)}>Cancel</button>
              <button type="submit" className="fp-btn fp-btn-primary" disabled={saving}>{saving ? 'Saving...' : editingCourse ? 'Save Course' : 'Add Course'}</button>
            </div>
          </form>
        </Modal>
      )}

      {/* Test Builder Modal */}
      {modal === 'test' && detail && (
        <TestBuilderModal
          courseId={detail.course.id}
          courseCode={detail.course.code}
          classId={detail.course.class_id}
          availableExams={detail.available_exams}
          editingTest={editingTest}
          onClose={() => { setModal(null); setEditingTest(null); }}
          onSaved={async (msg) => {
            setModal(null);
            setEditingTest(null);
            await Promise.all([loadDetail(detail.course.id), loadCourses()]);
            onRefresh?.();
            notify(msg);
          }}
        />
      )}

      {/* Game Modal (Robot Maze) */}
      {modal === 'game' && detail && (
        <Modal title={`Add Robot Maze to ${detail.course.code}`} subtitle="Assign Robot Maze levels to students and track their level progress." onClose={() => setModal(null)}>
          {err && <Alert kind="error">{err}</Alert>}
          <form className="fp-form" onSubmit={(e) => {
            e.preventDefault();
            void runAction(() => apiRequest(`/faculty/courses/${detail.course.id}/games`, { method: 'POST', body: JSON.stringify({ ...gForm, game_type: 'robot_maze' }) }), 'Robot Maze game added.');
          }}>
            <Field label="Game Title *"><input required placeholder="e.g. Robot Maze — Loop Navigation" value={gForm.title} onChange={(e) => setGForm({ ...gForm, title: e.target.value })} /></Field>
            <div className="fp-form-grid">
              <Field label="Game">
                <select value="robot_maze" disabled>
                  {Object.entries(GAME_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </Field>
              <Field label="Difficulty">
                <select value={gForm.difficulty} onChange={(e) => setGForm({ ...gForm, difficulty: Number(e.target.value) })}>
                  <option value={1}>Easy</option><option value={2}>Medium</option><option value={3}>Hard</option>
                </select>
              </Field>
            </div>
            <div className="fp-form-grid">
              <Field label="Robot Maze Level Range">
                <select value={gForm.level_range} onChange={(e) => setGForm({ ...gForm, level_range: e.target.value })}>
                  {MAZE_RANGES.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </Field>
              <Field label="Topic">
                {detail.topics?.length ? (
                  <select value={gForm.topic} onChange={(e) => setGForm({ ...gForm, topic: e.target.value })}>
                    <option value="">General Logic</option>
                    {detail.topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                ) : (
                  <input placeholder="loops, conditions..." value={gForm.topic} onChange={(e) => setGForm({ ...gForm, topic: e.target.value })} />
                )}
              </Field>
            </div>
            <Field label="Due Date"><input type="date" value={gForm.due_date} onChange={(e) => setGForm({ ...gForm, due_date: e.target.value })} /></Field>
            <Field label="Description"><textarea rows={2} value={gForm.description} onChange={(e) => setGForm({ ...gForm, description: e.target.value })} /></Field>
            <div className="fp-modal-foot">
              <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setModal(null)}>Cancel</button>
              <button type="submit" className="fp-btn fp-btn-primary" disabled={saving}>{saving ? 'Adding...' : 'Add Robot Maze'}</button>
            </div>
          </form>
        </Modal>
      )}

      {/* Remedial Plan Modal */}
      {modal === 'plan' && detail && (() => {
        const pickedTopic = detail.topics?.find((t) => t.id === pForm.target_topic);
        const availCount = pickedTopic?.question_count ?? 0;
        return (
        <Modal
          title={`Remedial Plan for ${detail.course.code}`}
          subtitle="Choose a topic and required question count — the plan stays locked for students until they solve that many questions."
          onClose={() => setModal(null)}
        >
          {err && <Alert kind="error">{err}</Alert>}
          <form className="fp-form" onSubmit={(e) => {
            e.preventDefault();
            void runAction(() => apiRequest(`/faculty/courses/${detail.course.id}/remedial-plans`, { method: 'POST', body: JSON.stringify({ ...pForm, status: 'active' }) }), 'Remedial plan created.');
          }}>
            <Field label="Plan Title *"><input required placeholder="e.g. Arrays Recovery Plan" value={pForm.title} onChange={(e) => setPForm({ ...pForm, title: e.target.value })} /></Field>
            <div className="fp-form-grid">
              <Field label="Target Topic *">
                <select
                  required
                  value={pForm.target_topic}
                  onChange={(e) => {
                    const nextTopic = detail.topics?.find((t) => t.id === e.target.value);
                    const max = nextTopic?.question_count || 1;
                    setPForm({
                      ...pForm,
                      target_topic: e.target.value,
                      required_count: Math.min(pForm.required_count || 1, Math.max(1, max))
                    });
                  }}
                >
                  <option value="">Select a topic...</option>
                  {(detail.topics || []).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.question_count ?? 0} available)
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={`Required Questions to Unlock ${availCount ? `(max ${availCount})` : '*'}`}>
                <input
                  type="number"
                  required
                  min={1}
                  max={availCount || 500}
                  value={pForm.required_count}
                  onChange={(e) => setPForm({ ...pForm, required_count: Math.max(1, Number(e.target.value)) })}
                />
              </Field>
            </div>
            {pickedTopic && (
              <div className="fp-muted-text" style={{ marginTop: -6 }}>
                <Lock size={11} style={{ verticalAlign: -1 }} /> <strong>{availCount}</strong> questions available in <strong>{pickedTopic.name}</strong>. Students must solve <strong>{pForm.required_count}</strong> before this remedial plan unlocks &amp; marks completed.
              </div>
            )}
            <Field label="Target Date"><input type="date" value={pForm.due_date} onChange={(e) => setPForm({ ...pForm, due_date: e.target.value })} /></Field>
            <Field label="Overview"><textarea rows={2} value={pForm.description} onChange={(e) => setPForm({ ...pForm, description: e.target.value })} /></Field>
            <Field label="Action Steps (one per line)"><textarea rows={3} value={pForm.action_items} onChange={(e) => setPForm({ ...pForm, action_items: e.target.value })} /></Field>
            {detail.section_students.length > 0 && (
              <Field label={`Assign Students (${pForm.target_student_ids.length} selected)`}>
                <div className="fp-picker">
                  {detail.section_students.slice(0, 40).map((st) => {
                    const checked = pForm.target_student_ids.includes(st.id);
                    return (
                      <label key={st.id}>
                        <input type="checkbox" checked={checked} onChange={() => setPForm({ ...pForm, target_student_ids: checked ? pForm.target_student_ids.filter((x) => x !== st.id) : [...pForm.target_student_ids, st.id] })} />
                        <code>{st.reg_no}</code> <span>{st.display_name}</span>
                        <span className="fp-muted-text" style={{ marginLeft: 'auto' }}>{st.solved} solved</span>
                      </label>
                    );
                  })}
                </div>
              </Field>
            )}
            <div className="fp-modal-foot">
              <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setModal(null)}>Cancel</button>
              <button type="submit" className="fp-btn fp-btn-primary" disabled={saving}>{saving ? 'Creating...' : 'Create Plan'}</button>
            </div>
          </form>
        </Modal>
        );
      })()}
    </div>
  );
};
