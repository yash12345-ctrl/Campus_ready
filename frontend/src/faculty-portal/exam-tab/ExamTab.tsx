import React, { useState, useEffect } from 'react';
import './ExamTab.css';
import { apiRequest } from '../../api/client';
import { Plus, Eye, Trash2, Clock, ShieldCheck } from 'lucide-react';

interface ExamTabProps {
  onMonitorExam: (examId: number) => void;
}

export const ExamTab: React.FC<ExamTabProps> = ({ onMonitorExam }) => {
  const [exams, setExams] = useState<any[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [duration, setDuration] = useState(30);
  const [opensAt, setOpensAt] = useState('');
  const [closesAt, setClosesAt] = useState('');
  const [mcqCount, setMcqCount] = useState(5);
  const [codeCount, setCodeCount] = useState(2);
  const [fullscreen, setFullscreen] = useState(true);
  const [blockClipboard, setBlockClipboard] = useState(true);
  const [maxViolations, setMaxViolations] = useState(3);
  const [accessCode, setAccessCode] = useState('');
  const [loading, setLoading] = useState(false);

  const loadExams = async () => {
    try {
      const data = await apiRequest('/faculty/exams');
      setExams(data);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadExams();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await apiRequest('/faculty/exams', {
        method: 'POST',
        body: JSON.stringify({
          title,
          duration_min: duration,
          opens_at: opensAt,
          closes_at: closesAt,
          config: {
            mcqCount,
            codeCount,
            requireFullscreen: fullscreen,
            blockClipboard,
            blurProtection: true,
            maxViolations,
            ...(accessCode.trim() ? { accessCode: accessCode.trim() } : {})
          }
        })
      });
      setShowCreate(false);
      loadExams();
    } catch (err: any) {
      alert(`Error creating exam: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Are you sure you want to delete this exam?')) return;
    try {
      await apiRequest(`/faculty/exams/${id}`, { method: 'DELETE' });
      loadExams();
    } catch (err: any) {
      alert(err.message);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div className="card">
        <div className="row spread">
          <div>
            <h2 style={{ margin: '0 0 4px' }}>Proctored Examinations</h2>
            <p style={{ color: 'var(--muted)', margin: 0, fontSize: '14px' }}>
              Create exams, configure security, and monitor students writing live.
            </p>
          </div>
          <button className="btn btn-brand btn-sm" onClick={() => setShowCreate(!showCreate)}>
            <Plus size={16} /> {showCreate ? 'Close Form' : 'New Exam'}
          </button>
        </div>

        {showCreate && (
          <form onSubmit={handleCreate} style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid var(--line)' }}>
            <h3>Create Proctored Exam</h3>
            <div className="exam-form-grid" style={{ marginBottom: '14px' }}>
              <div style={{ gridColumn: 'span 2' }}>
                <label>Exam Title</label>
                <input required placeholder="e.g. Unit 3 Test - Trees and Graphs" value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>
              <div>
                <label>Duration (Minutes)</label>
                <input type="number" min={5} max={300} value={duration} onChange={(e) => setDuration(Number(e.target.value))} />
              </div>
              <div>
                <label>Opens At</label>
                <input type="datetime-local" required value={opensAt} onChange={(e) => setOpensAt(e.target.value)} />
              </div>
              <div>
                <label>Closes At</label>
                <input type="datetime-local" required value={closesAt} onChange={(e) => setClosesAt(e.target.value)} />
              </div>
              <div>
                <label>MCQs per student</label>
                <input type="number" min={0} value={mcqCount} onChange={(e) => setMcqCount(Number(e.target.value))} />
              </div>
              <div>
                <label>Coding questions per student</label>
                <input type="number" min={0} value={codeCount} onChange={(e) => setCodeCount(Number(e.target.value))} />
              </div>
              <div>
                <label>Max Warnings Before Auto-Submit</label>
                <select value={maxViolations} onChange={(e) => setMaxViolations(Number(e.target.value))}>
                  <option value={1}>1 Strike (Instant Auto-Submit)</option>
                  <option value={2}>2 Strikes (Strict)</option>
                  <option value={3}>3 Strikes (Recommended)</option>
                  <option value={5}>5 Strikes (Lenient)</option>
                </select>
              </div>
              <div>
                <label>Access Code (Optional)</label>
                <input placeholder="e.g. CS301" value={accessCode} onChange={(e) => setAccessCode(e.target.value)} />
              </div>
            </div>

            <div className="row" style={{ gap: '18px', marginBottom: '16px', flexWrap: 'wrap' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0, cursor: 'pointer' }}>
                <input type="checkbox" style={{ width: 'auto' }} checked={fullscreen} onChange={(e) => setFullscreen(e.target.checked)} />
                Require Fullscreen & Keyboard Lockdown
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0, cursor: 'pointer' }}>
                <input type="checkbox" style={{ width: 'auto' }} checked={blockClipboard} onChange={(e) => setBlockClipboard(e.target.checked)} />
                Block Copy/Paste, Right-Click & DevTools
              </label>
            </div>

            <button type="submit" className="btn btn-brand" disabled={loading}>
              {loading ? 'Creating...' : 'Create & Publish Exam'}
            </button>
          </form>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {exams.map((e) => (
          <div key={e.id} className="card row spread" style={{ padding: '16px 20px' }}>
            <div>
              <h3 style={{ margin: '0 0 6px', fontSize: '17px' }}>{e.title}</h3>
              <div className="row" style={{ fontSize: '13px', color: 'var(--muted)', gap: '12px' }}>
                <span className="row" style={{ gap: '4px' }}><Clock size={14} /> {e.duration_min} min</span>
                <span>Closes: {new Date(e.closes_at).toLocaleDateString()}</span>
                <span>Attempts: {e._count?.attempts || 0}</span>
              </div>
            </div>

            <div className="row" style={{ gap: '8px' }}>
              <button className="btn btn-brand btn-sm" onClick={() => onMonitorExam(e.id)}>
                <Eye size={14} /> Live Monitor
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => handleDelete(e.id)}>
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
