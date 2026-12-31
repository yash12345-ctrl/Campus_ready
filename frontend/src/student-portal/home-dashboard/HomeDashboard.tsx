import React, { useState, useEffect } from 'react';
import './HomeDashboard.css';
import { User, Progress, Topic, Question, Track, LeaderboardEntry, Exam, DailyStatus } from '../../types';
import { apiRequest } from '../../api/client';
import { ArrowRight, ArrowUpRight, Calendar, Check, ChevronLeft, ChevronRight, CircleCheck, Clock, Flame, LayoutGrid, Megaphone, Pin, Sparkles, Trophy, X, Zap } from 'lucide-react';

interface HomeDashboardProps {
  user: User;
  progress: Progress;
  topics: Topic[];
  questions: Question[];
  tracks?: Track[];
  dailyQuestion?: Question;
  dailyStatus?: DailyStatus | null;
  initialLoading?: boolean;
  initialLeaderboard?: { top: LeaderboardEntry[]; me: LeaderboardEntry | null; online: number } | null;
  initialExams?: Exam[] | null;
  onSelectTopic: (topicId: string) => void;
  onSelectQuestion: (questionId: string) => void;
  onNavigate: (tab: string) => void;
}

const XP_PER_LEVEL = 70;
const LEVEL_NAMES = ['Beginner', 'Explorer', 'Scholar', 'Master', 'Grandmaster'];

const difficulty = (level?: number) =>
  level === 3 ? { label: 'Hard', cls: 'hard' } : level === 2 ? { label: 'Medium', cls: 'medium' } : { label: 'Easy', cls: 'easy' };

const TRACK_COLORS = ['#2b4acb', '#0d9488', '#c2410c', '#7c3aed', '#be185d'];
const AVATAR_TINTS = [
  ['#e8edff', '#2b4acb'],
  ['#e0f5f1', '#0f766e'],
  ['#fdeee4', '#c2410c'],
  ['#f1ebfe', '#6d28d9'],
  ['#fde8f1', '#be185d']
];
const tintFor = (name: string) => AVATAR_TINTS[(name.charCodeAt(0) || 0) % AVATAR_TINTS.length];

const greeting = () => {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
};

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  user,
  progress,
  topics,
  questions,
  tracks = [],
  dailyQuestion,
  dailyStatus = null,
  initialLoading = false,
  initialLeaderboard = null,
  initialExams = null,
  onSelectQuestion,
  onNavigate
}) => {
  const [leaderboardTop, setLeaderboardTop] = useState<LeaderboardEntry[]>(
    () => initialLeaderboard?.top?.slice(0, 5) || []
  );
  const [onlineCount, setOnlineCount] = useState<number>(
    () => Math.max(1, initialLeaderboard?.online || 1)
  );
  const [userRank, setUserRank] = useState<number | null>(
    () => initialLeaderboard?.me?.rank ?? null
  );
  const [upcomingExams, setUpcomingExams] = useState<Exam[]>(
    () => initialExams?.slice(0, 3) || []
  );
  const [announcements, setAnnouncements] = useState<
    { id: number; title: string; body: string; pinned: boolean; created_at: string; updated_at?: string; class_code?: string | null; author?: { name: string } | null }[]
  >([]);
  const [popupIdx, setPopupIdx] = useState<number | null>(null);
  const [seenKeys, setSeenKeys] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(`cr_seen_announcements_${user.reg_no}`);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [nextResetLabel, setNextResetLabel] = useState<string>('');

  const annKey = (a: { id: number; created_at: string; updated_at?: string }) =>
    `${a.id}:${a.updated_at || a.created_at}`;

  const markAnnouncementSeen = (key: string) => {
    setSeenKeys((prev) => {
      if (prev.includes(key)) return prev;
      const next = [...prev.slice(-49), key];
      try {
        localStorage.setItem(`cr_seen_announcements_${user.reg_no}`, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  useEffect(() => {
    let active = true;
    apiRequest<{ announcements: any[] }>('/student/announcements')
      .then((res) => {
        if (!active || !Array.isArray(res?.announcements)) return;
        const list = res.announcements.slice(0, 10);
        setAnnouncements(list);
        // Auto-open pop-up for the first unseen announcement
        let stored: string[] = [];
        try {
          const raw = localStorage.getItem(`cr_seen_announcements_${user.reg_no}`);
          stored = raw ? JSON.parse(raw) : [];
        } catch {
          stored = [];
        }
        const firstUnseen = list.findIndex((a: any) => !stored.includes(`${a.id}:${a.updated_at || a.created_at}`));
        if (firstUnseen >= 0) {
          setPopupIdx(firstUnseen);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [user.reg_no]);

  useEffect(() => {
    if (initialLeaderboard) {
      setLeaderboardTop((initialLeaderboard.top || []).slice(0, 5));
      if (initialLeaderboard.me?.rank) setUserRank(initialLeaderboard.me.rank);
      if (typeof initialLeaderboard.online === 'number') {
        setOnlineCount(Math.max(1, initialLeaderboard.online));
      }
    }
  }, [initialLeaderboard]);

  useEffect(() => {
    if (initialExams) {
      setUpcomingExams(initialExams.slice(0, 3));
    }
  }, [initialExams]);

  useEffect(() => {
    const computeCountdown = () => {
      const now = new Date();
      const nextMidnight = new Date(now);
      nextMidnight.setHours(24, 0, 0, 0);
      const diffMs = Math.max(0, nextMidnight.getTime() - now.getTime());
      const hrs = Math.floor(diffMs / 3600000);
      const mins = Math.floor((diffMs % 3600000) / 60000);
      setNextResetLabel(`${hrs}h ${String(mins).padStart(2, '0')}m`);
    };
    computeCountdown();
    const timer = setInterval(computeCountdown, 60000);
    return () => clearInterval(timer);
  }, []);

  // Only fetch /leaderboard and /exams here if parent didn't already bootstrap them
  useEffect(() => {
    if (initialLoading || (initialLeaderboard !== null && initialExams !== null)) {
      return;
    }
    let mounted = true;
    async function loadAuxData() {
      const [boardRes, examsRes] = await Promise.allSettled([
        initialLeaderboard === null
          ? apiRequest<{ top: LeaderboardEntry[]; me: LeaderboardEntry | null; online: number }>('/leaderboard')
          : Promise.resolve(null),
        initialExams === null ? apiRequest<Exam[]>('/exams') : Promise.resolve(null)
      ]);
      if (!mounted) return;

      if (boardRes.status === 'fulfilled' && boardRes.value) {
        const boardData = boardRes.value;
        if (boardData.top) setLeaderboardTop(boardData.top.slice(0, 5));
        if (boardData.me?.rank) setUserRank(boardData.me.rank);
        if (typeof boardData.online === 'number') setOnlineCount(Math.max(1, boardData.online));
      }

      if (examsRes.status === 'fulfilled' && Array.isArray(examsRes.value)) {
        setUpcomingExams(examsRes.value.slice(0, 3));
      }
    }
    void loadAuxData();
    return () => {
      mounted = false;
    };
  }, [initialLoading, initialLeaderboard, initialExams]);

  const showSkeleton = initialLoading && questions.length === 0;

  // Metrics
  const solvedCount = progress.completed.length;
  const totalCount = questions.length;
  const progressPct = totalCount ? Math.round((solvedCount / totalCount) * 100) : 0;

  const levelIndex = Math.floor(progress.xp / XP_PER_LEVEL);
  const currentLevel = levelIndex + 1;
  const levelTitle = LEVEL_NAMES[Math.min(levelIndex, LEVEL_NAMES.length - 1)];
  const nextLevelName = LEVEL_NAMES[Math.min(levelIndex + 1, LEVEL_NAMES.length - 1)];
  const xpInLevel = progress.xp % XP_PER_LEVEL;
  const xpToNext = XP_PER_LEVEL - xpInLevel;
  const levelPct = Math.round((xpInLevel / XP_PER_LEVEL) * 100);

  const activeDaily = dailyQuestion || questions.find((q) => q.type === 'code') || questions[0];
  const todayIsoLocal = new Date().toLocaleDateString('en-CA');
  const dailyDateTag = `daily-${dailyStatus?.date || todayIsoLocal}`;
  const isDailyCompleted = Boolean(
    dailyStatus?.completedToday || (progress.completed || []).includes(dailyDateTag)
  );
  const dailyBonusXp = dailyStatus?.bonusXp ?? 15;
  const activeStreak = dailyStatus ? Math.max(dailyStatus.streak, progress.streak) : progress.streak;
  const weekHistory = dailyStatus?.weekHistory || [];
  const nextUnsolved =
    questions.find((q) => !progress.completed.includes(q.id) && q.id !== activeDaily?.id) || questions[0];

  const facultyChallenges = questions
    .filter((q) => q.custom === true || q.class_id !== null || q.topic === 'custom')
    .slice(0, 5);
  const assignedItems =
    facultyChallenges.length > 0
      ? facultyChallenges
      : questions.filter((q) => q.type === 'code' && q.id !== activeDaily?.id).slice(0, 4);

  const todayLabel = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date());

  const activeTracks =
    tracks.length > 0
      ? tracks
      : [
          { id: 'programming', name: 'Programming', icon: '' },
          { id: 'aptitude', name: 'Aptitude', icon: '' },
          { id: 'technical', name: 'Technical / IT', icon: '' }
        ];

  const topicName = (id?: string) => topics.find((t) => t.id === id)?.name || id || '';
  const dailyDiff = difficulty(activeDaily?.level);
  const nextDiff = difficulty(nextUnsolved?.level);
  const firstName = (user.display_name || user.reg_no).split(' ')[0];

  return (
    <div className="hd">
      {/* Page header */}
      <header className="hd-header">
        <div className="hd-header-pattern" aria-hidden="true" />
        <div className="hd-header-glow" aria-hidden="true" />

        <div className="hd-header-text">
          <div className="hd-eyebrow-row">
            <span className="hd-eyebrow-pill">
              <Calendar size={12} strokeWidth={2.2} />
              <span>{todayLabel}</span>
            </span>
            <span className="hd-eyebrow-live">
              <span className="hd-live-dot" aria-hidden="true" />
              <span>
                {onlineCount} {onlineCount === 1 ? 'peer' : 'peers'} practicing
              </span>
            </span>
          </div>

          <h1 className="hd-title">
            {greeting()}, <span>{firstName}</span>
          </h1>
          <p className="hd-subtitle">
            Only <strong>{xpToNext} XP</strong> away from reaching <strong>{nextLevelName}</strong>.
            <span className="hd-subtitle-extra"> Pick up where you left off or explore new topics.</span>
          </p>

          <div className="hd-header-actions">
            <button
              className="hd-btn hd-btn-light"
              onClick={() => (nextUnsolved ? onSelectQuestion(nextUnsolved.id) : onNavigate('practice-topics'))}
            >
              <span>Continue practice</span>
              <ArrowRight size={15} strokeWidth={2.2} className="hd-btn-arrow" />
            </button>
            <button className="hd-btn hd-btn-ghost-dark" onClick={() => onNavigate('practice-topics')}>
              <LayoutGrid size={14} strokeWidth={2} />
              <span>Browse problems</span>
            </button>
          </div>
        </div>

        <div className="hd-level-card" aria-label={`Level ${currentLevel} ${levelTitle} progress`}>
          <div className="hd-level-card-head">
            <div className="hd-level-badge">
              <span className="hd-level-emblem">
                <Sparkles size={15} strokeWidth={2.2} />
              </span>
              <div className="hd-level-meta">
                <span className="hd-level-kicker">Current Rank</span>
                <strong className="hd-level-name">
                  Level {currentLevel} · {levelTitle}
                </strong>
              </div>
            </div>
            <span className="hd-level-xp">
              {xpInLevel}
              <span> / {XP_PER_LEVEL} XP</span>
            </span>
          </div>

          <div
            className="hd-level-bar"
            role="progressbar"
            aria-valuenow={levelPct}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <span style={{ width: `${Math.max(4, levelPct)}%` }} />
          </div>

          <div className="hd-level-card-foot">
            <span className="hd-level-tag">Lv {currentLevel}</span>
            <span className="hd-level-remaining">
              {xpToNext} XP to {nextLevelName}
            </span>
            <span className="hd-level-tag hd-level-next">Lv {currentLevel + 1}</span>
          </div>
        </div>
      </header>

      {/* Stats strip */}
      <section className="hd-stats" aria-label="Your statistics">
        <div className="hd-stat hd-stat-blue">
          <span className="hd-stat-label"><span className="hd-stat-ico"><CircleCheck size={13} strokeWidth={2.2} /></span>Problems solved</span>
          {showSkeleton ? (
            <>
              <span className="hd-skel hd-skel-val" />
              <span className="hd-skel hd-skel-bar" />
              <span className="hd-skel hd-skel-sub" />
            </>
          ) : (
            <>
              <span className="hd-stat-value">
                {solvedCount}
                <span className="hd-stat-unit">/ {totalCount}</span>
              </span>
              <div className="hd-meter">
                <span style={{ width: `${progressPct}%` }} />
              </div>
              <span className="hd-stat-foot">{progressPct}% of question bank</span>
            </>
          )}
        </div>

        <div className="hd-stat hd-stat-violet">
          <span className="hd-stat-label"><span className="hd-stat-ico"><Zap size={13} strokeWidth={2.2} /></span>Experience</span>
          {showSkeleton ? (
            <>
              <span className="hd-skel hd-skel-val" />
              <span className="hd-skel hd-skel-bar" />
              <span className="hd-skel hd-skel-sub" />
            </>
          ) : (
            <>
              <span className="hd-stat-value">
                {progress.xp}
                <span className="hd-stat-unit">XP</span>
              </span>
              <div className="hd-meter">
                <span style={{ width: `${levelPct}%` }} />
              </div>
              <span className="hd-stat-foot">
                {xpInLevel} / {XP_PER_LEVEL} to Level {currentLevel + 1}
              </span>
            </>
          )}
        </div>

        <div className="hd-stat hd-stat-amber">
          <span className="hd-stat-label"><span className="hd-stat-ico"><Flame size={13} strokeWidth={2.2} /></span>Current streak</span>
          {showSkeleton ? (
            <>
              <span className="hd-skel hd-skel-val" />
              <span className="hd-skel hd-skel-sub" />
            </>
          ) : (
            <>
              <span className="hd-stat-value">
                {activeStreak}
                <span className="hd-stat-unit">{activeStreak === 1 ? 'day' : 'days'}</span>
              </span>
              <span className="hd-stat-foot hd-stat-foot-spaced">
                {isDailyCompleted
                  ? "Today's streak challenge completed"
                  : 'Solve today’s daily challenge to extend streak'}
              </span>
            </>
          )}
        </div>

        <div className="hd-stat hd-stat-teal">
          <span className="hd-stat-label"><span className="hd-stat-ico"><Trophy size={13} strokeWidth={2.2} /></span>Class rank</span>
          {showSkeleton ? (
            <>
              <span className="hd-skel hd-skel-val" />
              <span className="hd-skel hd-skel-sub" />
            </>
          ) : (
            <>
              <span className="hd-stat-value">{userRank ? `#${userRank}` : '—'}</span>
              <button className="hd-stat-foot hd-stat-foot-spaced hd-link" onClick={() => onNavigate('leaderboard')}>
                View leaderboard
              </button>
            </>
          )}
        </div>
      </section>

      <div className="hd-grid">
        {/* Main column */}
        <div className="hd-main">
          <section className="hd-panel">
            <div className="hd-panel-head">
              <h2>Today</h2>

              <div className="hd-streak-head">
                {weekHistory.length > 0 && (
                  <div className="hd-week-strip" aria-label="Last 7 days daily streak">
                    {weekHistory.map((d) => (
                      <span
                        key={d.date}
                        className={`hd-week-day ${d.completed ? 'done' : ''} ${d.isToday ? 'today' : ''}`}
                        title={`${d.date}: ${d.completed ? 'Completed' : d.isToday ? 'Pending today' : 'Missed'}`}
                      >
                        {d.completed ? <Check size={10} strokeWidth={3} /> : d.label.slice(0, 1)}
                      </span>
                    ))}
                  </div>
                )}
                <span className={`hd-streak-badge ${isDailyCompleted ? 'done' : ''}`}>
                  <Flame size={12} strokeWidth={2.3} />
                  <span>{activeStreak}d streak</span>
                </span>
              </div>
            </div>

            <div className="hd-today">
              {showSkeleton ? (
                <>
                  <article className="hd-task hd-task-featured">
                    <span className="hd-skel hd-skel-sm" />
                    <span className="hd-skel hd-skel-title" />
                    <span className="hd-skel hd-skel-line" />
                    <span className="hd-skel hd-skel-line short" />
                  </article>
                  <article className="hd-task">
                    <span className="hd-skel hd-skel-sm" />
                    <span className="hd-skel hd-skel-title" />
                    <span className="hd-skel hd-skel-line" />
                    <span className="hd-skel hd-skel-line short" />
                  </article>
                </>
              ) : (
                <>
                  {activeDaily && (
                    isDailyCompleted ? (
                      <article className="hd-task hd-task-completed">
                        <div className="hd-task-meta">
                          <span className="hd-task-kind hd-daily-done-label">
                            <CircleCheck size={14} strokeWidth={2.3} />
                            <span>Today&apos;s streak completed</span>
                          </span>
                          <span className="hd-daily-reset">
                            <Clock size={12} />
                            <span>Next in {nextResetLabel || 'tomorrow'}</span>
                          </span>
                        </div>

                        <h3 className="hd-task-title">Today&apos;s streak question is over!</h3>
                        <p className="hd-task-desc">
                          You solved <strong>{activeDaily.title}</strong> and secured your{' '}
                          <strong>{activeStreak}-day streak</strong> (+{dailyBonusXp} bonus XP). A fresh random question unlocks tomorrow.
                        </p>

                        <div className="hd-task-foot">
                          <span className="hd-task-info">
                            {topicName(activeDaily.topic)} · Completed today
                          </span>
                          <button
                            className="hd-btn hd-btn-secondary hd-btn-sm"
                            onClick={() => onSelectQuestion(activeDaily.id)}
                            id="btn-solve-daily"
                          >
                            Review
                          </button>
                        </div>
                      </article>
                    ) : (
                      <article className="hd-task hd-task-featured">
                        <div className="hd-task-meta">
                          <span className="hd-task-kind">
                            Daily streak challenge · +{dailyBonusXp} XP bonus
                          </span>
                          <span className={`hd-diff ${dailyDiff.cls}`}>{dailyDiff.label}</span>
                        </div>
                        <h3 className="hd-task-title">{activeDaily.title}</h3>
                        <p className="hd-task-desc">{activeDaily.statement || activeDaily.q || activeDaily.preview}</p>
                        <div className="hd-task-foot">
                          <span className="hd-task-info">
                            {topicName(activeDaily.topic)} · {activeDaily.type === 'mcq' ? 'MCQ' : 'Coding'} · +{activeDaily.xp || 20} XP
                          </span>
                          <button className="hd-btn hd-btn-primary hd-btn-sm" onClick={() => onSelectQuestion(activeDaily.id)} id="btn-solve-daily">
                            Solve
                          </button>
                        </div>
                      </article>
                    )
                  )}

                  {nextUnsolved && (
                    <article className="hd-task">
                      <div className="hd-task-meta">
                        <span className="hd-task-kind">Up next in your path</span>
                        <span className={`hd-diff ${nextDiff.cls}`}>{nextDiff.label}</span>
                      </div>
                      <h3 className="hd-task-title">{nextUnsolved.title}</h3>
                      <p className="hd-task-desc">{nextUnsolved.statement || nextUnsolved.q || nextUnsolved.preview || topicName(nextUnsolved.topic)}</p>
                      <div className="hd-task-foot">
                        <span className="hd-task-info">
                          {topicName(nextUnsolved.topic)} · {nextUnsolved.type === 'mcq' ? 'MCQ' : 'Coding'} · +{nextUnsolved.xp || 10} XP
                        </span>
                        <button className="hd-btn hd-btn-primary hd-btn-sm" onClick={() => onSelectQuestion(nextUnsolved.id)} id="btn-continue-path">
                          Continue
                        </button>
                      </div>
                    </article>
                  )}
                </>
              )}
            </div>
          </section>

          <section className="hd-panel">
            <div className="hd-panel-head">
              <h2>Assigned by faculty</h2>
              <button className="hd-link" onClick={() => onNavigate('practice-topics')}>
                View all
              </button>
            </div>

            {showSkeleton ? (
              <div className="hd-skel-list">
                {[0, 1, 2, 3].map((k) => (
                  <div key={k} className="hd-skel-row">
                    <span className="hd-skel hd-skel-dot" />
                    <span className="hd-skel hd-skel-line" />
                    <span className="hd-skel hd-skel-pill" />
                  </div>
                ))}
              </div>
            ) : assignedItems.length === 0 ? (
              <p className="hd-empty">No assignments right now.</p>
            ) : (
              <table className="hd-table">
                <thead>
                  <tr>
                    <th className="hd-col-status">Status</th>
                    <th>Problem</th>
                    <th className="hd-col-hide">Topic</th>
                    <th>Difficulty</th>
                    <th className="hd-col-num">XP</th>
                    <th className="hd-col-arrow" aria-label="Open" />
                  </tr>
                </thead>
                <tbody>
                  {assignedItems.map((item) => {
                    const solved = progress.completed.includes(item.id);
                    const d = difficulty(item.level);
                    return (
                      <tr key={item.id} onClick={() => onSelectQuestion(item.id)}>
                        <td className="hd-col-status">
                          <span className={`hd-status-chip ${solved ? 'done' : 'todo'}`}>
                            {solved ? (
                              <>
                                <Check size={11} strokeWidth={2.5} aria-hidden="true" />
                                <span>Done</span>
                              </>
                            ) : (
                              <span>Todo</span>
                            )}
                          </span>
                        </td>
                        <td className="hd-cell-title">{item.title}</td>
                        <td className="hd-col-hide hd-cell-muted">{topicName(item.topic)}</td>
                        <td>
                          <span className={`hd-diff ${d.cls}`}>{d.label}</span>
                        </td>
                        <td className="hd-col-num hd-cell-muted">{item.xp || 10}</td>
                        <td className="hd-col-arrow">
                          <ChevronRight size={15} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </section>
        </div>

        {/* Side column */}
        <aside className="hd-side">
          <section className="hd-panel">
            <div className="hd-panel-head">
              <h2>Leaderboard</h2>
              <span className="hd-online">
                <span className="hd-online-dot" />
                {onlineCount} online
              </span>
            </div>

            {showSkeleton ? (
              <div className="hd-skel-list">
                {[0, 1, 2, 3, 4].map((k) => (
                  <div key={k} className="hd-skel-row">
                    <span className="hd-skel hd-skel-dot" />
                    <span className="hd-skel hd-skel-line" />
                    <span className="hd-skel hd-skel-pill" />
                  </div>
                ))}
              </div>
            ) : leaderboardTop.length === 0 ? (
              <p className="hd-empty">No rankings yet.</p>
            ) : (
              <ol className="hd-board">
                {leaderboardTop.map((entry, i) => {
                  const isMe = entry.reg_no === user.reg_no;
                  return (
                    <li key={entry.reg_no || i} className={isMe ? 'me' : ''}>
                      <span className={`hd-board-rank r${i + 1}`}>{i + 1}</span>
                      <span
                        className="hd-board-avatar"
                        style={{ background: tintFor(entry.name || 'S')[0], color: tintFor(entry.name || 'S')[1] }}
                      >
                        {(entry.name || 'S').charAt(0).toUpperCase()}
                      </span>
                      <span className="hd-board-name" title={entry.name}>
                        {entry.name || entry.reg_no}
                        {isMe && <span className="hd-you">You</span>}
                      </span>
                      <span className="hd-board-xp">{entry.xp}</span>
                    </li>
                  );
                })}
              </ol>
            )}

            <button className="hd-panel-foot" onClick={() => onNavigate('leaderboard')}>
              Full leaderboard
              <ArrowUpRight size={13} />
            </button>
          </section>

          {announcements.length > 0 && (
            <section className="hd-panel">
              <div className="hd-panel-head">
                <h2 style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Megaphone size={14} /> Announcements
                </h2>
                <button
                  type="button"
                  className="hd-link"
                  onClick={() => setPopupIdx(0)}
                >
                  Open
                </button>
              </div>
              <ul className="hd-events">
                {announcements.slice(0, 4).map((a, idx) => {
                  const isUnseen = !seenKeys.includes(annKey(a));
                  return (
                    <li
                      key={a.id}
                      onClick={() => setPopupIdx(idx)}
                      style={{ alignItems: 'flex-start' }}
                    >
                      <div className="hd-event-body">
                        <span className="hd-event-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          {isUnseen && <span className="hd-ann-unread-dot" />}
                          {a.pinned && <Pin size={11} color="#2563eb" />}
                          {a.title}
                        </span>
                        <span className="hd-event-sub hd-ann-preview">{a.body}</span>
                      </div>
                      <ChevronRight size={15} className="hd-event-arrow" />
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <section className="hd-panel">
            <div className="hd-panel-head">
              <h2>Upcoming</h2>
            </div>

            {showSkeleton ? (
              <div className="hd-skel-list">
                {[0, 1].map((k) => (
                  <div key={k} className="hd-skel-row">
                    <span className="hd-skel hd-skel-dot" />
                    <span className="hd-skel hd-skel-line" />
                  </div>
                ))}
              </div>
            ) : upcomingExams.length === 0 ? (
              <p className="hd-empty">Nothing scheduled.</p>
            ) : (
              <ul className="hd-events">
                {upcomingExams.map((exam) => {
                  const d = new Date(exam.opens_at);
                  return (
                    <li key={exam.id} onClick={() => onNavigate('student-exam')}>
                      <div className="hd-date">
                        <span className="hd-date-m">{d.toLocaleString('en-US', { month: 'short' })}</span>
                        <span className="hd-date-d">{d.getDate()}</span>
                      </div>
                      <div className="hd-event-body">
                        <span className="hd-event-title">{exam.title}</span>
                        <span className="hd-event-sub">
                          {d.toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' })}
                          {exam.duration_min ? ` · ${exam.duration_min} min` : ''}
                        </span>
                      </div>
                      <ChevronRight size={15} className="hd-event-arrow" />
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="hd-panel">
            <div className="hd-panel-head">
              <h2>Tracks</h2>
            </div>

            <ul className="hd-tracks">
              {activeTracks.map((trk, ti) => {
                const color = TRACK_COLORS[ti % TRACK_COLORS.length];
                const trackTopicIds = topics.filter((t) => t.track === trk.id).map((t) => t.id);
                const trackQuestions = questions.filter(
                  (q) => trackTopicIds.includes(q.topic) || (trk.id === 'programming' && !trackTopicIds.length)
                );
                const done = trackQuestions.filter((q) => progress.completed.includes(q.id)).length;
                const total = trackQuestions.length;
                const pct = total ? Math.round((done / total) * 100) : 0;

                return (
                  <li key={trk.id} onClick={() => onNavigate('practice-topics')}>
                    <div className="hd-track-row">
                      <span className="hd-track-name">
                        <span className="hd-track-dot" style={{ background: color }} />
                        {trk.name}
                      </span>
                      <span className="hd-track-count">
                        {done}
                        <span>/{total}</span>
                      </span>
                    </div>
                    <div className="hd-meter hd-meter-thin">
                      <span style={{ width: `${pct}%`, background: color }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </aside>
      </div>

      {popupIdx !== null && announcements[popupIdx] && (() => {
        const activeAnn = announcements[popupIdx];
        const totalAnn = announcements.length;
        const handleAcknowledge = () => {
          const curKey = annKey(activeAnn);
          markAnnouncementSeen(curKey);
          const nextUnseen = announcements.findIndex(
            (a, i) => i !== popupIdx && !seenKeys.includes(annKey(a)) && annKey(a) !== curKey
          );
          if (nextUnseen >= 0) {
            setPopupIdx(nextUnseen);
          } else {
            setPopupIdx(null);
          }
        };
        const handleClose = () => {
          markAnnouncementSeen(annKey(activeAnn));
          setPopupIdx(null);
        };
        const authorName = activeAnn.author?.name || 'Faculty';
        const authorInitials = authorName
          .replace(/^(Dr\.|Prof\.|Mr\.|Ms\.|Mrs\.)\s+/i, '')
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w[0]?.toUpperCase() || '')
          .join('') || 'F';
        return (
          <div className="hd-ann-backdrop" onClick={handleClose} role="dialog" aria-modal="true" aria-labelledby="hd-ann-title">
            <div className="hd-ann-modal" onClick={(e) => e.stopPropagation()}>
              <div className="hd-ann-modal-top">
                <div className="hd-ann-modal-tags">
                  <span className="hd-ann-modal-ico"><Megaphone size={15} /></span>
                  <span className={`hd-ann-badge ${activeAnn.pinned ? 'pinned' : ''}`}>
                    {activeAnn.pinned && <Pin size={11} />}
                    {activeAnn.pinned ? 'Pinned Announcement' : 'Announcement'}
                  </span>
                  {totalAnn > 1 && (
                    <span className="hd-ann-count">{popupIdx + 1} / {totalAnn}</span>
                  )}
                </div>
                <button type="button" className="hd-ann-modal-close" onClick={handleClose} aria-label="Close announcement">
                  <X size={16} />
                </button>
              </div>

              <div className="hd-ann-modal-body">
                <h3 id="hd-ann-title" className="hd-ann-modal-title">{activeAnn.title}</h3>

                <div className="hd-ann-modal-author">
                  <span className="hd-ann-avatar">{authorInitials}</span>
                  <div className="hd-ann-author-text">
                    <strong>{authorName}</strong>
                    {activeAnn.created_at && (
                      <span>
                        {new Date(activeAnn.created_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                      </span>
                    )}
                  </div>
                </div>

                <div className="hd-ann-modal-divider" />

                <div className="hd-ann-modal-content">{activeAnn.body}</div>
              </div>

              <div className="hd-ann-modal-foot">
                <div className="hd-ann-modal-nav">
                  {totalAnn > 1 ? (
                    <>
                      <button
                        type="button"
                        className="hd-ann-btn secondary"
                        disabled={popupIdx === 0}
                        onClick={() => {
                          markAnnouncementSeen(annKey(activeAnn));
                          setPopupIdx((i) => (i !== null && i > 0 ? i - 1 : i));
                        }}
                      >
                        <ChevronLeft size={14} /> Previous
                      </button>
                      <button
                        type="button"
                        className="hd-ann-btn secondary"
                        disabled={popupIdx >= totalAnn - 1}
                        onClick={() => {
                          markAnnouncementSeen(annKey(activeAnn));
                          setPopupIdx((i) => (i !== null && i < totalAnn - 1 ? i + 1 : i));
                        }}
                      >
                        Next <ChevronRight size={14} />
                      </button>
                    </>
                  ) : (
                    <span className="hd-ann-foot-hint">Saved in your Announcements panel</span>
                  )}
                </div>
                <button type="button" className="hd-ann-btn primary" onClick={handleAcknowledge}>
                  <Check size={14} /> Got it
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
