import React, { useState, useEffect, useCallback, useRef } from 'react';
import './ProctoredExam.css';
import { apiRequest } from '../api/client';
import {
  ExamFullscreenPopup,
  enterFullscreenSafe,
  exitFullscreenSafe,
  ViolationReason,
  ViolationEvent
} from '../pop-up';
import {
  isFullscreenSupported,
  isKeyboardLockSupported,
  isMultiMonitorDetected,
  isDevtoolCurrentlyOpen,
  VIOLATION_LABEL
} from '../security/examSecurity';
import {
  ShieldCheck,
  ShieldAlert,
  Timer,
  AlertTriangle,
  ArrowRight,
  CheckCircle,
  Monitor,
  Keyboard,
  Lock,
  Send,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  X
} from 'lucide-react';

interface ProctoredExamProps {
  examId: number;
  onExit: () => void;
}

interface ExamSecurityConfig {
  requireFullscreen: boolean;
  blockClipboard: boolean;
  blurProtection: boolean;
  maxViolations: number;
  camera: string;
}

export const ProctoredExam: React.FC<ProctoredExamProps> = ({ examId, onExit }) => {
  const [inGate, setInGate] = useState(true);
  const [agreed, setAgreed] = useState(false);
  const [accessCode, setAccessCode] = useState('');
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Pre-flight environment checks
  const [fsSupported] = useState(() => isFullscreenSupported());
  const [kbLockSupported] = useState(() => isKeyboardLockSupported());
  const [multiMonitor, setMultiMonitor] = useState(() => isMultiMonitorDetected());
  const [devtoolsOpen, setDevtoolsOpen] = useState(() => isDevtoolCurrentlyOpen());

  // Active exam state
  const [examTitle, setExamTitle] = useState('Proctored Exam');
  const [sessionId, setSessionId] = useState('');
  const [questions, setQuestions] = useState<any[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [codeAnswers, setCodeAnswers] = useState<Record<string, string>>({});
  const [timeLeft, setTimeLeft] = useState(1800);
  const [flagsCount, setFlagsCount] = useState(0);
  const [violationLog, setViolationLog] = useState<ViolationEvent[]>([]);
  const [securityConfig, setSecurityConfig] = useState<ExamSecurityConfig>({
    requireFullscreen: true,
    blockClipboard: true,
    blurProtection: true,
    maxViolations: 3,
    camera: 'off'
  });

  // Live invigilator & submission states
  const [invigilatorMessage, setInvigilatorMessage] = useState<string | null>(null);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [showPaletteSheet, setShowPaletteSheet] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [submissionNotice, setSubmissionNotice] = useState<string>(
    'Your exam answers and code submissions have been recorded and graded securely.'
  );
  const [wasTerminated, setWasTerminated] = useState(false);
  const [finalScore, setFinalScore] = useState<number | null>(null);

  const submittedRef = useRef(false);
  const lastInvigilatorMsgRef = useRef<string | null>(null);

  // Re-check environment on gate screen periodically
  useEffect(() => {
    if (!inGate) return;
    const check = window.setInterval(() => {
      setMultiMonitor(isMultiMonitorDetected());
      setDevtoolsOpen(isDevtoolCurrentlyOpen());
    }, 1200);
    return () => window.clearInterval(check);
  }, [inGate]);

  const handleSubmitExam = useCallback(
    async (
      reason: 'normal' | 'max-violations' | 'timeout' | 'manual-exit' = 'normal',
      overrideNotice?: string
    ) => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      setSubmitting(true);
      setShowSubmitConfirm(false);

      try {
        const res = await apiRequest(`/exams/${examId}/submit`, {
          method: 'POST',
          body: JSON.stringify({ reason, sid: sessionId })
        });
        await exitFullscreenSafe();
        setFinalScore(res.score ?? null);
        if (reason === 'max-violations') {
          setWasTerminated(true);
          setSubmissionNotice(
            overrideNotice ||
              'This exam was automatically submitted because the maximum number of security violations was reached.'
          );
        } else if (reason === 'timeout') {
          setSubmissionNotice('Time expired. Your exam has been automatically submitted and graded.');
        } else if (overrideNotice) {
          setSubmissionNotice(overrideNotice);
        }
        setIsSubmitted(true);
      } catch (err: any) {
        // If backend already submitted (e.g., invigilator ended it), still transition cleanly
        await exitFullscreenSafe();
        if (overrideNotice) {
          setSubmissionNotice(overrideNotice);
          setIsSubmitted(true);
        } else {
          submittedRef.current = false;
          alert(`Submission error: ${err.message}`);
        }
      } finally {
        setSubmitting(false);
      }
    },
    [examId, sessionId]
  );

  const handleStartExam = async () => {
    setError(null);
    if (isDevtoolCurrentlyOpen()) {
      setError('Developer Tools are currently open. Close Developer Tools before entering the exam.');
      return;
    }

    setStarting(true);
    try {
      // Request fullscreen immediately on the user click gesture before awaiting network
      const enteredFs = await enterFullscreenSafe();

      const res = await apiRequest(`/exams/${examId}/start`, {
        method: 'POST',
        body: JSON.stringify({ accessCode })
      });

      const cfg: ExamSecurityConfig = {
        requireFullscreen: res.config?.requireFullscreen !== false,
        blockClipboard: res.config?.blockClipboard !== false,
        blurProtection: res.config?.blurProtection !== false,
        maxViolations: Number(res.config?.maxViolations ?? 3),
        camera: res.config?.camera || 'off'
      };

      setExamTitle(res.title || 'Proctored Exam');
      setSessionId(res.session_id);
      setQuestions(res.questions || []);
      setAnswers(res.answers || {});
      setCodeAnswers(res.code || {});
      setSecurityConfig(cfg);

      const deadlineMs = new Date(res.deadline).getTime();
      const secLeft = Math.max(0, Math.floor((deadlineMs - Date.now()) / 1000));
      setTimeLeft(secLeft);
      setInGate(false);

      if (cfg.requireFullscreen && !enteredFs) {
        await enterFullscreenSafe();
      }
    } catch (err: any) {
      await exitFullscreenSafe();
      setError(err.message);
    } finally {
      setStarting(false);
    }
  };

  // Heartbeat & countdown timer
  useEffect(() => {
    if (inGate || isSubmitted || !sessionId) return;

    const beatInterval = window.setInterval(async () => {
      try {
        const res = await apiRequest<{
          ok: boolean;
          deadline?: string;
          message?: string | null;
          forceSubmitted?: boolean;
          score?: number;
        }>(`/exams/${examId}/beat`, {
          method: 'POST',
          body: JSON.stringify({ sid: sessionId })
        });

        if (res?.forceSubmitted) {
          submittedRef.current = true;
          await exitFullscreenSafe();
          setWasTerminated(true);
          if (res.score !== undefined) setFinalScore(res.score);
          setSubmissionNotice(res.message || 'This exam was ended by your faculty invigilator.');
          setIsSubmitted(true);
          return;
        }

        if (res?.deadline) {
          const updatedSec = Math.max(0, Math.floor((new Date(res.deadline).getTime() - Date.now()) / 1000));
          setTimeLeft(updatedSec);
        }

        if (res?.message && res.message !== lastInvigilatorMsgRef.current) {
          lastInvigilatorMsgRef.current = res.message;
          setInvigilatorMessage(res.message);
        }
      } catch {
        // Keep attempting next heartbeat
      }
    }, 10000);

    const timer = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          void handleSubmitExam('timeout');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      window.clearInterval(beatInterval);
      window.clearInterval(timer);
    };
  }, [inGate, isSubmitted, sessionId, examId, handleSubmitExam]);

  const handleViolation = useCallback(
    (reason: ViolationReason, count: number, detail?: string, weight?: number) => {
      setFlagsCount(count);
      const timeStr = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
      setViolationLog((prev) => [
        ...prev,
        { reason, detail, at: timeStr, weight: weight ?? 2 }
      ]);

      if (sessionId) {
        apiRequest<{ ok: boolean; forceSubmitted?: boolean; score?: number; message?: string }>(`/exams/${examId}/beat`, {
          method: 'POST',
          body: JSON.stringify({
            sid: sessionId,
            flags: [
              {
                type: reason,
                detail: detail || VIOLATION_LABEL[reason],
                weight: weight ?? 2
              }
            ]
          })
        })
          .then(async (res) => {
            if (res?.forceSubmitted && !submittedRef.current) {
              submittedRef.current = true;
              await exitFullscreenSafe();
              setWasTerminated(true);
              if (res.score !== undefined) setFinalScore(res.score);
              setSubmissionNotice(
                res.message || 'This exam was automatically terminated due to security violations.'
              );
              setIsSubmitted(true);
            }
          })
          .catch(() => {});
      }
    },
    [examId, sessionId]
  );

  const handleMaxViolations = useCallback(() => {
    void handleSubmitExam(
      'max-violations',
      `Exam auto-submitted after reaching ${securityConfig.maxViolations} security violations.`
    );
  }, [handleSubmitExam, securityConfig.maxViolations]);

  const handleExitFromPopup = useCallback(() => {
    if (submittedRef.current) {
      onExit();
      return;
    }
    void handleSubmitExam(
      'manual-exit',
      'You exited the protected exam room. Your progress has been submitted and recorded.'
    );
  }, [handleSubmitExam, onExit]);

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

  if (isSubmitted) {
    return (
      <div className="pe-submitted-wrap">
        <div className="card pe-submitted-card">
          {wasTerminated ? (
            <ShieldAlert size={52} color="var(--bad)" className="pe-submitted-icon" />
          ) : (
            <CheckCircle size={52} color="var(--ok)" className="pe-submitted-icon" />
          )}
          <h1 className="pe-submitted-title">
            {wasTerminated ? 'Exam Terminated & Submitted' : 'Exam Submitted!'}
          </h1>
          <p className="pe-submitted-desc">
            {submissionNotice}
          </p>
          {finalScore !== null && (
            <div className="pe-submitted-score">
              Final Score: {finalScore}
            </div>
          )}
          {violationLog.length > 0 && (
            <div className="pe-summary-flags">
              <div className="pe-summary-flags-title">
                Security Flags Recorded ({violationLog.length})
              </div>
              <ul>
                {violationLog.map((v, idx) => (
                  <li key={idx}>
                    <span>{VIOLATION_LABEL[v.reason]}</span>
                    <span>{v.at}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <button className="btn btn-brand pe-submitted-btn" onClick={onExit}>
            Return to Dashboard
          </button>
        </div>
      </div>
    );
  }

  if (inGate) {
    return (
      <div className="pe-gate-wrap">
        <div className="card pe-gate-card">
          <div className="pe-gate-head">
            <span className="pe-gate-icon">
              <ShieldCheck size={24} />
            </span>
            <div>
              <h1 className="pe-gate-title">Protected Exam Verification</h1>
              <p className="pe-gate-sub">
                Browser lockdown activates automatically once you begin. You can only leave via <b>Exit Exam</b> or <b>Finish Exam</b>.
              </p>
            </div>
          </div>

          {/* Pre-flight Environment Check */}
          <div className="pe-preflight-grid">
            <div className={`pe-check-item ${fsSupported ? 'ok' : 'warn'}`}>
              <Monitor size={16} />
              <div>
                <div className="pe-check-title">Fullscreen Lockdown</div>
                <div className="pe-check-sub">{fsSupported ? 'Supported & Ready' : 'Not supported in this browser'}</div>
              </div>
            </div>
            <div className={`pe-check-item ${kbLockSupported ? 'ok' : 'warn'}`}>
              <Keyboard size={16} />
              <div>
                <div className="pe-check-title">Keyboard Shortcut Lock</div>
                <div className="pe-check-sub">{kbLockSupported ? 'Full Chromium Lock Ready' : 'Standard Key Guard Ready'}</div>
              </div>
            </div>
            <div className={`pe-check-item ${!devtoolsOpen ? 'ok' : 'bad'}`}>
              <Lock size={16} />
              <div>
                <div className="pe-check-title">Developer Tools</div>
                <div className="pe-check-sub">{devtoolsOpen ? 'Open — Close DevTools first' : 'Closed & Protected'}</div>
              </div>
            </div>
            <div className={`pe-check-item ${!multiMonitor ? 'ok' : 'warn'}`}>
              <AlertTriangle size={16} />
              <div>
                <div className="pe-check-title">Display Check</div>
                <div className="pe-check-sub">{multiMonitor ? 'Multiple screens detected' : 'Single display verified'}</div>
              </div>
            </div>
          </div>

          <div className="pe-rules-box">
            <h4>Anti-Cheating Rules</h4>
            <ul>
              <li>Full-screen and keyboard lockdown stay active until you press <b>Exit Exam</b> or <b>Finish Exam</b>.</li>
              <li>Switching tabs, switching apps, opening another exam tab, exiting fullscreen, or opening DevTools immediately locks the screen and logs a violation.</li>
              <li>Copy, paste, cut, drag-and-drop, right-click, PrintScreen, and browser back navigation are blocked.</li>
              <li>Exceeding the warning limit will <b>automatically terminate and submit</b> your exam.</li>
            </ul>
          </div>

          {error && <div className="pe-gate-error" role="alert">{error}</div>}

          <div className="pe-code-field">
            <label htmlFor="code">Access Code (if announced by invigilator)</label>
            <input
              id="code"
              className="pe-code-input"
              placeholder="e.g. 1234 or leave empty"
              value={accessCode}
              onChange={(e) => setAccessCode(e.target.value)}
            />
          </div>

          <label className="pe-agree-label">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
            />
            <span>
              I agree to abide by the academic honor code and understand that violations are logged and auto-submit my exam.
            </span>
          </label>

          <div className="pe-gate-actions">
            <button
              className="btn btn-brand pe-start-btn"
              disabled={!agreed || starting || devtoolsOpen}
              onClick={handleStartExam}
            >
              {starting ? 'Locking Environment…' : 'Begin Protected Exam'}
            </button>
            <button className="btn btn-ghost pe-cancel-btn" onClick={onExit}>
              Cancel &amp; Exit
            </button>
          </div>
        </div>
      </div>
    );
  }

  const q = questions[currentIdx];
  const mins = Math.floor(timeLeft / 60);
  const secs = timeLeft % 60;
  const answeredCount = questions.filter(
    (quest) =>
      answers[quest.id] !== undefined ||
      (codeAnswers[quest.id] && codeAnswers[quest.id].trim().length > 0)
  ).length;
  const isLastQuestion = currentIdx >= questions.length - 1;

  const renderPaletteGrid = (closeOnPick = false) => (
    <>
      <div className="pe-palette-grid">
        {questions.map((quest, i) => {
          const isAnswered =
            answers[quest.id] !== undefined ||
            (codeAnswers[quest.id] && codeAnswers[quest.id].trim().length > 0);
          let btnClass = 'exam-palette-btn';
          if (i === currentIdx) btnClass += ' active';
          else if (isAnswered) btnClass += ' answered';

          return (
            <button
              key={quest.id}
              type="button"
              className={btnClass}
              onClick={() => {
                setCurrentIdx(i);
                if (closeOnPick) setShowPaletteSheet(false);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              {i + 1}
            </button>
          );
        })}
      </div>

      <div className="pe-palette-legend">
        <div className="pe-legend-item">
          <span className="pe-legend-swatch answered" />
          <span>Answered ({answeredCount})</span>
        </div>
        <div className="pe-legend-item">
          <span className="pe-legend-swatch current" />
          <span>Current</span>
        </div>
        <div className="pe-legend-item">
          <span className="pe-legend-swatch pending" />
          <span>Unanswered ({Math.max(0, questions.length - answeredCount)})</span>
        </div>
      </div>
    </>
  );

  return (
    <div className="pe-room-page">
      {/* Unified Zero-Install Fullscreen & Anti-Cheat Guard */}
      <ExamFullscreenPopup
        active={!inGate && !isSubmitted}
        title={examTitle}
        examType="Proctored Exam"
        maxViolations={securityConfig.maxViolations}
        allowClipboard={!securityConfig.blockClipboard}
        exitButtonLabel="Exit Exam"
        exitConfirmTitle="Exit & Submit Protected Exam?"
        exitConfirmMessage={`You have answered ${answeredCount} of ${questions.length} questions. Exiting now will submit your exam immediately and cannot be undone.`}
        invigilatorMessage={invigilatorMessage}
        onDismissInvigilatorMessage={() => setInvigilatorMessage(null)}
        onViolation={handleViolation}
        onMaxViolations={handleMaxViolations}
        onBackHome={handleExitFromPopup}
      />

      {/* Finish Exam Confirmation Modal */}
      {showSubmitConfirm && (
        <div className="penalty-overlay" onClick={() => !submitting && setShowSubmitConfirm(false)}>
          <div className="card pe-confirm-card" onClick={(e) => e.stopPropagation()}>
            <Send size={34} color="var(--brand)" className="pe-confirm-icon" />
            <h2 className="pe-confirm-title">Submit Exam?</h2>
            <p className="pe-confirm-desc">
              You have answered <b>{answeredCount}</b> of <b>{questions.length}</b> questions. Once submitted, you cannot return to the exam.
            </p>
            <div className="pe-confirm-actions">
              <button
                className="btn btn-ghost"
                disabled={submitting}
                onClick={() => setShowSubmitConfirm(false)}
              >
                Continue Writing
              </button>
              <button
                className="btn btn-brand"
                disabled={submitting}
                onClick={() => void handleSubmitExam('normal')}
              >
                {submitting ? 'Submitting…' : 'Confirm & Submit'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Question Palette Bottom Sheet */}
      {showPaletteSheet && (
        <div className="pe-sheet-backdrop" onClick={() => setShowPaletteSheet(false)}>
          <div
            className="pe-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Question Palette"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pe-sheet-handle" aria-hidden="true" />
            <div className="pe-sheet-head">
              <div>
                <h3>Question Palette</h3>
                <p>{answeredCount} of {questions.length} answered</p>
              </div>
              <button
                type="button"
                className="pe-sheet-close"
                onClick={() => setShowPaletteSheet(false)}
                aria-label="Close palette"
              >
                <X size={18} />
              </button>
            </div>
            <div className="pe-sheet-body">
              {renderPaletteGrid(true)}
            </div>
          </div>
        </div>
      )}

      {/* Exam Header */}
      <header className="exam-room-header">
        <div className="pe-header-left">
          <span className="pe-header-title" title={examTitle}>{examTitle}</span>
          <span className="tag pe-header-qpill">
            Q {currentIdx + 1}/{questions.length}
          </span>
        </div>

        <div className="pe-header-right">
          <span
            className={`chip pe-warn-chip ${flagsCount > 0 ? 'has-flags' : ''}`}
            title={`Warnings: ${flagsCount} of ${securityConfig.maxViolations}`}
          >
            <AlertTriangle size={14} />
            <span className="pe-warn-label">Warnings: </span>
            <span>{flagsCount}/{securityConfig.maxViolations}</span>
          </span>
          <span className={`chip pe-timer-chip ${timeLeft < 300 ? 'urgent' : ''}`}>
            <Timer size={14} />
            <span>{String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}</span>
          </span>
          <button
            className="btn btn-accent btn-sm pe-finish-btn"
            disabled={submitting}
            onClick={() => setShowSubmitConfirm(true)}
          >
            <span className="pe-finish-full">Finish Exam</span>
            <span className="pe-finish-short">Finish</span>
          </button>
        </div>
      </header>

      {/* Main Room Layout */}
      <main className="pe-room-main">
        {/* Left: Question Box */}
        <div className="card pe-question-card">
          <div className="pe-question-meta">
            <div className="pe-question-meta-left">
              <span className="pe-question-index">Question {currentIdx + 1} of {questions.length}</span>
              <span className="tag tag-brand">{q?.type?.toUpperCase()}</span>
            </div>
            <span className="pe-question-id">ID: {q?.id}</span>
          </div>

          <h2 className="pe-question-title">{q?.title}</h2>
          <p className="pe-question-body">{q?.statement || q?.q}</p>

          {q?.type === 'mcq' && q?.code && (
            <pre className="mcq-code-snippet"><code>{q.code}</code></pre>
          )}

          {q?.type === 'mcq' && (
            <div className="pe-mcq-options">
              {q?.options?.map((opt: string, i: number) => (
                <button
                  key={i}
                  type="button"
                  className={`mcq-option-btn pe-mcq-opt ${answers[q.id] === i ? 'selected' : ''}`}
                  onClick={() => handleSaveAnswer(q.id, i)}
                >
                  <span className="pe-opt-letter">{String.fromCharCode(65 + i)}</span>
                  <span className="pe-opt-text">{opt}</span>
                </button>
              ))}
            </div>
          )}

          {q?.type === 'code' && (
            <div className="pe-code-wrap">
              <label htmlFor={`code-${q.id}`}>Your Code Solution</label>
              <textarea
                id={`code-${q.id}`}
                className="code-editor-area"
                rows={12}
                value={codeAnswers[q.id] || q.code || ''}
                onChange={(e) => handleSaveCode(q.id, e.target.value)}
                onPaste={(e) => {
                  if (securityConfig.blockClipboard) e.preventDefault();
                }}
                onCopy={(e) => {
                  if (securityConfig.blockClipboard) e.preventDefault();
                }}
                onCut={(e) => {
                  if (securityConfig.blockClipboard) e.preventDefault();
                }}
                onDrop={(e) => {
                  if (securityConfig.blockClipboard) e.preventDefault();
                }}
                spellCheck={false}
              />
            </div>
          )}

          <div className="pe-question-nav">
            <button
              className="btn btn-ghost"
              disabled={currentIdx === 0}
              onClick={() => setCurrentIdx((prev) => prev - 1)}
            >
              Previous
            </button>
            <button
              className="btn btn-brand"
              disabled={isLastQuestion}
              onClick={() => setCurrentIdx((prev) => prev + 1)}
            >
              Next Question <ArrowRight size={16} />
            </button>
          </div>
        </div>

        {/* Right: Desktop Question Palette */}
        <aside className="card pe-palette-card">
          <h4 className="pe-palette-heading">Question Palette</h4>
          {renderPaletteGrid(false)}
        </aside>
      </main>

      {/* Mobile Sticky Bottom Question Navigation Bar */}
      <nav className="pe-mobile-nav" aria-label="Exam question navigation">
        <button
          type="button"
          className="pe-mnav-btn"
          disabled={currentIdx === 0}
          onClick={() => {
            setCurrentIdx((prev) => prev - 1);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        >
          <ChevronLeft size={18} />
          <span>Prev</span>
        </button>

        <button
          type="button"
          className="pe-mnav-palette"
          onClick={() => setShowPaletteSheet(true)}
          aria-expanded={showPaletteSheet}
        >
          <LayoutGrid size={16} />
          <span>{currentIdx + 1} / {questions.length}</span>
          <span className="pe-mnav-count">· {answeredCount} done</span>
        </button>

        {isLastQuestion ? (
          <button
            type="button"
            className="pe-mnav-btn primary"
            disabled={submitting}
            onClick={() => setShowSubmitConfirm(true)}
          >
            <span>Finish</span>
            <Send size={15} />
          </button>
        ) : (
          <button
            type="button"
            className="pe-mnav-btn primary"
            onClick={() => {
              setCurrentIdx((prev) => prev + 1);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          >
            <span>Next</span>
            <ChevronRight size={18} />
          </button>
        )}
      </nav>
    </div>
  );
};
