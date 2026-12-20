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
  Lock
} from 'lucide-react';

export type ViolationReason =
  | 'tab-switch'
  | 'window-blur'
  | 'fullscreen-exit'
  | 'split-screen'
  | 'devtools'
  | 'shortcut';

export interface ViolationEvent {
  reason: ViolationReason;
  at: string;
}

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
  /** Called when the user exits or is forced back home. */
  onBackHome: () => void;
  /** Optional callback fired on every violation. */
  onViolation?: (reason: ViolationReason, count: number) => void;
  /** Optional callback fired when maxViolations is reached (e.g. auto-submit). */
  onMaxViolations?: () => void;
}

type PopupMode = 'hidden' | 'enter' | 'violation' | 'terminated';

const REASON_LABEL: Record<ViolationReason, string> = {
  'tab-switch': 'Tab switch detected',
  'window-blur': 'Switched window / application',
  'fullscreen-exit': 'Exited full-screen mode',
  'split-screen': 'Window resized / split-screen detected',
  devtools: 'Developer tools detected',
  shortcut: 'Restricted key / screenshot attempt'
};

const REASON_COPY: Record<ViolationReason, string> = {
  'tab-switch': 'You switched to another browser tab. Tab switching is strictly prohibited.',
  'window-blur': 'This exam window lost focus (e.g. Alt+Tab or another app). Stay inside the exam window.',
  'fullscreen-exit': 'You exited full-screen mode. Full-screen mode must remain active throughout the attempt.',
  'split-screen': 'Window resizing or split-screen mode was detected. Keep the exam in full screen.',
  devtools: 'Browser developer tools were detected. Close developer tools to continue.',
  shortcut: 'A restricted shortcut or screenshot key was pressed.'
};

export const lockExamKeys = async (): Promise<void> => {
  try {
    const nav = navigator as Navigator & {
      keyboard?: { lock?: (keys?: string[]) => Promise<void> };
    };
    if (nav.keyboard?.lock) {
      await nav.keyboard.lock(['Escape']);
    }
  } catch {
    // Ignore unsupported browsers or non-secure contexts
  }
};

export const exitFullscreenSafe = async (): Promise<void> => {
  try {
    const nav = navigator as Navigator & { keyboard?: { unlock?: () => void } };
    nav.keyboard?.unlock?.();
  } catch {
    // Ignore unsupported browsers
  }
  try {
    if (document.fullscreenElement && document.exitFullscreen) {
      await document.exitFullscreen();
    }
  } catch {
    // Ignore if already exited
  }
};

export const ExamFullscreenPopup: React.FC<ExamFullscreenPopupProps> = ({
  active = true,
  title,
  examType = 'Assessment',
  maxViolations = 3,
  allowClipboard = false,
  onBackHome,
  onViolation,
  onMaxViolations
}) => {
  const [mode, setMode] = useState<PopupMode>(() =>
    active && !document.fullscreenElement ? 'enter' : 'hidden'
  );
  const [reason, setReason] = useState<ViolationReason | null>(null);
  const [violations, setViolations] = useState<ViolationEvent[]>([]);
  const [fsError, setFsError] = useState<string | null>(null);

  const hasEnteredRef = useRef<boolean>(Boolean(document.fullscreenElement));
  const lastViolationAtRef = useRef<number>(0);
  const exitingIntentionallyRef = useRef<boolean>(false);
  const terminatedRef = useRef<boolean>(false);

  const triggerViolation = useCallback(
    (nextReason: ViolationReason) => {
      if (exitingIntentionallyRef.current || !hasEnteredRef.current || terminatedRef.current) return;

      const now = Date.now();
      // Coalesce paired blur + visibilitychange events within 400ms into one strike
      if (now - lastViolationAtRef.current < 400) {
        setReason(nextReason);
        return;
      }
      lastViolationAtRef.current = now;
      setReason(nextReason);

      const timeStr = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });

      setViolations((prev) => {
        const nextList = [...prev, { reason: nextReason, at: timeStr }];
        const count = nextList.length;
        onViolation?.(nextReason, count);

        if (count >= maxViolations) {
          terminatedRef.current = true;
          setMode('terminated');
          onMaxViolations?.();
        } else {
          setMode('violation');
        }
        return nextList;
      });
    },
    [maxViolations, onViolation, onMaxViolations]
  );

  // Sync mode when active toggles
  useEffect(() => {
    if (!active) {
      setMode('hidden');
      return;
    }
    if (terminatedRef.current) {
      setMode('terminated');
      return;
    }
    if (!document.fullscreenElement) {
      setMode(hasEnteredRef.current ? 'violation' : 'enter');
    } else {
      hasEnteredRef.current = true;
      setMode('hidden');
    }
  }, [active]);

  // Apply text-selection lock class on body during MCQ / non-clipboard attempts
  useEffect(() => {
    if (!active || allowClipboard) return;
    document.body.classList.add('efp-no-select');
    return () => {
      document.body.classList.remove('efp-no-select');
    };
  }, [active, allowClipboard]);

  // Offset page body while the fixed secure exam bar is visible
  useEffect(() => {
    if (!active || mode !== 'hidden') return;
    document.body.classList.add('efp-has-bar');
    return () => {
      document.body.classList.remove('efp-has-bar');
    };
  }, [active, mode]);

  // Attach all lockdown listeners while active
  useEffect(() => {
    if (!active) return;

    if (document.fullscreenElement) {
      void lockExamKeys();
    }

    const onFullscreenChange = () => {
      if (terminatedRef.current) return;
      if (!document.fullscreenElement) {
        triggerViolation('fullscreen-exit');
      } else {
        hasEnteredRef.current = true;
        setFsError(null);
        setMode('hidden');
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
      // Detect docked DevTools or split-screen shrink
      const widthGap = Math.abs(window.outerWidth - window.innerWidth);
      const heightGap = Math.abs(window.outerHeight - window.innerHeight);
      if (document.fullscreenElement && (widthGap > 180 || heightGap > 180)) {
        triggerViolation('devtools');
        return;
      }
      if (!document.fullscreenElement && window.innerWidth < window.screen.availWidth * 0.85) {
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
      // Block right-click (button 2) and middle-click paste on Linux (button 1)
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

      // Block Escape and ContextMenu keys completely so users cannot exit via Esc or open menu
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

      // PrintScreen detection
      if (e.key === 'PrintScreen') {
        e.preventDefault();
        navigator.clipboard?.writeText?.('').catch(() => {});
        triggerViolation('shortcut');
        return;
      }

      // Block DevTools, View Source, Print, Save, New Tab/Window, Reload, Function keys
      const isFunctionKey = /^F([1-9]|1[0-2])$/.test(e.key);
      const isDevTools =
        e.key === 'F12' ||
        (ctrlOrMeta && e.shiftKey && ['i', 'j', 'c', 'k'].includes(key));
      const isNavigationOrShell =
        ctrlOrMeta && ['u', 'p', 's', 'r', 't', 'n', 'w', 'l'].includes(key);
      const isAltNav = e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight');
      const isBlockedClipboard =
        !allowClipboard &&
        ((ctrlOrMeta && ['c', 'v', 'x'].includes(key)) ||
          (e.shiftKey && (e.key === 'Insert' || e.key === 'Delete')) ||
          (ctrlOrMeta && e.key === 'Insert'));

      if (isDevTools || isNavigationOrShell || isAltNav || isBlockedClipboard || isFunctionKey) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (isDevTools) {
          triggerViolation('devtools');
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
      document.removeEventListener('fullscreenchange', onFullscreenChange);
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

  // Clean up fullscreen when unmounting the exam screen
  useEffect(() => {
    return () => {
      exitingIntentionallyRef.current = true;
      void exitFullscreenSafe();
    };
  }, []);

  const handleEnterFullscreen = async () => {
    setFsError(null);
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      }
      // Lock Escape & F11 in Chromium-based browsers so single-press Esc cannot exit fullscreen
      await lockExamKeys();
      hasEnteredRef.current = true;
      setMode('hidden');
    } catch {
      setFsError('Full-screen request was blocked. Click "Enter Full Screen" again to allow it.');
    }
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

  return (
    <>
      {/* Slim Live Proctoring Bar while in active fullscreen attempt */}
      {mode === 'hidden' && (
        <div className="efp-status-bar" role="status" aria-live="polite">
          <div className="efp-status-left">
            <span className="efp-live-dot" />
            <Lock size={13} />
            <span className="efp-status-label">Secure Exam Mode</span>
            <span className="efp-status-sep" />
            <span className="efp-status-type">{examType}</span>
          </div>

          <div className="efp-status-right">
            <span className={`efp-strikes-pill ${violationCount > 0 ? 'has-warn' : ''}`}>
              Warnings: {violationCount} / {maxViolations}
            </span>
            <button type="button" className="efp-status-exit" onClick={handleExitToHome}>
              Exit Exam
            </button>
          </div>
        </div>
      )}

      {/* Blocking Modal (Entry / Violation / Terminated) */}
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
                ? 'Attempt Terminated'
                : isViolation
                  ? 'Security Violation Detected'
                  : 'Enter Secure Full-Screen Mode'}
            </h2>

            {title && <p className="efp-subtitle">{title}</p>}

            {isTerminated ? (
              <div className="efp-alert-box">
                <p className="efp-alert-text">
                  You exceeded the maximum allowed warnings ({maxViolations} / {maxViolations}).
                  This session has been locked.
                </p>
                <ul className="efp-log">
                  {violations.map((v, i) => (
                    <li key={i}>
                      <span>{i + 1}. {REASON_LABEL[v.reason]}</span>
                      <span className="efp-log-time">{v.at}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : isViolation ? (
              <div className="efp-alert-box">
                <p className="efp-alert-text">
                  {reason ? REASON_COPY[reason] : REASON_COPY['fullscreen-exit']}
                </p>
                <p className="efp-alert-sub">
                  {remaining === 1
                    ? 'Final warning: 1 more violation will terminate your attempt.'
                    : `${remaining} warnings remaining before this attempt is automatically terminated.`}
                </p>
              </div>
            ) : (
              <ul className="efp-rules">
                <li>
                  <Monitor size={15} />
                  <span>Full-screen mode is required to unlock the question.</span>
                </li>
                <li>
                  <EyeOff size={15} />
                  <span>
                    Switching tabs, changing apps, or exiting full screen records a strike.{' '}
                    <strong>{maxViolations} strikes</strong> will terminate the attempt.
                  </span>
                </li>
                <li>
                  <Ban size={15} />
                  <span>
                    Right-click, DevTools, PrintScreen{!allowClipboard ? ', and copy/paste' : ''} are
                    blocked during the session.
                  </span>
                </li>
                <li>
                  <ShieldCheck size={15} />
                  <span>Navigation bars are hidden until you submit or exit.</span>
                </li>
              </ul>
            )}

            {fsError && <p className="efp-error">{fsError}</p>}

            <div className="efp-actions">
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
                      ? 'Exit & Go Home'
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
                  <span>{isViolation ? 'Return to Full Screen' : 'Enter Full Screen'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
