import React, { useState, useEffect, useCallback, useRef } from 'react';
import './ProctoredExam.css';
import { apiRequest, getToken } from '../api/client';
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
  isChromeOrEdgeBrowser,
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
  Play,
  Camera,
  VideoOff,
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
  blockSecondScreen: boolean;
  chromeEdgeOnly: boolean;
  mouseLeaveLimit: number;
  phoneLimit: number;
  maxViolations: number;
  camera: string;
  microphone: boolean;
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
  const [examMode, setExamMode] = useState<'standard' | 'company_pattern' | 'debug_viva'>('standard');
  const [allowedLanguages, setAllowedLanguages] = useState<string[]>(['c', 'cpp', 'java', 'python']);
  const [hideTestCounts, setHideTestCounts] = useState(false);
  const [partALocked, setPartALocked] = useState(false);
  const [partMeta, setPartMeta] = useState<{ partATitle: string; partBTitle: string; strictPartOrder: boolean } | null>(null);
  const [sessionId, setSessionId] = useState('');
  const [questions, setQuestions] = useState<any[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [codeAnswers, setCodeAnswers] = useState<Record<string, string>>({});
  const [codeLangs, setCodeLangs] = useState<Record<string, string>>({});
  const [runOutput, setRunOutput] = useState<Record<string, any>>({});
  const [runningCode, setRunningCode] = useState(false);
  const [timeLeft, setTimeLeft] = useState(1800);
  const [flagsCount, setFlagsCount] = useState(0);
  const [violationLog, setViolationLog] = useState<ViolationEvent[]>([]);
  const [securityConfig, setSecurityConfig] = useState<ExamSecurityConfig>({
    requireFullscreen: true,
    blockClipboard: true,
    blurProtection: true,
    blockSecondScreen: true,
    chromeEdgeOnly: false,
    mouseLeaveLimit: 0,
    phoneLimit: 0,
    maxViolations: 3,
    camera: 'off',
    microphone: false
  });
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const gateVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraBoxRef = useRef<HTMLDivElement | null>(null);
  const pipVideoRef = useRef<HTMLVideoElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunkSeqRef = useRef<number>(0);
  const uploadQueueRef = useRef<Promise<void>>(Promise.resolve());
  const currentQidRef = useRef<string | null>(null);
  const [isChromeEdge] = useState(() => isChromeOrEdgeBrowser());
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraRequesting, setCameraRequesting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraBlocked, setCameraBlocked] = useState(false);
  const [recordingActive, setRecordingActive] = useState(false);

  const stopCameraAndRecorder = useCallback(async () => {
    try {
      const rec = recorderRef.current;
      if (rec && rec.state !== 'inactive') {
        await new Promise<void>((resolve) => {
          const timer = window.setTimeout(resolve, 1500);
          rec.addEventListener(
            'stop',
            () => {
              window.clearTimeout(timer);
              resolve();
            },
            { once: true }
          );
          try {
            rec.stop();
          } catch {
            window.clearTimeout(timer);
            resolve();
          }
        });
      }
      await Promise.race([
        uploadQueueRef.current,
        new Promise<void>((r) => window.setTimeout(r, 1500))
      ]);
    } catch {
      // ignore recorder stop errors
    }
    recorderRef.current = null;
    setRecordingActive(false);
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setCameraReady(false);
  }, []);

  const enableCamera = useCallback(async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Your browser does not support webcam access. Use Chrome or Edge.');
      return false;
    }
    setCameraRequesting(true);
    try {
      let stream: MediaStream;
      // Low-bandwidth proctoring constraints (320x240 @ 8-10fps) so 100s of concurrent exams never overload the server
      const videoConstraints = {
        width: { ideal: 320, max: 480 },
        height: { ideal: 240, max: 360 },
        frameRate: { ideal: 8, max: 12 },
        facingMode: 'user'
      };
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: true
        });
      } catch {
        // Fallback to video-only if microphone is absent or denied
        stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: false
        });
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      mediaStreamRef.current = stream;
      const vTrack = stream.getVideoTracks()[0];
      if (!vTrack || vTrack.readyState !== 'live') {
        setCameraError('Camera stream is not active. Please allow camera access and try again.');
        setCameraReady(false);
        return false;
      }
      setCameraReady(true);
      setCameraBlocked(false);
      setError(null);
      vTrack.addEventListener('ended', () => {
        setCameraReady(false);
        setCameraError('Camera stream stopped. Please turn on your camera to continue.');
      });
      if (gateVideoRef.current) {
        gateVideoRef.current.srcObject = stream;
        void gateVideoRef.current.play().catch(() => {});
      }
      if (pipVideoRef.current) {
        pipVideoRef.current.srcObject = stream;
        void pipVideoRef.current.play().catch(() => {});
      }
      return true;
    } catch {
      setCameraReady(false);
      setCameraError('Camera permission denied. Allow camera access in your browser bar to view exam questions.');
      return false;
    } finally {
      setCameraRequesting(false);
    }
  }, []);

  // Ensure camera & recorder are always released on component unmount
  useEffect(() => {
    return () => {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try { recorderRef.current.stop(); } catch {}
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }
    };
  }, []);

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

  // Bind live stream to gate preview video when mounted
  useEffect(() => {
    if (inGate && cameraReady && gateVideoRef.current && mediaStreamRef.current) {
      gateVideoRef.current.srcObject = mediaStreamRef.current;
      void gateVideoRef.current.play().catch(() => {});
    }
  }, [inGate, cameraReady]);

  // Bind live stream to exam-room PiP video when mounted
  useEffect(() => {
    if (!inGate && !isSubmitted && pipVideoRef.current && mediaStreamRef.current) {
      pipVideoRef.current.srcObject = mediaStreamRef.current;
      void pipVideoRef.current.play().catch(() => {});
    }
  }, [inGate, isSubmitted, cameraBlocked]);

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
        await stopCameraAndRecorder();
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
    [examId, sessionId, stopCameraAndRecorder]
  );

  const handleStartExam = async () => {
    setError(null);
    if (isDevtoolCurrentlyOpen()) {
      setError('Developer Tools are currently open. Close Developer Tools before entering the exam.');
      return;
    }

    const activeTrack = mediaStreamRef.current?.getVideoTracks()?.[0];
    if (!cameraReady || !activeTrack || activeTrack.readyState !== 'live') {
      const msg = 'Camera is not started. Please turn on your camera first to start the exam.';
      setCameraError(msg);
      setError(msg);
      cameraBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    if (!agreed) {
      setError('Please check the academic honor code agreement before starting the exam.');
      return;
    }

    setStarting(true);
    try {
      // Request fullscreen immediately on the user click gesture before awaiting network
      const enteredFs = await enterFullscreenSafe();

      const res = await apiRequest(`/exams/${examId}/start`, {
        method: 'POST',
        body: JSON.stringify({ accessCode, cameraVerified: true })
      });

      const cfg: ExamSecurityConfig = {
        requireFullscreen: res.config?.requireFullscreen !== false,
        blockClipboard: res.config?.blockClipboard !== false,
        blurProtection: res.config?.blurProtection !== false,
        blockSecondScreen: res.config?.blockSecondScreen !== false,
        chromeEdgeOnly: Boolean(res.config?.chromeEdgeOnly),
        mouseLeaveLimit: Number(res.config?.mouseLeaveLimit ?? 0),
        phoneLimit: Number(res.config?.phoneLimit ?? 0),
        maxViolations: Number(res.config?.maxViolations ?? 3),
        camera: 'on',
        microphone: Boolean(res.config?.microphone)
      };

      if (cfg.blockSecondScreen && isMultiMonitorDetected()) {
        await exitFullscreenSafe();
        setError('A secondary monitor is detected. Disconnect extra displays before starting.');
        return;
      }

      setExamTitle(res.title || 'Proctored Exam');
      setExamMode(res.mode || 'standard');
      setAllowedLanguages(Array.isArray(res.languages) && res.languages.length ? res.languages : ['c', 'cpp', 'java', 'python']);
      setHideTestCounts(Boolean(res.hideTestCounts));
      setPartALocked(Boolean(res.part_a_locked));
      setPartMeta(res.company_pattern || null);
      setSessionId(res.session_id);
      setQuestions(res.questions || []);
      setAnswers(res.answers || {});
      setCodeAnswers(res.code || {});
      setCodeLangs(res.code_lang || {});
      setSecurityConfig(cfg);

      // If Part A is already locked in company_pattern, jump straight to first Part B question
      if (res.mode === 'company_pattern' && res.part_a_locked && Array.isArray(res.questions)) {
        const bIdx = res.questions.findIndex((item: any) => item.part === 'B' || item.type === 'code');
        if (bIdx >= 0) setCurrentIdx(bIdx);
      }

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
        const focusedNow = typeof document !== 'undefined' ? !document.hidden && document.hasFocus() : true;
        const res = await apiRequest<{
          ok: boolean;
          deadline?: string;
          message?: string | null;
          forceSubmitted?: boolean;
          score?: number;
        }>(`/exams/${examId}/beat`, {
          method: 'POST',
          body: JSON.stringify({
            sid: sessionId,
            active_delta_sec: focusedNow ? 10 : 0,
            focused: focusedNow,
            qid: currentQidRef.current
          })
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

  const handleSaveCode = async (qid: string, val: string, langOverride?: string) => {
    const lang = langOverride || codeLangs[qid] || allowedLanguages[0] || 'c';
    setCodeAnswers((prev) => ({ ...prev, [qid]: val }));
    if (langOverride) setCodeLangs((prev) => ({ ...prev, [qid]: langOverride }));
    await apiRequest(`/exams/${examId}/code`, {
      method: 'POST',
      body: JSON.stringify({ qid, code: val, lang, sid: sessionId })
    }).catch(() => {});
  };

  const handleRunSampleCode = async (qid: string) => {
    setRunningCode(true);
    try {
      const lang = codeLangs[qid] || allowedLanguages[0] || 'c';
      const code = codeAnswers[qid] || questions[currentIdx]?.code || '';
      const res = await apiRequest(`/exams/${examId}/run-code`, {
        method: 'POST',
        body: JSON.stringify({ qid, code, lang, sid: sessionId })
      });
      setRunOutput((prev) => ({ ...prev, [qid]: res }));
    } catch (err: any) {
      setRunOutput((prev) => ({ ...prev, [qid]: { compile_output: err.message || 'Run failed' } }));
    } finally {
      setRunningCode(false);
    }
  };

  const handleAdvanceToPartB = async () => {
    if (!confirm('Lock Part A MCQs and move to Part B Coding? You cannot return to Part A once locked.')) return;
    try {
      await apiRequest(`/exams/${examId}/advance-part`, {
        method: 'POST',
        body: JSON.stringify({ sid: sessionId })
      });
      setPartALocked(true);
      const bIdx = questions.findIndex((item) => item.part === 'B' || item.type === 'code');
      if (bIdx >= 0) setCurrentIdx(bIdx);
    } catch (err: any) {
      alert(err.message || 'Failed to advance to Part B');
    }
  };

  // Keep current question id synced for attention timeline & stop camera on unmount/submit
  useEffect(() => {
    currentQidRef.current = questions[currentIdx]?.id ? String(questions[currentIdx].id) : null;
  }, [questions, currentIdx]);

  // Stop camera & recorder whenever exam finishes (including server force-submit)
  useEffect(() => {
    if (isSubmitted) {
      void stopCameraAndRecorder();
    }
  }, [isSubmitted, stopCameraAndRecorder]);

  // Live 2-second video feed frames + mid-exam camera-off lock + continuous MediaRecorder upload
  useEffect(() => {
    if (inGate || isSubmitted || !sessionId || !mediaStreamRef.current) return;
    const stream = mediaStreamRef.current;
    const vTrack = stream.getVideoTracks()[0];

    const onCameraLost = () => {
      if (submittedRef.current) return;
      setCameraBlocked(true);
      handleViolation('camera-off', flagsCount + 1, 'Camera stream stopped during exam', 3);
    };
    if (vTrack) vTrack.addEventListener('ended', onCameraLost);

    const vid = document.createElement('video');
    vid.srcObject = stream;
    vid.muted = true;
    vid.playsInline = true;
    void vid.play().catch(() => {});
    videoRef.current = vid;

    const captureFrame = () => {
      const liveTrack = mediaStreamRef.current?.getVideoTracks()?.[0];
      if (!liveTrack || liveTrack.readyState !== 'live' || !liveTrack.enabled) {
        setCameraBlocked(true);
        return;
      }
      if (!vid.videoWidth || !vid.videoHeight) return;
      const canvas = document.createElement('canvas');
      canvas.width = 240;
      canvas.height = 180;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(vid, 0, 0, 240, 180);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.48);
      void apiRequest(`/exams/${examId}/snapshot`, {
        method: 'POST',
        body: JSON.stringify({ sid: sessionId, image: dataUrl })
      }).catch(() => {});
    };

    // Random jitter (0-1200ms) spreads concurrent students so they never hammer the server in lockstep
    const jitterMs = Math.floor(Math.random() * 1200);
    const firstSnap = window.setTimeout(captureFrame, 800 + jitterMs);
    const snapInterval = window.setInterval(captureFrame, 4000 + Math.floor(jitterMs / 3));

    // Compressed low-bitrate MediaRecorder uploading raw binary chunks every 15s (zero base64 overhead!)
    let rec: MediaRecorder | null = null;
    if (typeof MediaRecorder !== 'undefined') {
      const preferred = [
        'video/webm;codecs=vp8,opus',
        'video/webm;codecs=vp8',
        'video/webm',
        'video/mp4'
      ];
      const mimeType = preferred.find((m) => MediaRecorder.isTypeSupported(m)) || '';
      try {
        const recOpts: MediaRecorderOptions = {
          videoBitsPerSecond: 90000,
          audioBitsPerSecond: 24000,
          ...(mimeType ? { mimeType } : {})
        };
        rec = new MediaRecorder(stream, recOpts);
        recorderRef.current = rec;
        chunkSeqRef.current = 0;

        rec.ondataavailable = (ev) => {
          if (!ev.data || ev.data.size === 0) return;
          const seq = chunkSeqRef.current++;
          const blob = ev.data;
          const finalMime = (rec?.mimeType || mimeType || 'video/webm').split(';')[0];
          const token = getToken();
          const qs = new URLSearchParams({
            sid: sessionId,
            seq: String(seq),
            mimeType: finalMime
          }).toString();

          uploadQueueRef.current = uploadQueueRef.current.then(async () => {
            try {
              await fetch(`/api/exams/${examId}/recording/chunk?${qs}`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/octet-stream',
                  ...(token ? { Authorization: `Bearer ${token}` } : {})
                },
                body: blob
              });
            } catch {
              // keep exam running even on transient network blip
            }
          });
        };
        rec.start(15000);
        setRecordingActive(true);
      } catch {
        setRecordingActive(false);
      }
    }

    return () => {
      if (vTrack) vTrack.removeEventListener('ended', onCameraLost);
      window.clearTimeout(firstSnap);
      window.clearInterval(snapInterval);
      if (rec && rec.state !== 'inactive') {
        try { rec.stop(); } catch {}
      }
    };
  }, [inGate, isSubmitted, sessionId, examId, cameraBlocked]);

  // Mouse-leave limit enforcement
  useEffect(() => {
    if (inGate || isSubmitted || !sessionId || securityConfig.mouseLeaveLimit <= 0) return;
    let lastAt = 0;
    const onLeave = () => {
      const now = Date.now();
      if (now - lastAt < 3000) return;
      lastAt = now;
      handleViolation('mouse-leave', flagsCount + 1, 'Pointer left exam viewport', 1);
    };
    document.addEventListener('mouseleave', onLeave);
    return () => document.removeEventListener('mouseleave', onLeave);
  }, [inGate, isSubmitted, sessionId, securityConfig.mouseLeaveLimit, flagsCount, handleViolation]);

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
            <div className={`pe-check-item ${isChromeEdge ? 'ok' : 'warn'}`}>
              <ShieldCheck size={16} />
              <div>
                <div className="pe-check-title">Browser Check</div>
                <div className="pe-check-sub">{isChromeEdge ? 'Chrome / Edge verified' : 'Non-Chromium browser (restricted if Chrome/Edge-only)'}</div>
              </div>
            </div>
          </div>

          {/* Mandatory Camera & Video Proctoring Check */}
          <div
            ref={cameraBoxRef}
            style={{
              border: `1.5px solid ${cameraReady ? '#22c55e' : cameraError ? '#ef4444' : '#f59e0b'}`,
              background: cameraReady ? '#f0fdf4' : cameraError ? '#fef2f2' : '#fffbeb',
              borderRadius: '12px',
              padding: '14px 16px',
              marginBottom: '16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '16px',
              flexWrap: 'wrap'
            }}
          >
            <div style={{ flex: 1, minWidth: '220px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, fontSize: '14.5px', color: cameraReady ? '#15803d' : '#92400e' }}>
                <Camera size={17} />
                <span>{cameraReady ? 'Camera Active · Live & Recording Ready' : 'Camera Access Required to Reveal Questions'}</span>
              </div>
              <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#475569' }}>
                {cameraReady
                  ? 'Your live video will be visible to the faculty invigilator and recorded during the exam.'
                  : 'Turn on your webcam first. Questions stay hidden until your camera is active.'}
              </p>
              {cameraError && (
                <div style={{ marginTop: '6px', fontSize: '12.5px', color: '#b91c1c', fontWeight: 600 }}>
                  {cameraError}
                </div>
              )}
              {!cameraReady && (
                <button
                  type="button"
                  className="btn btn-brand btn-sm"
                  style={{ marginTop: '10px' }}
                  disabled={cameraRequesting}
                  onClick={() => void enableCamera()}
                >
                  <Camera size={14} /> {cameraRequesting ? 'Requesting Camera…' : 'Turn On Camera'}
                </button>
              )}
            </div>

            {cameraReady && (
              <div style={{ position: 'relative', width: '168px', height: '112px', borderRadius: '10px', overflow: 'hidden', background: '#0f172a', border: '2px solid #22c55e', flexShrink: 0 }}>
                <video
                  ref={gateVideoRef}
                  autoPlay
                  muted
                  playsInline
                  style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }}
                />
                <span
                  style={{
                    position: 'absolute',
                    top: '6px',
                    left: '6px',
                    background: 'rgba(22, 163, 74, 0.9)',
                    color: '#fff',
                    fontSize: '10px',
                    fontWeight: 700,
                    padding: '2px 6px',
                    borderRadius: '999px'
                  }}
                >
                  ● LIVE
                </span>
              </div>
            )}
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

          {error && (
            <div className="pe-gate-error" role="alert" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
              <span>{error}</span>
              {!cameraReady && (
                <button
                  type="button"
                  className="btn btn-brand btn-sm"
                  disabled={cameraRequesting}
                  onClick={() => void enableCamera()}
                >
                  <Camera size={14} /> {cameraRequesting ? 'Starting Camera…' : 'Start Camera'}
                </button>
              )}
            </div>
          )}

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
              type="button"
              className="btn btn-brand pe-start-btn"
              disabled={starting}
              onClick={handleStartExam}
            >
              {starting ? 'Locking Environment…' : 'Begin Protected Exam'}
            </button>
            <button
              className="btn btn-ghost pe-cancel-btn"
              onClick={() => {
                void stopCameraAndRecorder();
                onExit();
              }}
            >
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
          const partDisabled =
            examMode === 'company_pattern' &&
            partMeta?.strictPartOrder !== false &&
            ((!partALocked && (quest.part === 'B' || quest.type === 'code')) ||
              (partALocked && (quest.part === 'A' || quest.type === 'mcq')));
          let btnClass = 'exam-palette-btn';
          if (i === currentIdx) btnClass += ' active';
          else if (isAnswered) btnClass += ' answered';

          return (
            <button
              key={quest.id}
              type="button"
              disabled={partDisabled}
              style={partDisabled ? { opacity: 0.4, cursor: 'not-allowed' } : undefined}
              className={btnClass}
              onClick={() => {
                if (partDisabled) return;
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

      {/* Camera-Off Lock Screen: hides all questions if student turns off camera mid-exam */}
      {cameraBlocked && (
        <div
          className="penalty-overlay"
          style={{ background: 'rgba(15, 23, 42, 0.96)', zIndex: 10020 }}
        >
          <div className="card" style={{ maxWidth: '460px', width: '100%', textAlign: 'center', padding: '28px 24px' }}>
            <VideoOff size={44} color="#dc2626" style={{ margin: '0 auto 12px' }} />
            <h2 style={{ margin: '0 0 8px' }}>Camera Turned Off — Questions Hidden</h2>
            <p style={{ color: 'var(--muted)', fontSize: '14px', margin: '0 0 18px' }}>
              Your webcam feed stopped. Turn your camera back on immediately to continue viewing exam questions.
            </p>
            {cameraError && (
              <div style={{ color: '#b91c1c', fontSize: '13px', marginBottom: '12px' }}>{cameraError}</div>
            )}
            <button
              type="button"
              className="btn btn-brand"
              style={{ width: '100%' }}
              disabled={cameraRequesting}
              onClick={() => void enableCamera()}
            >
              <Camera size={16} /> {cameraRequesting ? 'Reconnecting Camera…' : 'Turn Camera Back On'}
            </button>
          </div>
        </div>
      )}

      {/* Floating Live Self-Preview PiP with REC badge */}
      {!cameraBlocked && (
        <div
          style={{
            position: 'fixed',
            right: '18px',
            bottom: '18px',
            width: '156px',
            height: '112px',
            borderRadius: '12px',
            overflow: 'hidden',
            background: '#0f172a',
            border: '2px solid rgba(255,255,255,0.2)',
            boxShadow: '0 10px 28px rgba(15,23,42,0.35)',
            zIndex: 900
          }}
        >
          <video
            ref={pipVideoRef}
            autoPlay
            muted
            playsInline
            style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }}
          />
          <span
            style={{
              position: 'absolute',
              top: '6px',
              left: '6px',
              background: 'rgba(220, 38, 38, 0.9)',
              color: '#fff',
              fontSize: '10px',
              fontWeight: 700,
              padding: '2px 7px',
              borderRadius: '999px',
              letterSpacing: '0.4px'
            }}
          >
            ● {recordingActive ? 'REC' : 'LIVE'}
          </span>
        </div>
      )}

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
              <span className="tag tag-brand">{String(q?.type || 'item').replace('_', ' ').toUpperCase()}</span>
              {q?.marks ? <span className="tag">{q.marks} mark{q.marks === 1 ? '' : 's'}</span> : null}
            </div>
            <span className="pe-question-id">ID: {q?.id}</span>
          </div>

          <h2 className="pe-question-title">{q?.title}</h2>
          <p className="pe-question-body">{q?.statement || q?.q}</p>

          {(q?.type === 'mcq' || q?.type === 'true_false') && q?.code && (
            <pre className="mcq-code-snippet"><code>{q.code}</code></pre>
          )}

          {(q?.type === 'mcq' || q?.type === 'true_false') && (
            <div className="pe-mcq-options">
              {(q?.options?.length ? q.options : q?.type === 'true_false' ? ['True', 'False'] : []).map((opt: string, i: number) => (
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

          {q?.type === 'short_answer' && (
            <div style={{ marginTop: '14px' }}>
              <label htmlFor={`short-${q.id}`} style={{ display: 'block', fontWeight: 600, fontSize: '13.5px', marginBottom: '6px' }}>
                Your Short Answer
              </label>
              <input
                id={`short-${q.id}`}
                type="text"
                className="pe-code-input"
                placeholder="Type your answer here..."
                value={typeof answers[q.id] === 'string' ? answers[q.id] : ''}
                onChange={(e) => void handleSaveAnswer(q.id, e.target.value)}
                onPaste={(e) => { if (securityConfig.blockClipboard) e.preventDefault(); }}
                onCopy={(e) => { if (securityConfig.blockClipboard) e.preventDefault(); }}
              />
            </div>
          )}

          {q?.type === 'descriptive' && (
            <div style={{ marginTop: '14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <label htmlFor={`desc-${q.id}`} style={{ fontWeight: 600, fontSize: '13.5px', margin: 0 }}>
                  Your Detailed Answer
                </label>
                <span style={{ fontSize: '12px', color: 'var(--muted)' }}>
                  {String(answers[q.id] || '').trim() ? String(answers[q.id]).trim().split(/\s+/).length : 0} words
                </span>
              </div>
              <textarea
                id={`desc-${q.id}`}
                rows={8}
                className="code-editor-area"
                style={{ fontFamily: 'inherit', fontSize: '14px', lineHeight: 1.6 }}
                placeholder="Write your detailed explanation here..."
                value={typeof answers[q.id] === 'string' ? answers[q.id] : ''}
                onChange={(e) => void handleSaveAnswer(q.id, e.target.value)}
                onPaste={(e) => { if (securityConfig.blockClipboard) e.preventDefault(); }}
                onCopy={(e) => { if (securityConfig.blockClipboard) e.preventDefault(); }}
              />
            </div>
          )}

          {q?.type === 'code' && (
            <div className="pe-code-wrap">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', gap: '10px', flexWrap: 'wrap' }}>
                <label htmlFor={`code-${q.id}`} style={{ margin: 0 }}>
                  {examMode === 'debug_viva' ? 'Fix the Buggy Program Below' : 'Your Code Solution'}
                  {!hideTestCounts && typeof q.testCount === 'number' && q.testCount > 0 && (
                    <span style={{ marginLeft: '8px', fontSize: '12px', color: 'var(--muted)' }}>
                      ({q.testCount} test case{q.testCount === 1 ? '' : 's'})
                    </span>
                  )}
                </label>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <select
                    aria-label="Select coding language"
                    value={codeLangs[q.id] || q.lang || allowedLanguages[0] || 'c'}
                    onChange={(e) => void handleSaveCode(q.id, codeAnswers[q.id] ?? q.code ?? '', e.target.value)}
                    style={{ width: 'auto', padding: '4px 10px', fontSize: '12.5px' }}
                  >
                    {allowedLanguages.map((l) => (
                      <option key={l} value={l}>
                        {l.toUpperCase()}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={runningCode}
                    onClick={() => void handleRunSampleCode(q.id)}
                  >
                    <Play size={13} /> {runningCode ? 'Running…' : 'Run Sample'}
                  </button>
                </div>
              </div>
              <textarea
                id={`code-${q.id}`}
                className="code-editor-area"
                rows={12}
                value={codeAnswers[q.id] ?? q.code ?? ''}
                onChange={(e) => void handleSaveCode(q.id, e.target.value)}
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
              {runOutput[q.id] && (
                <div style={{ marginTop: '10px', padding: '10px 12px', borderRadius: '8px', background: '#f8fafc', border: '1px solid var(--line)', fontSize: '12.5px' }}>
                  {runOutput[q.id].compile_output ? (
                    <pre style={{ margin: 0, color: '#b91c1c', whiteSpace: 'pre-wrap' }}>{runOutput[q.id].compile_output}</pre>
                  ) : (
                    <div style={{ color: runOutput[q.id].all_sample_passed ? '#15803d' : '#b45309', fontWeight: 600 }}>
                      {runOutput[q.id].all_sample_passed ? '✓ Sample check passed' : '✗ Sample output did not match'}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {examMode === 'company_pattern' && !partALocked && (
            <div style={{ marginTop: '14px', padding: '12px 14px', borderRadius: '10px', background: '#eef2ff', border: '1px solid #c7d2fe', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '13px', color: '#1e1b4b' }}>
                <b>{partMeta?.partATitle || 'Part A · MCQs'}</b> — Lock Part A when ready to unlock <b>{partMeta?.partBTitle || 'Part B · Coding'}</b>.
              </span>
              <button type="button" className="btn btn-brand btn-sm" onClick={() => void handleAdvanceToPartB()}>
                Lock Part A &amp; Start Part B <ArrowRight size={14} />
              </button>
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
