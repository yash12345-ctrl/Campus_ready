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
  Send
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
      <div style={{ maxWidth: '560px', margin: '72px auto', padding: '0 16px' }}>
        <div className="card" style={{ textAlign: 'center', padding: '40px' }}>
          {wasTerminated ? (
            <ShieldAlert size={56} color="var(--bad)" style={{ margin: '0 auto 16px' }} />
          ) : (
            <CheckCircle size={56} color="var(--ok)" style={{ margin: '0 auto 16px' }} />
          )}
          <h1 style={{ marginBottom: '8px' }}>
            {wasTerminated ? 'Exam Terminated & Submitted' : 'Exam Submitted!'}
          </h1>
          <p style={{ color: 'var(--muted)', fontSize: '15px', lineHeight: 1.55 }}>
            {submissionNotice}
          </p>
          {finalScore !== null && (
            <div style={{ fontSize: '20px', fontWeight: 700, margin: '18px 0', color: 'var(--brand)' }}>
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
          <button className="btn btn-brand" onClick={onExit} style={{ marginTop: '16px' }}>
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
            <h1 style={{ margin: 0, fontSize: '24px' }}>Protected Exam Verification Gate</h1>
          </div>
          <p style={{ color: 'var(--muted)', fontSize: '14px', margin: 0 }}>
            Zero-install browser lockdown will activate automatically once you start. You can only leave by clicking <b>Exit Exam</b> or <b>Finish Exam</b>.
          </p>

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

          <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '8px', border: '1px solid var(--line)', margin: '18px 0' }}>
            <h4 style={{ margin: '0 0 8px' }}>Anti-Cheating Rules:</h4>
            <ul style={{ margin: 0, paddingLeft: '20px', fontSize: '13px', color: 'var(--ink-2)', lineHeight: 1.65 }}>
              <li>Full-screen and keyboard lockdown stay active until you press <b>Exit Exam</b> or <b>Finish Exam</b>.</li>
              <li>Switching tabs, switching apps (Alt+Tab), opening another exam tab, exiting fullscreen, or opening DevTools immediately locks the screen and logs a violation.</li>
              <li>Copy, paste, cut, drag-and-drop, right-click, PrintScreen, and browser back navigation are blocked.</li>
              <li>Exceeding the warning limit will <b>automatically terminate and submit</b> your exam.</li>
            </ul>
          </div>

          {error && <div className="login-error" style={{ marginBottom: '16px' }}>{error}</div>}

          <div style={{ marginBottom: '16px' }}>
            <label htmlFor="code">Access Code (Announced by Invigilator, if required)</label>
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
              I agree to abide by the academic honor code and understand that violations are logged and auto-submit my exam.
            </span>
          </label>

          <div className="row" style={{ gap: '12px' }}>
            <button
              className="btn btn-brand"
              disabled={!agreed || starting || devtoolsOpen}
              onClick={handleStartExam}
            >
              {starting ? 'Locking Environment...' : 'Begin Protected Exam'}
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
  const answeredCount = questions.filter(
    (quest) =>
      answers[quest.id] !== undefined ||
      (codeAnswers[quest.id] && codeAnswers[quest.id].trim().length > 0)
  ).length;

  return (
    <div>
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
        <div className="penalty-overlay">
          <div className="card" style={{ maxWidth: '440px', width: '100%', textAlign: 'center' }}>
            <Send size={36} color="var(--brand)" style={{ margin: '0 auto 12px' }} />
            <h2 style={{ margin: '0 0 8px' }}>Submit Exam?</h2>
            <p style={{ color: 'var(--muted)', fontSize: '14px', margin: '0 0 18px' }}>
              You have answered <b>{answeredCount}</b> of <b>{questions.length}</b> questions. Once submitted, you cannot return to the exam.
            </p>
            <div className="row" style={{ justifyContent: 'center', gap: '10px' }}>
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
                {submitting ? 'Submitting...' : 'Confirm & Submit'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Exam Header */}
      <header className="exam-room-header">
        <div className="row" style={{ gap: '10px' }}>
          <span style={{ fontWeight: 700, fontSize: '16px' }}>{examTitle}</span>
          <span className="tag" style={{ background: 'rgba(255,255,255,0.15)', color: '#fff' }}>
            Question {currentIdx + 1} of {questions.length}
          </span>
        </div>

        <div className="row" style={{ gap: '14px' }}>
          <span className="chip" style={{ color: flagsCount > 0 ? '#ef4444' : '#94a3b8', background: flagsCount > 0 ? 'rgba(239, 68, 68, 0.2)' : 'rgba(255,255,255,0.08)' }}>
            <AlertTriangle size={14} /> Warnings: {flagsCount}/{securityConfig.maxViolations}
          </span>
          <span className="chip" style={{ color: timeLeft < 300 ? '#ef4444' : '#f59e0b', fontWeight: 700 }}>
            <Timer size={14} /> {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
          </span>
          <button
            className="btn btn-accent btn-sm"
            disabled={submitting}
            onClick={() => setShowSubmitConfirm(true)}
          >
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
              const isAnswered =
                answers[quest.id] !== undefined ||
                (codeAnswers[quest.id] && codeAnswers[quest.id].trim().length > 0);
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
              <span>Answered ({answeredCount})</span>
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
