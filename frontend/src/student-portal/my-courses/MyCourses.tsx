import React, { useState, useEffect, useMemo } from 'react';
import { apiRequest } from '../../api/client';
import { Topic } from '../../types';
import { PageHeader, Modal, SearchInput, SegmentedControl, EmptyState } from '../../faculty-portal/shared/FacultyUI';
import {
  VideoLessonPlayer,
  PlayableVideo,
  WatchProgressPayload,
  extractYouTubeId,
  formatWatchTime
} from '../../shared/VideoLessonPlayer';
import {
  GraduationCap, Calendar, ArrowLeft, Gamepad2, ClipboardList, HeartHandshake,
  Clock, ShieldCheck, CheckCircle2, Play, Sparkles, Layers, CheckSquare, Square, RefreshCw, Lock,
  ListChecks, Video
} from 'lucide-react';

interface StudentCourse {
  id: number;
  code: string;
  name: string;
  semester: string;
  description: string;
  start_date: string;
  end_date: string;
  status: 'current' | 'upcoming';
  class: { id: number; code: string; name: string } | null;
  labs: {
    id: number;
    title: string;
    game_type: string;
    topic: string;
    resolved_topic_id?: string | null;
    difficulty: number;
    level_range: string;
    description: string;
    due_date: string | null;
    my_progress?: { cleared: number; total: number; pct: number; cleared_levels: number[]; completed: boolean };
  }[];
  tests: {
    id: number;
    title: string;
    opens_at: string;
    closes_at: string;
    duration_min: number;
    status: string;
    score: number | null;
    max_score: number | null;
    submitted_at: string | null;
  }[];
  remedial_plans: {
    id: number;
    title: string;
    target_topic: string;
    resolved_topic_id?: string | null;
    resolved_topic_name?: string | null;
    description: string;
    action_items: { text: string; done: boolean }[];
    required_count?: number;
    threshold_pct?: number;
    due_date: string | null;
    status: string;
    my_progress?: { solved: number; required: number; available: number; remaining: number; pct: number; unlocked: boolean; completed: boolean };
  }[];
  syllabus?: {
    id: number;
    unit: string;
    title: string;
    topic_id: string | null;
    description: string;
    covered: boolean;
    covered_at: string | null;
  }[];
  syllabus_summary?: { total: number; covered: number; pct: number };
  videos?: {
    id: number;
    title: string;
    description: string;
    url: string;
    duration_sec: number;
    topic: string;
    created_at: string;
    my_progress: { watched_sec: number; pct: number; completed: boolean; last_watched_at: string | null };
  }[];
}

interface MyCoursesProps {
  topics: Topic[];
  initialCourseId?: number | null;
  onCourseSelectionChange?: (courseId: number | null) => void;
  onOpenMaze: () => void;
  onSelectTopic: (topicId: string) => void;
  onOpenPractice: () => void;
  onEnterExam: (examId: number) => void;
}

const fmtDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
const fmtDT = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

const DIFF_MAP: Record<number, [string, string]> = { 1: ['Easy', 'green'], 2: ['Medium', 'amber'], 3: ['Hard', 'red'] };

export const MyCourses: React.FC<MyCoursesProps> = ({
  topics,
  initialCourseId = null,
  onCourseSelectionChange,
  onOpenMaze,
  onSelectTopic,
  onOpenPractice,
  onEnterExam
}) => {
  const [courses, setCourses] = useState<StudentCourse[]>([]);
  const [sectionVideos, setSectionVideos] = useState<
    Array<{
      id: number;
      title: string;
      description: string;
      url: string;
      duration_sec: number;
      topic: string;
      course_id: number | null;
      course: { id: number; code: string; name: string } | null;
      created_at: string;
      my_progress: WatchProgressPayload;
    }>
  >([]);
  const [watchingVideo, setWatchingVideo] = useState<PlayableVideo | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'current' | 'upcoming'>('all');
  const [pickedId, setPickedId] = useState<number | null>(initialCourseId);
  const [subTab, setSubTab] = useState<'games' | 'tests' | 'remedial' | 'syllabus' | 'videos'>('games');

  useEffect(() => {
    setPickedId(initialCourseId ?? null);
  }, [initialCourseId]);

  useEffect(() => {
    onCourseSelectionChange?.(pickedId);
  }, [pickedId, onCourseSelectionChange]);

  const handleVideoProgressSaved = (videoId: number, updated: WatchProgressPayload) => {
    setCourses((prev) =>
      prev.map((c) => ({
        ...c,
        videos: (c.videos || []).map((v) =>
          v.id === videoId
            ? {
                ...v,
                duration_sec: updated.duration_sec || v.duration_sec,
                my_progress: { ...v.my_progress, ...updated, last_watched_at: updated.last_watched_at ?? v.my_progress.last_watched_at }
              }
            : v
        )
      }))
    );
    setSectionVideos((prev) =>
      prev.map((v) =>
        v.id === videoId
          ? { ...v, duration_sec: updated.duration_sec || v.duration_sec, my_progress: { ...v.my_progress, ...updated } }
          : v
      )
    );
  };

  const load = async () => {
    setLoading(true);
    try {
      const [cRes, vRes] = await Promise.all([
        apiRequest<{ courses: StudentCourse[] }>('/student/courses').catch(() => ({ courses: [] })),
        apiRequest<{ videos: any[] }>('/student/videos').catch(() => ({ videos: [] }))
      ]);
      setCourses(Array.isArray(cRes?.courses) ? cRes.courses : []);
      setSectionVideos(Array.isArray(vRes?.videos) ? vRes.videos : []);
    } catch {
      setCourses([]);
      setSectionVideos([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const launchTopicOrPractice = (resolvedId?: string | null, rawTopic?: string) => {
    if (resolvedId && topics.some((t) => t.id === resolvedId)) {
      onSelectTopic(resolvedId);
      return;
    }
    const clean = String(rawTopic || '').trim().toLowerCase();
    if (clean) {
      const match =
        topics.find((t) => t.id.toLowerCase() === clean) ||
        topics.find((t) => t.name.toLowerCase() === clean) ||
        topics.find((t) => t.id.toLowerCase().startsWith(clean) || clean.startsWith(t.id.toLowerCase())) ||
        topics.find((t) => t.name.toLowerCase().includes(clean));
      if (match) {
        onSelectTopic(match.id);
        return;
      }
    }
    onOpenPractice();
  };

  const handleToggleStep = async (courseId: number, planId: number, index: number, nextDone: boolean) => {
    // Optimistic update
    setCourses((prev) =>
      prev.map((c) =>
        c.id !== courseId
          ? c
          : {
              ...c,
              remedial_plans: c.remedial_plans.map((p) =>
                p.id !== planId
                  ? p
                  : {
                      ...p,
                      action_items: p.action_items.map((it, i) => (i === index ? { ...it, done: nextDone } : it))
                    }
              )
            }
      )
    );
    try {
      await apiRequest(`/student/remedial-plans/${planId}/steps`, {
        method: 'PATCH',
        body: JSON.stringify({ index, done: nextDone })
      });
    } catch {
      void load();
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses.filter(
      (c) =>
        (statusFilter === 'all' || c.status === statusFilter) &&
        (!q || `${c.code} ${c.name} ${c.semester}`.toLowerCase().includes(q))
    );
  }, [courses, search, statusFilter]);

  const picked = useMemo(() => courses.find((c) => c.id === pickedId) || null, [courses, pickedId]);

  const totals = useMemo(
    () => ({
      courses: courses.length,
      games: courses.reduce((s, c) => s + c.labs.length, 0),
      tests: courses.reduce((s, c) => s + c.tests.length, 0),
      remedial: courses.reduce((s, c) => s + c.remedial_plans.length, 0)
    }),
    [courses]
  );

  const openCourse = (c: StudentCourse) => {
    const firstNonEmpty = c.labs.length ? 'games' : c.tests.length ? 'tests' : c.remedial_plans.length ? 'remedial' : 'games';
    setSubTab(firstNonEmpty);
    setPickedId(c.id);
  };

  return (
    <div className="fp-page" style={{ padding: '24px 28px 56px' }}>
      {!picked ? (
        <>
          <PageHeader
            eyebrow="Academic Workspace · Semester Courses"
            title="My Courses"
            subtitle="Access your active semester courses, assigned coding games & labs, tests and marks, and faculty remedial plans."
            actions={
              <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={load}>
                <RefreshCw size={13} /> Refresh
              </button>
            }
            kpis={[
              { label: <><GraduationCap size={13} /> Active Courses</>, value: totals.courses, meta: 'Current & upcoming' },
              { label: <><Gamepad2 size={13} /> Games &amp; Labs</>, value: totals.games, meta: 'Assigned challenges', tone: 'accent' },
              { label: <><ClipboardList size={13} /> Course Tests</>, value: totals.tests, meta: 'Scheduled & graded', tone: 'green' },
              { label: <><HeartHandshake size={13} /> Remedial Plans</>, value: totals.remedial, meta: 'Guided recovery plans' }
            ]}
          />

          <section className="fp-card">
            <div className="fp-toolbar">
              <SearchInput value={search} onChange={setSearch} placeholder="Search by course code, name, or semester..." />
              <SegmentedControl<'all' | 'current' | 'upcoming'>
                value={statusFilter}
                onChange={setStatusFilter}
                options={[
                  { value: 'all', label: 'All', count: courses.length },
                  { value: 'current', label: 'Current', count: courses.filter((c) => c.status === 'current').length },
                  { value: 'upcoming', label: 'Upcoming', count: courses.filter((c) => c.status === 'upcoming').length }
                ]}
              />
            </div>

            {loading ? (
              <EmptyState icon={<GraduationCap size={19} />} title="Loading your courses..." message="Fetching courses assigned to your section." />
            ) : !filtered.length ? (
              <EmptyState
                icon={<GraduationCap size={19} />}
                title="No active courses right now"
                message="Courses assigned to your section by faculty will appear here while the semester is active."
              />
            ) : (
              <div className="fp-grid">
                {filtered.map((c) => (
                  <article key={c.id} className="fp-item clickable" onClick={() => openCourse(c)}>
                    <div className="fp-item-body">
                      <div className="fp-row-between">
                        <span className="fp-code">{c.code}</span>
                        <span className={`fp-pill ${c.status === 'current' ? 'green' : 'blue'}`}>
                          {c.status === 'current' ? 'Current' : 'Upcoming'}
                        </span>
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
                        <span><Gamepad2 size={12} style={{ verticalAlign: -2 }} /> <strong>{c.labs.length}</strong> Games</span>
                        <span><ClipboardList size={12} style={{ verticalAlign: -2 }} /> <strong>{c.tests.length}</strong> Tests</span>
                        <span><HeartHandshake size={12} style={{ verticalAlign: -2 }} /> <strong>{c.remedial_plans.length}</strong> Remedial</span>
                      </div>
                    </div>
                    <div className="fp-item-foot">
                      <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" style={{ flex: 1 }}>
                        Open Course
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {sectionVideos.length > 0 && (
            <section className="fp-card">
              <div className="fp-toolbar">
                <div>
                  <h2 className="fp-item-title">Video Lessons</h2>
                  <p className="fp-muted-text">Watch assigned lecture videos directly inside CampusReady — your watch time updates automatically.</p>
                </div>
                <span className="fp-pill">{sectionVideos.length} {sectionVideos.length === 1 ? 'video' : 'videos'}</span>
              </div>
              <div className="fp-grid">
                {sectionVideos.map((v) => {
                  const yt = extractYouTubeId(v.url);
                  const thumb = yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : null;
                  return (
                    <article key={v.id} className="fp-item clickable" style={{ overflow: 'hidden' }} onClick={() => setWatchingVideo(v)}>
                      <div
                        style={{
                          position: 'relative',
                          aspectRatio: '16 / 9',
                          background: thumb ? '#0f172a' : 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #1d4ed8 100%)',
                          overflow: 'hidden',
                          borderBottom: '1px solid var(--fp-line)'
                        }}
                      >
                        {thumb && <img src={thumb} alt={v.title} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />}
                        <div style={{ position: 'absolute', inset: 0, background: 'rgba(15,23,42,0.28)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <span style={{ width: 46, height: 46, borderRadius: '50%', background: 'rgba(255,255,255,0.95)', color: '#18181b', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 8px 24px rgba(0,0,0,0.3)' }}>
                            <Play size={19} fill="currentColor" style={{ marginLeft: 2 }} />
                          </span>
                        </div>
                        {v.course && (
                          <span style={{ position: 'absolute', top: 10, right: 10, padding: '3px 9px', borderRadius: 999, background: 'rgba(37,99,235,0.92)', color: '#fff', fontSize: 11, fontWeight: 600 }}>
                            {v.course.code}
                          </span>
                        )}
                      </div>
                      <div className="fp-item-body" style={{ gap: 10 }}>
                        <h3 className="fp-item-title" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                          {v.title}
                        </h3>
                        {v.description && (
                          <p className="fp-muted-text" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', margin: 0 }}>
                            {v.description}
                          </p>
                        )}
                        <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <div className="fp-row-between" style={{ fontSize: 12 }}>
                            <span style={{ fontWeight: 600 }}>
                              {v.my_progress.watched_sec > 0
                                ? `Watched ${formatWatchTime(v.my_progress.watched_sec)}${v.duration_sec > 0 ? ` / ${formatWatchTime(v.duration_sec)}` : ''}`
                                : 'Not watched yet'}
                            </span>
                            <span className={`fp-pill ${v.my_progress.completed ? 'green' : v.my_progress.pct > 0 ? 'accent' : ''}`}>
                              {v.my_progress.completed ? 'Completed' : `${v.my_progress.pct}%`}
                            </span>
                          </div>
                          <div style={{ height: 6, borderRadius: 999, background: '#e4e4e7', overflow: 'hidden' }}>
                            <div style={{ width: `${v.my_progress.pct}%`, height: '100%', background: v.my_progress.completed ? '#16a34a' : '#2563eb' }} />
                          </div>
                        </div>
                      </div>
                      <div className="fp-item-foot">
                        <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" style={{ flex: 1 }}>
                          <Play size={12} /> {v.my_progress.pct > 0 && !v.my_progress.completed ? 'Continue Watching' : 'Watch Lesson'}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}
        </>
      ) : (
        <>
          <div>
            <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => setPickedId(null)}>
              <ArrowLeft size={14} /> Back to My Courses
            </button>
          </div>

          <PageHeader
            badges={
              <>
                <span className="fp-code">{picked.code}</span>
                <span className={`fp-pill ${picked.status === 'current' ? 'green' : 'blue'}`}>
                  {picked.status === 'current' ? 'Current' : 'Upcoming'}
                </span>
                <span className="fp-pill">{picked.semester}</span>
                {picked.class && <span className="fp-pill"><Layers size={11} /> {picked.class.code}</span>}
              </>
            }
            title={picked.name}
            subtitle={
              <div className="fp-actions" style={{ marginTop: 4 }}>
                <span><Calendar size={13} style={{ verticalAlign: -2 }} /> {fmtDate(picked.start_date)} — {fmtDate(picked.end_date)}</span>
                {picked.description && <><span>·</span><span>{picked.description}</span></>}
              </div>
            }
            footer={
              <div className="fp-subtabs">
                {([
                  ['games', 'Games & Labs', Gamepad2, picked.labs.length],
                  ['tests', 'Tests & Marks', ClipboardList, picked.tests.length],
                  ['remedial', 'Remedial Plans', HeartHandshake, picked.remedial_plans.length],
                  ['syllabus', 'Syllabus', ListChecks, picked.syllabus?.length || 0],
                  ['videos', 'Videos', Video, picked.videos?.length || 0]
                ] as const).map(([key, label, Icon, count]) => (
                  <button key={key} type="button" className={`fp-subtab ${subTab === key ? 'active' : ''}`} onClick={() => setSubTab(key)}>
                    <Icon size={15} /> {label} <span className="fp-pill">{count}</span>
                  </button>
                ))}
              </div>
            }
          />

          {subTab === 'games' && (
            <section className="fp-card">
              <div className="fp-toolbar">
                <div>
                  <h2 className="fp-item-title">Assigned Games &amp; Labs</h2>
                  <p className="fp-muted-text">Interactive coding games published by your faculty for {picked.code}.</p>
                </div>
              </div>
              {!picked.labs.length ? (
                <EmptyState icon={<Gamepad2 size={19} />} title="No games assigned yet" message="Games and lab challenges published by faculty for this course will show up here." />
              ) : (
                <div className="fp-grid">
                  {picked.labs.map((g) => {
                    const [diffLabel, diffTone] = DIFF_MAP[g.difficulty] || ['Easy', 'green'];
                    const prog = g.my_progress;
                    return (
                      <article key={g.id} className="fp-item">
                        <div className="fp-item-body">
                          <div className="fp-row-between">
                            <span className="fp-pill blue"><Sparkles size={11} /> Robot Maze</span>
                            <span className={`fp-pill ${diffTone}`}>{diffLabel}</span>
                          </div>
                          <h4 className="fp-item-title">{g.title}</h4>
                          {g.description && <p className="fp-muted-text">{g.description}</p>}
                          <div className="fp-meta-tags">
                            {g.level_range && <span>{g.level_range}</span>}
                            {g.topic && <span>Topic: {g.topic}</span>}
                            {g.due_date && <span>Due: {fmtDate(g.due_date)}</span>}
                          </div>
                          {prog && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 4, padding: '8px 10px', borderRadius: 8, background: 'var(--fp-subtle)', border: '1px solid var(--fp-line-soft)' }}>
                              <div className="fp-row-between" style={{ fontSize: 12 }}>
                                <span><strong>{prog.cleared} / {prog.total}</strong> levels cleared ({prog.pct}%)</span>
                                <span className={`fp-pill ${prog.completed ? 'green' : prog.cleared > 0 ? 'blue' : ''}`}>
                                  {prog.completed ? 'Completed' : prog.cleared > 0 ? 'In Progress' : 'Not Started'}
                                </span>
                              </div>
                              <div className="bar">
                                <span style={{ width: `${Math.min(100, prog.pct)}%` }} />
                              </div>
                            </div>
                          )}
                        </div>
                        <div className="fp-item-foot">
                          <button
                            type="button"
                            className="fp-btn fp-btn-primary fp-btn-sm"
                            style={{ flex: 1 }}
                            onClick={onOpenMaze}
                          >
                            <Play size={13} /> {prog?.completed ? 'Replay Robot Maze' : 'Play Robot Maze'}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {subTab === 'tests' && (
            <section className="fp-card">
              <div className="fp-toolbar">
                <div>
                  <h2 className="fp-item-title">Course Tests &amp; Marks</h2>
                  <p className="fp-muted-text">Scheduled exams and your submitted scores for {picked.code}.</p>
                </div>
              </div>
              {!picked.tests.length ? (
                <EmptyState icon={<ClipboardList size={19} />} title="No tests scheduled yet" message="Tests assigned to this course will appear here." />
              ) : (
                <div className="fp-rows">
                  {picked.tests.map((t) => {
                    const isLive = t.status === 'live' || t.status === 'open' || t.status === 'in_progress';
                    const isDone = t.status === 'submitted';
                    return (
                      <div key={t.id} className="fp-row-item">
                        <div>
                          <div className="fp-actions">
                            <h4 className="fp-item-title">{t.title}</h4>
                            <span className={`fp-pill ${isLive || isDone ? 'green' : t.status === 'upcoming' ? 'blue' : ''}`}>
                              {isLive ? '● Live Now' : isDone ? 'Submitted' : t.status.toUpperCase()}
                            </span>
                          </div>
                          <div className="fp-muted-text" style={{ marginTop: 4 }}>
                            <Clock size={12} style={{ verticalAlign: -2 }} /> {t.duration_min} min · Opens {fmtDT(t.opens_at)} · Closes {fmtDT(t.closes_at)}
                          </div>
                        </div>
                        <div className="fp-actions">
                          {isLive ? (
                            <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => onEnterExam(t.id)}>
                              <ShieldCheck size={14} /> Enter Exam Room
                            </button>
                          ) : isDone ? (
                            <span className="fp-pill green">
                              <CheckCircle2 size={12} /> {t.score !== null && t.max_score !== null ? `Marks: ${t.score} / ${t.max_score}` : 'Submitted'}
                            </span>
                          ) : (
                            <span className="fp-pill">{t.status === 'upcoming' ? 'Upcoming' : 'Closed'}</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {subTab === 'remedial' && (
            <section className="fp-card">
              <div className="fp-toolbar">
                <div>
                  <h2 className="fp-item-title">Remedial Plans</h2>
                  <p className="fp-muted-text">Guided recovery steps assigned by your faculty for {picked.code}.</p>
                </div>
              </div>
              {!picked.remedial_plans.length ? (
                <EmptyState icon={<HeartHandshake size={19} />} title="No remedial plans assigned" message="You have no active remedial plans for this course." />
              ) : (
                <div className="fp-list" style={{ maxHeight: 'none', padding: 18 }}>
                  {picked.remedial_plans.map((p) => {
                    const prog = p.my_progress;
                    const locked = Boolean(prog && prog.required > 0 && !prog.unlocked);
                    return (
                    <article key={p.id} className="fp-item">
                      <div className="fp-item-body">
                        <div className="fp-row-between">
                          <div>
                            <div className="fp-actions">
                              <h4 className="fp-item-title">{p.title}</h4>
                              <span className={`fp-pill ${prog?.completed || p.status === 'completed' ? 'green' : locked ? 'amber' : 'blue'}`}>
                                {prog?.completed || p.status === 'completed'
                                  ? <><CheckCircle2 size={11} /> Completed</>
                                  : locked
                                    ? <><Lock size={11} /> Locked</>
                                    : 'Active'}
                              </span>
                            </div>
                            <div className="fp-muted-text" style={{ marginTop: 4 }}>
                              {[
                                (p.resolved_topic_name || p.target_topic) && `Topic: ${p.resolved_topic_name || p.target_topic}`,
                                p.due_date && `Target Date: ${fmtDate(p.due_date)}`,
                                `${p.action_items.filter((a) => a.done).length}/${p.action_items.length} steps completed`
                              ].filter(Boolean).join(' · ')}
                            </div>
                          </div>
                          {(p.resolved_topic_id || p.target_topic) && (
                            <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => launchTopicOrPractice(p.resolved_topic_id, p.target_topic)}>
                              <Play size={12} /> Practice {p.resolved_topic_name || 'Topic'}
                            </button>
                          )}
                        </div>
                        {prog && prog.required > 0 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 10px', borderRadius: 8, background: 'var(--fp-subtle)', border: '1px solid var(--fp-line-soft)' }}>
                            <div className="fp-row-between" style={{ fontSize: 12.5 }}>
                              <span>
                                <strong>{prog.solved} / {prog.required}</strong> required problems solved in {p.resolved_topic_name || p.target_topic} ({prog.pct}% · {prog.available} available)
                              </span>
                              <span className={`fp-pill ${prog.completed ? 'green' : 'amber'}`}>
                                {prog.completed ? <><CheckCircle2 size={11} /> Unlocked &amp; Completed</> : <><Lock size={11} /> Solve {prog.remaining} more to unlock</>}
                              </span>
                            </div>
                            <div className="bar">
                              <span style={{ width: `${Math.min(100, prog.pct)}%` }} />
                            </div>
                          </div>
                        )}
                        {p.description && <p className="fp-muted-text">{p.description}</p>}
                        {p.action_items.length > 0 && (
                          <div className="fp-checklist">
                            {p.action_items.map((it, idx) => (
                              <button
                                key={idx}
                                type="button"
                                disabled={locked}
                                title={locked ? `Solve ${prog?.remaining} more problem(s) in ${p.resolved_topic_name || p.target_topic} to unlock` : undefined}
                                className={`fp-check-btn ${it.done ? 'done' : ''}`}
                                style={locked ? { opacity: 0.65, cursor: 'not-allowed' } : undefined}
                                onClick={() => handleToggleStep(picked.id, p.id, idx, !it.done)}
                              >
                                {locked ? <Lock size={13} /> : it.done ? <CheckSquare size={14} /> : <Square size={14} />}
                                <span>{it.text}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </article>
                  );})}
                </div>
              )}
            </section>
          )}

          {subTab === 'syllabus' && (
            <section className="fp-card">
              <div className="fp-toolbar">
                <div>
                  <h2 className="fp-item-title">Course Syllabus</h2>
                  <p className="fp-muted-text">
                    Topics covered by your faculty for {picked.code}
                    {picked.syllabus_summary ? ` — ${picked.syllabus_summary.covered}/${picked.syllabus_summary.total} covered (${picked.syllabus_summary.pct}%)` : ''}.
                  </p>
                </div>
                {picked.syllabus_summary && (
                  <span className="fp-pill green">
                    {picked.syllabus_summary.covered}/{picked.syllabus_summary.total} Covered ({picked.syllabus_summary.pct}%)
                  </span>
                )}
              </div>
              {!(picked.syllabus && picked.syllabus.length) ? (
                <EmptyState icon={<ListChecks size={19} />} title="Syllabus not published yet" message="Once your faculty adds syllabus topics for this course, they will appear here." />
              ) : (
                <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {picked.syllabus.map((s) => (
                    <div
                      key={s.id}
                      className="fp-card"
                      style={{
                        padding: '12px 14px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        background: s.covered ? '#f0fdf4' : '#ffffff',
                        borderColor: s.covered ? '#bbf7d0' : 'var(--fp-line)'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                        {s.covered ? <CheckCircle2 size={17} color="#15803d" style={{ marginTop: 2, flexShrink: 0 }} /> : <Clock size={17} color="#a1a1aa" style={{ marginTop: 2, flexShrink: 0 }} />}
                        <div>
                          <div className="fp-actions" style={{ gap: 6 }}>
                            <span className="fp-pill">{s.unit}</span>
                            <strong style={{ fontSize: 14 }}>{s.title}</strong>
                            <span className={`fp-pill ${s.covered ? 'green' : ''}`}>
                              {s.covered ? `Covered${s.covered_at ? ` · ${fmtDate(s.covered_at)}` : ''}` : 'Upcoming'}
                            </span>
                          </div>
                          {s.description && <div className="fp-muted-text" style={{ marginTop: 4 }}>{s.description}</div>}
                        </div>
                      </div>
                      {s.topic_id && (
                        <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => launchTopicOrPractice(s.topic_id, s.title)}>
                          <Play size={12} /> Practice
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {subTab === 'videos' && (
            <section className="fp-card">
              <div className="fp-toolbar">
                <div>
                  <h2 className="fp-item-title">Video Lessons</h2>
                  <p className="fp-muted-text">Watch assigned lecture videos for {picked.code} directly here — progress tracks automatically as you watch.</p>
                </div>
              </div>
              {!(picked.videos && picked.videos.length) ? (
                <EmptyState icon={<Video size={19} />} title="No video lessons yet" message="Videos added by your faculty for this course will show up here." />
              ) : (
                <div className="fp-grid">
                  {picked.videos.map((v) => {
                    const yt = extractYouTubeId(v.url);
                    const thumb = yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : null;
                    return (
                      <article key={v.id} className="fp-item clickable" style={{ overflow: 'hidden' }} onClick={() => setWatchingVideo(v)}>
                        <div
                          style={{
                            position: 'relative',
                            aspectRatio: '16 / 9',
                            background: thumb ? '#0f172a' : 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #1d4ed8 100%)',
                            overflow: 'hidden',
                            borderBottom: '1px solid var(--fp-line)'
                          }}
                        >
                          {thumb && <img src={thumb} alt={v.title} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />}
                          <div style={{ position: 'absolute', inset: 0, background: 'rgba(15,23,42,0.28)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <span style={{ width: 46, height: 46, borderRadius: '50%', background: 'rgba(255,255,255,0.95)', color: '#18181b', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 8px 24px rgba(0,0,0,0.3)' }}>
                              <Play size={19} fill="currentColor" style={{ marginLeft: 2 }} />
                            </span>
                          </div>
                        </div>
                        <div className="fp-item-body" style={{ gap: 10 }}>
                          <h3 className="fp-item-title" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                            {v.title}
                          </h3>
                          {v.description && (
                            <p className="fp-muted-text" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', margin: 0 }}>
                              {v.description}
                            </p>
                          )}
                          <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <div className="fp-row-between" style={{ fontSize: 12 }}>
                              <span style={{ fontWeight: 600 }}>
                                {v.my_progress.watched_sec > 0
                                  ? `Watched ${formatWatchTime(v.my_progress.watched_sec)}${v.duration_sec > 0 ? ` / ${formatWatchTime(v.duration_sec)}` : ''}`
                                  : 'Not watched yet'}
                              </span>
                              <span className={`fp-pill ${v.my_progress.completed ? 'green' : v.my_progress.pct > 0 ? 'accent' : ''}`}>
                                {v.my_progress.completed ? 'Completed' : `${v.my_progress.pct}%`}
                              </span>
                            </div>
                            <div style={{ height: 6, borderRadius: 999, background: '#e4e4e7', overflow: 'hidden' }}>
                              <div style={{ width: `${v.my_progress.pct}%`, height: '100%', background: v.my_progress.completed ? '#16a34a' : '#2563eb' }} />
                            </div>
                          </div>
                        </div>
                        <div className="fp-item-foot">
                          <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" style={{ flex: 1 }}>
                            <Play size={12} /> {v.my_progress.pct > 0 && !v.my_progress.completed ? 'Continue Watching' : 'Watch Lesson'}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </>
      )}

      {watchingVideo && (
        <Modal
          title={watchingVideo.title}
          subtitle="Playing inside CampusReady · Watch progress is tracked automatically in real time."
          wide
          onClose={() => setWatchingVideo(null)}
        >
          <VideoLessonPlayer video={watchingVideo} onProgressSaved={handleVideoProgressSaved} />
        </Modal>
      )}
    </div>
  );
};
