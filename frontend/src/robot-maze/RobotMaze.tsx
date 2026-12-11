import React, { useState, useEffect, useRef } from 'react';
import './RobotMaze.css';
import { apiRequest } from '../api/client';
import {
  Bot,
  Play,
  RotateCcw,
  ArrowLeft,
  Trophy,
  Flag,
  CheckCircle2,
  AlertCircle,
  Terminal,
  ChevronRight,
  Sparkles
} from 'lucide-react';

interface RobotMazeProps {
  onBack: () => void;
}

const PLANS = [
  'RRR',
  'RRRRRR',
  'RRRDD',
  'RRDDRRDD',
  'DDDRRR',
  'DDDDDD',
  'RRDDDRRRUU',
  'RRRRDDDD',
  'RRDDRRUURRDD',
  'DDRRUURRRRDDDD'
];

const DEFAULT_CODE = `#include <stdio.h>

int main() {
    // Print one command per line: RIGHT, LEFT, UP, DOWN
    printf("RIGHT\\n");
    printf("RIGHT\\n");
    printf("RIGHT\\n");
    return 0;
}
`;

export const RobotMaze: React.FC<RobotMazeProps> = ({ onBack }) => {
  const [level, setLevel] = useState(1);
  const [cCode, setCCode] = useState(DEFAULT_CODE);
  const [status, setStatus] = useState<{ type: 'info' | 'success' | 'error'; text: string }>({
    type: 'info',
    text: 'Write C commands to navigate the robot to the goal.'
  });
  const [compiling, setCompiling] = useState(false);
  const [robotPos, setRobotPos] = useState<[number, number]>([1, 1]);
  const [goalPos, setGoalPos] = useState<[number, number]>([1, 4]);
  const [allowedSet, setAllowedSet] = useState<Set<string>>(new Set(['1,1']));
  const [visitedSet, setVisitedSet] = useState<Set<string>>(new Set(['1,1']));
  const [stepCount, setStepCount] = useState(0);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [lastTrace, setLastTrace] = useState<string[]>([]);
  const [clearedLevels, setClearedLevels] = useState<Set<number>>(new Set());
  const [levelWon, setLevelWon] = useState(false);

  const animRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearAnimation = () => {
    if (animRef.current) {
      clearInterval(animRef.current);
      animRef.current = null;
    }
  };

  useEffect(() => {
    clearAnimation();
    const seq = PLANS[level - 1] || 'RRR';
    let r = 1;
    let c = 1;
    const allowed = new Set(['1,1']);
    for (const ch of seq) {
      if (ch === 'D') r++;
      else if (ch === 'U') r--;
      else if (ch === 'R') c++;
      else if (ch === 'L') c--;
      allowed.add(`${r},${c}`);
    }
    setAllowedSet(allowed);
    setGoalPos([r, c]);
    setRobotPos([1, 1]);
    setVisitedSet(new Set(['1,1']));
    setStepCount(0);
    setLastTrace([]);
    setLevelWon(false);
    setStatus({
      type: 'info',
      text: `Level ${level}: Navigate the robot to the green beacon.`
    });

    return () => clearAnimation();
  }, [level]);

  const handleResetRobot = () => {
    clearAnimation();
    setRobotPos([1, 1]);
    setVisitedSet(new Set(['1,1']));
    setStepCount(0);
    setLevelWon(false);
    setStatus({
      type: 'info',
      text: `Level ${level}: Robot reset to start (1, 1).`
    });
  };

  const handleInsertCommand = (cmd: 'RIGHT' | 'LEFT' | 'UP' | 'DOWN') => {
    const line = `    printf("${cmd}\\n");`;
    if (cCode.includes('return 0;')) {
      setCCode((prev) => prev.replace('return 0;', `${line}\n    return 0;`));
    } else {
      setCCode((prev) => `${prev}\n${line}`);
    }
  };

  const handleRun = async () => {
    clearAnimation();
    setCompiling(true);
    setLevelWon(false);
    setRobotPos([1, 1]);
    setVisitedSet(new Set(['1,1']));
    setStepCount(0);
    setStatus({ type: 'info', text: 'Compiling C code on server...' });

    try {
      const res = await apiRequest<{
        compile_output?: string;
        stdout?: string;
        success?: boolean;
      }>('/run', {
        method: 'POST',
        body: JSON.stringify({
          source_code: cCode,
          lang: 'c',
          activity_id: `maze-${level}`
        })
      });

      if (res.compile_output) {
        setStatus({ type: 'error', text: `Compile error:\n${res.compile_output}` });
        return;
      }

      const cmds = (res.stdout || '').trim().split(/\s+/).filter(Boolean);
      setLastTrace(cmds);
      animateRobot(cmds, Boolean(res.success));
    } catch (err: any) {
      setStatus({ type: 'error', text: `Error: ${err.message}` });
    } finally {
      setCompiling(false);
    }
  };

  const animateRobot = (cmds: string[], won: boolean) => {
    let r = 1;
    let c = 1;
    let step = 0;
    const delay = speed === 2 ? 120 : 230;

    animRef.current = setInterval(() => {
      if (step >= cmds.length) {
        clearAnimation();
        if (won) {
          setLevelWon(true);
          setClearedLevels((prev) => new Set(prev).add(level));
          setStatus({
            type: 'success',
            text: `Level ${level} Complete! Reached goal in ${cmds.length} steps (+20 XP).`
          });
        } else {
          setStatus({
            type: 'error',
            text: 'Robot stopped before reaching the goal or hit a wall.'
          });
        }
        return;
      }

      const cmd = cmds[step];
      if (cmd === 'RIGHT') c++;
      else if (cmd === 'LEFT') c--;
      else if (cmd === 'DOWN') r++;
      else if (cmd === 'UP') r--;

      setRobotPos([r, c]);
      setVisitedSet((prev) => new Set(prev).add(`${r},${c}`));
      step++;
      setStepCount(step);
    }, delay);
  };

  const optimalSteps = (PLANS[level - 1] || 'RRR').length;

  return (
    <div className="apple-maze-page">
      <div className="apple-maze-shell">
        {/* Top Bar */}
        <div className="apple-maze-topbar">
          <button className="apple-maze-back" onClick={onBack}>
            <ArrowLeft size={15} />
            <span>Back to Dashboard</span>
          </button>

          <div className="apple-maze-meta-pills">
            <span className="apple-maze-pill">
              <CheckCircle2 size={14} color="#16a34a" />
              <span>{clearedLevels.size} / 10 Cleared</span>
            </span>
            <span className="apple-maze-pill xp">
              <Trophy size={14} color="#ca8a04" />
              <span>20 XP / Level</span>
            </span>
          </div>
        </div>

        {/* Main Studio Card */}
        <div className="apple-maze-card">
          <div className="apple-maze-header">
            <div className="apple-maze-brand">
              <div className="apple-maze-icon">
                <Bot size={24} />
              </div>
              <div>
                <h1>Robot Maze Studio</h1>
                <p>
                  Program the unit in C using <code>RIGHT</code>, <code>LEFT</code>, <code>UP</code>, and <code>DOWN</code>.
                </p>
              </div>
            </div>
          </div>

          {/* Segmented Level Strip */}
          <div className="apple-maze-levels" role="tablist" aria-label="Maze Levels">
            {Array.from({ length: 10 }).map((_, i) => {
              const lvl = i + 1;
              const isCleared = clearedLevels.has(lvl);
              return (
                <button
                  key={lvl}
                  className={`apple-level-btn ${level === lvl ? 'active' : ''} ${isCleared ? 'cleared' : ''}`}
                  onClick={() => setLevel(lvl)}
                >
                  {isCleared && <CheckCircle2 size={13} />}
                  <span>Level {lvl}</span>
                </button>
              );
            })}
          </div>

          {/* Two-Column Arena */}
          <div className="apple-maze-arena">
            {/* Left: Maze Grid & Telemetry */}
            <div className="apple-board-panel">
              <div className="apple-telemetry-bar">
                <div className="apple-telemetry-items">
                  <span>
                    Steps: <strong>{stepCount}</strong>
                  </span>
                  <span>
                    Optimal: <strong>{optimalSteps}</strong>
                  </span>
                  <span>
                    Pos: <strong>({robotPos[0]}, {robotPos[1]})</strong>
                  </span>
                </div>

                <div className="apple-speed-toggle" aria-label="Playback speed">
                  <button
                    className={`apple-speed-btn ${speed === 1 ? 'active' : ''}`}
                    onClick={() => setSpeed(1)}
                  >
                    1×
                  </button>
                  <button
                    className={`apple-speed-btn ${speed === 2 ? 'active' : ''}`}
                    onClick={() => setSpeed(2)}
                  >
                    2×
                  </button>
                </div>
              </div>

              <div className="apple-maze-grid">
                {Array.from({ length: 64 }).map((_, idx) => {
                  const r = Math.floor(idx / 8) + 1;
                  const c = (idx % 8) + 1;
                  const key = `${r},${c}`;
                  const isRobot = robotPos[0] === r && robotPos[1] === c;
                  const isGoal = goalPos[0] === r && goalPos[1] === c;
                  const isAllowed = allowedSet.has(key);
                  const isVisited = visitedSet.has(key);

                  let cellClass = 'apple-maze-cell';
                  if (!isAllowed) cellClass += ' wall';
                  else if (isRobot) cellClass += ' robot';
                  else if (isGoal) cellClass += ' goal';
                  else if (isVisited) cellClass += ' visited';

                  return (
                    <div key={idx} className={cellClass}>
                      {isRobot ? (
                        <Bot size={20} strokeWidth={2.2} />
                      ) : isGoal ? (
                        <Flag size={18} strokeWidth={2.2} />
                      ) : null}
                    </div>
                  );
                })}
              </div>

              <div className={`apple-maze-status ${status.type}`}>
                {status.type === 'success' ? (
                  <CheckCircle2 size={16} />
                ) : status.type === 'error' ? (
                  <AlertCircle size={16} />
                ) : (
                  <Sparkles size={16} />
                )}
                <span>{status.text}</span>
              </div>
            </div>

            {/* Right: Xcode-style C Editor */}
            <div className="apple-editor-panel">
              <div className="apple-editor-window">
                <div className="apple-editor-titlebar">
                  <div style={{ display: 'flex', alignItems: 'center' }}>
                    <div className="apple-traffic-lights">
                      <span className="apple-dot red" />
                      <span className="apple-dot yellow" />
                      <span className="apple-dot green" />
                    </div>
                    <span className="apple-editor-filename">robot_nav.c</span>
                  </div>

                  <div className="apple-editor-actions">
                    <button
                      className="apple-editor-ghost-btn"
                      onClick={handleResetRobot}
                    >
                      <RotateCcw size={12} />
                      <span>Reset</span>
                    </button>
                  </div>
                </div>

                <textarea
                  className="apple-editor-textarea"
                  value={cCode}
                  onChange={(e) => setCCode(e.target.value)}
                  spellCheck={false}
                />
              </div>

              <div className="apple-cmd-chips">
                <span className="apple-cmd-chips-label">Quick Insert:</span>
                {(['RIGHT', 'LEFT', 'UP', 'DOWN'] as const).map((dir) => (
                  <button
                    key={dir}
                    className="apple-cmd-chip"
                    onClick={() => handleInsertCommand(dir)}
                  >
                    + {dir}
                  </button>
                ))}
              </div>

              {lastTrace.length > 0 && (
                <div className="apple-trace-box">
                  <Terminal size={14} color="#64748b" />
                  <span>{lastTrace.join(' → ')}</span>
                </div>
              )}

              <div className="apple-maze-footer-actions">
                <button
                  className="apple-run-btn"
                  onClick={handleRun}
                  disabled={compiling}
                >
                  <Play size={15} />
                  <span>{compiling ? 'Compiling C...' : 'Compile & Run Robot'}</span>
                </button>

                {levelWon && level < 10 && (
                  <button
                    className="apple-next-btn"
                    onClick={() => setLevel((l) => Math.min(10, l + 1))}
                  >
                    <span>Next Level</span>
                    <ChevronRight size={15} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

