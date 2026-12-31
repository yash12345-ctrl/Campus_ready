import React, { useState, useEffect, useCallback, useRef } from 'react';
import './StudentSprintGames.css';
import { apiRequest } from '../../api/client';
import {
  ArrowLeft, ArrowRight, Play, Send, Swords, ShieldAlert, Camera, Printer,
  RefreshCw, CheckCircle2, Code2, Layers, Clock, FileText, Radio, Trophy
} from 'lucide-react';

const TEAM_MODES = new Set(['code_sprint', 'levels_sprint', 'anytime_task', 'lab_record']);
const MODE_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'code_sprint', label: 'Code Sprint' },
  { key: 'levels_sprint', label: 'Levels' },
  { key: 'anytime_task', label: 'Anytime' },
  { key: 'lab_record', label: 'Lab Record' },
  { key: 'live_quiz', label: 'Live Quiz' },
  { key: 'duel', label: 'Duels' }
] as const;

const MODE_ICON: Record<string, React.ReactNode> = {
  code_sprint: <Code2 size={14} />,
  levels_sprint: <Layers size={14} />,
  anytime_task: <Clock size={14} />,
  lab_record: <FileText size={14} />,
  live_quiz: <Radio size={14} />,
  duel: <Swords size={14} />
};

const isPhoneDevice = () =>
  Boolean(/Android|iPhone|iPod|Windows Phone|Mobile|BlackBerry|Opera Mini/i.test(navigator.userAgent || '') ||
    (typeof window !== 'undefined' && window.innerWidth < 768 && window.matchMedia?.('(pointer: coarse)').matches));

export const StudentSprintGames: React.FC = () => {
  const [games, setGames] = useState<any[]>([]);
  const [modeFilter, setModeFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [state, setState] = useState<any | null>(null);
  const [banner, setBanner] = useState<{ kind: 'info' | 'err' | 'ok'; text: string } | null>(null);

  const [lang, setLang] = useState('c');
  const [code, setCode] = useState('');
  const [aim, setAim] = useState('');
  const [algorithm, setAlgorithm] = useState('');
  const [runOut, setRunOut] = useState('');
  const [busy, setBusy] = useState(false);

  const [picked, setPicked] = useState<number | null>(null);
  const [duelCode, setDuelCode] = useState('');
  const shownAtRef = useRef<number>(0);

  const framesRef = useRef<Array<{ t: number; code: string; len: number; ev: string }>>([]);
  const flagsRef = useRef<Array<{ id: string; type: string; detail: string; at: string }>>([]);
  const lastTypeRef = useRef<number>(0);
  const lastIdleRef = useRef<number>(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const problemKeyRef = useRef<string>('');
  const [camActive, setCamActive] = useState(false);
  const [camReady, setCamReady] = useState(false);
  const [camErr, setCamErr] = useState<string | null>(null);

  const attachVideoRef = useCallback((el: HTMLVideoElement | null) => {
    videoRef.current = el;
    if (el && streamRef.current) {
      if (el.srcObject !== streamRef.current) el.srcObject = streamRef.current;
      void el.play().catch(() => {});
    }
  }, []);

  const fetchGames = useCallback(async () => {
    setLoading(true);
    try {
      const list = await apiRequest<any[]>('/student/sprint-games');
      setGames(Array.isArray(list) ? list : []);
    } catch (e: any) { setBanner({ kind: 'err', text: e.message || 'Failed to load games' }); }
    finally { setLoading(false); }
  }, []);

  const loadState = useCallback(async (id: number, hydrate = false) => {
    const d = await apiRequest<any>(`/student/sprint-games/${id}`);
    setState(d);
    const nextProbKey = `${d.game?.current_level ?? 0}:${d.current_problem?.id ?? ''}`;
    const probChanged = Boolean(d.current_problem?.id && nextProbKey !== problemKeyRef.current);
    if (hydrate || probChanged) {
      problemKeyRef.current = nextProbKey;
      setLang(d.submission?.lang || d.current_problem?.lang || d.game?.languages?.[0] || 'c');
      setCode(d.submission?.code || d.current_problem?.starter_code || '');
      if (hydrate) {
        setAim(d.submission?.aim || '');
        setAlgorithm(d.submission?.algorithm || '');
        setRunOut(d.submission?.output || '');
        setPicked(null);
      } else if (probChanged) {
        setBanner({ kind: 'ok', text: `New problem live (Level ${d.game?.current_level || 1}): ${d.current_problem.title}` });
      }
      shownAtRef.current = Date.now();
    }
  }, []);

  const stopCam = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCamActive(false);
    setCamReady(false);
  }, []);

  useEffect(() => { void fetchGames(); }, [fetchGames]);
  useEffect(() => () => stopCam(), [stopCam]);

  // Auto-sync live state every 2.5s across ALL game modes (spin problems, level advance, quiz step, duels)
  useEffect(() => {
    if (!activeId) return;
    const t = window.setInterval(() => {
      void loadState(activeId, false).catch(() => {});
    }, 2500);
    return () => window.clearInterval(t);
  }, [activeId, loadState]);

  const flushTelemetry = useCallback(async (photo?: string) => {
    if (!activeId || !state || !TEAM_MODES.has(state.game.mode)) return;
    const frames = framesRef.current.splice(0, 30);
    const flags = flagsRef.current.splice(0, 10);
    if (!frames.length && !flags.length && !photo) return;
    try {
      await apiRequest(`/student/sprint-games/${activeId}/telemetry`, {
        method: 'POST',
        body: JSON.stringify({ level_no: state.game.current_level || 1, frames, flags, photo, code, lang })
      });
    } catch {}
  }, [activeId, state, code, lang]);

  useEffect(() => {
    if (!activeId || !state || !TEAM_MODES.has(state.game.mode) || state.game.status !== 'active') return;
    if (state.game.capture_photos && (!camActive || !camReady)) return;
    const addFlag = (type: string, detail: string) => {
      flagsRef.current.push({ id: `fl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, type, detail, at: new Date().toISOString() });
      void flushTelemetry();
    };
    const onVis = () => { if (document.hidden) { addFlag('tab_leave', 'Switched away from sprint tab'); setBanner({ kind: 'err', text: 'Tab switch recorded.' }); } };
    document.addEventListener('visibilitychange', onVis);
    const iv = window.setInterval(() => {
      if (state.game.strict_typing) {
        if (!lastTypeRef.current) lastTypeRef.current = Date.now();
        const idleMs = Date.now() - lastTypeRef.current;
        const limit = Math.max(10, Number(state.game.idle_sec || 45)) * 1000;
        if (idleMs >= limit && Date.now() - lastIdleRef.current >= limit) {
          lastIdleRef.current = Date.now();
          addFlag('idle', `Idle for ${Math.round(idleMs / 1000)}s`);
          setBanner({ kind: 'err', text: `Idle flagged (${Math.round(idleMs / 1000)}s).` });
        }
      }
      let snap: string | undefined;
      if (camActive && videoRef.current && videoRef.current.videoWidth > 0) {
        const c = document.createElement('canvas'); c.width = 240; c.height = 180;
        c.getContext('2d')?.drawImage(videoRef.current, 0, 0, 240, 180);
        snap = c.toDataURL('image/jpeg', 0.6);
      }
      void flushTelemetry(snap);
    }, 12000);
    return () => { document.removeEventListener('visibilitychange', onVis); window.clearInterval(iv); };
  }, [activeId, state, camActive, camReady, flushTelemetry]);

  const startCam = async () => {
    setCamErr(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamErr('Camera API is unavailable in this browser.');
      return;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: 'user' }, audio: false });
      streamRef.current = s;
      const track = s.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          setCamActive(false);
          setCamReady(false);
          setCamErr('Camera disconnected. Re-enable your camera to continue.');
        };
      }
      setCamActive(true);
      setCamReady(true);
      if (videoRef.current) {
        videoRef.current.srcObject = s;
        await videoRef.current.play().catch(() => {});
      }
    } catch (e: any) {
      setCamActive(false);
      setCamReady(false);
      setCamErr(e?.name === 'NotAllowedError' ? 'Camera permission denied. Allow camera access in your browser bar and try again.' : 'Unable to start camera. Check if another app is using it.');
    }
  };

  const onCodeChange = (next: string, inputType?: string) => {
    const diff = next.length - code.length;
    if (state?.game?.strict_typing && (inputType === 'insertFromPaste' || inputType === 'insertFromDrop' || diff > 8)) {
      flagsRef.current.push({ id: `fl-${Date.now()}`, type: 'inserted_text', detail: `Removed +${diff} chars`, at: new Date().toISOString() });
      setBanner({ kind: 'err', text: `Inserted text (+${diff} chars) removed & flagged under Strict Typing.` });
      void flushTelemetry();
      return;
    }
    setCode(next);
    lastTypeRef.current = Date.now();
    const last = framesRef.current[framesRef.current.length - 1];
    if (!last || Date.now() - last.t > 1200 || Math.abs(next.length - last.len) >= 5) {
      framesRef.current.push({ t: Date.now(), code: next, len: next.length, ev: 'type' });
    }
  };

  const blockPaste = (e: React.ClipboardEvent | React.DragEvent) => {
    if (!state?.game?.strict_typing) return;
    e.preventDefault();
    flagsRef.current.push({ id: `fl-${Date.now()}`, type: 'paste_blocked', detail: 'Blocked paste/drop', at: new Date().toISOString() });
    setBanner({ kind: 'err', text: 'Paste blocked & flagged under Strict Typing.' });
    void flushTelemetry();
  };

  // ---------- ACTIVE WORKSPACE ----------
  if (activeId && state) {
    const g = state.game;
    const isTeam = TEAM_MODES.has(g.mode);
    const phoneBlocked = Boolean(state.phone_refused || (g.refuse_phones && g.strict_typing && isTeam && isPhoneDevice()));
    const ext = lang === 'python' ? 'py' : lang === 'java' ? 'java' : lang === 'cpp' ? 'cpp' : 'c';

    return (
      <div className="ssg-wrap">
        <div className="ssg-topbar">
          <div className="ssg-gap">
            <button className="ssg-btn" onClick={() => { stopCam(); setActiveId(null); setState(null); void fetchGames(); }}>
              <ArrowLeft size={14} /> Lobby
            </button>
            <h2 className="ssg-top-title">{g.title}</h2>
            <span className="ssg-badge">{MODE_ICON[g.mode]} {g.mode_label}</span>
            <span className={`ssg-badge ${g.status}`}>
              {g.status === 'active' && <span className="ssg-dot" />} {g.status}
            </span>
            {state.my_team && <span className="ssg-badge">Team: {state.my_team.name}</span>}
            {g.strict_typing && isTeam && <span className="ssg-badge warn"><ShieldAlert size={12} /> Strict Typing</span>}
          </div>
          <div className="ssg-gap">
            {isTeam && g.capture_photos && (
              <button className="ssg-btn" onClick={() => camActive ? stopCam() : void startCam()}>
                <Camera size={14} /> {camActive ? 'Stop Cam' : 'Camera'}
              </button>
            )}
            {g.mode === 'lab_record' && (
              <button className="ssg-btn" onClick={() => window.print()}><Printer size={14} /> Print</button>
            )}
            <button className="ssg-btn" onClick={() => void loadState(activeId, false)}><RefreshCw size={13} /> Sync</button>
          </div>
        </div>

        {banner && <div className={`ssg-alert ${banner.kind === 'err' ? 'err' : banner.kind === 'ok' ? 'ok' : ''}`}>{banner.text}</div>}

        {phoneBlocked ? (
          <div className="ssg-card">
            <div className="ssg-alert err"><b>Phones are refused for Strict Typing sprints.</b> Please switch to a desktop or laptop.</div>
          </div>
        ) : isTeam ? (
          state.my_team?.eliminated ? (
            <div className="ssg-card">
              <div className="ssg-alert err">Team <b>{state.my_team.name}</b> was eliminated in Round {state.my_team.eliminated_round || 1}.</div>
            </div>
          ) : g.capture_photos && g.status === 'active' && (!camActive || !camReady) ? (
            <div className="ssg-cam-gate">
              <div className="ssg-cam-gate-ico"><Camera size={22} /></div>
              <h3>Camera Required Before Viewing Question</h3>
              <p>Enable your webcam first. Once your live camera feed is verified, the sprint problem and code editor will unlock automatically.</p>
              <div className="ssg-cam-box">
                {camActive ? <video ref={attachVideoRef} autoPlay muted playsInline onLoadedMetadata={() => setCamReady(true)} /> : <span>Camera preview off</span>}
              </div>
              {camErr && <div className="ssg-alert err" style={{ width: '100%' }}>{camErr}</div>}
              <button className="ssg-btn primary" onClick={() => void startCam()}>
                <Camera size={14} /> Enable Camera &amp; Unlock Sprint
              </button>
            </div>
          ) : (
            <div className="ssg-runner">
              {/* Left Pane: Problem + Samples + Lab Record Fields */}
              <div className="ssg-card">
                <div className="ssg-row">
                  <span className="ssg-badge">Level {g.current_level}</span>
                  {g.closes_at && <small style={{ color: '#64748b' }}>Closes {new Date(g.closes_at).toLocaleString()}</small>}
                </div>
                <h3 style={{ margin: 0, fontSize: 18 }}>{state.current_problem?.title || 'Waiting for faculty to spin problems'}</h3>
                {state.current_problem?.statement ? (
                  <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6, color: '#334155', whiteSpace: 'pre-wrap' }}>{state.current_problem.statement}</p>
                ) : (
                  <p style={{ margin: 0, fontSize: 13, color: '#64748b' }}>Auto-syncing every 2.5s — as soon as faculty spins problems for Level {g.current_level}, your team&apos;s prompt will appear automatically.</p>
                )}

                {state.current_problem?.samples?.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <strong style={{ fontSize: 12.5, color: '#475569' }}>Sample Cases</strong>
                    {state.current_problem.samples.map((sp: any, i: number) => (
                      <div key={i} className="ssg-sample">
                        <div><b>Input</b>{sp.in || '(empty)'}</div>
                        <div><b>Expected Output</b>{sp.out || '(empty)'}</div>
                      </div>
                    ))}
                  </div>
                )}

                {g.mode === 'lab_record' && (
                  <>
                    <label style={{ fontSize: 12.5, fontWeight: 700, color: '#334155' }}>1. Aim</label>
                    <textarea className="ssg-textarea" placeholder="Write the aim of the experiment..." value={aim} onChange={(e) => setAim(e.target.value)} />
                    <label style={{ fontSize: 12.5, fontWeight: 700, color: '#334155' }}>2. Algorithm</label>
                    <textarea className="ssg-textarea" placeholder="Step 1: ...\nStep 2: ..." value={algorithm} onChange={(e) => setAlgorithm(e.target.value)} />
                  </>
                )}

                {camActive && <video ref={attachVideoRef} className="ssg-cam" autoPlay muted playsInline />}
              </div>

              {/* Right Pane: Dark Developer IDE */}
              <div className="ssg-ide">
                <div className="ssg-ide-head">
                  <span>solution.{ext} {g.strict_typing ? '· paste blocked' : ''}</span>
                  <select value={lang} onChange={(e) => setLang(e.target.value)}>
                    {(g.languages || ['c', 'cpp', 'java', 'python']).map((l: string) => <option key={l} value={l}>{l.toUpperCase()}</option>)}
                  </select>
                </div>
                <textarea
                  className="ssg-editor"
                  spellCheck={false}
                  value={code}
                  onPaste={blockPaste}
                  onDrop={blockPaste}
                  onChange={(e) => onCodeChange(e.target.value, (e.nativeEvent as InputEvent)?.inputType)}
                  placeholder="// Type your solution here..."
                />
                <div className="ssg-ide-foot">
                  <div className="ssg-gap">
                    <button className="ssg-btn" disabled={busy} onClick={async () => {
                      setBusy(true);
                      try { const r = await apiRequest<any>(`/student/sprint-games/${activeId}/run`, { method: 'POST', body: JSON.stringify({ code, lang, level_no: g.current_level || 1 }) }); setRunOut(r.output || `${r.passed}/${r.total} passed`); }
                      catch (e: any) { setRunOut(e.message); } finally { setBusy(false); }
                    }}><Play size={13} /> Run Samples</button>
                    <button className="ssg-btn accent" disabled={busy || g.status !== 'active' || g.window_closed} onClick={async () => {
                      setBusy(true);
                      try {
                        framesRef.current.push({ t: Date.now(), code, len: code.length, ev: 'submit' });
                        await flushTelemetry();
                        const r = await apiRequest<any>(`/student/sprint-games/${activeId}/submit`, { method: 'POST', body: JSON.stringify({ level_no: g.current_level || 1, code, lang, aim, algorithm }) });
                        setRunOut(r.output || ''); setBanner({ kind: 'ok', text: `Submitted! ${r.tests_passed}/${r.tests_total} tests passed.` });
                        await loadState(activeId, false);
                      } catch (e: any) { setBanner({ kind: 'err', text: e.message }); } finally { setBusy(false); }
                    }}><Send size={13} /> Submit Level {g.current_level}</button>
                  </div>
                  {state.submission && (
                    <small style={{ color: '#a1a1aa', fontFamily: 'JetBrains Mono, monospace' }}>
                      {state.submission.status} · {state.submission.tests_passed}/{state.submission.tests_total} tests
                    </small>
                  )}
                </div>
                {runOut && <pre className="ssg-out">{runOut}</pre>}
              </div>
            </div>
          )
        ) : g.mode === 'live_quiz' ? (
          <div className="ssg-card">
            {g.quiz_phase === 'waiting' ? <p style={{ margin: 0, color: '#64748b' }}>Waiting for faculty to launch Question 1 on the projector…</p>
              : g.quiz_phase === 'ended' ? <div className="ssg-alert ok"><Trophy size={15} style={{ verticalAlign: 'middle' }} /> Quiz finished! Your score: <b>{state.submission?.score || 0} pts</b>.</div>
                : state.current_quiz_question ? (
                  <>
                    <div className="ssg-row">
                      <span className="ssg-badge">Question {state.current_quiz_question.q_index + 1} of {state.current_quiz_question.total}</span>
                      <span className="ssg-badge active">Your Score: {state.submission?.score || 0} pts</span>
                    </div>
                    <h3 style={{ margin: '4px 0', fontSize: 20 }}>{state.current_quiz_question.prompt}</h3>
                    <div className="ssg-opts">
                      {(state.current_quiz_question.options || []).map((opt: string, idx: number) => (
                        <button key={idx} type="button" disabled={g.quiz_phase !== 'question'} className={`ssg-opt ${picked === idx ? 'picked' : ''} ${state.current_quiz_question.answer_index === idx ? 'correct' : ''}`} onClick={async () => {
                          setPicked(idx);
                          try {
                            const r = await apiRequest<any>(`/student/sprint-games/${activeId}/submit`, { method: 'POST', body: JSON.stringify({ q_index: state.current_quiz_question.q_index, choice: idx, ms: Date.now() - (shownAtRef.current || Date.now()) }) });
                            setBanner({ kind: 'ok', text: `Answer locked! Score: ${r.score} pts` }); await loadState(activeId, false);
                          } catch (e: any) { setBanner({ kind: 'err', text: e.message }); }
                        }}>
                          <span className="ssg-opt-key">{String.fromCharCode(65 + idx)}</span>
                          <span>{opt}</span>
                        </button>
                      ))}
                    </div>
                  </>
                ) : null}
          </div>
        ) : (
          <div className="ssg-card">
            {state.my_duels.length === 0 ? <p style={{ margin: 0, color: '#64748b' }}>You have not been paired into a duel yet.</p>
              : state.my_duels.map((m: any) => (
                <div key={m.id} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="ssg-duel-bar">
                    <div><b>{m.player1.name}</b> <small style={{ color: '#64748b' }}>({m.p1_score} pts)</small></div>
                    <span className={`ssg-badge ${m.status === 'finished' ? 'closed' : 'active'}`}>Round {m.round_no} · VS</span>
                    <div style={{ textAlign: 'right' }}><b>{m.player2.name}</b> <small style={{ color: '#64748b' }}>({m.p2_score} pts)</small></div>
                  </div>
                  <p style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{m.question?.prompt || m.question?.statement || m.question?.title}</p>
                  {m.status === 'finished' ? (
                    <div className="ssg-alert ok"><CheckCircle2 size={14} style={{ verticalAlign: 'middle' }} /> Match complete!</div>
                  ) : m.question?.kind === 'code' ? (
                    <div className="ssg-ide">
                      <textarea className="ssg-editor" value={duelCode} onChange={(e) => setDuelCode(e.target.value)} placeholder="// Write your duel code..." />
                      <div className="ssg-ide-foot">
                        <button className="ssg-btn accent" disabled={busy} onClick={async () => {
                          setBusy(true);
                          try { const r = await apiRequest<any>(`/student/sprint-games/${activeId}/submit`, { method: 'POST', body: JSON.stringify({ match_id: m.id, code: duelCode, lang, ms: Date.now() - (shownAtRef.current || Date.now()) }) }); setBanner({ kind: 'ok', text: `Submitted! Score: ${r.score}` }); await loadState(activeId, false); }
                          catch (e: any) { setBanner({ kind: 'err', text: e.message }); } finally { setBusy(false); }
                        }}><Send size={13} /> Submit Duel Code</button>
                      </div>
                    </div>
                  ) : (
                    <div className="ssg-opts">
                      {(m.question?.options || []).map((opt: string, idx: number) => (
                        <button key={idx} className="ssg-opt" disabled={busy} onClick={async () => {
                          setBusy(true);
                          try { const r = await apiRequest<any>(`/student/sprint-games/${activeId}/submit`, { method: 'POST', body: JSON.stringify({ match_id: m.id, choice: idx, ms: Date.now() - (shownAtRef.current || Date.now()) }) }); setBanner({ kind: 'ok', text: `Submitted! Score: ${r.score}` }); await loadState(activeId, false); }
                          catch (e: any) { setBanner({ kind: 'err', text: e.message }); } finally { setBusy(false); }
                        }}>
                          <span className="ssg-opt-key">{String.fromCharCode(65 + idx)}</span><span>{opt}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
          </div>
        )}
      </div>
    );
  }

  // ---------- LOBBY VIEW ----------
  const visible = modeFilter === 'all' ? games : games.filter((g) => g.mode === modeFilter);
  const activeCount = games.filter((g) => g.status === 'active').length;
  const teamCount = games.filter((g) => g.my_team).length;

  return (
    <div className="ssg-wrap">
      <div className="ssg-hero">
        <div className="ssg-hero-left">
          <div className="ssg-hero-ico"><Swords size={20} /></div>
          <div>
            <h1>Team Sprints &amp; Class Games</h1>
            <p>Collaborate in timed coding sprints, 3-round levels, lab records, live projector quizzes, and head-to-head duels.</p>
          </div>
        </div>
        <div className="ssg-kpis">
          <span className="ssg-kpi live"><span className="ssg-dot" /> {activeCount} Live</span>
          <span className="ssg-kpi">{teamCount} Assigned Teams</span>
          <button className="ssg-btn" onClick={() => void fetchGames()}><RefreshCw size={13} /> Refresh</button>
        </div>
      </div>

      <div className="ssg-filters" role="tablist" aria-label="Filter games by mode">
        {MODE_FILTERS.map((f) => (
          <button key={f.key} type="button" className={`ssg-filter ${modeFilter === f.key ? 'on' : ''}`} onClick={() => setModeFilter(f.key)}>
            {f.label}
          </button>
        ))}
      </div>

      {banner && <div className={`ssg-alert ${banner.kind === 'err' ? 'err' : banner.kind === 'ok' ? 'ok' : ''}`}>{banner.text}</div>}

      {loading ? (
        <div className="ssg-empty">Loading sprints &amp; class games…</div>
      ) : visible.length === 0 ? (
        <div className="ssg-empty">
          <Swords size={26} />
          <strong style={{ color: '#0f172a' }}>No {modeFilter === 'all' ? 'active sprints or games' : 'games in this mode'} yet</strong>
          <span style={{ fontSize: 13 }}>When your faculty launches a sprint, quiz, or duel for your section, it will appear here.</span>
        </div>
      ) : (
        <div className="ssg-grid">
          {visible.map((g: any) => (
            <div key={g.id} className={`ssg-game-card ${g.status === 'active' ? 'is-live' : ''}`}>
              <div className="ssg-row">
                <span className="ssg-badge">{MODE_ICON[g.mode]} {g.mode_label}</span>
                <span className={`ssg-badge ${g.status}`}>
                  {g.status === 'active' && <span className="ssg-dot" />}
                  {g.status === 'active' ? 'Live' : 'Closed'}
                </span>
              </div>

              <h3 className="ssg-game-title">{g.title}</h3>

              <div className="ssg-meta-grid">
                <div className="ssg-meta-item">
                  <span>{g.my_team ? 'Your Team' : g.mode === 'duel' ? 'Matches' : 'Stage'}</span>
                  <strong>{g.my_team ? g.my_team.name : g.mode === 'duel' ? `${g.my_duels_count} paired` : `Level ${g.current_level || 1}`}</strong>
                </div>
                <div className="ssg-meta-item">
                  <span>{g.my_team?.marks != null ? 'Marks' : 'Mode Rules'}</span>
                  <strong>
                    {g.my_team?.marks != null
                      ? `${g.my_team.marks} pts`
                      : g.strict_typing && TEAM_MODES.has(g.mode)
                        ? 'Strict Typing'
                        : g.mode === 'live_quiz'
                          ? 'Live Projector'
                          : 'Standard'}
                  </strong>
                </div>
              </div>

              <div className="ssg-card-foot">
                <small style={{ color: '#64748b', fontSize: 12 }}>
                  {g.closes_at ? `Ends ${new Date(g.closes_at).toLocaleDateString()}` : `${g.my_submissions?.length || 0} submission(s)`}
                </small>
                <button className="ssg-btn primary" onClick={() => { setBanner(null); setCamErr(null); problemKeyRef.current = ''; setActiveId(g.id); void loadState(g.id, true); }}>
                  <span>{g.status === 'active' ? 'Enter Arena' : 'View Results'}</span>
                  <ArrowRight size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
