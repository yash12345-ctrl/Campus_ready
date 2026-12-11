import React, { useState, useEffect } from 'react';
import './StudentExam.css';
import { apiRequest } from '../../api/client';
import { Exam } from '../../types';
import { ShieldCheck, Clock, CheckCircle, ArrowRight } from 'lucide-react';

interface StudentExamProps {
  onEnterExam: (examId: number) => void;
}

export const StudentExam: React.FC<StudentExamProps> = ({ onEnterExam }) => {
  const [exams, setExams] = useState<Exam[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadExams() {
      try {
        setLoading(true);
        const data = await apiRequest<Exam[]>('/exams');
        setExams(data);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    loadExams();
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div className="card">
        <h1 style={{ margin: '0 0 6px', fontSize: '24px' }}>Proctored Exams</h1>
        <p style={{ color: 'var(--muted)', margin: 0, fontSize: '14px' }}>
          Official academic tests and proctored examinations assigned to your section.
        </p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {loading ? (
          <div className="card"><p>Loading exams...</p></div>
        ) : exams.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: '36px' }}>
            <p style={{ color: 'var(--muted)' }}>No proctored exams assigned to your section at this time.</p>
          </div>
        ) : (
          exams.map((e) => {
            const isLive = e.status === 'open' || e.status === 'in_progress';
            const isDone = e.status === 'submitted';

            return (
              <div key={e.id} className="exam-list-item">
                <div>
                  <div className="row" style={{ gap: '8px', marginBottom: '4px' }}>
                    <span className={`tag ${isLive ? 'tag-brand' : isDone ? 'tag-ok' : 'tag-accent'}`}>
                      {isLive ? '● Live Now' : isDone ? '✓ Completed' : e.status?.toUpperCase()}
                    </span>
                    <span className="row" style={{ fontSize: '13px', color: 'var(--muted)', gap: '4px' }}>
                      <Clock size={14} /> {e.duration_min} Minutes
                    </span>
                  </div>
                  <h3 style={{ margin: '4px 0 6px', fontSize: '18px' }}>{e.title}</h3>
                  <p style={{ color: 'var(--muted)', fontSize: '13px', margin: 0 }}>
                    Closes: {new Date(e.closes_at).toLocaleString()}
                  </p>
                </div>

                <div>
                  {isLive ? (
                    <button className="btn btn-brand" onClick={() => onEnterExam(e.id)}>
                      <ShieldCheck size={16} /> Enter Secure Exam Room
                    </button>
                  ) : isDone ? (
                    <div className="tag tag-ok" style={{ fontSize: '14px', padding: '8px 14px' }}>
                      Submitted {e.score !== undefined ? `· Score: ${e.score}/${e.max_score}` : ''}
                    </div>
                  ) : (
                    <button className="btn btn-ghost" disabled>
                      Upcoming
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
