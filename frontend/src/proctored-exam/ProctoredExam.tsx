import React, { useState, useEffect, useRef } from 'react';
import './ProctoredExam.css';
import { apiRequest } from '../api/client';
import { exitFullscreenSafe, lockExamKeys } from '../pop-up';
import { ShieldCheck, Timer, Camera, AlertTriangle, ArrowRight, Lock, CheckCircle } from 'lucide-react';

interface ProctoredExamProps {
  examId: number;
  onExit: () => void;
}

export const ProctoredExam: React.FC<ProctoredExamProps> = ({ examId, onExit }) => {
  const [inGate, setInGate] = useState(true);
  const [agreed, setAgreed] = useState(false);
  const [accessCode, setAccessCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Active exam state
  const [sessionId, setSessionId] = useState('');
  const [questions, setQuestions] = useState<any[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [codeAnswers, setCodeAnswers] = useState<Record<string, string>>({});
  const [timeLeft, setTimeLeft] = useState(1800);
  const [flagsCount, setFlagsCount] = useState(0);
  const [isLocked, setIsLocked] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [finalScore, setFinalScore] = useState<number | null>(null);

  // Webcam
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const handleStartExam = async () => {
    setError(null);
    try {
      const res = await apiRequest(`/exams/${examId}/start`, {
        method: 'POST',
        body: JSON.stringify({ accessCode })
      });
      setSessionId(res.session_id);
      setQuestions(res.questions || []);
      setAnswers(res.answers || {});
      setCodeAnswers(res.code || {});

      const deadlineMs = new Date(res.deadline).getTime();
      const secLeft = Math.max(0, Math.floor((deadlineMs - Date.now()) / 1000));
      setTimeLeft(secLeft);
      setInGate(false);

      // Request fullscreen if required
      if (res.config?.requireFullscreen) {
        await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
        await lockExamKeys();
      }
    } catch (err: any) {
      setError(err.message);
    }
  };

  // Heartbeat & anti-cheat listeners
  useEffect(() => {
    if (inGate || isSubmitted) return;

    const beatInterval = setInterval(() => {
      apiRequest(`/exams/${examId}/beat`, {
        method: 'POST',
        body: JSON.stringify({ sid: sessionId })
      }).catch(() => {});
    }, 20000);

    const handleVisibility = () => {
      if (document.hidden) {
        setFlagsCount((prev) => prev + 1);
        setIsLocked(true);
        apiRequest(`/exams/${examId}/beat`, {
          method: 'POST',
          body: JSON.stringify({ sid: sessionId, flags: [{ type: 'tab-hidden', weight: 2 }] })
        }).catch(() => {});
      }
    };

    if (document.fullscreenElement) {
      void lockExamKeys();
    }

    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setFlagsCount((prev) => prev + 1);
        setIsLocked(true);
        apiRequest(`/exams/${examId}/beat`, {
          method: 'POST',
          body: JSON.stringify({ sid: sessionId, flags: [{ type: 'fullscreen-exit', weight: 3 }] })
        }).catch(() => {});
      } else {
        void lockExamKeys();
      }
    };

    const blockContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      return false;
    };

    const blockRightClick = (e: MouseEvent) => {
      if (e.button === 2 || e.which === 3 || e.button === 1 || e.which === 2) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
      }
    };

    const blockClipboard = (e: ClipboardEvent) => {
      if (e.type === 'copy' || e.type === 'cut') {
        try {
          e.clipboardData?.setData('text/plain', '');
        } catch {
          // Ignore
        }
      }
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    };

    const blockBeforeInput = (e: InputEvent) => {
      if (
        ['insertFromPaste', 'insertFromPasteAsQuotation', 'insertFromDrop', 'insertFromYank', 'deleteByCut'].includes(
          e.inputType
        )
      ) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
      }
    };

    const blockDragDrop = (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    };

    const blockRestrictedKeys = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const ctrlOrMeta = e.ctrlKey || e.metaKey;
      const isClipboardKey =
        (ctrlOrMeta && ['c', 'v', 'x'].includes(key)) ||
        (e.shiftKey && (e.key === 'Insert' || e.key === 'Delete')) ||
        (ctrlOrMeta && e.key === 'Insert');

      if (
        e.key === 'Escape' ||
        e.code === 'Escape' ||
        e.keyCode === 27 ||
        e.key === 'F11' ||
        e.key === 'ContextMenu' ||
        (e.shiftKey && e.key === 'F10') ||
        isClipboardKey
      ) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    window.addEventListener('contextmenu', blockContextMenu, true);
    document.addEventListener('contextmenu', blockContextMenu, true);
    window.addEventListener('mousedown', blockRightClick, true);
    window.addEventListener('mouseup', blockRightClick, true);
    window.addEventListener('auxclick', blockRightClick, true);
    window.addEventListener('copy', blockClipboard, true);
    window.addEventListener('cut', blockClipboard, true);
    window.addEventListener('paste', blockClipboard, true);
    document.addEventListener('copy', blockClipboard, true);
    document.addEventListener('cut', blockClipboard, true);
    document.addEventListener('paste', blockClipboard, true);
    window.addEventListener('beforeinput', blockBeforeInput as EventListener, true);
    window.addEventListener('dragstart', blockDragDrop, true);
    window.addEventListener('drop', blockDragDrop, true);
    window.addEventListener('dragover', blockDragDrop, true);
    window.addEventListener('keydown', blockRestrictedKeys, true);
    document.addEventListener('keydown', blockRestrictedKeys, true);
    window.addEventListener('keyup', blockRestrictedKeys, true);
    document.addEventListener('keyup', blockRestrictedKeys, true);

    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          handleSubmitExam();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      clearInterval(beatInterval);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      window.removeEventListener('contextmenu', blockContextMenu, true);
      document.removeEventListener('contextmenu', blockContextMenu, true);
      window.removeEventListener('mousedown', blockRightClick, true);
      window.removeEventListener('mouseup', blockRightClick, true);
      window.removeEventListener('auxclick', blockRightClick, true);
      window.removeEventListener('copy', blockClipboard, true);
      window.removeEventListener('cut', blockClipboard, true);
      window.removeEventListener('paste', blockClipboard, true);
      document.removeEventListener('copy', blockClipboard, true);
      document.removeEventListener('cut', blockClipboard, true);
      document.removeEventListener('paste', blockClipboard, true);
      window.removeEventListener('beforeinput', blockBeforeInput as EventListener, true);
      window.removeEventListener('dragstart', blockDragDrop, true);
      window.removeEventListener('drop', blockDragDrop, true);
      window.removeEventListener('dragover', blockDragDrop, true);
      window.removeEventListener('keydown', blockRestrictedKeys, true);
      document.removeEventListener('keydown', blockRestrictedKeys, true);
      window.removeEventListener('keyup', blockRestrictedKeys, true);
      document.removeEventListener('keyup', blockRestrictedKeys, true);
    };
  }, [inGate, isSubmitted, sessionId, examId]);

  const handleSaveAnswer = async (qid: string, val: any) => {
    setAnswers((prev) => ({ ...prev, [qid]: val }));
    await apiRequest(`/exams/${examId}/answer`, {
      method: 'POST',
      body: JSON.stringify({ qid, answer: val, sid: sessionId })
    }).catch(() => {});
  };

  const handleSaveCode = async (qid: string, val: string) => {
    setCodeAnswers((prev) => ({ ...prev, [qid]: val }));
    await apiRequest(`/exams/${examId}/code`, {
      method: 'POST',
      body: JSON.stringify({ qid, code: val, sid: sessionId })
    }).catch(() => {});
  };

  const handleSubmitExam = async () => {
    try {
      const res = await apiRequest(`/exams/${examId}/submit`, { method: 'POST' });
      await exitFullscreenSafe();
      setIsSubmitted(true);
      setFinalScore(res.score);
    } catch (err: any) {
      alert(`Submission error: ${err.message}`);
    }
  };

  if (isSubmitted) {
    return (
      <div style={{ maxWidth: '540px', margin: '80px auto', padding: '0 16px' }}>
        <div className="card" style={{ textAlign: 'center', padding: '40px' }}>
          <CheckCircle size={56} color="var(--ok)" style={{ margin: '0 auto 16px' }} />
          <h1>Exam Submitted!</h1>
          <p style={{ color: 'var(--muted)', fontSize: '15px' }}>
            Your exam answers and code submissions have been recorded and auto-graded securely.
          </p>
          {finalScore !== null && (
            <div style={{ fontSize: '20px', fontWeight: 700, margin: '16px 0', color: 'var(--brand)' }}>
              Final Score: {finalScore}
            </div>
          )}
          <button className="btn btn-brand" onClick={onExit} style={{ marginTop: '12px' }}>
            Return to Dashboard
          </button>
        </div>
      </div>
    );
  }

  if (inGate) {
    return (
      <div style={{ maxWidth: '680px', margin: '40px auto', padding: '0 16px' }}>
        <div className="card">
          <div className="row" style={{ gap: '10px', color: 'var(--brand)', marginBottom: '8px' }}>
            <ShieldCheck size={28} />
            <h1 style={{ margin: 0, fontSize: '24px' }}>Secure Exam Verification Gate</h1>
          </div>
          <p style={{ color: 'var(--muted)', fontSize: '14px', margin: 0 }}>
            Before beginning, please ensure you are in a quiet room with a working internet connection.
          </p>

          <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '8px', border: '1px solid var(--line)', margin: '20px 0' }}>
            <h4 style={{ margin: '0 0 8px' }}>Exam Security Rules:</h4>
            <ul style={{ margin: 0, paddingLeft: '20px', fontSize: '13px', color: 'var(--ink-2)', lineHeight: 1.6 }}>
              <li>Full screen mode is enforced. Leaving fullscreen or switching tabs triggers violation flags.</li>
              <li>Clipboard copy, paste, and right-click are restricted inside the exam room.</li>
              <li>Camera snapshots and proctoring telemetry are recorded for faculty review.</li>
            </ul>
          </div>

          {error && <div className="login-error" style={{ marginBottom: '16px' }}>{error}</div>}

          <div style={{ marginBottom: '16px' }}>
            <label htmlFor="code">Access Code (Announced by Invigilator in Room)</label>
            <input
              id="code"
              placeholder="e.g. 1234 or leave empty if none"
              value={accessCode}
              onChange={(e) => setAccessCode(e.target.value)}
            />
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', margin: '16px 0' }}>
            <input
              type="checkbox"
              style={{ width: 'auto' }}
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
            />
            <span style={{ fontSize: '13px' }}>
              I agree to abide by the academic honor code and will work independently.
            </span>
          </label>

          <div className="row" style={{ gap: '12px' }}>
            <button className="btn btn-brand" disabled={!agreed} onClick={handleStartExam}>
              Begin Secure Exam
            </button>
            <button className="btn btn-ghost" onClick={onExit}>
              Cancel & Exit
            </button>
          </div>
        </div>
      </div>
    );
  }

  const q = questions[currentIdx];
  const mins = Math.floor(timeLeft / 60);
  const secs = timeLeft % 60;

  return (
    <div>
      {/* Penalty lock screen */}
      {isLocked && (
        <div className="penalty-overlay">
          <div className="card" style={{ maxWidth: '440px', textAlign: 'center' }}>
            <Lock size={42} color="var(--bad)" style={{ margin: '0 auto 12px' }} />
            <h2>Exam Paused</h2>
            <p style={{ color: 'var(--muted)', fontSize: '14px' }}>
              You left fullscreen mode or switched windows. This violation has been flagged and recorded.
            </p>
            <button
              className="btn btn-brand"
              onClick={async () => {
                await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
                await lockExamKeys();
                setIsLocked(false);
              }}
            >
              Resume Fullscreen Exam
            </button>
          </div>
        </div>
      )}

      {/* Exam Header */}
      <header className="exam-room-header">
        <div className="row">
          <span style={{ fontWeight: 700, fontSize: '16px' }}>Proctored Exam Room</span>
          <span className="tag" style={{ background: 'rgba(255,255,255,0.15)', color: '#fff' }}>
            Question {currentIdx + 1} of {questions.length}
          </span>
        </div>

        <div className="row" style={{ gap: '14px' }}>
          <span className="chip" style={{ color: '#ef4444', background: 'rgba(239, 68, 68, 0.2)' }}>
            <AlertTriangle size={14} /> Flags: {flagsCount}
          </span>
          <span className="chip" style={{ color: '#f59e0b', fontWeight: 700 }}>
            <Timer size={14} /> {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
          </span>
          <button className="btn btn-accent btn-sm" onClick={handleSubmitExam}>
            Finish Exam
          </button>
        </div>
      </header>

      {/* Main Room Layout */}
      <main style={{ maxWidth: '1200px', margin: '20px auto', padding: '0 16px', display: 'grid', gridTemplateColumns: 'minmax(0, 3fr) 280px', gap: '20px' }}>
        {/* Left: Question Box */}
        <div className="card">
          <div className="row spread" style={{ marginBottom: '12px' }}>
            <span className="tag tag-brand">{q?.type?.toUpperCase()}</span>
            <span style={{ fontSize: '13px', color: 'var(--muted)', fontWeight: 600 }}>ID: {q?.id}</span>
          </div>

          <h2 style={{ fontSize: '20px', margin: '6px 0 12px' }}>{q?.title}</h2>
          <p style={{ fontSize: '15px', color: 'var(--ink-2)', lineHeight: 1.6 }}>{q?.statement || q?.q}</p>

          {q?.type === 'mcq' && q?.code && (
            <pre className="mcq-code-snippet"><code>{q.code}</code></pre>
          )}

          {q?.type === 'mcq' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '20px' }}>
              {q?.options?.map((opt: string, i: number) => (
                <button
                  key={i}
                  className={`mcq-option-btn ${answers[q.id] === i ? 'selected' : ''}`}
                  onClick={() => handleSaveAnswer(q.id, i)}
                >
                  <b>{String.fromCharCode(65 + i)}.</b> {opt}
                </button>
              ))}
            </div>
          )}

          {q?.type === 'code' && (
            <div style={{ marginTop: '20px' }}>
              <label>Your Code Solution</label>
              <textarea
                className="code-editor-area"
                rows={12}
                value={codeAnswers[q.id] || q.code || ''}
                onChange={(e) => handleSaveCode(q.id, e.target.value)}
                spellCheck={false}
              />
            </div>
          )}

          <div className="row spread" style={{ marginTop: '24px' }}>
            <button
              className="btn btn-ghost"
              disabled={currentIdx === 0}
              onClick={() => setCurrentIdx((prev) => prev - 1)}
            >
              Previous
            </button>
            <button
              className="btn btn-brand"
              disabled={currentIdx === questions.length - 1}
              onClick={() => setCurrentIdx((prev) => prev + 1)}
            >
              Next Question <ArrowRight size={16} />
            </button>
          </div>
        </div>

        {/* Right: Question Palette */}
        <div className="card" style={{ height: 'fit-content' }}>
          <h4 style={{ margin: '0 0 12px' }}>Question Palette</h4>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
            {questions.map((quest, i) => {
              const isAnswered = answers[quest.id] !== undefined || (codeAnswers[quest.id] && codeAnswers[quest.id].trim().length > 0);
              let btnClass = 'exam-palette-btn';
              if (i === currentIdx) btnClass += ' active';
              else if (isAnswered) btnClass += ' answered';

              return (
                <button
                  key={quest.id}
                  className={btnClass}
                  onClick={() => setCurrentIdx(i)}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>

          <div style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid var(--line)', fontSize: '12px', color: 'var(--muted)' }}>
            <div className="row" style={{ gap: '6px', marginBottom: '6px' }}>
              <div style={{ width: '12px', height: '12px', background: 'var(--ok-soft)', border: '1px solid var(--ok)', borderRadius: '3px' }}></div>
              <span>Answered</span>
            </div>
            <div className="row" style={{ gap: '6px' }}>
              <div style={{ width: '12px', height: '12px', background: 'var(--brand)', borderRadius: '3px' }}></div>
              <span>Current</span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
