import React, { useEffect, useRef, useState, useCallback } from 'react';
import './ExamFullscreenPopup.css';
import {
  Maximize2,
  AlertTriangle,
  Home,
  ShieldCheck,
  ShieldAlert,
  Monitor,
  EyeOff,
  Ban,
  Lock,
  LogOut,
  X,
  MessageSquareWarning
} from 'lucide-react';
import {
  ViolationReason,
  ViolationEvent,
  VIOLATION_LABEL,
  VIOLATION_COPY,
  VIOLATION_WEIGHT,
  isFullscreenActive,
  isFullscreenSupported,
  isMultiMonitorDetected,
  isDevtoolCurrentlyOpen,
  lockExamKeys,
  unlockExamKeys,
  enterFullscreenSafe,
  exitFullscreenSafe,
  startDevtoolsGuard,
  startSingleTabGuard,
  startNavigationTrap
} from '../security/examSecurity';

export type { ViolationReason, ViolationEvent };
export { lockExamKeys, unlockExamKeys, enterFullscreenSafe, exitFullscreenSafe };

export interface ExamFullscreenPopupProps {
  /** Whether the fullscreen & anti-cheat guard is active. */
  active?: boolean;
  /** Title of the question or exam being attempted. */
  title?: string;
  /** Label such as "MCQ", "Coding", "Mock Interview", "Proctored Exam". */
  examType?: string;
  /** Maximum warnings before the attempt is terminated (default: 3). */
  maxViolations?: number;
  /** Allow copy/paste/selection inside code editors (default: false). */
  allowClipboard?: boolean;
  /** Custom label for the Exit Exam button in the top bar (default: "Exit Exam"). */
  exitButtonLabel?: string;
  /** Optional title for the exit confirmation modal. */
  exitConfirmTitle?: string;
  /** Optional message for the exit confirmation modal. */
  exitConfirmMessage?: string;
  /** Optional live warning banner pushed by faculty invigilator. */
  invigilatorMessage?: string | null;
  /** Dismiss handler for invigilator warning banner. */
  onDismissInvigilatorMessage?: () => void;
  /** Called when the user explicitly confirms Exit Exam or is returned home after termination. */
  onBackHome: () => void;
  /** Optional callback fired on every violation. */
  onViolation?: (reason: ViolationReason, count: number, detail?: string, weight?: number) => void;
  /** Optional callback fired when maxViolations is reached (e.g. auto-submit). */
  onMaxViolations?: (violations: ViolationEvent[]) => void;
}

type PopupMode = 'hidden' | 'enter' | 'violation' | 'confirm-exit' | 'terminated';

export const ExamFullscreenPopup: React.FC<ExamFullscreenPopupProps> = ({
  active = true,
  title,
  examType = 'Assessment',
  maxViolations = 3,
  allowClipboard = false,
  exitButtonLabel = 'Exit Exam',
  exitConfirmTitle = 'Exit Protected Exam?',
  exitConfirmMessage = 'Exiting will unlock full-screen mode and end your current session. Are you sure you want to leave?',
  invigilatorMessage,
  onDismissInvigilatorMessage,
  onBackHome,
  onViolation,
  onMaxViolations
}) => {
  const [mode, setMode] = useState<PopupMode>(() =>
    active && !isFullscreenActive() ? 'enter' : 'hidden'
  );
  const [reason, setReason] = useState<ViolationReason | null>(null);
  const [violations, setViolations] = useState<ViolationEvent[]>([]);
  const [fsError, setFsError] = useState<string | null>(null);
  const [multiMonitorWarn, setMultiMonitorWarn] = useState<boolean>(() => isMultiMonitorDetected());
  const fsSupported = isFullscreenSupported();

  const hasEnteredRef = useRef<boolean>(isFullscreenActive());
  const violationsRef = useRef<ViolationEvent[]>([]);
  const lastViolationAtRef = useRef<number>(0);
  const exitingIntentionallyRef = useRef<boolean>(false);
  const terminatedRef = useRef<boolean>(false);
  const modeRef = useRef<PopupMode>(mode);
  modeRef.current = mode;

  const triggerViolation = useCallback(
    (nextReason: ViolationReason, detail?: string) => {
      if (exitingIntentionallyRef.current || !hasEnteredRef.current || terminatedRef.current) return;
      // Do not stack repeated strikes while the violation or exit-confirmation modal is already blocking the exam
      if (modeRef.current === 'violation' || modeRef.current === 'confirm-exit') return;

      const now = Date.now();
      // Coalesce paired blur + visibilitychange + fullscreenchange events within 500ms into one strike
      if (now - lastViolationAtRef.current < 500) {
        setReason(nextReason);
        return;
      }
      lastViolationAtRef.current = now;

      const timeStr = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
      const weight = VIOLATION_WEIGHT[nextReason] ?? 2;
      const nextList: ViolationEvent[] = [
        ...violationsRef.current,
        { reason: nextReason, detail, at: timeStr, weight }
      ];
      violationsRef.current = nextList;
      const count = nextList.length;

      // Perform all state updates and parent callbacks at top level (never inside a setState updater)
      setReason(nextReason);
      setViolations(nextList);

      if (count >= maxViolations) {
        terminatedRef.current = true;
        modeRef.current = 'terminated';
        setMode('terminated');
        onViolation?.(nextReason, count, detail, weight);
        onMaxViolations?.(nextList);
      } else {
        modeRef.current = 'violation';
        setMode('violation');
        onViolation?.(nextReason, count, detail, weight);
      }
    },
    [maxViolations, onViolation, onMaxViolations]
  );

  // Sync mode when active toggles
  useEffect(() => {
    if (!active) {
      setMode('hidden');
      return;
    }
    setMultiMonitorWarn(isMultiMonitorDetected());
    if (terminatedRef.current) {
      setMode('terminated');
      return;
    }
    if (fsSupported && !isFullscreenActive()) {
      setMode(hasEnteredRef.current ? 'violation' : 'enter');
    } else if (!fsSupported && !hasEnteredRef.current) {
      setMode('enter');
    } else {
      hasEnteredRef.current = true;
      setMode('hidden');
    }
  }, [active, fsSupported]);

  // Apply text-selection lock class on body during non-clipboard attempts
  useEffect(() => {
    if (!active || allowClipboard) return;
    document.body.classList.add('efp-no-select');
    return () => {
      document.body.classList.remove('efp-no-select');
    };
  }, [active, allowClipboard]);

  // Offset page body while the fixed secure exam bar is visible
  useEffect(() => {
    if (!active || (mode !== 'hidden' && mode !== 'confirm-exit')) return;
    document.body.classList.add('efp-has-bar');
    return () => {
      document.body.classList.remove('efp-has-bar');
    };
  }, [active, mode]);

  // Attach all lockdown listeners, DevTools guard, single-tab guard, focus watchdog & history trap
  useEffect(() => {
    if (!active) return;

    if (isFullscreenActive()) {
      void lockExamKeys();
    }

    // 1. DevTools detector (disable-devtool, active strictly during exam)
    const stopDevtools = startDevtoolsGuard((detail) => {
      triggerViolation('devtools', detail);
    });

    // 2. Single-tab BroadcastChannel + storage enforcement
    const stopSingleTab = startSingleTabGuard((detail) => {
      triggerViolation('multi-tab', detail);
    });

    // 3. Browser Back / Forward button trap (must use Exit Exam button)
    const stopNavTrap = startNavigationTrap(() => {
      if (!exitingIntentionallyRef.current && hasEnteredRef.current) {
        triggerViolation('navigation', 'Browser back/forward button pressed');
      }
    });

    // 4. Focus watchdog (catches OS overlays like GNOME/Windows screenshot tools or Alt+Tab)
    const focusWatchdog = window.setInterval(() => {
      if (!hasEnteredRef.current || terminatedRef.current || exitingIntentionallyRef.current) return;
      if (modeRef.current !== 'hidden') return;

      if (!document.hasFocus()) {
        triggerViolation('window-blur', 'Window focus lost');
        return;
      }
      if (fsSupported && !isFullscreenActive()) {
        triggerViolation('fullscreen-exit', 'Fullscreen state lost');
      }
    }, 300);

    const onFullscreenChange = () => {
      if (terminatedRef.current || exitingIntentionallyRef.current) return;
      if (!isFullscreenActive()) {
        triggerViolation('fullscreen-exit');
      } else {
        hasEnteredRef.current = true;
        setFsError(null);
        if (modeRef.current !== 'confirm-exit') {
          setMode('hidden');
        }
        void lockExamKeys();
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        triggerViolation('tab-switch');
      }
    };

    const onWindowBlur = () => {
      if (!document.hidden) {
        triggerViolation('window-blur');
      }
    };

    const onResize = () => {
      if (!hasEnteredRef.current || terminatedRef.current) return;
      const widthGap = Math.abs(window.outerWidth - window.innerWidth);
      const heightGap = Math.abs(window.outerHeight - window.innerHeight);
      if (isFullscreenActive() && (widthGap > 180 || heightGap > 180)) {
        triggerViolation('devtools', 'Docked DevTools viewport shrink');
        return;
      }
      if (!isFullscreenActive() && window.innerWidth < window.screen.availWidth * 0.85) {
        triggerViolation('split-screen');
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      return false;
    };

    const onRightClickPointer = (e: MouseEvent) => {
      if (e.button === 2 || e.which === 3 || (!allowClipboard && (e.button === 1 || e.which === 2))) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
      }
    };

    const onClipboard = (e: ClipboardEvent) => {
      if (!allowClipboard) {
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
      }
    };

    const onBeforeInput = (e: InputEvent) => {
      if (!allowClipboard) {
        const blockedTypes = [
          'insertFromPaste',
          'insertFromPasteAsQuotation',
          'insertFromDrop',
          'insertFromYank',
          'deleteByCut'
        ];
        if (blockedTypes.includes(e.inputType)) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
        }
      }
    };

    const onDragDrop = (e: DragEvent) => {
      if (!allowClipboard) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const ctrlOrMeta = e.ctrlKey || e.metaKey;

      // Block Escape and ContextMenu keys so users cannot exit via Esc or open menus
      if (
        e.key === 'Escape' ||
        e.code === 'Escape' ||
        e.keyCode === 27 ||
        e.key === 'ContextMenu' ||
        (e.shiftKey && e.key === 'F10')
      ) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        return;
      }

      // PrintScreen / screenshot shortcut detection
      if (e.key === 'PrintScreen' || (e.metaKey && e.shiftKey && ['3', '4', '5', 's'].includes(key))) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        navigator.clipboard?.writeText?.('').catch(() => {});
        triggerViolation('shortcut', 'Screenshot key blocked');
        return;
      }

      // Block Alt+Tab / Meta+Tab / Ctrl+Tab where browser exposes them
      if ((e.altKey || e.ctrlKey || e.metaKey) && e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        triggerViolation('shortcut', 'Tab/Window switcher shortcut');
        return;
      }

      // Block DevTools (Windows/Linux Ctrl+Shift+I/J/C/K, macOS Cmd+Option+I/J/C/U/K, F12),
      // View Source, Print, Save, New Tab/Window, Reload, Address Bar, Function keys
      const isFunctionKey = /^F([1-9]|1[0-2])$/.test(e.key);
      const isDevTools =
        e.key === 'F12' ||
        (ctrlOrMeta && e.shiftKey && ['i', 'j', 'c', 'k', 'm'].includes(key)) ||
        (e.metaKey && e.altKey && ['i', 'j', 'c', 'u', 'k'].includes(key));
      const isNavigationOrShell =
        ctrlOrMeta && ['u', 'p', 's', 'r', 't', 'n', 'w', 'l', 'h', 'j', 'k', 'f', 'g'].includes(key);
      const isAltNav = e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || key === 'd');
      const isBlockedClipboard =
        !allowClipboard &&
        ((ctrlOrMeta && ['c', 'v', 'x', 'a'].includes(key) && !(key === 'a' && (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement))) ||
          (e.shiftKey && (e.key === 'Insert' || e.key === 'Delete')) ||
          (ctrlOrMeta && e.key === 'Insert'));

      if (isDevTools || isNavigationOrShell || isAltNav || isBlockedClipboard || isFunctionKey) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (isDevTools) {
          triggerViolation('devtools', `Shortcut ${e.key}`);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' ||
        e.code === 'Escape' ||
        e.keyCode === 27 ||
        e.key === 'F11' ||
        e.key === 'ContextMenu'
      ) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
      }
    };

    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!exitingIntentionallyRef.current && hasEnteredRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);
    document.addEventListener('mozfullscreenchange', onFullscreenChange);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('resize', onResize);
    window.addEventListener('contextmenu', onContextMenu, true);
    document.addEventListener('contextmenu', onContextMenu, true);
    window.addEventListener('mousedown', onRightClickPointer, true);
    window.addEventListener('mouseup', onRightClickPointer, true);
    window.addEventListener('auxclick', onRightClickPointer, true);
    window.addEventListener('copy', onClipboard, true);
    window.addEventListener('cut', onClipboard, true);
    window.addEventListener('paste', onClipboard, true);
    document.addEventListener('copy', onClipboard, true);
    document.addEventListener('cut', onClipboard, true);
    document.addEventListener('paste', onClipboard, true);
    window.addEventListener('beforeinput', onBeforeInput as EventListener, true);
    window.addEventListener('dragstart', onDragDrop, true);
    window.addEventListener('drop', onDragDrop, true);
    window.addEventListener('dragover', onDragDrop, true);
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    document.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('beforeunload', onBeforeUnload);

    return () => {
      stopDevtools();
      stopSingleTab();
      stopNavTrap();
      window.clearInterval(focusWatchdog);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
      document.removeEventListener('mozfullscreenchange', onFullscreenChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('contextmenu', onContextMenu, true);
      document.removeEventListener('contextmenu', onContextMenu, true);
      window.removeEventListener('mousedown', onRightClickPointer, true);
      window.removeEventListener('mouseup', onRightClickPointer, true);
      window.removeEventListener('auxclick', onRightClickPointer, true);
      window.removeEventListener('copy', onClipboard, true);
      window.removeEventListener('cut', onClipboard, true);
      window.removeEventListener('paste', onClipboard, true);
      document.removeEventListener('copy', onClipboard, true);
      document.removeEventListener('cut', onClipboard, true);
      document.removeEventListener('paste', onClipboard, true);
      window.removeEventListener('beforeinput', onBeforeInput as EventListener, true);
      window.removeEventListener('dragstart', onDragDrop, true);
      window.removeEventListener('drop', onDragDrop, true);
      window.removeEventListener('dragover', onDragDrop, true);
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      document.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [active, allowClipboard, triggerViolation]);

  const mountedRef = useRef<boolean>(false);

  // Clean up fullscreen & keyboard lock ONLY on real unmount.
  // Deferring via setTimeout(0) prevents React StrictMode's synchronous dev-mode
  // mount -> cleanup -> remount cycle from exiting fullscreen or leaving
  // exitingIntentionallyRef stuck at true on localhost.
  useEffect(() => {
    mountedRef.current = true;
    exitingIntentionallyRef.current = false;
    return () => {
      mountedRef.current = false;
      window.setTimeout(() => {
        if (!mountedRef.current) {
          exitingIntentionallyRef.current = true;
          void exitFullscreenSafe();
        }
      }, 0);
    };
  }, []);

  const handleEnterFullscreen = async () => {
    setFsError(null);
    exitingIntentionallyRef.current = false;

    if (isDevtoolCurrentlyOpen()) {
      setFsError('Developer Tools appear to be open. Close DevTools first, then click Enter Full Screen.');
      return;
    }

    if (fsSupported) {
      const ok = await enterFullscreenSafe();
      if (!ok) {
        setFsError('Full-screen request was blocked. Click "Enter Full Screen" again to allow it.');
        return;
      }
    }

    hasEnteredRef.current = true;
    modeRef.current = 'hidden';
    setMode('hidden');
  };

  const handleRequestExit = () => {
    modeRef.current = 'confirm-exit';
    setMode('confirm-exit');
  };

  const handleCancelExit = async () => {
    if (fsSupported) {
      if (!isFullscreenActive()) {
        await enterFullscreenSafe();
      } else {
        await lockExamKeys();
      }
    }
    modeRef.current = 'hidden';
    setMode('hidden');
  };

  const handleExitToHome = async () => {
    exitingIntentionallyRef.current = true;
    await exitFullscreenSafe();
    onBackHome();
  };

  if (!active) return null;

  const violationCount = violations.length;
  const remaining = Math.max(0, maxViolations - violationCount);
  const isViolation = mode === 'violation';
  const isTerminated = mode === 'terminated';
  const isConfirmExit = mode === 'confirm-exit';

  return (
    <>
      {/* Slim Live Proctoring Bar while in active fullscreen attempt */}
      {(mode === 'hidden' || isConfirmExit) && (
        <div className="efp-status-bar" role="status" aria-live="polite">
          <div className="efp-status-left">
            <span className="efp-live-dot" />
            <Lock size={13} />
            <span className="efp-status-label">Protected Exam Mode</span>
            <span className="efp-status-sep" />
            <span className="efp-status-type">{examType}</span>
          </div>

          <div className="efp-status-right">
            <span className={`efp-strikes-pill ${violationCount > 0 ? 'has-warn' : ''}`}>
              Warnings: {violationCount} / {maxViolations}
            </span>
            <button type="button" className="efp-status-exit" onClick={handleRequestExit}>
              <LogOut size={12} />
              <span>{exitButtonLabel}</span>
            </button>
          </div>
        </div>
      )}

      {/* Live Invigilator Warning Banner */}
      {invigilatorMessage && mode === 'hidden' && (
        <div className="efp-invigilator-banner" role="alert">
          <div className="efp-invigilator-inner">
            <MessageSquareWarning size={16} />
            <span>
              <strong>Invigilator Notice:</strong> {invigilatorMessage}
            </span>
          </div>
          {onDismissInvigilatorMessage && (
            <button
              type="button"
              className="efp-invigilator-close"
              onClick={onDismissInvigilatorMessage}
              aria-label="Dismiss invigilator notice"
            >
              <X size={14} />
            </button>
          )}
        </div>
      )}

      {/* Blocking Modal (Entry / Violation / Confirm Exit / Terminated) */}
      {mode !== 'hidden' && (
        <div
          className="efp-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="efp-modal-title"
        >
          <div className={`efp-card ${isViolation || isTerminated ? 'efp-card-warn' : ''}`}>
            <div className="efp-header">
              <div className={`efp-icon ${isViolation || isTerminated ? 'warn' : 'info'}`}>
                {isTerminated ? (
                  <ShieldAlert size={22} />
                ) : isViolation ? (
                  <AlertTriangle size={22} />
                ) : isConfirmExit ? (
                  <LogOut size={21} />
                ) : (
                  <Maximize2 size={21} />
                )}
              </div>

              <div className="efp-badges">
                <span className="efp-type-badge">{examType}</span>
                {(isViolation || isTerminated) && (
                  <span className="efp-warn-badge">
                    Warning {violationCount} / {maxViolations}
                  </span>
                )}
              </div>
            </div>

            <h2 id="efp-modal-title" className="efp-title">
              {isTerminated
                ? 'Exam Auto-Terminated'
                : isViolation
                  ? 'Security Violation Detected'
                  : isConfirmExit
                    ? exitConfirmTitle
                    : 'Enter Protected Full-Screen Mode'}
            </h2>

            {title && <p className="efp-subtitle">{title}</p>}

            {isConfirmExit ? (
              <div className="efp-confirm-box">
                <p className="efp-confirm-text">{exitConfirmMessage}</p>
              </div>
            ) : isTerminated ? (
              <div className="efp-alert-box">
                <p className="efp-alert-text">
                  You exceeded the maximum allowed security warnings ({maxViolations} / {maxViolations}).
                  This exam session has been locked and recorded.
                </p>
                <ul className="efp-log">
                  {violations.map((v, i) => (
                    <li key={i}>
                      <span>
                        {i + 1}. {VIOLATION_LABEL[v.reason]}
                      </span>
                      <span className="efp-log-time">{v.at}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : isViolation ? (
              <div className="efp-alert-box">
                <p className="efp-alert-text">
                  {reason ? VIOLATION_COPY[reason] : VIOLATION_COPY['fullscreen-exit']}
                </p>
                <p className="efp-alert-sub">
                  {remaining === 1
                    ? 'Final warning: 1 more violation will automatically terminate and submit your attempt.'
                    : `${remaining} warnings remaining before this attempt is automatically terminated.`}
                </p>
              </div>
            ) : (
              <>
                {multiMonitorWarn && (
                  <div className="efp-monitor-warn">
                    <AlertTriangle size={15} />
                    <span>Multiple displays detected. Keep your focus strictly on this exam window.</span>
                  </div>
                )}
                <ul className="efp-rules">
                  <li>
                    <Monitor size={15} />
                    <span>Full-screen & keyboard lock are required to unlock the exam.</span>
                  </li>
                  <li>
                    <EyeOff size={15} />
                    <span>
                      Tab switching, app switching, duplicate tabs, or exiting full screen records a
                      strike. <strong>{maxViolations} strikes</strong> auto-terminates the attempt.
                    </span>
                  </li>
                  <li>
                    <Ban size={15} />
                    <span>
                      Right-click, DevTools, PrintScreen, browser back navigation
                      {!allowClipboard ? ', and copy/paste' : ''} are blocked.
                    </span>
                  </li>
                  <li>
                    <ShieldCheck size={15} />
                    <span>
                      Only the <strong>{exitButtonLabel}</strong> button unlocks and exits the exam cleanly.
                    </span>
                  </li>
                </ul>
              </>
            )}

            {fsError && <p className="efp-error">{fsError}</p>}

            <div className="efp-actions">
              {isConfirmExit ? (
                <>
                  <button
                    type="button"
                    className="efp-btn efp-btn-secondary"
                    onClick={handleCancelExit}
                    autoFocus
                  >
                    <span>Continue Exam</span>
                  </button>
                  <button
                    type="button"
                    className="efp-btn efp-btn-danger"
                    onClick={handleExitToHome}
                  >
                    <LogOut size={15} />
                    <span>Confirm {exitButtonLabel}</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className={`efp-btn ${
                      isTerminated
                        ? 'efp-btn-primary'
                        : isViolation
                          ? 'efp-btn-danger-outline'
                          : 'efp-btn-secondary'
                    }`}
                    onClick={handleExitToHome}
                    autoFocus={isTerminated}
                  >
                    <Home size={15} />
                    <span>
                      {isTerminated
                        ? 'Return Home'
                        : isViolation
                          ? 'Exit Exam'
                          : 'Back Home'}
                    </span>
                  </button>

                  {!isTerminated && (
                    <button
                      type="button"
                      className="efp-btn efp-btn-primary"
                      onClick={handleEnterFullscreen}
                      autoFocus
                    >
                      <Maximize2 size={15} />
                      <span>
                        {isViolation
                          ? fsSupported
                            ? 'Return to Full Screen'
                            : 'Resume Protected Exam'
                          : fsSupported
                            ? 'Enter Full Screen'
                            : 'Start Protected Mode'}
                      </span>
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
