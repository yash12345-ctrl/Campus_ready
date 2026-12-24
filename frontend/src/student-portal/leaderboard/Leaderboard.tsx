import React, { useState, useEffect, useCallback, useMemo } from 'react';
import './Leaderboard.css';
import { apiRequest } from '../../api/client';
import { fetchTabSWR, getTabCacheAsync, getTabCacheSync } from '../../api/cache';
import {
  Trophy,
  Flame,
  CheckCircle2,
  Search,
  RefreshCw,
  Users,
  Zap,
  Award,
  X,
  ArrowUpDown
} from 'lucide-react';

interface LeaderboardRow {
  rank: number;
  reg_no: string;
  name: string;
  xp: number;
  solved: number;
  streak: number;
  online: boolean;
}

interface LeaderboardResponse {
  top: LeaderboardRow[];
  me: LeaderboardRow | null;
  online: number;
  updated?: string;
}

interface LeaderboardProps {
  currentRegNo: string;
}

type StatusFilter = 'all' | 'online';
type SortKey = 'xp' | 'solved' | 'streak';

function getInitials(name: string, regNo: string): string {
  const source = (name || regNo || '?').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export const Leaderboard: React.FC<LeaderboardProps> = ({ currentRegNo }) => {
  const initialBoard = getTabCacheSync<LeaderboardResponse>('leaderboard');
  const [rows, setRows] = useState<LeaderboardRow[]>(() => initialBoard?.top || []);
  const [me, setMe] = useState<LeaderboardRow | null>(() => initialBoard?.me || null);
  const [onlineCount, setOnlineCount] = useState(() => initialBoard?.online || 0);
  const [updatedAt, setUpdatedAt] = useState<string | null>(() => initialBoard?.updated || null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortBy, setSortBy] = useState<SortKey>('xp');
  const [loading, setLoading] = useState(() => !initialBoard);
  const [refreshing, setRefreshing] = useState(false);

  const fetchBoard = useCallback(async (isRefresh = false) => {
    try {
      const hasCached = Boolean(getTabCacheSync<LeaderboardResponse>('leaderboard'));
      if (isRefresh) setRefreshing(true);
      else if (!hasCached) setLoading(true);

      if (!isRefresh && !hasCached) {
        const l2 = await getTabCacheAsync<LeaderboardResponse>('leaderboard');
        if (l2) {
          setRows(l2.top || []);
          setMe(l2.me || null);
          setOnlineCount(l2.online || 0);
          setUpdatedAt(l2.updated || null);
          setLoading(false);
        }
      }

      const res = await fetchTabSWR<LeaderboardResponse>(
        'leaderboard',
        () => apiRequest<LeaderboardResponse>('/leaderboard'),
        { force: isRefresh, freshMs: 20_000 }
      );
      setRows(res.top || []);
      setMe(res.me || null);
      setOnlineCount(res.online || 0);
      setUpdatedAt(res.updated || new Date().toISOString());
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchBoard(false);
  }, [fetchBoard]);

  const currentUserRow = useMemo(() => {
    return me || rows.find((r) => r.reg_no === currentRegNo) || null;
  }, [me, rows, currentRegNo]);

  const maxXp = useMemo(() => {
    return rows.reduce((max, r) => Math.max(max, r.xp || 0), 0);
  }, [rows]);

  const avgSolved = useMemo(() => {
    if (rows.length === 0) return 0;
    const sum = rows.reduce((acc, r) => acc + (r.solved || 0), 0);
    return Math.round((sum / rows.length) * 10) / 10;
  }, [rows]);

  const xpGapToNext = useMemo(() => {
    if (!currentUserRow || currentUserRow.rank <= 1) return null;
    const ahead = rows.find((r) => r.rank === currentUserRow.rank - 1);
    if (!ahead) return null;
    return Math.max(0, ahead.xp - currentUserRow.xp);
  }, [currentUserRow, rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (statusFilter === 'online' && !r.online) return false;
      if (!q) return true;
      return (
        r.reg_no.toLowerCase().includes(q) ||
        (r.name && r.name.toLowerCase().includes(q))
      );
    });

    if (sortBy === 'xp') return list;
    return [...list].sort((a, b) => {
      if (sortBy === 'solved') return b.solved - a.solved || b.xp - a.xp;
      return b.streak - a.streak || b.xp - a.xp;
    });
  }, [rows, search, statusFilter, sortBy]);

  const topThree = useMemo(() => {
    if (rows.length < 3 || search.trim() || statusFilter !== 'all' || sortBy !== 'xp') {
      return [];
    }
    return rows.slice(0, 3);
  }, [rows, search, statusFilter, sortBy]);

  const meInTopList = useMemo(() => {
    return Boolean(currentUserRow && rows.some((r) => r.reg_no === currentUserRow.reg_no));
  }, [currentUserRow, rows]);

  const formattedUpdated = useMemo(() => {
    if (!updatedAt) return '';
    try {
      return new Date(updatedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return '';
    }
  }, [updatedAt]);

  const renderRankBadge = (rank: number) => {
    if (rank === 1) {
      return (
        <span className="lb-rank-badge rank-1" aria-label="Rank 1">
          <Trophy size={13} />
          <span>1</span>
        </span>
      );
    }
    if (rank === 2) {
      return (
        <span className="lb-rank-badge rank-2" aria-label="Rank 2">
          <Award size={13} />
          <span>2</span>
        </span>
      );
    }
    if (rank === 3) {
      return (
        <span className="lb-rank-badge rank-3" aria-label="Rank 3">
          <Award size={13} />
          <span>3</span>
        </span>
      );
    }
    return <span className="lb-rank-plain">#{rank}</span>;
  };

  return (
    <div className="lb">
      {/* Header & Personal Summary Strip */}
      <section className="lb-header-card">
        <div className="lb-header-top">
          <div>
            <span className="lb-eyebrow">Campus · Rankings</span>
            <h1 className="lb-title">Class Leaderboard</h1>
            <p className="lb-subtitle">
              Real-time standings for your section ranked by XP earned, problems solved, and active streaks.
            </p>
          </div>

          <div className="lb-header-actions">
            <div className="lb-live-pill">
              <span className="lb-live-dot" />
              <span className="lb-live-full">
                {onlineCount} {onlineCount === 1 ? 'Classmate' : 'Classmates'} Online
              </span>
              <span className="lb-live-short">{onlineCount} online</span>
            </div>

            <button
              type="button"
              className="lb-refresh-btn"
              onClick={() => void fetchBoard(true)}
              disabled={refreshing || loading}
              title={formattedUpdated ? `Last updated at ${formattedUpdated}` : 'Refresh rankings'}
              aria-label="Refresh rankings"
            >
              <RefreshCw size={14} className={refreshing ? 'lb-spin' : ''} />
              <span className="lb-refresh-label">Refresh</span>
            </button>
          </div>
        </div>

        <div className="lb-kpi-strip">
          <div className="lb-kpi">
            <div className="lb-kpi-label">
              <Trophy size={13} />
              <span>Your Rank</span>
            </div>
            <div className="lb-kpi-value">
              {loading ? (
                <span className="cr-skel" style={{ width: '58px', height: '24px' }} />
              ) : currentUserRow ? (
                `#${currentUserRow.rank}`
              ) : (
                'Unranked'
              )}
            </div>
            <div className="lb-kpi-meta">
              {loading ? (
                <span className="cr-skel" style={{ width: '96px', height: '12px', marginTop: '4px' }} />
              ) : (
                `Out of ${rows.length} ${rows.length === 1 ? 'student' : 'students'}`
              )}
            </div>
          </div>

          <div className="lb-kpi">
            <div className="lb-kpi-label">
              <Zap size={13} />
              <span>Your XP</span>
            </div>
            <div className="lb-kpi-value accent">
              {loading ? (
                <span className="cr-skel" style={{ width: '76px', height: '24px' }} />
              ) : (
                `${(currentUserRow?.xp ?? 0).toLocaleString()} XP`
              )}
            </div>
            <div className="lb-kpi-meta">
              {loading ? (
                <span className="cr-skel" style={{ width: '108px', height: '12px', marginTop: '4px' }} />
              ) : currentUserRow?.rank === 1 ? (
                'Leading the class'
              ) : xpGapToNext !== null ? (
                `${xpGapToNext} XP behind #${currentUserRow!.rank - 1}`
              ) : (
                'Keep solving to climb'
              )}
            </div>
          </div>

          <div className="lb-kpi">
            <div className="lb-kpi-label">
              <CheckCircle2 size={13} />
              <span>Problems Solved</span>
            </div>
            <div className="lb-kpi-value">
              {loading ? (
                <span className="cr-skel" style={{ width: '48px', height: '24px' }} />
              ) : (
                currentUserRow?.solved ?? 0
              )}
            </div>
            <div className="lb-kpi-meta">
              {loading ? (
                <span className="cr-skel" style={{ width: '88px', height: '12px', marginTop: '4px' }} />
              ) : (
                `Class average: ${avgSolved}`
              )}
            </div>
          </div>

          <div className="lb-kpi">
            <div className="lb-kpi-label">
              <Flame size={13} />
              <span>Active Streak</span>
            </div>
            <div className="lb-kpi-value">
              {loading ? (
                <span className="cr-skel" style={{ width: '64px', height: '24px' }} />
              ) : (
                `${currentUserRow?.streak ?? 0} ${(currentUserRow?.streak ?? 0) === 1 ? 'day' : 'days'}`
              )}
            </div>
            <div className="lb-kpi-meta">
              {(currentUserRow?.streak ?? 0) > 0
                ? 'Streak active today'
                : 'Solve a problem to start'}
            </div>
          </div>
        </div>
      </section>

      {/* Top 3 Podium Cards (rendered only when 3+ students exist and unfiltered) */}
      {!loading && topThree.length === 3 && (
        <section className="lb-podium" aria-label="Top performers">
          {topThree.map((student) => {
            const isMe = student.reg_no === currentRegNo;
            return (
              <div
                key={student.reg_no}
                className={`lb-podium-card tier-${student.rank} ${isMe ? 'is-me' : ''}`}
              >
                <div className="lb-podium-head">
                  {renderRankBadge(student.rank)}
                  <span className={`lb-status-pill ${student.online ? 'online' : 'offline'}`}>
                    <span className="lb-status-dot" />
                    {student.online ? 'Online' : 'Offline'}
                  </span>
                </div>

                <div className="lb-podium-user">
                  <div className={`lb-avatar lg ${isMe ? 'me' : ''}`}>
                    {getInitials(student.name, student.reg_no)}
                    {student.online && <span className="lb-avatar-online" aria-hidden="true" />}
                  </div>
                  <div className="lb-podium-identity">
                    <div className="lb-podium-name">
                      <span className="lb-podium-name-text">{student.name || student.reg_no}</span>
                      {isMe && <span className="lb-you-pill">You</span>}
                    </div>
                    <div className="lb-podium-reg">{student.reg_no}</div>
                  </div>
                </div>

                <div className="lb-podium-metrics">
                  <div>
                    <span className="lb-pm-val accent">{student.xp.toLocaleString()} XP</span>
                    <span className="lb-pm-lbl">Experience</span>
                  </div>
                  <div>
                    <span className="lb-pm-val">{student.solved}</span>
                    <span className="lb-pm-lbl">Solved</span>
                  </div>
                  <div>
                    <span className="lb-pm-val">{student.streak}d</span>
                    <span className="lb-pm-lbl">Streak</span>
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Main Standings Table Card */}
      <section className="lb-board-card">
        <div className="lb-toolbar">
          <div className="lb-search-wrap">
            <Search size={15} className="lb-search-icon" />
            <input
              type="text"
              className="lb-search-input"
              placeholder="Search student by name or reg no..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search students by name or registration number"
            />
            {search && (
              <button
                type="button"
                className="lb-search-clear"
                onClick={() => setSearch('')}
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="lb-toolbar-right">
            <div className="lb-segment" role="tablist" aria-label="Filter by status">
              <button
                type="button"
                role="tab"
                aria-selected={statusFilter === 'all'}
                className={`lb-seg-btn ${statusFilter === 'all' ? 'active' : ''}`}
                onClick={() => setStatusFilter('all')}
              >
                All <span className="lb-seg-count">{rows.length}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={statusFilter === 'online'}
                className={`lb-seg-btn ${statusFilter === 'online' ? 'active' : ''}`}
                onClick={() => setStatusFilter('online')}
              >
                Online <span className="lb-seg-count">{onlineCount}</span>
              </button>
            </div>

            <label className="lb-sort-wrap">
              <ArrowUpDown size={13} className="lb-sort-icon" />
              <select
                className="lb-sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                aria-label="Sort leaderboard"
              >
                <option value="xp">Sort: XP</option>
                <option value="solved">Sort: Solved</option>
                <option value="streak">Sort: Streak</option>
              </select>
            </label>
          </div>
        </div>

        <div className="lb-table-wrap">
          {loading ? (
            <div className="lb-skeleton-list" aria-busy="true">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="lb-skeleton-row">
                  <div className="lb-skel w-sm" />
                  <div className="lb-skel w-lg" />
                  <div className="lb-skel w-md" />
                  <div className="lb-skel w-sm" />
                </div>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="lb-empty">
              <div className="lb-empty-icon">
                <Users size={20} />
              </div>
              <h3 className="lb-empty-title">
                {rows.length === 0 ? 'No students ranked yet' : 'No matching classmates'}
              </h3>
              <p className="lb-empty-sub">
                {rows.length === 0
                  ? 'Solve practice problems to appear on your section leaderboard.'
                  : 'Try adjusting your search query or status filter.'}
              </p>
              {(search || statusFilter !== 'all') && (
                <button
                  type="button"
                  className="lb-reset-btn"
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
            <>
              <table className="lb-table">
                <thead>
                  <tr>
                    <th className="col-rank">Rank</th>
                    <th className="col-student">Student</th>
                    <th className="col-reg">Reg No</th>
                    <th className="col-xp">XP</th>
                    <th className="col-solved">Solved</th>
                    <th className="col-streak">Streak</th>
                    <th className="col-status">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((r) => {
                    const isMe = r.reg_no === currentRegNo;
                    const xpPct = maxXp > 0 ? Math.max(6, Math.round((r.xp / maxXp) * 100)) : 0;

                    return (
                      <tr key={r.reg_no} className={isMe ? 'is-me' : ''}>
                        <td className="col-rank">{renderRankBadge(r.rank)}</td>

                        <td className="col-student">
                          <div className="lb-student-cell">
                            <div className={`lb-avatar ${isMe ? 'me' : ''}`}>
                              {getInitials(r.name, r.reg_no)}
                            </div>
                            <span className="lb-student-name">{r.name || r.reg_no}</span>
                            {isMe && <span className="lb-you-pill">You</span>}
                          </div>
                        </td>

                        <td className="col-reg">
                          <span className="lb-reg-code">{r.reg_no}</span>
                        </td>

                        <td className="col-xp">
                          <div className="lb-xp-cell">
                            <span className="lb-xp-num">{r.xp.toLocaleString()} XP</span>
                            <div className="lb-xp-track" aria-hidden="true">
                              <div className="lb-xp-fill" style={{ width: `${xpPct}%` }} />
                            </div>
                          </div>
                        </td>

                        <td className="col-solved">
                          <span className="lb-solved-cell">
                            <CheckCircle2 size={14} className="lb-solved-icon" />
                            <span>{r.solved}</span>
                          </span>
                        </td>

                        <td className="col-streak">
                          <span className={`lb-streak-pill ${r.streak > 0 ? 'active' : ''}`}>
                            <Flame size={13} />
                            <span>{r.streak}</span>
                          </span>
                        </td>

                        <td className="col-status">
                          <span className={`lb-status-pill ${r.online ? 'online' : 'offline'}`}>
                            <span className="lb-status-dot" />
                            {r.online ? 'Online' : 'Offline'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Mobile Compact Standings List */}
              <ul className="lb-mobile-list" aria-label="Student rankings">
                {filtered.map((r) => {
                  const isMe = r.reg_no === currentRegNo;
                  const xpPct = maxXp > 0 ? Math.max(6, Math.round((r.xp / maxXp) * 100)) : 0;

                  return (
                    <li key={r.reg_no} className={`lb-m-row ${isMe ? 'is-me' : ''}`}>
                      <div className="lb-m-rank">{renderRankBadge(r.rank)}</div>

                      <div className={`lb-avatar ${isMe ? 'me' : ''}`}>
                        {getInitials(r.name, r.reg_no)}
                        {r.online && <span className="lb-avatar-online" aria-hidden="true" />}
                      </div>

                      <div className="lb-m-info">
                        <div className="lb-m-name-line">
                          <span className="lb-m-name">{r.name || r.reg_no}</span>
                          {isMe && <span className="lb-you-pill">You</span>}
                        </div>
                        <div className="lb-m-meta">
                          <span className="lb-m-reg">{r.reg_no}</span>
                          <span className="lb-m-sep">·</span>
                          <span>{r.solved} solved</span>
                          {r.streak > 0 && (
                            <>
                              <span className="lb-m-sep">·</span>
                              <span className="lb-m-streak">
                                <Flame size={11} />
                                {r.streak}d
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="lb-m-xp">
                        <span className="lb-m-xp-val">{r.xp.toLocaleString()} XP</span>
                        <div className="lb-m-xp-bar" aria-hidden="true">
                          <span style={{ width: `${xpPct}%` }} />
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>

        {/* Footer with pinned current user rank if outside Top 50 */}
        {!loading && currentUserRow && !meInTopList && (
          <div className="lb-pinned-me">
            <span className="lb-pinned-label">Your Position</span>
            <div className="lb-pinned-info">
              {renderRankBadge(currentUserRow.rank)}
              <strong>{currentUserRow.name || currentUserRow.reg_no}</strong>
              <span className="lb-reg-code">{currentUserRow.reg_no}</span>
            </div>
            <div className="lb-pinned-stats">
              <span className="lb-xp-num">{currentUserRow.xp.toLocaleString()} XP</span>
              <span>{currentUserRow.solved} solved</span>
              <span>{currentUserRow.streak}d streak</span>
            </div>
          </div>
        )}

        {!loading && rows.length > 0 && (
          <div className="lb-footer">
            <span>
              Showing <strong>{filtered.length}</strong> of <strong>{rows.length}</strong>{' '}
              {rows.length === 1 ? 'student' : 'students'}
            </span>
            {formattedUpdated && <span>Updated at {formattedUpdated}</span>}
          </div>
        )}
      </section>
    </div>
  );
};
