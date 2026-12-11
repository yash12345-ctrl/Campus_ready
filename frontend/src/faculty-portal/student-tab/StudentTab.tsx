import React, { useState } from 'react';
import './StudentTab.css';
import { Search, Download, Flame } from 'lucide-react';

interface StudentTabProps {
  students: any[];
}

export const StudentTab: React.FC<StudentTabProps> = ({ students }) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const filtered = (students || []).filter((s) => {
    const reg = (s.reg_no || '').toLowerCase();
    const name = (s.name || '').toLowerCase();
    const q = search.toLowerCase();
    const matchesSearch = reg.includes(q) || name.includes(q);

    if (!matchesSearch) return false;
    if (statusFilter === 'online') return s.online;
    return true;
  });

  const exportCsv = () => {
    const headers = 'Reg No,Name,XP,Solved,Attempts,Streak\n';
    const rows = filtered
      .map((s) => `${s.reg_no},"${s.name || ''}",${s.xp},${s.solved},${s.attempts},${s.streak}`)
      .join('\n');
    const blob = new Blob([headers + rows], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'students.csv';
    a.click();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div className="card">
        <div className="row spread" style={{ marginBottom: '16px' }}>
          <div className="row" style={{ gap: '10px' }}>
            <input
              placeholder="Search reg no or name..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ width: '220px' }}
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ width: 'auto' }}
            >
              <option value="all">All Students</option>
              <option value="online">Online Now</option>
            </select>
          </div>

          <button className="btn btn-ghost btn-sm" onClick={exportCsv}>
            <Download size={14} /> Export CSV
          </button>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="student-table">
            <thead>
              <tr>
                <th>Reg No</th>
                <th>Name</th>
                <th>XP</th>
                <th>Solved</th>
                <th>Attempts</th>
                <th>Streak</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((s) => (
                <tr key={s.id || s.reg_no}>
                  <td style={{ fontFamily: 'var(--mono)', fontWeight: 600 }}>{s.reg_no}</td>
                  <td>{s.name || s.reg_no}</td>
                  <td><b style={{ color: 'var(--brand)' }}>{s.xp}</b></td>
                  <td>{s.solved}</td>
                  <td>{s.attempts}</td>
                  <td>
                    <span className="row" style={{ gap: '4px', color: '#b45309' }}>
                      <Flame size={14} /> {s.streak}
                    </span>
                  </td>
                  <td>
                    {s.online ? (
                      <span className="tag tag-ok"><span className="dot on"></span> online</span>
                    ) : (
                      <span className="tag" style={{ color: 'var(--muted)' }}>offline</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
