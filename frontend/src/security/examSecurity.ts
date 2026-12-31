import disableDevtool from 'disable-devtool';

export type ViolationReason =
  | 'tab-switch'
  | 'window-blur'
  | 'fullscreen-exit'
  | 'split-screen'
  | 'devtools'
  | 'multi-tab'
  | 'multi-monitor'
  | 'mouse-leave'
  | 'phone-detected'
  | 'camera-off'
  | 'shortcut'
  | 'clipboard'
  | 'navigation';

export interface ViolationEvent {
  reason: ViolationReason;
  detail?: string;
  at: string;
  weight: number;
}

export const VIOLATION_WEIGHT: Record<ViolationReason, number> = {
  'tab-switch': 3,
  'window-blur': 2,
  'fullscreen-exit': 3,
  'split-screen': 2,
  devtools: 4,
  'multi-tab': 4,
  'multi-monitor': 2,
  'mouse-leave': 1,
  'phone-detected': 3,
  'camera-off': 3,
  shortcut: 2,
  clipboard: 1,
  navigation: 2
};

export const VIOLATION_LABEL: Record<ViolationReason, string> = {
  'tab-switch': 'Tab switch detected',
  'window-blur': 'Switched window / application',
  'fullscreen-exit': 'Exited full-screen mode',
  'split-screen': 'Window resized / split-screen detected',
  devtools: 'Developer tools detected',
  'multi-tab': 'Opened exam in another tab',
  'multi-monitor': 'Multiple displays detected',
  'mouse-leave': 'Mouse left the exam window',
  'phone-detected': 'Mobile phone detected',
  'camera-off': 'Camera turned off during exam',
  shortcut: 'Restricted key / screenshot attempt',
  clipboard: 'Copy / paste attempt blocked',
  navigation: 'Attempted to leave or navigate back'
};

export const VIOLATION_COPY: Record<ViolationReason, string> = {
  'tab-switch':
    'You switched to another browser tab or minimized the browser. Tab switching is strictly prohibited.',
  'window-blur':
    'The exam window lost focus (e.g. Alt+Tab or clicking another application). Stay inside the exam window.',
  'fullscreen-exit':
    'You exited full-screen mode. Full-screen lockdown must remain active until you click Exit Exam.',
  'split-screen':
    'Window resizing or split-screen mode was detected. Keep the exam maximized in full screen.',
  devtools:
    'Browser Developer Tools were detected. Close Developer Tools immediately to continue.',
  'multi-tab':
    'Another tab of this exam was detected open. Close all other tabs immediately.',
  'multi-monitor':
    'An extended secondary monitor was detected. Disconnect extra displays during the exam.',
  'mouse-leave':
    'Your mouse cursor left the exam viewport. Keep the pointer inside the exam window.',
  'phone-detected':
    'A mobile phone was flagged during proctoring. Put away all external devices immediately.',
  'camera-off':
    'Your camera was turned off or disconnected. Questions are hidden until your video is turned back on.',
  shortcut:
    'A restricted shortcut or screenshot key was pressed. All external shortcuts are disabled.',
  clipboard:
    'Copy, cut, paste, and drag-and-drop are disabled during the protected exam.',
  navigation:
    'Browser back/forward navigation is locked. Use the Exit Exam button when you are ready to leave.'
};

// ============================================================================
// Fullscreen & Keyboard Lock API (Chromium full-lock + graceful fallback)
// ============================================================================

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  mozFullScreenElement?: Element | null;
  mozCancelFullScreen?: () => Promise<void> | void;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
  mozRequestFullScreen?: () => Promise<void> | void;
};

export const isFullscreenActive = (): boolean => {
  const doc = document as FullscreenDocument;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement || doc.mozFullScreenElement);
};

export const isFullscreenSupported = (): boolean => {
  const el = document.documentElement as FullscreenElement;
  return Boolean(el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen);
};

export const isKeyboardLockSupported = (): boolean => {
  const nav = navigator as Navigator & {
    keyboard?: { lock?: (keys?: string[]) => Promise<void> };
  };
  return Boolean(nav.keyboard?.lock);
};

export const isChromeOrEdgeBrowser = (): boolean => {
  try {
    const ua = navigator.userAgent || '';
    if (/Edg\//i.test(ua)) return true;
    return /Chrome\//i.test(ua) && !/OPR\/|Opera|Firefox|FxiOS/i.test(ua);
  } catch {
    return true;
  }
};

export const isMultiMonitorDetected = (): boolean => {
  try {
    const scr = window.screen as Screen & { isExtended?: boolean };
    return scr.isExtended === true;
  } catch {
    return false;
  }
};

export const lockExamKeys = async (): Promise<void> => {
  const nav = navigator as Navigator & {
    keyboard?: { lock?: (keys?: string[]) => Promise<void> };
  };
  if (!nav.keyboard?.lock) return;

  try {
    // Calling lock() with no args locks all supported system/browser shortcuts in fullscreen
    // (Escape short-press, F11, Ctrl+T/W/N/R, Alt+Tab on supported OSes).
    await nav.keyboard.lock();
  } catch {
    try {
      await nav.keyboard.lock(['Escape', 'F11']);
    } catch {
      // Ignore unsupported browsers or non-secure contexts
    }
  }
};

export const unlockExamKeys = (): void => {
  try {
    const nav = navigator as Navigator & {
      keyboard?: { unlock?: () => void };
    };
    nav.keyboard?.unlock?.();
  } catch {
    // Ignore unsupported browsers
  }
};

export const enterFullscreenSafe = async (): Promise<boolean> => {
  try {
    if (!isFullscreenActive()) {
      const el = document.documentElement as FullscreenElement;
      if (el.requestFullscreen) {
        await el.requestFullscreen({ navigationUI: 'hide' });
      } else if (el.webkitRequestFullscreen) {
        await el.webkitRequestFullscreen();
      } else if (el.mozRequestFullScreen) {
        await el.mozRequestFullScreen();
      } else {
        return false;
      }
    }
    await lockExamKeys();
    return true;
  } catch {
    return false;
  }
};

export const exitFullscreenSafe = async (): Promise<void> => {
  unlockExamKeys();
  try {
    const doc = document as FullscreenDocument;
    if (doc.fullscreenElement && doc.exitFullscreen) {
      await doc.exitFullscreen();
    } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
      await doc.webkitExitFullscreen();
    } else if (doc.mozFullScreenElement && doc.mozCancelFullScreen) {
      await doc.mozCancelFullScreen();
    }
  } catch {
    // Ignore if already exited
  }
};

// ============================================================================
// Singleton DevTools Guard (powered by disable-devtool, active ONLY in exam)
// ============================================================================

type DevtoolCallback = (detail?: string) => void;
let devtoolListeners = new Set<DevtoolCallback>();
let devtoolInitialized = false;

export const isDevtoolCurrentlyOpen = (): boolean => {
  try {
    if (devtoolInitialized && disableDevtool.isDevToolOpened()) {
      return true;
    }
  } catch {
    // Fallback to dimension check
  }
  // Only run outer/inner dimension gap heuristic on desktop viewports;
  // mobile/touch viewports often have browser chrome differences > 180px.
  if (window.innerWidth <= 768) return false;
  const widthGap = Math.abs(window.outerWidth - window.innerWidth);
  const heightGap = Math.abs(window.outerHeight - window.innerHeight);
  return widthGap > 180 || heightGap > 180;
};

export const startDevtoolsGuard = (onDetected: DevtoolCallback): (() => void) => {
  devtoolListeners.add(onDetected);

  try {
    if (!devtoolInitialized) {
      devtoolInitialized = true;
      disableDevtool({
        ondevtoolopen: (type) => {
          // Do NOT call next() so the SPA isn't redirected to an external 404 page;
          // let our exam lockdown modal handle the strike & backend logging cleanly.
          if (devtoolListeners.size === 0) return;
          const detail = `detector:${String(type)}`;
          devtoolListeners.forEach((cb) => cb(detail));
        },
        // Exclude Performance (6) and Debugger (5) detectors to eliminate false positives
        // on slower laptops, CPU throttling, and Chromium environments.
        detectors: [0, 1, 2, 3, 4, 7],
        interval: 800,
        clearIntervalWhenDevOpenTrigger: false,
        disableMenu: false,
        disableSelect: false,
        disableInputSelect: false,
        disableCopy: false,
        disableCut: false,
        disablePaste: false,
        clearLog: false,
        disableIframeParents: false,
        seo: false
      });
    }
    disableDevtool.isSuspend = false;
  } catch {
    // Fallback resize/shortcut detection still runs in the exam guard
  }

  return () => {
    devtoolListeners.delete(onDetected);
    if (devtoolListeners.size === 0 && devtoolInitialized) {
      try {
        disableDevtool.isSuspend = true;
      } catch {
        // Ignore
      }
    }
  };
};

// ============================================================================
// Single-Tab Enforcement (BroadcastChannel + localStorage fallback)
// ============================================================================

const CHANNEL_NAME = 'campusready-secure-exam-lock';
const STORAGE_KEY = 'campusready_active_exam_tab';

export const startSingleTabGuard = (onDuplicateTab: (detail?: string) => void): (() => void) => {
  const tabId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  let channel: BroadcastChannel | null = null;

  const announce = () => {
    const payload = { type: 'EXAM_TAB_ALIVE', tabId, ts: Date.now() };
    try {
      channel?.postMessage(payload);
    } catch {
      // Ignore
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore private mode restrictions
    }
  };

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (event) => {
        const msg = event.data;
        if (!msg || msg.tabId === tabId) return;
        if (msg.type === 'EXAM_TAB_ALIVE' || msg.type === 'EXAM_TAB_PING') {
          onDuplicateTab('Duplicate exam tab detected');
          // Reply so the other tab also knows an exam is already open
          if (msg.type === 'EXAM_TAB_PING') {
            try {
              channel?.postMessage({ type: 'EXAM_TAB_ALIVE', tabId, ts: Date.now() });
            } catch {
              // Ignore
            }
          }
        }
      };
      channel.postMessage({ type: 'EXAM_TAB_PING', tabId, ts: Date.now() });
    } catch {
      channel = null;
    }
  }

  const onStorage = (e: StorageEvent) => {
    if (e.key !== STORAGE_KEY || !e.newValue) return;
    try {
      const parsed = JSON.parse(e.newValue);
      if (parsed?.tabId && parsed.tabId !== tabId) {
        onDuplicateTab('Duplicate exam tab opened');
      }
    } catch {
      // Ignore
    }
  };

  window.addEventListener('storage', onStorage);
  announce();
  const heartbeat = window.setInterval(announce, 4000);

  return () => {
    window.clearInterval(heartbeat);
    window.removeEventListener('storage', onStorage);
    if (channel) {
      try {
        channel.close();
      } catch {
        // Ignore
      }
    }
    try {
      const existing = localStorage.getItem(STORAGE_KEY);
      if (existing && JSON.parse(existing)?.tabId === tabId) {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Ignore
    }
  };
};

// ============================================================================
// Browser History Trap (Prevents Back/Forward exit without clicking Exit Exam)
// ============================================================================

export const startNavigationTrap = (onAttemptedBack: () => void): (() => void) => {
  let released = false;
  const lockMarker = { __campusreadyExamLock: true };

  try {
    window.history.pushState(lockMarker, '', window.location.href);
  } catch {
    // Ignore history API errors
  }

  const onPopState = () => {
    if (released) return;
    try {
      window.history.pushState(lockMarker, '', window.location.href);
    } catch {
      // Ignore
    }
    onAttemptedBack();
  };

  window.addEventListener('popstate', onPopState);

  return () => {
    released = true;
    window.removeEventListener('popstate', onPopState);
  };
};
