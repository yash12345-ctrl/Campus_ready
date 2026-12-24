import React, { useState, useEffect } from 'react';
import './MockInterview.css';
import { Question } from '../../types';
import { Timer, CheckCircle, ArrowRight, ChevronLeft, ChevronRight, Send } from 'lucide-react';
import { ExamFullscreenPopup } from '../../pop-up';
import { apiRequest } from '../../api/client';
import { fetchQuestionsBatch, isFullQuestion } from '../../api/cache';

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
    let cancelled = false;
    // Pick 5 random questions for mock test and hydrate full details if summaries were passed
    const picked = [...questions].sort(() => 0.5 - Math.random()).slice(0, 5);

    async function hydrate() {
      if (picked.length === 0) return;
      if (picked.every((q) => isFullQuestion(q))) {
        setTestQuestions(picked);
        return;
      }
      try {
        const full = await fetchQuestionsBatch(picked.map((q) => q.id));
        if (!cancelled) {
          setTestQuestions(full.length > 0 ? full : picked);
        }
      } catch {
        if (!cancelled) setTestQuestions(picked);
      }
    }
    void hydrate();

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

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [questions]);

  const mins = Math.floor(timeLeft / 60);
  const secs = timeLeft % 60;
  const currentQ = testQuestions[currentIndex];
  const answeredCount = testQuestions.filter((q) => {
    const val = answers[q.id];
    if (val === undefined || val === null) return false;
    return typeof val === 'string' ? val.trim().length > 0 : true;
  }).length;
  const isLast = currentIndex >= testQuestions.length - 1;

  if (!currentQ && !isFinished) {
    return (
      <div className="mi-wrap">
        <div className="card mi-loading">Preparing mock test…</div>
      </div>
    );
  }

  if (isFinished) {
    return (
      <div className="mi-done-wrap">
        <div className="card mi-done-card">
          <CheckCircle size={48} color="var(--ok)" className="mi-done-icon" />
          <h2 className="mi-done-title">Mock Test Completed!</h2>
          <p className="mi-done-sub">
            You answered <strong>{answeredCount}</strong> of{' '}
            <strong>{testQuestions.length}</strong> questions in your 30-minute mock evaluation session.
          </p>
          <button className="btn btn-brand mi-done-btn" onClick={onFinish}>
            Back to Interview Hub
          </button>
        </div>
      </div>
    );
  }

  const goStep = (idx: number) => {
    setCurrentIndex(idx);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="mi-wrap">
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

      <header className="mock-header">
        <div className="mi-head-left">
          <span className="mi-head-title">Mock Interview</span>
          <span className="mi-head-count">
            Q {currentIndex + 1}/{testQuestions.length}
          </span>
        </div>

        <div className={`mi-timer ${timeLeft < 300 ? 'urgent' : ''}`}>
          <Timer size={16} />
          <span>
            {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
          </span>
        </div>
      </header>

      {/* Clickable step strip */}
      <div className="mi-steps" role="tablist" aria-label="Mock interview questions">
        {testQuestions.map((tq, idx) => {
          const val = answers[tq.id];
          const done =
            val !== undefined &&
            val !== null &&
            (typeof val === 'string' ? val.trim().length > 0 : true);
          return (
            <button
              key={tq.id}
              type="button"
              role="tab"
              aria-selected={idx === currentIndex}
              className={`mi-step-pill ${idx === currentIndex ? 'active' : done ? 'done' : ''}`}
              onClick={() => goStep(idx)}
            >
              Q{idx + 1}
            </button>
          );
        })}
      </div>

      <article className="card mi-card">
        <div className="mi-card-meta">
          <span className="tag tag-brand">{currentQ.type === 'code' ? 'CODING' : 'MCQ'}</span>
          <span className="mi-card-answered">
            {answeredCount}/{testQuestions.length} answered
          </span>
        </div>

        <h2 className="mi-q-title">{currentQ.title}</h2>
        <p className="mi-q-body">{currentQ.statement || currentQ.q}</p>

        {currentQ.type === 'mcq' && currentQ.code && (
          <pre className="mcq-code-snippet"><code>{currentQ.code}</code></pre>
        )}

        {currentQ.type === 'mcq' && (
          <div className="mi-mcq-list">
            {currentQ.options?.map((opt, i) => (
              <button
                key={i}
                type="button"
                className={`mcq-option-btn mi-mcq-opt ${answers[currentQ.id] === i ? 'selected' : ''}`}
                onClick={() => setAnswers({ ...answers, [currentQ.id]: i })}
              >
                <span className="mi-opt-letter">{String.fromCharCode(65 + i)}</span>
                <span className="mi-opt-text">{opt}</span>
              </button>
            ))}
          </div>
        )}

        {currentQ.type === 'code' && (
          <div className="mi-code-wrap">
            <label htmlFor={`mi-code-${currentQ.id}`}>Your Code Solution</label>
            <textarea
              id={`mi-code-${currentQ.id}`}
              className="mi-code-area"
              rows={11}
              placeholder="Type your code solution here..."
              value={answers[currentQ.id] ?? currentQ.starter ?? ''}
              onChange={(e) => setAnswers({ ...answers, [currentQ.id]: e.target.value })}
              spellCheck={false}
            />
          </div>
        )}

        <div className="mi-nav-desktop">
          <button
            className="btn btn-ghost"
            disabled={currentIndex === 0}
            onClick={() => goStep(currentIndex - 1)}
          >
            Previous
          </button>

          {!isLast ? (
            <button className="btn btn-brand" onClick={() => goStep(currentIndex + 1)}>
              Next <ArrowRight size={16} />
            </button>
          ) : (
            <button className="btn btn-accent" onClick={() => setIsFinished(true)}>
              Submit Mock Exam
            </button>
          )}
        </div>
      </article>

      {/* Mobile Sticky Bottom Navigation */}
      <nav className="mi-mobile-nav" aria-label="Mock interview navigation">
        <button
          type="button"
          className="mi-mnav-btn"
          disabled={currentIndex === 0}
          onClick={() => goStep(currentIndex - 1)}
        >
          <ChevronLeft size={18} />
          <span>Prev</span>
        </button>

        <span className="mi-mnav-status">
          {currentIndex + 1} / {testQuestions.length}
        </span>

        {!isLast ? (
          <button
            type="button"
            className="mi-mnav-btn primary"
            onClick={() => goStep(currentIndex + 1)}
          >
            <span>Next</span>
            <ChevronRight size={18} />
          </button>
        ) : (
          <button
            type="button"
            className="mi-mnav-btn accent"
            onClick={() => setIsFinished(true)}
          >
            <span>Submit</span>
            <Send size={15} />
          </button>
        )}
      </nav>
    </div>
  );
};
