import React, { useCallback, useEffect, useMemo, useState } from 'react';
import './MyProgress.css';
import { apiRequest } from '../../api/client';
import { fetchTabSWR, getTabCacheAsync, getTabCacheSync } from '../../api/cache';
import { LeaderboardEntry, Progress, Question, Topic, User } from '../../types';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  ChevronRight,
  Code2,
  Flame,
  HelpCircle,
  RefreshCw,
  Target,
  Trophy,
  XCircle,
  Zap
} from 'lucide-react';

interface MyProgressProps {
  user: User;
  progress: Progress;
  topics: Topic[];
  questions: Question[];
  onProgressUpdated?: (next: Progress) => void;
  onSelectTopic: (topicId: string) => void;
  onSelectQuestion: (questionId: string) => void;
  onNavigateTab: (tab: string) => void;
  onOpenMaze: () => void;
}

interface RecentAttempt {
  id: string;
  activity_id: string;
  kind: 'code' | 'quiz' | 'maze';
  result: string;
  passed: boolean;
  score: number;
  lang: string | null;
  created_at: string;
}

interface AnalyticsPayload {
  progress: Progress;
  summary: {
    totalAttempts: number;
    passedAttempts: number;
    accuracyPct: number;
  };
  byKind: {
    code: { total: number; passed: number };
    quiz: { total: number; passed: number };
    maze: { total: number; passed: number };
  };
  byLang: Record<string, number>;
  dailyActivity: { date: string; count: number }[];
  recentAttempts: RecentAttempt[];
}

const XP_PER_LEVEL = 70;
const LEVEL_NAMES = ['Beginner', 'Explorer', 'Scholar', 'Master', 'Grandmaster'];
const LANG_LABELS: Record<string, string> = {
  c: 'C',
  cpp: 'C++',
  java: 'Java',
  python: 'Python'
};

const formatRelative = (iso: string) => {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  const days = Math.floor(diffSec / 86400);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

interface ProgressTabCache {
  analytics: AnalyticsPayload | null;
  board: { top: LeaderboardEntry[]; me: LeaderboardEntry | null; total?: number } | null;
}

export const MyProgress: React.FC<MyProgressProps> = ({
  user,
  progress: initialProgress,
  topics,
  questions,
  onProgressUpdated,
  onSelectTopic,
  onSelectQuestion,
  onNavigateTab,
  onOpenMaze
}) => {
  const cachedTab = getTabCacheSync<ProgressTabCache>('progress-analytics');
  const [liveProgress, setLiveProgress] = useState<Progress>(
    () => cachedTab?.analytics?.progress || initialProgress
  );
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(
    () => cachedTab?.analytics || null
  );
  const [rankInfo, setRankInfo] = useState<{ rank: number | null; total: number }>(() => ({
    rank: cachedTab?.board?.me?.rank ?? null,
    total: cachedTab?.board?.total || cachedTab?.board?.top?.length || 0
  }));
  const [loading, setLoading] = useState(() => !cachedTab?.analytics);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    setLiveProgress(initialProgress);
  }, [initialProgress]);

  const loadData = useCallback(
    async (isManual = false) => {
      const hasCached = Boolean(getTabCacheSync<ProgressTabCache>('progress-analytics')?.analytics);
      if (isManual) setRefreshing(true);
      else if (!hasCached) setLoading(true);

      try {
        if (!isManual && !hasCached) {
          const l2 = await getTabCacheAsync<ProgressTabCache>('progress-analytics');
          if (l2?.analytics) {
            setAnalytics(l2.analytics);
            if (l2.analytics.progress) setLiveProgress(l2.analytics.progress);
            if (l2.board) {
              setRankInfo({
                rank: l2.board.me?.rank ?? null,
                total: l2.board.total || l2.board.top?.length || 0
              });
            }
            setLoading(false);
          }
        }

        const fresh = await fetchTabSWR<ProgressTabCache>(
          'progress-analytics',
          async () => {
            const [analyticsRes, boardRes] = await Promise.allSettled([
              apiRequest<AnalyticsPayload>('/progress/analytics'),
              apiRequest<{ top: LeaderboardEntry[]; me: LeaderboardEntry | null; total?: number }>(
                '/leaderboard'
              )
            ]);

            return {
              analytics: analyticsRes.status === 'fulfilled' ? analyticsRes.value : null,
              board: boardRes.status === 'fulfilled' ? boardRes.value : null
            };
          },
          { force: isManual, freshMs: 20_000 }
        );

        if (fresh.analytics) {
          setAnalytics(fresh.analytics);
          if (fresh.analytics.progress) {
            setLiveProgress(fresh.analytics.progress);
            onProgressUpdated?.(fresh.analytics.progress);
          }
        } else {
          const fallbackProg = await apiRequest<Progress>('/progress').catch(() => null);
          if (fallbackProg) {
            setLiveProgress(fallbackProg);
            onProgressUpdated?.(fallbackProg);
          }
        }

        if (fresh.board) {
          setRankInfo({
            rank: fresh.board.me?.rank ?? null,
            total: fresh.board.total || fresh.board.top?.length || 0
          });
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [onProgressUpdated]
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const completedSet = useMemo(() => new Set(liveProgress.completed || []), [liveProgress.completed]);

  const questionMap = useMemo(() => {
    const m = new Map<string, Question>();
    for (const q of questions) m.set(q.id, q);
    return m;
  }, [questions]);

  // Real computed metrics from question bank + user's completed IDs
  const bankMetrics = useMemo(() => {
    const solvedBank = questions.filter((q) => completedSet.has(q.id));
    const codeAll = questions.filter((q) => q.type === 'code');
    const mcqAll = questions.filter((q) => q.type === 'mcq');
    const codeSolved = codeAll.filter((q) => completedSet.has(q.id)).length;
    const mcqSolved = mcqAll.filter((q) => completedSet.has(q.id)).length;

    const byLevel = [1, 2, 3].map((lvl) => {
      const all = questions.filter((q) => (q.level || 1) === lvl);
      const solved = all.filter((q) => completedSet.has(q.id)).length;
      return {
        level: lvl,
        label: lvl === 1 ? 'Easy' : lvl === 2 ? 'Medium' : 'Hard',
        cls: lvl === 1 ? 'easy' : lvl === 2 ? 'medium' : 'hard',
        solved,
        total: all.length,
        pct: all.length ? Math.round((solved / all.length) * 100) : 0
      };
    });

    const mazeCleared = (liveProgress.completed || []).filter((id) => /^maze-(10|[1-9])$/.test(id)).length;

    const topicRows = topics
      .map((t) => {
        const tq = questions.filter((q) => q.topic === t.id);
        const solved = tq.filter((q) => completedSet.has(q.id)).length;
        return {
          id: t.id,
          name: t.name,
          solved,
          total: tq.length,
          pct: tq.length ? Math.round((solved / tq.length) * 100) : 0
        };
      })
      .filter((r) => r.total > 0)
      .sort((a, b) => b.pct - a.pct || b.solved - a.solved || a.name.localeCompare(b.name));

    const focusNext = [...topicRows]
      .filter((t) => t.solved < t.total)
      .sort((a, b) => a.pct - b.pct || b.total - a.total)
      .slice(0, 3);

    return {
      solvedCount: solvedBank.length,
      totalCount: questions.length,
      overallPct: questions.length ? Math.round((solvedBank.length / questions.length) * 100) : 0,
      codeSolved,
      codeTotal: codeAll.length,
      mcqSolved,
      mcqTotal: mcqAll.length,
      mazeCleared,
      byLevel,
      topicRows,
      focusNext
    };
  }, [questions, topics, completedSet, liveProgress.completed]);

  const levelIndex = Math.floor(liveProgress.xp / XP_PER_LEVEL);
  const currentLevel = levelIndex + 1;
  const levelTitle = LEVEL_NAMES[Math.min(levelIndex, LEVEL_NAMES.length - 1)];
  const nextLevelTitle = LEVEL_NAMES[Math.min(levelIndex + 1, LEVEL_NAMES.length - 1)];
  const xpInLevel = liveProgress.xp % XP_PER_LEVEL;
  const xpToNext = XP_PER_LEVEL - xpInLevel;
  const levelPct = Math.round((xpInLevel / XP_PER_LEVEL) * 100);

  const accuracyPct = analytics
    ? analytics.summary.accuracyPct
    : liveProgress.attempts > 0
      ? Math.min(100, Math.round((liveProgress.completed.length / liveProgress.attempts) * 100))
      : 0;

  const totalAttempts = analytics ? analytics.summary.totalAttempts : liveProgress.attempts;
  const passedAttempts = analytics ? analytics.summary.passedAttempts : liveProgress.completed.length;

  const langEntries = useMemo(() => {
    if (!analytics?.byLang) return [];
    const entries = Object.entries(analytics.byLang).sort((a, b) => b[1] - a[1]);
    const total = entries.reduce((sum, [, count]) => sum + count, 0);
    return entries.map(([lang, count]) => ({
      lang,
      label: LANG_LABELS[lang] || lang.toUpperCase(),
      count,
      pct: total ? Math.round((count / total) * 100) : 0
    }));
  }, [analytics]);

  const dailyActivity = analytics?.dailyActivity || [];
  const activeDays28 = dailyActivity.filter((d) => d.count > 0).length;
  const totalSubmissions28 = dailyActivity.reduce((sum, d) => sum + d.count, 0);
  const maxDayCount = Math.max(1, ...dailyActivity.map((d) => d.count));

  const nextUnsolved = useMemo(
    () => questions.find((q) => !completedSet.has(q.id)),
    [questions, completedSet]
  );

  const handleOpenActivity = (item: RecentAttempt) => {
    if (item.kind === 'maze') {
      onOpenMaze();
      return;
    }
    if (questionMap.has(item.activity_id)) {
      onSelectQuestion(item.activity_id);
    }
  };

  return (
    <div className="mp">
      {/* Header & Rank Progress */}
      <header className="mp-header-card">
        <div className="mp-header-top">
          <div>
            <span className="mp-eyebrow">
              {user.display_name || user.reg_no} · {user.reg_no}
            </span>
            <h1 className="mp-title">My Progress</h1>
            <p className="mp-subtitle">
              Level {currentLevel} ({levelTitle}) — {xpToNext} XP until {nextLevelTitle}. All metrics below reflect your live submissions and completions.
            </p>
          </div>

          <div className="mp-header-actions">
            <button
              type="button"
              className="mp-btn mp-btn-secondary mp-refresh-btn"
              onClick={() => void loadData(true)}
              disabled={refreshing}
              aria-label="Refresh progress"
              title="Refresh progress"
            >
              <RefreshCw size={14} className={refreshing ? 'mp-spin' : ''} />
              <span className="mp-btn-label">{refreshing ? 'Syncing...' : 'Refresh'}</span>
            </button>
            <button
              type="button"
              className="mp-btn mp-btn-primary"
              onClick={() =>
                nextUnsolved ? onSelectQuestion(nextUnsolved.id) : onNavigateTab('practice-topics')
              }
            >
              <span className="mp-cta-full">Continue practice</span>
              <span className="mp-cta-short">Practice</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </div>

        {/* Level Progress Bar */}
        <div className="mp-level-strip">
          <div className="mp-level-labels">
            <span>
              <strong>Level {currentLevel}</strong> · {levelTitle}
            </span>
            <span className="mp-level-nums">
              {xpInLevel} / {XP_PER_LEVEL} XP to Level {currentLevel + 1}
            </span>
          </div>
          <div className="mp-bar lg">
            <span style={{ width: `${Math.max(2, levelPct)}%` }} />
          </div>
        </div>

        {/* 5 Real KPI Metrics */}
        <div className="mp-kpi-grid">
          <div className="mp-kpi">
            <span className="mp-kpi-label">
              <Zap size={13} /> Total XP
            </span>
            <strong className="mp-kpi-val">{liveProgress.xp}</strong>
            <span className="mp-kpi-foot">{xpToNext} XP to next rank</span>
          </div>

          <div className="mp-kpi">
            <span className="mp-kpi-label">
              <CheckCircle2 size={13} /> Problems solved
            </span>
            <strong className="mp-kpi-val">
              {bankMetrics.solvedCount}
              <span> / {bankMetrics.totalCount}</span>
            </strong>
            <span className="mp-kpi-foot">{bankMetrics.overallPct}% of question bank</span>
          </div>

          <div className="mp-kpi">
            <span className="mp-kpi-label">
              <Target size={13} /> Accuracy
            </span>
            <strong className="mp-kpi-val">{totalAttempts > 0 ? `${accuracyPct}%` : '—'}</strong>
            <span className="mp-kpi-foot">
              {passedAttempts} passed / {totalAttempts} attempts
            </span>
          </div>

          <div className="mp-kpi">
            <span className="mp-kpi-label">
              <Flame size={13} /> Daily streak
            </span>
            <strong className="mp-kpi-val">
              {liveProgress.streak}
              <span> {liveProgress.streak === 1 ? 'day' : 'days'}</span>
            </strong>
            <span className="mp-kpi-foot">Best streak: {liveProgress.best_streak || liveProgress.streak} days</span>
          </div>

          <div className="mp-kpi mp-kpi-rank">
            <div className="mp-kpi-rank-left">
              <span className="mp-kpi-label">
                <Trophy size={13} /> Class rank
              </span>
              <strong className="mp-kpi-val">{rankInfo.rank ? `#${rankInfo.rank}` : '—'}</strong>
            </div>
            <button type="button" className="mp-link" onClick={() => onNavigateTab('leaderboard')}>
              View leaderboard
            </button>
          </div>
        </div>
      </header>

      {/* Row 2: Difficulty Mastery + Format & Languages */}
      <div className="mp-two-col">
        <section className="mp-card">
          <div className="mp-card-head">
            <h2>Difficulty breakdown</h2>
            <span className="mp-card-sub">
              {bankMetrics.solvedCount} / {bankMetrics.totalCount} solved
            </span>
          </div>

          <div className="mp-diff-list">
            {bankMetrics.byLevel.map((row) => (
              <div key={row.level} className="mp-diff-row">
                <div className="mp-diff-top">
                  <span className={`mp-diff-label ${row.cls}`}>{row.label}</span>
                  <span className="mp-diff-nums">
                    <strong>{row.solved}</strong> / {row.total} <em>({row.pct}%)</em>
                  </span>
                </div>
                <div className="mp-bar">
                  <span className={row.cls} style={{ width: `${row.pct}%` }} />
                </div>
              </div>
            ))}
          </div>

          {bankMetrics.focusNext.length > 0 && (
            <div className="mp-focus-box">
              <span className="mp-focus-title">Recommended focus</span>
              <div className="mp-focus-chips">
                {bankMetrics.focusNext.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className="mp-focus-chip"
                    onClick={() => onSelectTopic(t.id)}
                  >
                    <span>{t.name}</span>
                    <em>
                      {t.solved}/{t.total}
                    </em>
                    <ChevronRight size={13} />
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="mp-card">
          <div className="mp-card-head">
            <h2>Activity by format &amp; language</h2>
          </div>

          <div className="mp-format-grid">
            <button
              type="button"
              className="mp-format-item"
              onClick={() => onNavigateTab('practice-topics')}
            >
              <div className="mp-format-ico">
                <Code2 size={15} />
              </div>
              <span className="mp-format-name">Coding</span>
              <strong>
                {bankMetrics.codeSolved}
                <span>/{bankMetrics.codeTotal}</span>
              </strong>
            </button>

            <button
              type="button"
              className="mp-format-item"
              onClick={() => onNavigateTab('practice-topics')}
            >
              <div className="mp-format-ico">
                <HelpCircle size={15} />
              </div>
              <span className="mp-format-name">MCQ</span>
              <strong>
                {bankMetrics.mcqSolved}
                <span>/{bankMetrics.mcqTotal}</span>
              </strong>
            </button>

            <button type="button" className="mp-format-item" onClick={onOpenMaze}>
              <div className="mp-format-ico">
                <Bot size={15} />
              </div>
              <span className="mp-format-name">Robot Maze</span>
              <strong>
                {bankMetrics.mazeCleared}
                <span>/10</span>
              </strong>
            </button>
          </div>

          <div className="mp-lang-section">
            <span className="mp-section-kicker">Languages used in submissions</span>
            {langEntries.length === 0 ? (
              <p className="mp-muted-note">
                Run or submit coding problems to track your language distribution.
              </p>
            ) : (
              <div className="mp-lang-list">
                {langEntries.map((item) => (
                  <div key={item.lang} className="mp-lang-row">
                    <span className="mp-lang-name">{item.label}</span>
                    <div className="mp-bar">
                      <span style={{ width: `${item.pct}%` }} />
                    </div>
                    <span className="mp-lang-count">
                      {item.count} ({item.pct}%)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Row 3: 28-Day Practice Activity Calendar */}
      {dailyActivity.length > 0 && (
        <section className="mp-card">
          <div className="mp-card-head">
            <h2>Last 28 days activity</h2>
            <span className="mp-card-sub">
              {totalSubmissions28} {totalSubmissions28 === 1 ? 'attempt' : 'attempts'} across{' '}
              {activeDays28} active {activeDays28 === 1 ? 'day' : 'days'}
            </span>
          </div>

          <div className="mp-heatmap">
            {dailyActivity.map((day) => {
              const ratio = day.count === 0 ? 0 : day.count / maxDayCount;
              const tier =
                day.count === 0 ? 0 : ratio <= 0.33 ? 1 : ratio <= 0.66 ? 2 : 3;
              const prettyDate = new Date(day.date + 'T00:00:00').toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric'
              });
              return (
                <div
                  key={day.date}
                  className={`mp-heat-cell lvl-${tier}`}
                  title={`${prettyDate}: ${day.count} ${day.count === 1 ? 'attempt' : 'attempts'}`}
                >
                  <span className="mp-heat-day">{day.date.slice(8)}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Row 4: Topic Mastery + Recent Submissions */}
      <div className="mp-two-col wide-left">
        <section className="mp-card">
          <div className="mp-card-head">
            <h2>Topic mastery</h2>
            <span className="mp-card-sub">{bankMetrics.topicRows.length} topics</span>
          </div>

          <div className="mp-topic-list">
            {bankMetrics.topicRows.map((t) => (
              <button
                key={t.id}
                type="button"
                className="mp-topic-row"
                onClick={() => onSelectTopic(t.id)}
              >
                <div className="mp-topic-info">
                  <span className="mp-topic-name">{t.name}</span>
                  <span className="mp-topic-nums">
                    {t.solved} / {t.total} ({t.pct}%)
                  </span>
                </div>
                <div className="mp-topic-bar-wrap">
                  <div className="mp-bar">
                    <span style={{ width: `${t.pct}%` }} />
                  </div>
                  <ChevronRight size={14} className="mp-topic-arrow" />
                </div>
              </button>
            ))}
          </div>
        </section>

        <section className="mp-card">
          <div className="mp-card-head">
            <h2>Recent activity</h2>
            <span className="mp-card-sub">
              {analytics ? `Latest ${analytics.recentAttempts.length}` : 'Live sync'}
            </span>
          </div>

          {loading ? (
            <div className="cr-skel-list">
              {[0, 1, 2, 3, 4].map((k) => (
                <div key={k} className="cr-skel-row">
                  <span className="cr-skel cr-skel-avatar" />
                  <div className="cr-skel-stack">
                    <span className="cr-skel cr-skel-line" style={{ width: `${58 + (k % 3) * 12}%` }} />
                    <span className="cr-skel cr-skel-line-sm" />
                  </div>
                  <span className="cr-skel cr-skel-pill" />
                </div>
              ))}
            </div>
          ) : !analytics || analytics.recentAttempts.length === 0 ? (
            <div className="mp-empty-activity">
              <p>No recent attempts recorded yet.</p>
              <button
                type="button"
                className="mp-btn mp-btn-secondary"
                onClick={() => onNavigateTab('practice-topics')}
              >
                Start practicing
              </button>
            </div>
          ) : (
            <ul className="mp-activity-list">
              {analytics.recentAttempts.map((a) => {
                const q = questionMap.get(a.activity_id);
                const label =
                  a.kind === 'maze'
                    ? `Robot Maze · Level ${a.activity_id.replace('maze-', '')}`
                    : a.activity_id === 'playground'
                      ? 'Code Playground Run'
                      : q?.title || a.activity_id;
                const clickable = a.kind === 'maze' || Boolean(q);
                return (
                  <li
                    key={a.id}
                    className={`mp-activity-row ${clickable ? 'clickable' : ''}`}
                    onClick={() => clickable && handleOpenActivity(a)}
                  >
                    <span className={`mp-act-ico ${a.passed ? 'ok' : 'bad'}`}>
                      {a.passed ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                    </span>
                    <div className="mp-act-body">
                      <span className="mp-act-title">{label}</span>
                      <span className="mp-act-meta">
                        {a.kind.toUpperCase()}
                        {a.lang ? ` · ${LANG_LABELS[a.lang] || a.lang}` : ''}
                        {' · '}
                        {a.result}
                        {a.score > 0 ? ` · +${a.score} XP` : ''}
                      </span>
                    </div>
                    <span className="mp-act-time">{formatRelative(a.created_at)}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};
