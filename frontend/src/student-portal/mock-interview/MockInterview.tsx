import React, { useState, useEffect } from 'react';
import './MockInterview.css';
import { Question } from '../../types';
import { Timer, CheckCircle, ArrowRight } from 'lucide-react';
import { ExamFullscreenPopup } from '../../pop-up';
import { apiRequest } from '../../api/client';

interface MockInterviewProps {
  questions: Question[];
  onFinish: () => void;
  onBackHome?: () => void;
}

export const MockInterview: React.FC<MockInterviewProps> = ({
  questions,
  onFinish,
  onBackHome
}) => {
  const [testQuestions, setTestQuestions] = useState<Question[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [timeLeft, setTimeLeft] = useState(1800); // 30 minutes
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [isFinished, setIsFinished] = useState(false);

  useEffect(() => {
    // Pick 5 random questions for mock test
    const shuffled = [...questions].sort(() => 0.5 - Math.random()).slice(0, 5);
    setTestQuestions(shuffled);

    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setIsFinished(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [questions]);

  const mins = Math.floor(timeLeft / 60);
  const secs = timeLeft % 60;
  const currentQ = testQuestions[currentIndex];

  if (!currentQ && !isFinished) return <div className="card"><p>Preparing mock test...</p></div>;

  if (isFinished) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '40px' }}>
        <CheckCircle size={48} color="var(--ok)" style={{ margin: '0 auto 12px' }} />
        <h2>Mock Test Completed!</h2>
        <p style={{ color: 'var(--muted)' }}>
          You completed your 30-minute mock evaluation session.
        </p>
        <button className="btn btn-brand" onClick={onFinish} style={{ marginTop: '16px' }}>
          Back to Interview Hub
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <ExamFullscreenPopup
        active={!isFinished}
        title="CampusReady Mock Interview"
        examType="Mock Interview"
        onBackHome={onBackHome || onFinish}
        onViolation={(reason, _count, detail) => {
          apiRequest('/event', {
            method: 'POST',
            body: JSON.stringify({
              type: reason,
              activity_id: 'mock-interview',
              metadata: { detail: detail || reason, source: 'mock-interview' }
            })
          }).catch(() => {});
        }}
      />
      <div className="mock-header">
        <div>
          <span style={{ fontWeight: 700, fontSize: '16px' }}>CampusReady Mock Interview</span>
          <span style={{ marginLeft: '12px', opacity: 0.7, fontSize: '13px' }}>
            Question {currentIndex + 1} of {testQuestions.length}
          </span>
        </div>
        <div className="row" style={{ color: '#f59e0b', fontWeight: 700 }}>
          <Timer size={18} /> {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
        </div>
      </div>

      <div className="card">
        <h3>{currentQ.title}</h3>
        <p style={{ color: 'var(--ink-2)', lineHeight: 1.6 }}>{currentQ.statement || currentQ.q}</p>

        {currentQ.type === 'mcq' && currentQ.code && (
          <pre className="mcq-code-snippet"><code>{currentQ.code}</code></pre>
        )}

        {currentQ.type === 'mcq' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', margin: '20px 0' }}>
            {currentQ.options?.map((opt, i) => (
              <button
                key={i}
                className={`mcq-option-btn ${answers[currentQ.id] === i ? 'selected' : ''}`}
                onClick={() => setAnswers({ ...answers, [currentQ.id]: i })}
              >
                <b>{String.fromCharCode(65 + i)}.</b> {opt}
              </button>
            ))}
          </div>
        )}

        {currentQ.type === 'code' && (
          <textarea
            className="code-editor-area"
            rows={10}
            placeholder="Type your code solution here..."
            value={answers[currentQ.id] || currentQ.starter || ''}
            onChange={(e) => setAnswers({ ...answers, [currentQ.id]: e.target.value })}
            style={{ margin: '16px 0' }}
          />
        )}

        <div className="row spread" style={{ marginTop: '18px' }}>
          <button
            className="btn btn-ghost"
            disabled={currentIndex === 0}
            onClick={() => setCurrentIndex((prev) => prev - 1)}
          >
            Previous
          </button>

          {currentIndex < testQuestions.length - 1 ? (
            <button
              className="btn btn-brand"
              onClick={() => setCurrentIndex((prev) => prev + 1)}
            >
              Next <ArrowRight size={16} />
            </button>
          ) : (
            <button className="btn btn-accent" onClick={() => setIsFinished(true)}>
              Submit Mock Exam
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
