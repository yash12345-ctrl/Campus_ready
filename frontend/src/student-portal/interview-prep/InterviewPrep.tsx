import React from 'react';
import './InterviewPrep.css';
import { Question } from '../../types';
import { Briefcase, Play, Award } from 'lucide-react';

interface InterviewPrepProps {
  questions: Question[];
  onStartMock: () => void;
  onSelectQuestion: (questionId: string) => void;
}

export const InterviewPrep: React.FC<InterviewPrepProps> = ({
  questions,
  onStartMock,
  onSelectQuestion
}) => {
  const interviewQuestions = questions.filter((q) => q.interview);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div className="interview-hero">
        <span className="tag" style={{ background: 'rgba(255,255,255,0.2)', color: '#fff', marginBottom: '8px' }}>
          <Briefcase size={14} /> Campus Placement Preparation
        </span>
        <h1 style={{ color: '#fff', margin: '8px 0' }}>Technical Interview Prep</h1>
        <p style={{ color: '#c7d2fe', margin: '0 0 16px', maxWidth: '640px' }}>
          Practice high-frequency company interview problems and test your speed under time pressure with timed mock tests.
        </p>
        <button className="btn btn-accent" onClick={onStartMock}>
          <Play size={16} /> Launch Timed Mock Test (30 Mins)
        </button>
      </div>

      <div className="card">
        <div className="row spread" style={{ marginBottom: '14px' }}>
          <h2 style={{ margin: 0, fontSize: '20px' }}>Curated Placement Problems</h2>
          <span className="tag">{interviewQuestions.length} Questions</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {interviewQuestions.map((q) => (
            <div
              key={q.id}
              className="row spread"
              style={{ padding: '12px 16px', border: '1px solid var(--line)', borderRadius: '8px', cursor: 'pointer' }}
              onClick={() => onSelectQuestion(q.id)}
            >
              <div>
                <span style={{ fontWeight: 600 }}>{q.title}</span>
                <div className="row" style={{ gap: '6px', marginTop: '4px' }}>
                  <span className="tag tag-brand">{q.type.toUpperCase()}</span>
                  <span className="tag">{q.topic}</span>
                </div>
              </div>
              <button className="btn btn-ghost btn-sm">Solve</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
