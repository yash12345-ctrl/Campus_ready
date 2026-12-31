import React, { useState, useEffect } from 'react';
import './StudentExam.css';
import { apiRequest } from '../../api/client';
import { Exam } from '../../types';
import { ShieldCheck, Clock, CheckCircle2, CalendarClock, Camera, Mic, Lock } from 'lucide-react';

interface StudentExamProps {
  onEnterExam: (examId: number) => void;
}

const MODE_BADGE: Record<string, string> = {
  company_pattern: 'Company Pattern (Part A → Part B)',
  debug_viva: 'Debug + Viva'
};

export const StudentExam: React.FC<StudentExamProps> = ({ onEnterExam }) => {
  const [exams, setExams] = useState<any[]>([]);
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
    void loadExams();
  }, []);

  return (
    <div className="se-wrap">
      <header className="se-header">
        <h1 className="se-title">Proctored Exams</h1>
        <p className="se-sub">
          Official academic tests, company-pattern rounds, and debug assessments assigned to your section.
        </p>
      </header>

      <div className="se-list">
        {loading ? (
          <div className="cr-skel-card">
            {[0, 1, 2].map((k) => (
              <div key={k} className="cr-skel-row">
                <div className="cr-skel-stack">
                  <span className="cr-skel cr-skel-pill" style={{ width: '78px' }} />
                  <span className="cr-skel cr-skel-line" style={{ width: '56%' }} />
                  <span className="cr-skel cr-skel-line-sm" />
                </div>
                <span className="cr-skel cr-skel-pill" style={{ width: '112px', height: '34px', borderRadius: '8px' }} />
              </div>
            ))}
          </div>
        ) : exams.length === 0 ? (
          <div className="se-empty">
            No proctored exams assigned to your section at this time.
          </div>
        ) : (
          exams.map((e) => {
            const isLive = e.status === 'open' || e.status === 'in_progress';
            const isDone = e.status === 'submitted';
            const p = e.proctoring || {};

            return (
              <article key={e.id} className={`exam-list-item ${isLive ? 'is-live' : ''}`}>
                <div className="se-item-body">
                  <div className="se-item-meta" style={{ flexWrap: 'wrap' }}>
                    <span className={`tag ${isLive ? 'tag-brand' : isDone ? 'tag-ok' : 'tag-accent'}`}>
                      {isLive ? '● Live Now' : isDone ? '✓ Completed' : e.status?.toUpperCase()}
                    </span>
                    {e.mode && MODE_BADGE[e.mode] && (
                      <span className="tag">{MODE_BADGE[e.mode]}</span>
                    )}
                    <span className="se-duration">
                      <Clock size={13} />
                      <span>{e.duration_min} min</span>
                    </span>
                    {e.hasAccessCode && (
                      <span className="se-duration"><Lock size={12} /> Access Code</span>
                    )}
                    {p.camera && <span className="se-duration"><Camera size={12} /> Cam</span>}
                    {p.microphone && <span className="se-duration"><Mic size={12} /> Mic</span>}
                    {p.chromeEdgeOnly && <span className="se-duration">Chrome/Edge</span>}
                  </div>
                  <h3 className="se-item-title">{e.title}</h3>
                  <p className="se-item-close">
                    <CalendarClock size={13} />
                    <span>Closes {new Date(e.closes_at).toLocaleString()}</span>
                  </p>
                </div>

                <div className="se-item-action">
                  {isLive ? (
                    <button className="btn btn-brand se-enter-btn" onClick={() => onEnterExam(e.id)}>
                      <ShieldCheck size={16} />
                      <span>{e.status === 'in_progress' ? 'Resume Exam' : 'Enter Exam Room'}</span>
                    </button>
                  ) : isDone ? (
                    <div className="se-score-pill">
                      <CheckCircle2 size={15} />
                      <span>
                        Submitted{e.score !== undefined ? ` · ${e.score}/${e.max_score}` : ''}
                      </span>
                    </div>
                  ) : (
                    <button className="btn btn-ghost se-upcoming-btn" disabled>
                      {e.status === 'closed' ? 'Closed' : 'Upcoming'}
                    </button>
                  )}
                </div>
              </article>
            );
          })
        )}
      </div>
    </div>
  );
};
