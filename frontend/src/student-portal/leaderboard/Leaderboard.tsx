import React, { useState, useEffect } from 'react';
import './Leaderboard.css';
import { apiRequest } from '../../api/client';
import { Trophy, Flame, CheckCircle, Search } from 'lucide-react';

interface LeaderboardProps {
  currentRegNo: string;
}

export const Leaderboard: React.FC<LeaderboardProps> = ({ currentRegNo }) => {
  const [rows, setRows] = useState<any[]>([]);
  const [onlineCount, setOnlineCount] = useState(0);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchBoard() {
      try {
        setLoading(true);
        const res = await apiRequest('/leaderboard');
        setRows(res.top || []);
        setOnlineCount(res.online || 0);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    fetchBoard();
  }, []);

  const filtered = rows.filter(
    (r) =>
      r.reg_no.toLowerCase().includes(search.toLowerCase()) ||
      (r.name && r.name.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div className="card">
        <div className="row spread" style={{ marginBottom: '16px' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: '24px' }}>Class Leaderboard</h1>
            <p style={{ color: 'var(--muted)', margin: '4px 0 0', fontSize: '14px' }}>
              Real-time rankings based on problems solved, XP, and active streaks.
            </p>
          </div>
          <div className="live">
            <span className="dot on"></span> {onlineCount} Classmates Online
          </div>
        </div>

        <div className="row" style={{ marginBottom: '16px', maxWidth: '320px' }}>
          <input
            placeholder="Search by name or reg no..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="leaderboard-table">
            <thead>
              <tr>
                <th style={{ width: '60px' }}>Rank</th>
                <th>Student</th>
                <th>Reg No</th>
                <th>XP</th>
                <th>Solved</th>
                <th>Streak</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const isMe = r.reg_no === currentRegNo;
                return (
                  <tr key={r.reg_no} className={isMe ? 'highlight' : ''}>
                    <td>
                      {r.rank === 1 ? '🥇 1' : r.rank === 2 ? '🥈 2' : r.rank === 3 ? '🥉 3' : `#${r.rank}`}
                    </td>
                    <td>{r.name || r.reg_no} {isMe && <span className="tag tag-brand">You</span>}</td>
                    <td style={{ fontFamily: 'var(--mono)', fontSize: '13px' }}>{r.reg_no}</td>
                    <td><b style={{ color: 'var(--brand)' }}>{r.xp} XP</b></td>
                    <td>{r.solved} solved</td>
                    <td>
                      <span className="row" style={{ gap: '4px', color: '#b45309' }}>
                        <Flame size={14} /> {r.streak}
                      </span>
                    </td>
                    <td>
                      {r.online ? (
                        <span className="tag tag-ok"><span className="dot on"></span> online</span>
                      ) : (
                        <span className="tag" style={{ color: 'var(--muted)' }}>offline</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
