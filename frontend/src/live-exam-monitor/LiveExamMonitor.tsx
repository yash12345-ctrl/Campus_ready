import React, { useState, useEffect, useCallback } from 'react';
import './LiveExamMonitor.css';
import { apiRequest, getToken } from '../api/client';
import {
  Camera,
  Video,
  ArrowLeft,
  Clock,
  ShieldAlert,
  RotateCcw,
  Smartphone,
  AlertTriangle,
  RefreshCw,
  Download
} from 'lucide-react';

interface LiveExamMonitorProps {
  examId: number;
  onBack: () => void;
}

function formatBytes(bytes: number) {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function buildRecordingUrl(attemptId: number, download = false) {
  const token = getToken();
  const params = new URLSearchParams();
  if (token) params.set('token', token);
  if (download) params.set('download', '1');
  return `/api/faculty/attempts/${attemptId}/recording?${params.toString()}`;
}

export const LiveExamMonitor: React.FC<LiveExamMonitorProps> = ({ examId, onBack }) => {
  const [data, setData] = useState<any>(null);
  const [viewMode, setViewMode] = useState<'table' | 'wall'>('wall');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [mediaTab, setMediaTab] = useState<'live' | 'recorded'>('live');
  const [loading, setLoading] = useState(true);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const fetchMonitor = useCallback(async () => {
    try {
      const res = await apiRequest(`/faculty/exams/${examId}/monitor`);
      setData(res);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [examId]);

  useEffect(() => {
    void fetchMonitor();
    // Poll every 4 seconds (lightweight RAM-backed frames) so many simultaneous viewers never overload DB
    const interval = setInterval(() => void fetchMonitor(), 4000);
    return () => clearInterval(interval);
  }, [fetchMonitor]);

  const handleTakeAction = async (attemptId: number, action: string, params: any = {}) => {
    try {
      await apiRequest(`/faculty/attempts/${attemptId}/action`, {
        method: 'POST',
        body: JSON.stringify({ action, ...params })
      });
      setActionMsg(`Action "${action.replace('_', ' ')}" applied.`);
      window.setTimeout(() => setActionMsg(null), 3000);
      await fetchMonitor();
      if (action === 'end') setSelectedUserId(null);
    } catch (err: any) {
      alert(`Error: ${err.message}`);
    }
  };

  if (loading && !data) {
    return (
      <div style={{ padding: '24px' }}>
        <p>Connecting to live video exam monitor…</p>
      </div>
    );
  }

  const students = data?.students || [];
  const selectedAttempt = selectedUserId
    ? students.find((s: any) => s.user_id === selectedUserId) || null
    : null;
  const writingCount = students.filter((s: any) => s.status === 'in_progress').length;
  const highRiskCount = students.filter((s: any) => s.risk >= 5).length;
  const submittedCount = students.filter((s: any) => s.status === 'submitted').length;
  const recordedCount = students.filter((s: any) => s.has_recording).length;

  return (
    <div>
      <header className="monitor-header">
        <div className="row" style={{ gap: '14px' }}>
          <button className="btn btn-ghost btn-sm" onClick={onBack}>
            <ArrowLeft size={16} /> Back to Exams
          </button>
          <div>
            <span style={{ fontWeight: 700, fontSize: '17px' }}>
              {data?.exam?.title || 'Live Video Invigilator Console'}
            </span>
            <span className="live" style={{ marginLeft: '12px', color: '#22c55e' }}>
              <span className="dot on"></span> LIVE VIDEO FEED
            </span>
          </div>
        </div>

        <div className="row" style={{ gap: '8px' }}>
          <button className="btn btn-ghost btn-sm" onClick={() => void fetchMonitor()}>
            <RefreshCw size={14} /> Refresh
          </button>
          <button
            className={`btn btn-sm ${viewMode === 'wall' ? 'btn-brand' : 'btn-ghost'}`}
            onClick={() => setViewMode('wall')}
          >
            <Camera size={14} /> Live Video Wall
          </button>
          <button
            className={`btn btn-sm ${viewMode === 'table' ? 'btn-brand' : 'btn-ghost'}`}
            onClick={() => setViewMode('table')}
          >
            Student Roster
          </button>
        </div>
      </header>

      <main style={{ maxWidth: '1240px', margin: '20px auto', padding: '0 16px' }}>
        {actionMsg && (
          <div className="card" style={{ marginBottom: '14px', padding: '10px 14px', borderColor: '#22c55e', color: '#166534', background: '#f0fdf4' }}>
            {actionMsg}
          </div>
        )}

        <div className="grid g4" style={{ marginBottom: '20px' }}>
          <div className="card">
            <span style={{ color: 'var(--muted)', fontSize: '13px' }}>Enrolled Students</span>
            <h2 style={{ margin: '4px 0 0' }}>{students.length}</h2>
          </div>
          <div className="card">
            <span style={{ color: 'var(--brand)', fontSize: '13px', fontWeight: 600 }}>Writing Live Now</span>
            <h2 style={{ margin: '4px 0 0', color: 'var(--brand)' }}>{writingCount}</h2>
          </div>
          <div className="card">
            <span style={{ color: 'var(--bad)', fontSize: '13px', fontWeight: 600 }}>High Risk (≥ 5w)</span>
            <h2 style={{ margin: '4px 0 0', color: 'var(--bad)' }}>{highRiskCount}</h2>
          </div>
          <div className="card">
            <span style={{ color: 'var(--ok)', fontSize: '13px', fontWeight: 600 }}>Submitted / Recorded</span>
            <h2 style={{ margin: '4px 0 0', color: 'var(--ok)' }}>
              {submittedCount} <span style={{ fontSize: '13px', color: 'var(--muted)', fontWeight: 500 }}>({recordedCount} videos)</span>
            </h2>
          </div>
        </div>

        {viewMode === 'table' ? (
          <div className="card">
            <h3 style={{ marginBottom: '14px' }}>Students In Exam</h3>
            <div style={{ overflowX: 'auto' }}>
              <table className="student-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Live Video</th>
                    <th>Recorded Video</th>
                    <th>Status</th>
                    <th>Progress</th>
                    <th>Risk / Flags</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((s: any) => (
                    <tr key={s.user_id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{s.name || s.reg_no}</div>
                        <div style={{ fontFamily: 'var(--mono)', fontSize: '12px', color: 'var(--muted)' }}>{s.reg_no}</div>
                      </td>
                      <td>
                        {s.snapshot ? (
                          <img
                            src={s.snapshot}
                            alt={s.name}
                            style={{ width: '64px', height: '46px', objectFit: 'cover', borderRadius: '6px', border: '1px solid var(--line)', cursor: 'pointer' }}
                            onClick={() => {
                              setSelectedUserId(s.user_id);
                              setMediaTab('live');
                            }}
                          />
                        ) : (
                          <span style={{ fontSize: '12px', color: 'var(--muted)' }}>No feed yet</span>
                        )}
                      </td>
                      <td>
                        {s.has_recording && s.attempt_id ? (
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => {
                              setSelectedUserId(s.user_id);
                              setMediaTab('recorded');
                            }}
                          >
                            <Video size={13} /> Watch ({formatBytes(s.recording_bytes)})
                          </button>
                        ) : (
                          <span style={{ fontSize: '12px', color: 'var(--muted)' }}>—</span>
                        )}
                      </td>
                      <td>
                        <span className={`tag ${s.status === 'in_progress' ? 'tag-brand' : s.status === 'submitted' ? 'tag-ok' : 'tag-accent'}`}>
                          {s.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td>
                        {s.answered}/{s.total_questions || '—'} · {Math.round((s.active_seconds || 0) / 60)}m active
                      </td>
                      <td>
                        <span style={{ fontWeight: 700, color: s.risk >= 5 ? 'var(--bad)' : 'var(--ink)' }}>
                          {s.risk >= 5 ? `⚠️ ${s.risk}w` : `${s.risk}w`}
                        </span>{' '}
                        <span style={{ color: 'var(--muted)', fontSize: '12px' }}>({s.flags_count} flags)</span>
                      </td>
                      <td>
                        {s.attempt_id ? (
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => {
                              setSelectedUserId(s.user_id);
                              setMediaTab(s.status === 'in_progress' ? 'live' : s.has_recording ? 'recorded' : 'live');
                            }}
                          >
                            Video &amp; Controls
                          </button>
                        ) : (
                          <span style={{ fontSize: '12px', color: 'var(--muted)' }}>Not started</span>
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
            <h3 style={{ marginBottom: '14px' }}>Live Video Wall &amp; Recorded Sessions</h3>
            <div className="monitor-wall-grid">
              {students.map((s: any) => (
                <div
                  key={s.user_id}
                  className="snapshot-card"
                  style={{ cursor: s.attempt_id ? 'pointer' : 'default', position: 'relative' }}
                  onClick={() => {
                    if (!s.attempt_id) return;
                    setSelectedUserId(s.user_id);
                    setMediaTab(s.status === 'in_progress' ? 'live' : s.has_recording ? 'recorded' : 'live');
                  }}
                >
                  {s.snapshot ? (
                    <img src={s.snapshot} alt={s.name} />
                  ) : (
                    <div className="no-cam">Waiting for student camera…</div>
                  )}
                  {s.status === 'in_progress' && s.snapshot && (
                    <span
                      style={{
                        position: 'absolute',
                        top: '8px',
                        left: '8px',
                        background: 'rgba(220, 38, 38, 0.9)',
                        color: '#fff',
                        fontSize: '10px',
                        fontWeight: 700,
                        padding: '2px 7px',
                        borderRadius: '999px'
                      }}
                    >
                      ● LIVE
                    </span>
                  )}
                  {s.has_recording && (
                    <span
                      style={{
                        position: 'absolute',
                        top: '8px',
                        right: '8px',
                        background: 'rgba(15, 23, 42, 0.85)',
                        color: '#f8fafc',
                        fontSize: '10px',
                        fontWeight: 600,
                        padding: '2px 7px',
                        borderRadius: '999px'
                      }}
                    >
                      REC · {formatBytes(s.recording_bytes)}
                    </span>
                  )}
                  <div className="snapshot-info">
                    <div style={{ fontWeight: 600 }}>{s.name || s.reg_no}</div>
                    <div style={{ color: s.risk >= 5 ? '#f87171' : '#94a3b8', fontSize: '12px' }}>
                      {s.status.replace('_', ' ')} · {s.flags_count} flags · Risk {s.risk}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {selectedAttempt && (
          <div className="penalty-overlay" onClick={() => setSelectedUserId(null)}>
            <div className="card" style={{ maxWidth: '640px', width: '100%' }} onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', gap: '10px', flexWrap: 'wrap' }}>
                <div>
                  <h3 style={{ margin: 0 }}>{selectedAttempt.name || selectedAttempt.reg_no}</h3>
                  <p style={{ color: 'var(--muted)', fontSize: '12.5px', margin: '2px 0 0' }}>
                    Reg No: <b>{selectedAttempt.reg_no}</b> · Risk: <b>{selectedAttempt.risk}</b> · Status: <b>{selectedAttempt.status.replace('_', ' ')}</b>
                  </p>
                </div>
                <div className="row" style={{ gap: '6px' }}>
                  <button
                    className={`btn btn-sm ${mediaTab === 'live' ? 'btn-brand' : 'btn-ghost'}`}
                    onClick={() => setMediaTab('live')}
                  >
                    <Camera size={13} /> Live Feed
                  </button>
                  <button
                    className={`btn btn-sm ${mediaTab === 'recorded' ? 'btn-brand' : 'btn-ghost'}`}
                    disabled={!selectedAttempt.has_recording}
                    onClick={() => setMediaTab('recorded')}
                  >
                    <Video size={13} /> Recorded Video
                  </button>
                </div>
              </div>

              {mediaTab === 'live' ? (
                <div style={{ marginBottom: '12px', position: 'relative', borderRadius: '10px', overflow: 'hidden', background: '#0f172a', minHeight: '240px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {selectedAttempt.snapshot ? (
                    <>
                      <img
                        src={selectedAttempt.snapshot}
                        alt={selectedAttempt.name}
                        style={{ width: '100%', maxHeight: '300px', objectFit: 'contain' }}
                      />
                      <span
                        style={{
                          position: 'absolute',
                          bottom: '8px',
                          left: '10px',
                          background: 'rgba(15, 23, 42, 0.8)',
                          color: '#e2e8f0',
                          fontSize: '11px',
                          padding: '3px 8px',
                          borderRadius: '6px'
                        }}
                      >
                        {selectedAttempt.status === 'in_progress' ? '● LIVE · ' : 'Last frame · '}
                        {selectedAttempt.snapshot_at ? new Date(selectedAttempt.snapshot_at).toLocaleTimeString() : 'Active'}
                      </span>
                    </>
                  ) : (
                    <span style={{ color: '#94a3b8', fontSize: '13px' }}>Waiting for student webcam feed…</span>
                  )}
                </div>
              ) : (
                <div style={{ marginBottom: '12px' }}>
                  {selectedAttempt.has_recording && selectedAttempt.attempt_id ? (
                    <>
                      <video
                        key={selectedAttempt.attempt_id}
                        controls
                        autoPlay
                        playsInline
                        style={{ width: '100%', maxHeight: '320px', borderRadius: '10px', background: '#000' }}
                        src={buildRecordingUrl(selectedAttempt.attempt_id)}
                      />
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px', fontSize: '12px', color: 'var(--muted)' }}>
                        <span>Recorded size: {formatBytes(selectedAttempt.recording_bytes)} ({selectedAttempt.recording_chunks} segment(s))</span>
                        <a
                          href={buildRecordingUrl(selectedAttempt.attempt_id, true)}
                          className="btn btn-ghost btn-sm"
                          download
                        >
                          <Download size={13} /> Download Video
                        </a>
                      </div>
                    </>
                  ) : (
                    <div style={{ padding: '28px', textAlign: 'center', color: 'var(--muted)', background: '#f8fafc', borderRadius: '10px' }}>
                      No recorded video chunks uploaded yet.
                    </div>
                  )}
                </div>
              )}

              {Array.isArray(selectedAttempt.flags) && selectedAttempt.flags.length > 0 && (
                <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', padding: '10px 12px', marginBottom: '14px', maxHeight: '110px', overflowY: 'auto', fontSize: '12.5px' }}>
                  <div style={{ fontWeight: 700, color: '#991b1b', marginBottom: '4px' }}>
                    <AlertTriangle size={13} style={{ verticalAlign: '-2px' }} /> Recent Flags ({selectedAttempt.flags_count})
                  </div>
                  {selectedAttempt.flags.map((f: any) => (
                    <div key={f.id} style={{ color: '#7f1d1d' }}>
                      [{new Date(f.created_at).toLocaleTimeString()}] <b>{f.type}</b>: {f.detail || 'violation'}
                    </div>
                  ))}
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '12px' }}>
                <button
                  className="btn btn-brand"
                  onClick={() => {
                    const msg = prompt('Enter on-screen warning message for student:', 'Please maintain focus on your screen.');
                    if (msg) void handleTakeAction(selectedAttempt.attempt_id, 'warn', { message: msg });
                  }}
                >
                  Send Warning
                </button>

                <button
                  className="btn btn-ghost"
                  onClick={() => {
                    const mins = prompt('Extra minutes to grant:', '10');
                    if (mins) void handleTakeAction(selectedAttempt.attempt_id, 'extend', { minutes: Number(mins) });
                  }}
                >
                  <Clock size={15} /> Extend Time
                </button>

                <button
                  className="btn btn-ghost"
                  onClick={() => {
                    const mins = prompt('Re-open exam and grant how many minutes?', '15');
                    if (mins) void handleTakeAction(selectedAttempt.attempt_id, 'allow_back', { minutes: Number(mins) });
                  }}
                >
                  <RotateCcw size={15} /> Allow Back In
                </button>

                <button
                  className="btn btn-ghost"
                  onClick={() => void handleTakeAction(selectedAttempt.attempt_id, 'flag_phone', { detail: 'Phone spotted by invigilator' })}
                >
                  <Smartphone size={15} /> Flag Phone
                </button>
              </div>

              {selectedAttempt.status === 'in_progress' && (
                <button
                  className="btn btn-accent"
                  style={{ width: '100%', marginBottom: '10px' }}
                  onClick={() => {
                    if (confirm('Force terminate and submit this student attempt now?')) {
                      void handleTakeAction(selectedAttempt.attempt_id, 'end');
                    }
                  }}
                >
                  <ShieldAlert size={16} /> End &amp; Submit Attempt
                </button>
              )}

              <button className="btn btn-ghost btn-sm" onClick={() => setSelectedUserId(null)} style={{ width: '100%' }}>
                Close Panel
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
