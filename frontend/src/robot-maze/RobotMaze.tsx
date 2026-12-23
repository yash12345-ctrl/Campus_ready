import React, { useState, useEffect, useRef, useMemo } from 'react';
import './RobotMaze.css';
import { apiRequest } from '../api/client';
import { IdeEditor, IdeEditorHandle } from '../ide/IdeEditor';
import { IdeLanguage } from '../ide/types';
import { Progress } from '../types';
import {
  Bot,
  Play,
  Square,
  RotateCcw,
  ArrowLeft,
  Trophy,
  Flag,
  CheckCircle2,
  AlertCircle,
  Terminal,
  ChevronRight,
  Sparkles,
  Lightbulb,
  Repeat,
  Sun,
  Moon,
  Star,
  Compass,
  Zap,
  ArrowUp,
  ArrowDown,
  ArrowRight,
  Wifi,
  WifiOff,
  Clock,
  RefreshCw,
  X
} from 'lucide-react';

interface RobotMazeProps {
  onBack: () => void;
}

interface LevelMeta {
  level: number;
  name: string;
  plan: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  hint: string;
}

const LEVELS: LevelMeta[] = [
  {
    level: 1,
    name: 'First Launch',
    plan: 'RRR',
    difficulty: 'Easy',
    hint: 'Print RIGHT 3 times — one command per line.'
  },
  {
    level: 2,
    name: 'Loop Runway',
    plan: 'RRRRRR',
    difficulty: 'Easy',
    hint: 'Use a for-loop running 6 times to print RIGHT instead of repeating 6 lines!'
  },
  {
    level: 3,
    name: 'Right Angle Turn',
    plan: 'RRRDD',
    difficulty: 'Easy',
    hint: 'Move 3 steps RIGHT, then 2 steps DOWN.'
  },
  {
    level: 4,
    name: 'Staircase Pattern',
    plan: 'RRDDRRDD',
    difficulty: 'Easy',
    hint: 'Notice the repeating block: 2 RIGHT + 2 DOWN, repeated twice in a loop.'
  },
  {
    level: 5,
    name: 'South-East Sector',
    plan: 'DDDRRR',
    difficulty: 'Easy',
    hint: 'Go 3 steps DOWN first, then 3 steps RIGHT.'
  },
  {
    level: 6,
    name: 'Vertical Descent',
    plan: 'DDDDDD',
    difficulty: 'Medium',
    hint: 'A single loop of 6 iterations printing DOWN clears this cleanly.'
  },
  {
    level: 7,
    name: 'U-Channel Detour',
    plan: 'RRDDDRRRUU',
    difficulty: 'Medium',
    hint: 'Navigate the valley: 2 RIGHT → 3 DOWN → 3 RIGHT → 2 UP.'
  },
  {
    level: 8,
    name: 'Perimeter Sweep',
    plan: 'RRRRDDDD',
    difficulty: 'Medium',
    hint: 'Two back-to-back loops of 4: first RIGHT, then DOWN.'
  },
  {
    level: 9,
    name: 'Zig-Zag Circuit',
    plan: 'RRDDRRUURRDD',
    difficulty: 'Hard',
    hint: 'Break into segments: 2R, 2D, 2R, 2U, 2R, 2D — great for a helper function!'
  },
  {
    level: 10,
    name: 'Labyrinth Finale',
    plan: 'DDRRUURRRRDDDD',
    difficulty: 'Hard',
    hint: '2 DOWN → 2 RIGHT → 2 UP → 4 RIGHT → 4 DOWN. Write a move(dir, steps) helper!'
  }
];

type Direction = 'RIGHT' | 'LEFT' | 'UP' | 'DOWN';

const LANG_CONFIG: Record<
  IdeLanguage,
  {
    label: string;
    file: string;
    starter: string;
    cmdLine: (dir: Direction) => string;
    loopSnippet: (dir: Direction, count: number) => string;
  }
> = {
  c: {
    label: 'C',
    file: 'robot_nav.c',
    starter: `#include <stdio.h>\n\nint main(void) {\n    // Print one command per line: RIGHT, LEFT, UP, DOWN\n    for (int i = 0; i < 3; i++) {\n        printf("RIGHT\\n");\n    }\n    return 0;\n}\n`,
    cmdLine: (dir) => `    printf("${dir}\\n");`,
    loopSnippet: (dir, count) =>
      `    for (int i = 0; i < ${count}; i++) {\n        printf("${dir}\\n");\n    }`
  },
  cpp: {
    label: 'C++',
    file: 'robot_nav.cpp',
    starter: `#include <iostream>\nusing namespace std;\n\nint main() {\n    // Print one command per line: RIGHT, LEFT, UP, DOWN\n    for (int i = 0; i < 3; i++) {\n        cout << "RIGHT\\n";\n    }\n    return 0;\n}\n`,
    cmdLine: (dir) => `    cout << "${dir}\\n";`,
    loopSnippet: (dir, count) =>
      `    for (int i = 0; i < ${count}; i++) {\n        cout << "${dir}\\n";\n    }`
  },
  java: {
    label: 'Java',
    file: 'Main.java',
    starter: `public class Main {\n    public static void main(String[] args) {\n        // Print one command per line: RIGHT, LEFT, UP, DOWN\n        for (int i = 0; i < 3; i++) {\n            System.out.println("RIGHT");\n        }\n    }\n}\n`,
    cmdLine: (dir) => `        System.out.println("${dir}");`,
    loopSnippet: (dir, count) =>
      `        for (int i = 0; i < ${count}; i++) {\n            System.out.println("${dir}");\n        }`
  },
  python: {
    label: 'Python',
    file: 'robot_nav.py',
    starter: `# Print one command per line: RIGHT, LEFT, UP, DOWN\nfor _ in range(3):\n    print("RIGHT")\n`,
    cmdLine: (dir) => `print("${dir}")`,
    loopSnippet: (dir, count) => `for _ in range(${count}):\n    print("${dir}")`
  }
};

const DIR_ROTATION: Record<Direction, number> = {
  RIGHT: 0,
  DOWN: 90,
  LEFT: 180,
  UP: -90
};

const MAZE_DRAFTS_KEY = 'cr_maze_drafts_v2';
const REQUEST_TIMEOUT_MS = 15000;
const SLOW_NETWORK_MS = 3500;
const BURST_WINDOW_MS = 8000;
const BURST_MAX_CLICKS = 4;
const BURST_COOLDOWN_SEC = 5;
const NORMAL_COOLDOWN_SEC = 2;

type NetQuality = 'online' | 'slow' | 'offline';
type StatusKind = 'info' | 'success' | 'error' | 'warning';

interface NetworkInfoLike {
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

const detectNetQuality = (): NetQuality => {
  if (typeof navigator === 'undefined') return 'online';
  if (!navigator.onLine) return 'offline';
  const conn = (navigator as Navigator & { connection?: NetworkInfoLike }).connection;
  if (conn) {
    if (
      conn.effectiveType === 'slow-2g' ||
      conn.effectiveType === '2g' ||
      conn.effectiveType === '3g' ||
      (typeof conn.rtt === 'number' && conn.rtt >= 600) ||
      (typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink < 1.2)
    ) {
      return 'slow';
    }
  }
  return 'online';
};

const loadSavedDrafts = (): Record<string, string> => {
  try {
    const raw = localStorage.getItem(MAZE_DRAFTS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

export const RobotMaze: React.FC<RobotMazeProps> = ({ onBack }) => {
  const editorRef = useRef<IdeEditorHandle | null>(null);
  const animRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const inFlightRef = useRef<boolean>(false);
  const abortRef = useRef<AbortController | null>(null);
  const abortReasonRef = useRef<'timeout' | 'cancel' | 'level-change' | null>(null);
  const clickHistoryRef = useRef<number[]>([]);
  const slowTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [level, setLevel] = useState(1);
  const [lang, setLang] = useState<IdeLanguage>('c');
  const [theme, setTheme] = useState<'vs-dark' | 'light'>('light');
  const [drafts, setDrafts] = useState<Record<string, string>>(loadSavedDrafts);

  const [compiling, setCompiling] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [netQuality, setNetQuality] = useState<NetQuality>(detectNetQuality);
  const [canRetry, setCanRetry] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const [robotPos, setRobotPos] = useState<[number, number]>([1, 1]);
  const [facing, setFacing] = useState<Direction>('RIGHT');
  const [visitedOrder, setVisitedOrder] = useState<string[]>(['1,1']);
  const [stepCount, setStepCount] = useState(0);
  const [activeStepIdx, setActiveStepIdx] = useState<number>(-1);
  const [crashStepIdx, setCrashStepIdx] = useState<number>(-1);
  const [crashed, setCrashed] = useState(false);
  const [speed, setSpeed] = useState<1 | 2 | 4>(1);
  const [lastTrace, setLastTrace] = useState<string[]>([]);
  const [clearedLevels, setClearedLevels] = useState<Set<number>>(new Set());
  const [levelWon, setLevelWon] = useState(false);
  const [awardedXp, setAwardedXp] = useState<number>(0);
  const [showHint, setShowHint] = useState(false);
  const [mobileView, setMobileView] = useState<'board' | 'code'>('board');
  const [status, setStatus] = useState<{ type: StatusKind; text: string }>({
    type: 'info',
    text: 'Print RIGHT, LEFT, UP, or DOWN to guide the robot to the flag.'
  });

  const currentMeta = LEVELS[level - 1] || LEVELS[0];
  const draftKey = `${lang}-L${level}`;
  const code = drafts[draftKey] ?? LANG_CONFIG[lang].starter;

  // Compute grid geometry synchronously from current level plan
  const { allowedSet, goalPos, optimalSteps } = useMemo(() => {
    const seq = currentMeta.plan;
    let r = 1;
    let c = 1;
    const allowed = new Set<string>(['1,1']);
    for (const ch of seq) {
      if (ch === 'D') r++;
      else if (ch === 'U') r--;
      else if (ch === 'R') c++;
      else if (ch === 'L') c--;
      allowed.add(`${r},${c}`);
    }
    return {
      allowedSet: allowed,
      goalPos: [r, c] as [number, number],
      optimalSteps: seq.length
    };
  }, [currentMeta]);

  const visitedSet = useMemo(() => new Set(visitedOrder), [visitedOrder]);

  // Hydrate previously cleared maze levels from backend progress
  useEffect(() => {
    let mounted = true;
    apiRequest<Progress>('/progress')
      .then((prog) => {
        if (!mounted || !prog?.completed) return;
        const cleared = new Set<number>();
        for (const item of prog.completed) {
          const m = /^maze-(10|[1-9])$/.exec(item);
          if (m) cleared.add(Number(m[1]));
        }
        setClearedLevels(cleared);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  // Save code drafts locally
  useEffect(() => {
    try {
      localStorage.setItem(MAZE_DRAFTS_KEY, JSON.stringify(drafts));
    } catch {
      // ignore storage errors
    }
  }, [drafts]);

  // Monitor online/offline & low-bandwidth network transitions
  useEffect(() => {
    const syncNet = () => {
      const next = detectNetQuality();
      setNetQuality(next);
      if (next === 'offline') {
        setStatus({
          type: 'warning',
          text: 'You are offline. Your code is auto-saved locally — reconnect to compile.'
        });
      }
    };

    window.addEventListener('online', syncNet);
    window.addEventListener('offline', syncNet);
    const conn = (navigator as Navigator & { connection?: NetworkInfoLike }).connection;
    conn?.addEventListener?.('change', syncNet);

    return () => {
      window.removeEventListener('online', syncNet);
      window.removeEventListener('offline', syncNet);
      conn?.removeEventListener?.('change', syncNet);
    };
  }, []);

  // Live cooldown countdown timer
  useEffect(() => {
    if (cooldownSec <= 0) return;
    const t = setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [cooldownSec]);

  const stopElapsedTracker = () => {
    if (slowTimerRef.current) {
      clearInterval(slowTimerRef.current);
      slowTimerRef.current = null;
    }
    setElapsedSec(0);
  };

  const abortPendingCompile = (reason: 'cancel' | 'level-change') => {
    if (abortRef.current) {
      abortReasonRef.current = reason;
      abortRef.current.abort();
      abortRef.current = null;
    }
    stopElapsedTracker();
    inFlightRef.current = false;
    setCompiling(false);
  };

  const clearAnimation = () => {
    if (animRef.current) {
      clearInterval(animRef.current);
      animRef.current = null;
    }
    setIsAnimating(false);
  };

  // Reset board & cancel stale requests whenever level changes
  useEffect(() => {
    if (window.innerWidth <= 768) {
      setMobileView('board');
    }

    clearAnimation();
    abortPendingCompile('level-change');
    setCanRetry(false);
    setRobotPos([1, 1]);
    setFacing('RIGHT');
    setVisitedOrder(['1,1']);
    setStepCount(0);
    setActiveStepIdx(-1);
    setCrashStepIdx(-1);
    setCrashed(false);
    setLastTrace([]);
    setLevelWon(false);
    setAwardedXp(0);
    setShowHint(false);
    setStatus({
      type: 'info',
      text: `Level ${level} · ${currentMeta.name}: Move from (1, 1) to (${goalPos[0]}, ${goalPos[1]}).`
    });
    return () => {
      if (window.innerWidth <= 768) {
      setMobileView('board');
    }

    clearAnimation();
      abortPendingCompile('level-change');
    };
  }, [level, currentMeta.name, goalPos]);

  const updateCode = (val: string) => {
    setDrafts((prev) => ({ ...prev, [draftKey]: val }));
  };

  const handleResetRobot = () => {
    if (window.innerWidth <= 768) {
      setMobileView('board');
    }

    clearAnimation();
    setRobotPos([1, 1]);
    setFacing('RIGHT');
    setVisitedOrder(['1,1']);
    setStepCount(0);
    setActiveStepIdx(-1);
    setCrashStepIdx(-1);
    setCrashed(false);
    setLevelWon(false);
    setStatus({
      type: 'info',
      text: 'Robot reset to (1, 1).'
    });
  };

  const handleResetCode = () => {
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[draftKey];
      return next;
    });
    handleResetRobot();
  };

  const insertIntoCode = (snippet: string) => {
    if (lang === 'c' || lang === 'cpp') {
      if (code.includes('return 0;')) {
        updateCode(code.replace('return 0;', `${snippet}\n    return 0;`));
        return;
      }
    } else if (lang === 'java') {
      const lastBrace = code.lastIndexOf('    }');
      if (lastBrace !== -1) {
        updateCode(`${code.slice(0, lastBrace)}${snippet}\n${code.slice(lastBrace)}`);
        return;
      }
    }
    updateCode(`${code.trimEnd()}\n${snippet}\n`);
  };

  const handleInsertCommand = (dir: Direction) => {
    insertIntoCode(LANG_CONFIG[lang].cmdLine(dir));
  };

  const handleInsertLoop = () => {
    insertIntoCode(LANG_CONFIG[lang].loopSnippet('RIGHT', 3));
  };

  const animateCommands = (cmds: string[], serverWon: boolean, xpEarned: number) => {
    if (window.innerWidth <= 768) {
      setMobileView('board');
    }

    clearAnimation();
    setRobotPos([1, 1]);
    setFacing('RIGHT');
    setVisitedOrder(['1,1']);
    setStepCount(0);
    setActiveStepIdx(-1);
    setCrashStepIdx(-1);
    setCrashed(false);
    setLevelWon(false);

    if (cmds.length === 0) {
      setStatus({
        type: 'error',
        text: 'Program produced no movement commands. Print RIGHT, LEFT, UP, or DOWN.'
      });
      return;
    }

    setIsAnimating(true);
    setStatus({ type: 'info', text: `Executing ${cmds.length} commands on grid...` });

    let r = 1;
    let c = 1;
    let step = 0;
    const delay = speed === 4 ? 70 : speed === 2 ? 135 : 250;

    animRef.current = setInterval(() => {
      if (step >= cmds.length) {
        if (window.innerWidth <= 768) {
      setMobileView('board');
    }

    clearAnimation();
        const reachedGoal = r === goalPos[0] && c === goalPos[1];
        if (reachedGoal || serverWon) {
          setLevelWon(true);
          setAwardedXp(xpEarned);
          setClearedLevels((prev) => new Set(prev).add(level));
          const isOptimal = cmds.length === optimalSteps;
          setStatus({
            type: 'success',
            text: `Level ${level} cleared in ${cmds.length} steps${isOptimal ? ' · Optimal path' : ''}${
              xpEarned > 0 ? ` · +${xpEarned} XP` : ''
            }`
          });
        } else {
          setStatus({
            type: 'error',
            text: `Stopped at (${r}, ${c}). Goal is at (${goalPos[0]}, ${goalPos[1]}).`
          });
        }
        return;
      }

      const rawCmd = cmds[step].toUpperCase();
      setActiveStepIdx(step);

      if (rawCmd !== 'RIGHT' && rawCmd !== 'LEFT' && rawCmd !== 'UP' && rawCmd !== 'DOWN') {
        if (window.innerWidth <= 768) {
      setMobileView('board');
    }

    clearAnimation();
        setCrashed(true);
        setCrashStepIdx(step);
        setStatus({
          type: 'error',
          text: `Invalid command "${cmds[step]}" at step ${step + 1}. Expected RIGHT, LEFT, UP, or DOWN.`
        });
        return;
      }

      const dir = rawCmd as Direction;
      setFacing(dir);

      let nr = r;
      let nc = c;
      if (dir === 'RIGHT') nc++;
      else if (dir === 'LEFT') nc--;
      else if (dir === 'DOWN') nr++;
      else if (dir === 'UP') nr--;

      const outOfBounds = nr < 1 || nr > 8 || nc < 1 || nc > 8;
      const hitWall = outOfBounds || !allowedSet.has(`${nr},${nc}`);

      if (hitWall) {
        if (window.innerWidth <= 768) {
      setMobileView('board');
    }

    clearAnimation();
        setCrashed(true);
        setCrashStepIdx(step);
        setStatus({
          type: 'error',
          text: outOfBounds
            ? `Boundary collision at step ${step + 1}: ${dir} leaves the 8×8 arena from (${r}, ${c}).`
            : `Wall collision at step ${step + 1}: ${dir} hit wall at (${nr}, ${nc}).`
        });
        return;
      }

      r = nr;
      c = nc;
      step++;
      setRobotPos([r, c]);
      setVisitedOrder((prev) => [...prev, `${r},${c}`]);
      setStepCount(step);
    }, delay);
  };

  const handleCancelCompile = () => {
    abortPendingCompile('cancel');
    setCanRetry(true);
    setStatus({
      type: 'warning',
      text: 'Compilation cancelled. You can edit your code or click Compile & Run again.'
    });
  };

  const handleRun = async () => {
    const now = Date.now();

    // 1. Track recent compile clicks to detect rapid spam / too many clicks
    clickHistoryRef.current = clickHistoryRef.current.filter((ts) => now - ts < BURST_WINDOW_MS);
    clickHistoryRef.current.push(now);

    // 2. Synchronous in-flight guard (blocks double-click & Ctrl+Enter spam instantly)
    if (inFlightRef.current) {
      if (clickHistoryRef.current.length >= BURST_MAX_CLICKS) {
        setCooldownSec((prev) => Math.max(prev, BURST_COOLDOWN_SEC));
        setStatus({
          type: 'warning',
          text: 'Too many clicks detected — compilation is already running. Please wait a moment.'
        });
      } else {
        setStatus({
          type: 'warning',
          text: 'Compilation is already in progress. Please wait for the server response.'
        });
      }
      return;
    }

    // 3. Cooldown / burst-click throttle guard
    if (cooldownSec > 0) {
      setStatus({
        type: 'warning',
        text: `Too many compile clicks — please wait ${cooldownSec}s before compiling again.`
      });
      return;
    }

    if (clickHistoryRef.current.length > BURST_MAX_CLICKS) {
      setCooldownSec(BURST_COOLDOWN_SEC);
      setStatus({
        type: 'warning',
        text: `Too many compile clicks in a short time. Cooling down for ${BURST_COOLDOWN_SEC}s to protect the compiler.`
      });
      return;
    }

    // 4. Offline check before sending request
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setNetQuality('offline');
      setCanRetry(true);
      setStatus({
        type: 'warning',
        text: 'No internet connection detected. Your code is safely auto-saved — reconnect and click Retry.'
      });
      return;
    }

    if (window.innerWidth <= 768) {
      setMobileView('board');
    }

    clearAnimation();
    inFlightRef.current = true;
    setCompiling(true);
    setCanRetry(false);
    setLevelWon(false);
    setCrashed(false);
    setCrashStepIdx(-1);
    setActiveStepIdx(-1);
    setRobotPos([1, 1]);
    setVisitedOrder(['1,1']);
    setStepCount(0);

    const isCurrentlySlow = detectNetQuality() === 'slow';
    setStatus({
      type: isCurrentlySlow ? 'warning' : 'info',
      text: isCurrentlySlow
        ? `Low network detected — compiling ${LANG_CONFIG[lang].label} code (may take a few seconds)...`
        : `Compiling & executing ${LANG_CONFIG[lang].label} code...`
    });

    const controller = new AbortController();
    abortRef.current = controller;
    abortReasonRef.current = null;

    const startedAt = Date.now();
    setElapsedSec(0);
    slowTimerRef.current = setInterval(() => {
      const secs = Math.floor((Date.now() - startedAt) / 1000);
      setElapsedSec(secs);
      if (secs * 1000 >= SLOW_NETWORK_MS) {
        setNetQuality((prev) => (prev === 'offline' ? 'offline' : 'slow'));
        setStatus({
          type: 'warning',
          text: `Low network detected — still waiting for compiler server (${secs}s)...`
        });
      }
    }, 1000);

    const timeoutId = setTimeout(() => {
      if (abortRef.current === controller) {
        abortReasonRef.current = 'timeout';
        controller.abort();
      }
    }, REQUEST_TIMEOUT_MS);

    try {
      const res = await apiRequest<{
        compile_output?: string;
        stderr?: string;
        stdout?: string;
        success?: boolean;
        awarded?: number;
      }>('/run', {
        method: 'POST',
        signal: controller.signal,
        body: JSON.stringify({
          source_code: code,
          lang,
          activity_id: `maze-${level}`
        })
      });

      const durationMs = Date.now() - startedAt;
      if (durationMs < SLOW_NETWORK_MS && navigator.onLine) {
        setNetQuality(detectNetQuality());
      }

      if (res.compile_output) {
        setStatus({ type: 'error', text: `Compile error:\n${res.compile_output.trim()}` });
        setCooldownSec(NORMAL_COOLDOWN_SEC);
        return;
      }

      if (res.stderr && !res.stdout) {
        setStatus({ type: 'error', text: `Runtime error:\n${res.stderr.trim()}` });
        setCooldownSec(NORMAL_COOLDOWN_SEC);
        return;
      }

      const cmds = (res.stdout || '')
        .trim()
        .split(/\s+/)
        .map((s) => s.toUpperCase())
        .filter(Boolean);

      setLastTrace(cmds);
      setCooldownSec(NORMAL_COOLDOWN_SEC);
      animateCommands(cmds, Boolean(res.success), Number(res.awarded || 0));
    } catch (err: any) {
      const msg = String(err?.message || '');
      const reason = abortReasonRef.current;

      if (reason === 'level-change' || reason === 'cancel') {
        return;
      }

      if (reason === 'timeout' || err?.name === 'AbortError') {
        setNetQuality(navigator.onLine ? 'slow' : 'offline');
        setCanRetry(true);
        setStatus({
          type: 'warning',
          text: 'Low network timeout — compiler server took too long to respond (>15s). Your code is saved; click Retry.'
        });
        return;
      }

      if (/too many|rate|429/i.test(msg)) {
        setCooldownSec(BURST_COOLDOWN_SEC);
        setStatus({
          type: 'warning',
          text: `Compiler rate limit reached — please wait ${BURST_COOLDOWN_SEC}s before compiling again.`
        });
        return;
      }

      if (!navigator.onLine || /failed to fetch|networkerror|load failed|network/i.test(msg)) {
        setNetQuality(navigator.onLine ? 'slow' : 'offline');
        setCanRetry(true);
        setStatus({
          type: 'warning',
          text: 'Network error — could not reach compiler server. Check your connection and click Retry.'
        });
        return;
      }

      setStatus({ type: 'error', text: `Execution failed: ${msg}` });
    } finally {
      clearTimeout(timeoutId);
      stopElapsedTracker();
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      inFlightRef.current = false;
      setCompiling(false);
    }
  };

  const efficiencyStars = levelWon ? (stepCount <= optimalSteps ? 3 : stepCount <= optimalSteps + 2 ? 2 : 1) : 0;
  const clearPct = Math.round((clearedLevels.size / LEVELS.length) * 100);

  return (
    <div className="rm-studio">
      {/* Clean Top Navigation Bar */}
      <header className="rm-topbar">
        <div className="rm-topbar-left">
          <button type="button" className="rm-back-btn" onClick={onBack}>
            <ArrowLeft size={15} />
            <span>Dashboard</span>
          </button>

          <span className="rm-topbar-div" aria-hidden="true" />

          <div className="rm-brand">
            <h1>Robot Maze</h1>
            <span className="rm-brand-meta">
              Level {level} · {currentMeta.name}
            </span>
            <span className="rm-brand-meta-short">L{level}</span>
            <span className={`rm-diff-tag ${currentMeta.difficulty.toLowerCase()}`}>
              {currentMeta.difficulty}
            </span>
          </div>
        </div>

        {/* 10-Level Selector */}
        <nav className="rm-level-strip" aria-label="Maze Levels">
          {LEVELS.map((m) => {
            const cleared = clearedLevels.has(m.level);
            const active = level === m.level;
            return (
              <button
                key={m.level}
                type="button"
                className={`rm-lvl-pill ${active ? 'active' : ''} ${cleared ? 'cleared' : ''}`}
                onClick={() => setLevel(m.level)}
                title={`Level ${m.level}: ${m.name} (${m.difficulty})`}
              >
                <span>{m.level}</span>
                {cleared && !active && <span className="rm-lvl-dot" aria-hidden="true" />}
              </button>
            );
          })}
        </nav>

        <div className="rm-topbar-right">
          {netQuality !== 'online' && (
            <span
              className={`rm-net-pill ${netQuality}`}
              title={
                netQuality === 'offline'
                  ? 'No internet connection — code is auto-saved locally'
                  : 'Low bandwidth or slow server response detected'
              }
            >
              {netQuality === 'offline' ? <WifiOff size={13} /> : <Wifi size={13} />}
              <span>{netQuality === 'offline' ? 'Offline' : 'Slow network'}</span>
            </span>
          )}

          <div className="rm-progress-pill" title={`${clearedLevels.size} of 10 levels cleared`}>
            <Trophy size={13} />
            <span>{clearedLevels.size}/10</span>
            <div className="rm-mini-bar">
              <span style={{ width: `${clearPct}%` }} />
            </div>
          </div>

          <div className="rm-lang-switcher" role="tablist" aria-label="Language">
            {(['c', 'cpp', 'java', 'python'] as IdeLanguage[]).map((l) => (
              <button
                key={l}
                type="button"
                role="tab"
                aria-selected={lang === l}
                className={`rm-lang-btn ${lang === l ? 'active' : ''}`}
                onClick={() => setLang(l)}
              >
                {LANG_CONFIG[l].label}
              </button>
            ))}
          </div>

          <select
            className="rm-lang-select-mobile"
            value={lang}
            onChange={(e) => setLang(e.target.value as IdeLanguage)}
            aria-label="Language"
          >
            {(['c', 'cpp', 'java', 'python'] as IdeLanguage[]).map((l) => (
              <option key={l} value={l}>
                {LANG_CONFIG[l].label}
              </option>
            ))}
          </select>
        </div>
      </header>

      {/* Mobile Board / Code Switcher (visible ≤ 768px) */}
      <nav className="rm-mobile-tabs" aria-label="Maze workspace view">
        <button
          type="button"
          className={`rm-mtab ${mobileView === 'board' ? 'active' : ''}`}
          onClick={() => setMobileView('board')}
        >
          <Bot size={14} />
          <span>Maze Grid</span>
          {stepCount > 0 && <span className="rm-mtab-badge">{stepCount}/{optimalSteps}</span>}
        </button>
        <button
          type="button"
          className={`rm-mtab ${mobileView === 'code' ? 'active' : ''}`}
          onClick={() => {
            setMobileView('code');
            window.setTimeout(() => window.dispatchEvent(new Event('resize')), 40);
          }}
        >
          <Terminal size={14} />
          <span>Code ({LANG_CONFIG[lang].label})</span>
        </button>
      </nav>

      {/* Main Split Arena */}
      <div className={`rm-arena rm-mview-${mobileView}`}>
        {/* LEFT PANE: Maze Board */}
        <section className="rm-board-pane">
          <div className="rm-hud">
            <div className="rm-hud-metrics">
              <div className="rm-metric">
                <span className="rm-metric-k">Position</span>
                <strong className="rm-metric-v">
                  ({robotPos[0]}, {robotPos[1]})
                </strong>
              </div>
              <div className="rm-metric">
                <span className="rm-metric-k">Goal</span>
                <strong className="rm-metric-v goal">
                  ({goalPos[0]}, {goalPos[1]})
                </strong>
              </div>
              <div className="rm-metric">
                <span className="rm-metric-k">Steps</span>
                <strong className="rm-metric-v">
                  {stepCount}
                  <span> / {optimalSteps}</span>
                </strong>
              </div>
            </div>

            <div className="rm-hud-controls">
              <div className="rm-speed-group" aria-label="Playback speed">
                {([1, 2, 4] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`rm-speed-btn ${speed === s ? 'active' : ''}`}
                    onClick={() => setSpeed(s)}
                  >
                    {s}×
                  </button>
                ))}
              </div>

              <button
                type="button"
                className={`rm-hud-btn ${showHint ? 'active' : ''}`}
                onClick={() => setShowHint((v) => !v)}
                title="Show level hint"
              >
                <Lightbulb size={13} />
                <span>Hint</span>
              </button>

              <button
                type="button"
                className="rm-hud-btn icon-only"
                onClick={handleResetRobot}
                title="Reset robot to (1, 1)"
              >
                <RotateCcw size={13} />
              </button>
            </div>
          </div>

          {showHint && (
            <div className="rm-hint-banner">
              <Lightbulb size={14} style={{ flexShrink: 0 }} />
              <span>{currentMeta.hint}</span>
            </div>
          )}

          {/* 8x8 Grid with Coordinate Axes */}
          <div className="rm-grid-stage">
            <div className="rm-grid-wrap">
              <div className="rm-col-axis" aria-hidden="true">
                <span className="rm-axis-corner">
                  <Compass size={11} />
                </span>
                {Array.from({ length: 8 }).map((_, i) => (
                  <span key={i} className="rm-axis-label">
                    {i + 1}
                  </span>
                ))}
              </div>

              <div className="rm-grid-body">
                <div className="rm-row-axis" aria-hidden="true">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <span key={i} className="rm-axis-label">
                      {i + 1}
                    </span>
                  ))}
                </div>

                <div className="rm-grid">
                  {Array.from({ length: 64 }).map((_, idx) => {
                    const r = Math.floor(idx / 8) + 1;
                    const c = (idx % 8) + 1;
                    const key = `${r},${c}`;
                    const isRobot = robotPos[0] === r && robotPos[1] === c;
                    const isGoal = goalPos[0] === r && goalPos[1] === c;
                    const isStart = r === 1 && c === 1;
                    const isAllowed = allowedSet.has(key);
                    const isVisited = visitedSet.has(key);

                    let cls = 'rm-cell';
                    if (!isAllowed) cls += ' wall';
                    else cls += ' path';
                    if (isVisited && isAllowed && !isRobot) cls += ' visited';
                    if (isGoal) cls += ' goal';
                    if (isRobot) cls += crashed ? ' robot crashed' : ' robot';

                    return (
                      <div key={idx} className={cls} title={`(${r}, ${c})`}>
                        {isRobot ? (
                          <div className="rm-robot-unit">
                            <Bot size={19} strokeWidth={2.1} />
                            <span
                              className="rm-robot-dir"
                              style={{ transform: `rotate(${DIR_ROTATION[facing]}deg)` }}
                              aria-hidden="true"
                            />
                          </div>
                        ) : isGoal ? (
                          <Flag size={16} strokeWidth={2.2} />
                        ) : isStart ? (
                          <span className="rm-start-tag">S</span>
                        ) : isVisited && isAllowed ? (
                          <span className="rm-trail-dot" />
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Single Unified Status & Trace Footer */}
          <div className="rm-telemetry-foot">
            <div className={`rm-status-box ${status.type}`}>
              <div className="rm-status-main">
                {status.type === 'success' ? (
                  <CheckCircle2 size={15} style={{ flexShrink: 0 }} />
                ) : status.type === 'error' ? (
                  <AlertCircle size={15} style={{ flexShrink: 0 }} />
                ) : status.type === 'warning' ? (
                  netQuality === 'offline' ? (
                    <WifiOff size={15} style={{ flexShrink: 0 }} />
                  ) : (
                    <Clock size={15} style={{ flexShrink: 0 }} />
                  )
                ) : (
                  <Sparkles size={15} style={{ flexShrink: 0 }} />
                )}
                <span>{status.text}</span>
              </div>

              {levelWon && (
                <div className="rm-status-right">
                  <div className="rm-stars" aria-label={`${efficiencyStars} of 3 stars`}>
                    {[1, 2, 3].map((n) => (
                      <Star
                        key={n}
                        size={13}
                        fill={n <= efficiencyStars ? '#eab308' : 'none'}
                        color={n <= efficiencyStars ? '#ca8a04' : '#cbd5e1'}
                      />
                    ))}
                  </div>
                  {level < LEVELS.length && (
                    <button
                      type="button"
                      className="rm-next-btn sm"
                      onClick={() => setLevel((l) => Math.min(LEVELS.length, l + 1))}
                    >
                      <span>Next level</span>
                      <ChevronRight size={14} />
                    </button>
                  )}
                </div>
              )}
            </div>

            {lastTrace.length > 0 && (
              <div className="rm-trace-strip" aria-label="Executed command trace">
                <Terminal size={13} className="rm-trace-ico" />
                <div className="rm-trace-pills">
                  {lastTrace.map((cmd, idx) => {
                    const stateCls =
                      idx === crashStepIdx
                        ? 'crash'
                        : idx === activeStepIdx && isAnimating
                          ? 'active'
                          : idx < stepCount
                            ? 'done'
                            : '';
                    return (
                      <span key={idx} className={`rm-trace-pill ${stateCls}`}>
                        <em>{idx + 1}</em>
                        {cmd}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Mobile quick CTA right below board */}
            <div className="rm-board-mobile-cta">
              <button
                type="button"
                className="rm-secondary-btn"
                onClick={() => {
                  setMobileView('code');
                  window.setTimeout(() => window.dispatchEvent(new Event('resize')), 40);
                }}
              >
                <Terminal size={14} />
                <span>Edit Code</span>
              </button>
              {isAnimating ? (
                <button type="button" className="rm-run-btn stop" onClick={clearAnimation}>
                  <Square size={13} fill="currentColor" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="button"
                  className={`rm-run-btn ${cooldownSec > 0 ? 'cooldown' : ''}`}
                  onClick={handleRun}
                  disabled={compiling || cooldownSec > 0 || netQuality === 'offline'}
                >
                  <Play size={13} fill="currentColor" />
                  <span>{compiling ? 'Running…' : cooldownSec > 0 ? `Wait ${cooldownSec}s` : 'Run Code'}</span>
                </button>
              )}
            </div>
          </div>
        </section>

        {/* RIGHT PANE: Clean Code Editor */}
        <section className="rm-code-pane">
          <div className="rm-editor-bar">
            <div className="rm-editor-bar-left">
              <span className="rm-file-chip">{LANG_CONFIG[lang].file}</span>
              <span className="rm-cmd-hint">
                Output one per line: <code>RIGHT</code> <code>LEFT</code> <code>UP</code> <code>DOWN</code>
              </span>
            </div>

            <div className="rm-editor-bar-right">
              <button
                type="button"
                className="rm-mini-btn"
                onClick={() => setTheme((t) => (t === 'vs-dark' ? 'light' : 'vs-dark'))}
                title={theme === 'vs-dark' ? 'Switch to light editor' : 'Switch to dark editor'}
              >
                {theme === 'vs-dark' ? <Sun size={13} /> : <Moon size={13} />}
                <span>{theme === 'vs-dark' ? 'Light' : 'Dark'}</span>
              </button>
              <button type="button" className="rm-mini-btn" onClick={handleResetCode} title="Reset code to starter">
                <RotateCcw size={13} />
                <span>Reset</span>
              </button>
            </div>
          </div>

          <div className="rm-monaco-wrap">
            <IdeEditor
              ref={editorRef}
              value={code}
              lang={lang}
              theme={theme}
              onChange={updateCode}
              onRun={handleRun}
            />
          </div>

          {/* Quick Insert Bar */}
          <div className="rm-quick-bar">
            <span className="rm-quick-label">Insert</span>
            <button type="button" className="rm-cmd-btn" onClick={() => handleInsertCommand('UP')}>
              <ArrowUp size={12} /> UP
            </button>
            <button type="button" className="rm-cmd-btn" onClick={() => handleInsertCommand('DOWN')}>
              <ArrowDown size={12} /> DOWN
            </button>
            <button type="button" className="rm-cmd-btn" onClick={() => handleInsertCommand('LEFT')}>
              <ArrowLeft size={12} /> LEFT
            </button>
            <button type="button" className="rm-cmd-btn" onClick={() => handleInsertCommand('RIGHT')}>
              <ArrowRight size={12} /> RIGHT
            </button>
            <button type="button" className="rm-cmd-btn" onClick={handleInsertLoop}>
              <Repeat size={12} /> Loop (3×)
            </button>
          </div>

          {/* Action Footer */}
          <div className="rm-action-bar">
            <div className="rm-action-left">
              {isAnimating ? (
                <button type="button" className="rm-run-btn stop" onClick={clearAnimation}>
                  <Square size={13} fill="currentColor" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="button"
                  className={`rm-run-btn ${cooldownSec > 0 ? 'cooldown' : ''}`}
                  onClick={handleRun}
                  disabled={compiling || cooldownSec > 0 || netQuality === 'offline'}
                  title={
                    netQuality === 'offline'
                      ? 'Offline — reconnect to compile'
                      : cooldownSec > 0
                        ? `Please wait ${cooldownSec}s before compiling again`
                        : 'Run code (Ctrl+Enter)'
                  }
                >
                  {compiling ? (
                    <Zap size={14} className="rm-pulse-icon" />
                  ) : cooldownSec > 0 ? (
                    <Clock size={14} />
                  ) : netQuality === 'offline' ? (
                    <WifiOff size={14} />
                  ) : (
                    <Play size={13} fill="currentColor" />
                  )}
                  <span>
                    {compiling
                      ? elapsedSec >= 3
                        ? `Slow network (${elapsedSec}s)...`
                        : `Running ${LANG_CONFIG[lang].label}...`
                      : cooldownSec > 0
                        ? `Wait ${cooldownSec}s`
                        : netQuality === 'offline'
                          ? 'Offline'
                          : 'Run code'}
                  </span>
                </button>
              )}

              {compiling && (
                <button type="button" className="rm-secondary-btn cancel" onClick={handleCancelCompile}>
                  <X size={13} />
                  <span>Cancel</span>
                </button>
              )}

              {canRetry && !compiling && !isAnimating && cooldownSec === 0 && (
                <button type="button" className="rm-secondary-btn retry" onClick={handleRun}>
                  <RefreshCw size={13} />
                  <span>Retry</span>
                </button>
              )}

              {lastTrace.length > 0 && !isAnimating && !compiling && (
                <button
                  type="button"
                  className="rm-secondary-btn"
                  onClick={() => animateCommands(lastTrace, levelWon, 0)}
                >
                  <RotateCcw size={13} />
                  <span>Replay</span>
                </button>
              )}
            </div>

            <div className="rm-action-right">
              <span className="rm-kbd-tip">
                <kbd>Ctrl</kbd> + <kbd>Enter</kbd>
              </span>
              {levelWon && level < LEVELS.length && (
                <button
                  type="button"
                  className="rm-next-btn"
                  onClick={() => setLevel((l) => Math.min(LEVELS.length, l + 1))}
                >
                  <span>Level {level + 1}</span>
                  <ChevronRight size={14} />
                </button>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
