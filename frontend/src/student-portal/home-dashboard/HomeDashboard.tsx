import React, { useState, useEffect } from 'react';
import './HomeDashboard.css';
import { User, Progress, Topic, Question, Track, LeaderboardEntry, Exam } from '../../types';
import { apiRequest } from '../../api/client';
import { ArrowRight, ArrowUpRight, Check, ChevronRight, CircleCheck, Zap, Flame, Trophy } from 'lucide-react';

interface HomeDashboardProps {
  user: User;
  progress: Progress;
  topics: Topic[];
  questions: Question[];
  tracks?: Track[];
  dailyQuestion?: Question;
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
  onSelectQuestion,
  onNavigate
}) => {
  const [leaderboardTop, setLeaderboardTop] = useState<LeaderboardEntry[]>([]);
  const [onlineCount, setOnlineCount] = useState<number>(1);
  const [userRank, setUserRank] = useState<number | null>(null);
  const [upcomingExams, setUpcomingExams] = useState<Exam[]>([]);

  useEffect(() => {
    async function loadAuxData() {
      try {
        const boardData = await apiRequest<{ top: LeaderboardEntry[]; me: LeaderboardEntry | null; online: number }>('/leaderboard');
        if (boardData?.top) setLeaderboardTop(boardData.top.slice(0, 5));
        if (boardData?.me?.rank) setUserRank(boardData.me.rank);
        if (typeof boardData?.online === 'number') setOnlineCount(Math.max(1, boardData.online));
      } catch (err) {
        console.warn('Leaderboard preview fetch failed:', err);
      }

      try {
        const examsData = await apiRequest<Exam[]>('/exams');
        if (Array.isArray(examsData)) setUpcomingExams(examsData.slice(0, 3));
      } catch (err) {
        console.warn('Upcoming exams fetch failed:', err);
      }
    }
    loadAuxData();
  }, []);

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
        <div className="hd-header-text">
          <p className="hd-eyebrow">{todayLabel}</p>
          <h1 className="hd-title">
            {greeting()}, {firstName}
          </h1>
          <p className="hd-subtitle">
            Level {currentLevel} · {levelTitle}. {xpToNext} XP until {nextLevelName}.
          </p>
          <div className="hd-level">
            <span className="hd-level-tag">Lv {currentLevel}</span>
            <div className="hd-level-bar">
              <span style={{ width: `${Math.max(2, levelPct)}%` }} />
            </div>
            <span className="hd-level-tag hd-level-next">Lv {currentLevel + 1}</span>
          </div>
        </div>
        <div className="hd-header-actions">
          <button className="hd-btn hd-btn-ghost-dark" onClick={() => onNavigate('practice-topics')}>
            Browse problems
          </button>
          <button
            className="hd-btn hd-btn-light"
            onClick={() => (nextUnsolved ? onSelectQuestion(nextUnsolved.id) : onNavigate('practice-topics'))}
          >
            Continue practice
            <ArrowRight size={14} strokeWidth={2} />
          </button>
        </div>
      </header>

      {/* Stats strip */}
      <section className="hd-stats" aria-label="Your statistics">
        <div className="hd-stat hd-stat-blue">
          <span className="hd-stat-label"><span className="hd-stat-ico"><CircleCheck size={13} strokeWidth={2.2} /></span>Problems solved</span>
          <span className="hd-stat-value">
            {solvedCount}
            <span className="hd-stat-unit">/ {totalCount}</span>
          </span>
          <div className="hd-meter">
            <span style={{ width: `${progressPct}%` }} />
          </div>
          <span className="hd-stat-foot">{progressPct}% of question bank</span>
        </div>

        <div className="hd-stat hd-stat-violet">
          <span className="hd-stat-label"><span className="hd-stat-ico"><Zap size={13} strokeWidth={2.2} /></span>Experience</span>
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
        </div>

        <div className="hd-stat hd-stat-amber">
          <span className="hd-stat-label"><span className="hd-stat-ico"><Flame size={13} strokeWidth={2.2} /></span>Current streak</span>
          <span className="hd-stat-value">
            {progress.streak}
            <span className="hd-stat-unit">{progress.streak === 1 ? 'day' : 'days'}</span>
          </span>
          <span className="hd-stat-foot hd-stat-foot-spaced">
            {progress.streak > 0 ? 'Solve one today to keep it going' : 'Solve a problem to start a streak'}
          </span>
        </div>

        <div className="hd-stat hd-stat-teal">
          <span className="hd-stat-label"><span className="hd-stat-ico"><Trophy size={13} strokeWidth={2.2} /></span>Class rank</span>
          <span className="hd-stat-value">{userRank ? `#${userRank}` : '—'}</span>
          <button className="hd-stat-foot hd-stat-foot-spaced hd-link" onClick={() => onNavigate('leaderboard')}>
            View leaderboard
          </button>
        </div>
      </section>

      <div className="hd-grid">
        {/* Main column */}
        <div className="hd-main">
          <section className="hd-panel">
            <div className="hd-panel-head">
              <h2>Today</h2>
            </div>

            <div className="hd-today">
              {activeDaily && (
                <article className="hd-task hd-task-featured">
                  <div className="hd-task-meta">
                    <span className="hd-task-kind">Daily challenge</span>
                    <span className={`hd-diff ${dailyDiff.cls}`}>{dailyDiff.label}</span>
                  </div>
                  <h3 className="hd-task-title">{activeDaily.title}</h3>
                  <p className="hd-task-desc">{activeDaily.statement || activeDaily.q}</p>
                  <div className="hd-task-foot">
                    <span className="hd-task-info">
                      {topicName(activeDaily.topic)} · {activeDaily.type === 'mcq' ? 'MCQ' : 'Coding'} · +{activeDaily.xp || 20} XP
                    </span>
                    <button className="hd-btn hd-btn-primary hd-btn-sm" onClick={() => onSelectQuestion(activeDaily.id)} id="btn-solve-daily">
                      Solve
                    </button>
                  </div>
                </article>
              )}

              {nextUnsolved && (
                <article className="hd-task">
                  <div className="hd-task-meta">
                    <span className="hd-task-kind">Up next in your path</span>
                    <span className={`hd-diff ${nextDiff.cls}`}>{nextDiff.label}</span>
                  </div>
                  <h3 className="hd-task-title">{nextUnsolved.title}</h3>
                  <p className="hd-task-desc">{nextUnsolved.statement || nextUnsolved.q || topicName(nextUnsolved.topic)}</p>
                  <div className="hd-task-foot">
                    <span className="hd-task-info">
                      {topicName(nextUnsolved.topic)} · {nextUnsolved.type === 'mcq' ? 'MCQ' : 'Coding'} · +{nextUnsolved.xp || 10} XP
                    </span>
                    <button className="hd-btn hd-btn-secondary hd-btn-sm" onClick={() => onSelectQuestion(nextUnsolved.id)} id="btn-continue-path">
                      Continue
                    </button>
                  </div>
                </article>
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

            {assignedItems.length === 0 ? (
              <p className="hd-empty">No assignments right now.</p>
            ) : (
              <table className="hd-table">
                <thead>
                  <tr>
                    <th className="hd-col-status" aria-label="Status" />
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
                          <span className={`hd-check ${solved ? 'done' : ''}`}>{solved && <Check size={10} strokeWidth={3} />}</span>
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

            {leaderboardTop.length === 0 ? (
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

          <section className="hd-panel">
            <div className="hd-panel-head">
              <h2>Upcoming</h2>
            </div>

            {upcomingExams.length === 0 ? (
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
    </div>
  );
};
