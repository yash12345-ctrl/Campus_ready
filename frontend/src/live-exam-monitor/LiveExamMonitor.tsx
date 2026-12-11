import React, { useState, useEffect } from 'react';
import './LiveExamMonitor.css';
import { apiRequest } from '../api/client';
import { Eye, Camera, AlertTriangle, ArrowLeft, Clock, ShieldAlert, CheckCircle } from 'lucide-react';

interface LiveExamMonitorProps {
  examId: number;
  onBack: () => void;
}

export const LiveExamMonitor: React.FC<LiveExamMonitorProps> = ({ examId, onBack }) => {
  const [data, setData] = useState<any>(null);
  const [viewMode, setViewMode] = useState<'table' | 'wall'>('table');
  const [selectedAttempt, setSelectedAttempt] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchMonitor = async () => {
    try {
      const res = await apiRequest(`/faculty/exams/${examId}/monitor`);
      setData(res);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMonitor();
    const interval = setInterval(fetchMonitor, 10000); // Poll live state every 10s
    return () => clearInterval(interval);
  }, [examId]);

  const handleTakeAction = async (attemptId: number, action: string, params: any = {}) => {
    try {
      await apiRequest(`/faculty/attempts/${attemptId}/action`, {
        method: 'POST',
        body: JSON.stringify({ action, ...params })
      });
      alert(`Action '${action}' executed successfully.`);
      fetchMonitor();
      setSelectedAttempt(null);
    } catch (err: any) {
      alert(`Error: ${err.message}`);
    }
  };

  if (loading && !data) return <div style={{ padding: '24px' }}><p>Connecting to live exam stream...</p></div>;

  const students = data?.students || [];
  const writingCount = students.filter((s: any) => s.status === 'in_progress').length;
  const highRiskCount = students.filter((s: any) => s.risk >= 5).length;
  const submittedCount = students.filter((s: any) => s.status === 'submitted').length;

  return (
    <div>
      <header className="monitor-header">
        <div className="row" style={{ gap: '14px' }}>
          <button className="btn btn-ghost btn-sm" onClick={onBack} style={{ color: '#cbd5e1' }}>
            <ArrowLeft size={16} /> Exit Monitor
          </button>
          <div>
            <span style={{ fontWeight: 700, fontSize: '17px' }}>{data?.exam?.title || 'Live Invigilator Console'}</span>
            <span className="live" style={{ marginLeft: '12px', color: '#22c55e' }}>
              <span className="dot on"></span> LIVE FEED
            </span>
          </div>
        </div>

        <div className="row" style={{ gap: '8px' }}>
          <button
            className={`btn btn-sm ${viewMode === 'table' ? 'btn-brand' : 'btn-ghost'}`}
            onClick={() => setViewMode('table')}
          >
            Student Roster
          </button>
          <button
            className={`btn btn-sm ${viewMode === 'wall' ? 'btn-brand' : 'btn-ghost'}`}
            onClick={() => setViewMode('wall')}
          >
            <Camera size={14} /> Camera Wall
          </button>
        </div>
      </header>

      <main style={{ maxWidth: '1240px', margin: '20px auto', padding: '0 16px' }}>
        {/* Metric Cards */}
        <div className="grid g4" style={{ marginBottom: '20px' }}>
          <div className="card">
            <span style={{ color: 'var(--muted)', fontSize: '13px' }}>Enrolled Students</span>
            <h2 style={{ margin: '4px 0 0' }}>{students.length}</h2>
          </div>
          <div className="card">
            <span style={{ color: 'var(--brand)', fontSize: '13px', fontWeight: 600 }}>Currently Writing</span>
            <h2 style={{ margin: '4px 0 0', color: 'var(--brand)' }}>{writingCount}</h2>
          </div>
          <div className="card">
            <span style={{ color: 'var(--bad)', fontSize: '13px', fontWeight: 600 }}>High Risk (≥ 5 Flags)</span>
            <h2 style={{ margin: '4px 0 0', color: 'var(--bad)' }}>{highRiskCount}</h2>
          </div>
          <div className="card">
            <span style={{ color: 'var(--ok)', fontSize: '13px', fontWeight: 600 }}>Finished & Submitted</span>
            <h2 style={{ margin: '4px 0 0', color: 'var(--ok)' }}>{submittedCount}</h2>
          </div>
        </div>

        {viewMode === 'table' ? (
          <div className="card">
            <h3 style={{ marginBottom: '14px' }}>Students In Exam</h3>
            <div style={{ overflowX: 'auto' }}>
              <table className="student-table">
                <thead>
                  <tr>
                    <th>Reg No</th>
                    <th>Name</th>
                    <th>Status</th>
                    <th>Answered</th>
                    <th>Risk Rating</th>
                    <th>Flags</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((s: any) => (
                    <tr key={s.user_id}>
                      <td style={{ fontFamily: 'var(--mono)', fontWeight: 600 }}>{s.reg_no}</td>
                      <td>{s.name || s.reg_no}</td>
                      <td>
                        <span className={`tag ${s.status === 'in_progress' ? 'tag-brand' : s.status === 'submitted' ? 'tag-ok' : 'tag-accent'}`}>
                          {s.status}
                        </span>
                      </td>
                      <td>{s.answered} questions</td>
                      <td>
                        <span style={{ fontWeight: 700, color: s.risk >= 5 ? 'var(--bad)' : 'var(--ink)' }}>
                          {s.risk >= 5 ? `⚠️ ${s.risk} (High)` : s.risk}
                        </span>
                      </td>
                      <td>{s.flags_count} events</td>
                      <td>
                        {s.attempt_id && (
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => setSelectedAttempt(s)}
                          >
                            Review / Intervene
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="card">
            <h3 style={{ marginBottom: '14px' }}>Live Camera Snapshot Wall</h3>
            <div className="monitor-wall-grid">
              {students.map((s: any) => (
                <div key={s.user_id} className="snapshot-card">
                  {s.snapshot ? (
                    <img src={s.snapshot} alt={s.name} />
                  ) : (
                    <div className="no-cam">No snapshot yet</div>
                  )}
                  <div className="snapshot-info">
                    <div style={{ fontWeight: 600 }}>{s.name || s.reg_no}</div>
                    <div style={{ color: s.risk >= 5 ? '#f87171' : '#94a3b8' }}>Risk Score: {s.risk}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Action Intervention Modal */}
        {selectedAttempt && (
          <div className="penalty-overlay">
            <div className="card" style={{ maxWidth: '500px', width: '100%' }}>
              <h3>Invigilator Controls: {selectedAttempt.name || selectedAttempt.reg_no}</h3>
              <p style={{ color: 'var(--muted)', fontSize: '13px' }}>
                Risk Rating: <b>{selectedAttempt.risk}</b> · Status: <b>{selectedAttempt.status}</b>
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', margin: '20px 0' }}>
                <button
                  className="btn btn-brand"
                  onClick={() => {
                    const msg = prompt('Enter on-screen warning message for student:', 'Please maintain focus on your screen.');
                    if (msg) handleTakeAction(selectedAttempt.attempt_id, 'warn', { message: msg });
                  }}
                >
                  ⚠️ Send On-Screen Warning
                </button>

                <button
                  className="btn btn-ghost"
                  onClick={() => {
                    const mins = prompt('Extra minutes to grant:', '10');
                    if (mins) handleTakeAction(selectedAttempt.attempt_id, 'extend', { minutes: Number(mins) });
                  }}
                >
                  <Clock size={16} /> Grant +10 Min Time Extension
                </button>

                <button
                  className="btn btn-accent"
                  onClick={() => {
                    if (confirm('Force terminate student exam now?')) {
                      handleTakeAction(selectedAttempt.attempt_id, 'end');
                    }
                  }}
                >
                  <ShieldAlert size={16} /> Force End & Submit Exam
                </button>
              </div>

              <button className="btn btn-ghost btn-sm" onClick={() => setSelectedAttempt(null)} style={{ width: '100%' }}>
                Close Panel
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
