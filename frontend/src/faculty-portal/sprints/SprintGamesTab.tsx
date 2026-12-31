import React, { useState, useEffect, useCallback, useRef } from 'react';
import './SprintGamesTab.css';
import { apiRequest, getToken } from '../../api/client';
import { User } from '../../types';
import { PageHeader, Modal, SegmentedControl, EmptyState, Field, Toast } from '../shared/FacultyUI';
import {
  Plus, Trash2, ArrowLeft, Play, Square, Shuffle, RotateCcw, Upload, Users,
  Monitor, Swords, FileSpreadsheet, FileDown, Printer, Film, CheckCircle2,
  XCircle, Save, RefreshCw, ChevronRight, ChevronLeft, Trophy, History, ShieldAlert
} from 'lucide-react';

interface Props { user: User; classes: any[]; selectedClassId: string; }

const MODES = [
  { key: 'code_sprint', title: 'Team Code Sprint', desc: 'Teams (manual/CSV), start, spin problems, end & marks' },
  { key: 'levels_sprint', title: 'Levels Sprint', desc: '3 rounds with elimination, bring team back & finish' },
  { key: 'anytime_task', title: 'Anytime Team Task', desc: 'Take-home window, live timer/close edits, extra try & reopen' },
  { key: 'lab_record', title: 'Lab-Record Sprint', desc: 'Aim + algorithm + program per team with record print/PDF' },
  { key: 'live_quiz', title: 'Live Class Quiz', desc: 'Step-by-step quiz on projector with live leaderboard' },
  { key: 'duel', title: 'Duels', desc: 'Pair students for head-to-head coding or MCQ rounds' }
] as const;
const MODE_LABEL: Record<string, string> = Object.fromEntries(MODES.map((m) => [m.key, m.title]));
const TEAM_MODES = new Set(['code_sprint', 'levels_sprint', 'anytime_task', 'lab_record']);

async function downloadFile(path: string, fallback: string) {
  const token = getToken();
  const res = await fetch(`/api${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Download failed');
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: (res.headers.get('content-disposition')?.match(/filename="?([^"]+)"?/i)?.[1]) || fallback });
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}

const toLocalDt = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

export const SprintGamesTab: React.FC<Props> = ({ classes, selectedClassId }) => {
  const [topView, setTopView] = useState<'games' | 'log'>('games');
  const [modeFilter, setModeFilter] = useState('all');
  const [games, setGames] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const toastRef = useRef<number | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ mode: 'code_sprint', title: '', class_id: '', strict_typing: true, refuse_phones: true, capture_photos: true, l1: 15, l2: 20, l3: 25, closes_at: '' });

  const [detail, setDetail] = useState<any | null>(null);
  const [subTab, setSubTab] = useState<'control' | 'replay' | 'report'>('control');
  const [report, setReport] = useState<any | null>(null);

  const [teamName, setTeamName] = useState('');
  const [teamMemberIds, setTeamMemberIds] = useState<string[]>([]);
  const [showCsv, setShowCsv] = useState(false);
  const [csvText, setCsvText] = useState('Team Alpha, 21BCE1001\nTeam Beta, 21BCE1002');
  const [marks, setMarks] = useState<Record<number, { marks: string; remarks: string }>>({});

  const [live, setLive] = useState({ mins: [15, 20, 25] as [number, number, number], close: '', strict: true, refusePhones: true, idleSec: 45 });
  const [probDraft, setProbDraft] = useState({ title: '', statement: '', starter_code: '', lang: 'c', sampleIn: '', sampleOut: '', testIn: '', testOut: '' });
  const [bankPickId, setBankPickId] = useState('');
  const [quizDraft, setQuizDraft] = useState({ prompt: '', opts: ['', '', '', ''], ans: 0 });
  const [projector, setProjector] = useState(false);
  const [duel, setDuel] = useState({ p1: '', p2: '', qType: 'mcq' as 'mcq' | 'code', round: 1 });

  const [replay, setReplay] = useState<any | null>(null);
  const [replayIdx, setReplayIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [recordModal, setRecordModal] = useState<{ team: any; sub: any } | null>(null);

  const [log, setLog] = useState<{ entries: any[]; students: any[] }>({ entries: [], students: [] });
  const [logFilter, setLogFilter] = useState({ studentId: '', mode: '' });

  const notify = (msg: string) => {
    setToast(msg);
    if (toastRef.current) window.clearTimeout(toastRef.current);
    toastRef.current = window.setTimeout(() => setToast(null), 3200);
  };

  const loadGames = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (selectedClassId && selectedClassId !== 'all') qs.set('classId', selectedClassId);
      if (modeFilter !== 'all') qs.set('mode', modeFilter);
      const list = await apiRequest<any[]>(`/faculty/sprint-games?${qs}`);
      setGames(Array.isArray(list) ? list : []);
    } catch (e: any) { notify(e.message || 'Failed to load games'); }
    finally { setLoading(false); }
  }, [selectedClassId, modeFilter]);

  const loadDetail = useCallback(async (id: number) => {
    const d = await apiRequest<any>(`/faculty/sprint-games/${id}`);
    setDetail(d);
    const lm = Array.isArray(d.game.level_minutes) ? d.game.level_minutes : [15, 20, 25];
    setLive({ mins: [Number(lm[0] || 15), Number(lm[1] || 20), Number(lm[2] || 25)], close: toLocalDt(d.game.closes_at), strict: Boolean(d.game.strict_typing), refusePhones: Boolean(d.game.refuse_phones), idleSec: Number(d.game.idle_sec || 45) });
    setDuel((p) => ({ ...p, round: Number(d.game.current_level || 1) }));
    setMarks(Object.fromEntries((d.teams || []).map((t: any) => [t.id, { marks: t.marks == null ? '' : String(t.marks), remarks: t.remarks || '' }])));
  }, []);

  const loadLog = useCallback(async () => {
    const qs = new URLSearchParams();
    if (selectedClassId && selectedClassId !== 'all') qs.set('classId', selectedClassId);
    if (logFilter.studentId) qs.set('studentId', logFilter.studentId);
    if (logFilter.mode) qs.set('mode', logFilter.mode);
    setLog(await apiRequest<any>(`/faculty/sprint-games-log?${qs}`));
  }, [selectedClassId, logFilter]);

  useEffect(() => { void loadGames(); }, [loadGames]);
  useEffect(() => { if (topView === 'log') void loadLog(); }, [topView, loadLog]);
  useEffect(() => {
    if (!projector || !detail?.game?.id) return;
    const t = window.setInterval(() => { void loadDetail(detail.game.id); }, 2500);
    return () => window.clearInterval(t);
  }, [projector, detail?.game?.id, loadDetail]);
  useEffect(() => {
    if (!playing || !replay?.replay_frames?.length) return;
    if (replayIdx >= replay.replay_frames.length - 1) return;
    const t = window.setTimeout(() => {
      const next = Math.min(replay.replay_frames.length - 1, replayIdx + 1);
      setReplayIdx(next);
      if (next >= replay.replay_frames.length - 1) setPlaying(false);
    }, Math.max(120, Math.round(550 / speed)));
    return () => window.clearTimeout(t);
  }, [playing, replayIdx, speed, replay]);

  const openGame = async (id: number) => {
    try { await loadDetail(id); setSubTab('control'); setReport(null); } catch (e: any) { notify(e.message); }
  };

  const act = async (path: string, body?: any, msg?: string, method = 'POST') => {
    if (!detail) return;
    try {
      await apiRequest(`/faculty/sprint-games/${detail.game.id}${path}`, { method, ...(method !== 'DELETE' ? { body: JSON.stringify(body || {}) } : {}) });
      if (msg) notify(msg);
      await loadDetail(detail.game.id);
      if (subTab === 'report') setReport(await apiRequest<any>(`/faculty/sprint-games/${detail.game.id}/report`));
    } catch (e: any) { notify(e.message || 'Action failed'); }
  };

  const openReplay = async (subId: number) => {
    if (!detail) return;
    try {
      const r = await apiRequest<any>(`/faculty/sprint-games/${detail.game.id}/replay/${subId}`);
      setReplay(r); setReplayIdx(Math.max(0, (r.replay_frames?.length || 1) - 1)); setPlaying(false);
    } catch (e: any) { notify(e.message); }
  };

  if (detail) {
    const g = detail.game;
    const isTeam = TEAM_MODES.has(g.mode);
    const qs: any[] = Array.isArray(g.questions) ? g.questions : [];
    const curQ = qs[g.current_level || 0];

    return (
      <div className="fp-page">
        {toast && <Toast message={toast} />}

        <div className="fp-card sg-card" style={{ marginBottom: 14 }}>
          <div className="sg-row">
            <div className="sg-gap">
              <button className="fp-btn fp-btn-sm" onClick={() => { setDetail(null); void loadGames(); }}><ArrowLeft size={14} /> All Games</button>
              <span className="sg-chip ok">{g.mode_label}</span>
              <span className={`sg-status ${g.status}`}>{g.status}</span>
              {g.mode === 'levels_sprint' && <span className="sg-chip">Level {g.current_level} / 3</span>}
              {g.strict_typing && isTeam && <span className="sg-chip warn"><ShieldAlert size={12} /> Strict Typing</span>}
            </div>
            <div className="sg-gap">
              {g.status !== 'active'
                ? <button className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => void act('/start', {}, 'Started!')}><Play size={13} /> Start</button>
                : <button className="fp-btn fp-btn-sm" onClick={() => void act('/end', {}, 'Ended.')}><Square size={13} /> End</button>}
              {g.mode === 'anytime_task' && g.status === 'closed' && (
                <button className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => void act('/reopen', { extend_hours: 24 }, 'Window reopened (+24h).')}><RotateCcw size={13} /> Reopen Window</button>
              )}
              {isTeam && <button className="fp-btn fp-btn-sm" onClick={() => void act('/spin', { level: g.current_level || 1 }, 'Problems spun!')}><Shuffle size={13} /> Spin Problems (L{g.current_level || 1})</button>}
              {g.mode === 'levels_sprint' && g.status !== 'closed' && (
                <>
                  <button className="fp-btn fp-btn-sm" onClick={() => void act('/advance-level', { eliminate_unsubmitted: true }, 'Advanced level & eliminated unsubmitted.')}><ChevronRight size={13} /> Next Level (Eliminate)</button>
                  <button className="fp-btn fp-btn-sm" onClick={() => void act('/advance-level', { finish: true }, 'Levels finished!')}>Finish Levels</button>
                </>
              )}
              {g.mode === 'live_quiz' && <button className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => setProjector(true)}><Monitor size={13} /> Projector Mode</button>}
              <button className="fp-btn fp-btn-sm" onClick={() => void downloadFile(`/faculty/sprint-games/${g.id}/report.xls`, `game-report-${g.id}.xls`).catch((e) => notify(e.message))}><FileSpreadsheet size={13} /> Excel</button>
              <button className="fp-btn fp-btn-sm" onClick={() => void downloadFile(`/faculty/sprint-games/${g.id}/report.pdf`, `game-report-${g.id}.pdf`).catch((e) => notify(e.message))}><FileDown size={13} /> PDF</button>
            </div>
          </div>
          <h2 style={{ margin: '4px 0 0', fontSize: 20 }}>{g.title}</h2>
        </div>

        <div style={{ marginBottom: 14 }}>
          <SegmentedControl
            value={subTab}
            onChange={(v) => { setSubTab(v as any); if (v === 'report') void apiRequest<any>(`/faculty/sprint-games/${g.id}/report`).then(setReport); }}
            options={[
              { value: 'control', label: g.mode === 'live_quiz' ? `Quiz & Projector (${qs.length})` : g.mode === 'duel' ? `Duels (${detail.duels.length})` : `Teams & Controls (${detail.teams.length})` },
              ...(isTeam ? [{ value: 'replay', label: `Record & Replay (${detail.submissions.length})` }] : []),
              { value: 'report', label: 'Game Report' }
            ]}
          />
        </div>

        {subTab === 'control' && isTeam && (
          <div className="sg-stack">
            <div className="fp-card sg-card">
              <div className="sg-row">
                <strong>Live Timing, Window &amp; Strict Typing Rules</strong>
                <button className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => void act('', { level_minutes: live.mins, closes_at: live.close ? new Date(live.close).toISOString() : null, strict_typing: live.strict, refuse_phones: live.refusePhones, idle_sec: live.idleSec }, 'Live settings saved.', 'PATCH')}>
                  <Save size={13} /> Save Live Settings
                </button>
              </div>
              <div className="sg-g3">
                {[0, 1, 2].map((i) => (
                  <Field key={i} label={`Level ${i + 1} Minutes`}>
                    <input className="fp-input" type="number" min={1} max={180} value={live.mins[i]} onChange={(e) => { const m = [...live.mins] as [number, number, number]; m[i] = Number(e.target.value); setLive({ ...live, mins: m }); }} />
                  </Field>
                ))}
              </div>
              <div className="sg-g2">
                <Field label="Closing Time (Live Editable)"><input className="fp-input" type="datetime-local" value={live.close} onChange={(e) => setLive({ ...live, close: e.target.value })} /></Field>
                <Field label="Idle Flag Seconds"><input className="fp-input" type="number" min={10} max={600} value={live.idleSec} onChange={(e) => setLive({ ...live, idleSec: Number(e.target.value) })} /></Field>
              </div>
              <div className="sg-gap">
                <label className={`sg-check ${live.strict ? 'on' : ''}`}><input type="checkbox" checked={live.strict} onChange={(e) => setLive({ ...live, strict: e.target.checked })} /> Strict Typing (block paste, strip &amp; flag inserted text, flag idle)</label>
                <label className={`sg-check ${live.refusePhones ? 'on' : ''}`}><input type="checkbox" checked={live.refusePhones} onChange={(e) => setLive({ ...live, refusePhones: e.target.checked })} /> Refuse Phones</label>
              </div>
            </div>

            <div className="fp-card sg-card">
              <div className="sg-row">
                <strong>Sprint Problems ({qs.length} configured)</strong>
                <div className="sg-gap">
                  <select className="fp-input" style={{ width: 220 }} value={bankPickId} onChange={(e) => setBankPickId(e.target.value)}>
                    <option value="">Pick from Question Bank…</option>
                    {(detail.code_bank || []).map((b: any) => <option key={b.id} value={b.id}>{b.title}</option>)}
                  </select>
                  <button
                    className="fp-btn fp-btn-sm"
                    disabled={!bankPickId}
                    onClick={async () => {
                      const picked = (detail.code_bank || []).find((b: any) => String(b.id) === bankPickId);
                      if (!picked) return;
                      await act('', { questions: [...qs, picked] }, `Added "${picked.title}" from bank.`, 'PATCH');
                      setBankPickId('');
                    }}
                  >
                    <Plus size={12} /> Add from Bank
                  </button>
                </div>
              </div>

              <div className="sg-g2">
                <Field label="Problem Title">
                  <input className="fp-input" placeholder="e.g. Reverse Words in a Sentence" value={probDraft.title} onChange={(e) => setProbDraft({ ...probDraft, title: e.target.value })} />
                </Field>
                <Field label="Default Language">
                  <select className="fp-input" value={probDraft.lang} onChange={(e) => setProbDraft({ ...probDraft, lang: e.target.value })}>
                    <option value="c">C</option><option value="cpp">C++</option><option value="java">Java</option><option value="python">Python</option>
                  </select>
                </Field>
              </div>
              <Field label="Problem Statement">
                <textarea className="fp-input" rows={3} placeholder="Describe the problem, input format, and expected output..." value={probDraft.statement} onChange={(e) => setProbDraft({ ...probDraft, statement: e.target.value })} />
              </Field>
              <Field label="Starter Code (Optional)">
                <textarea className="fp-input" rows={2} style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 12 }} placeholder="#include <stdio.h>..." value={probDraft.starter_code} onChange={(e) => setProbDraft({ ...probDraft, starter_code: e.target.value })} />
              </Field>
              <div className="sg-g2">
                <Field label="Sample Input"><textarea className="fp-input" rows={2} placeholder="e.g. 5" value={probDraft.sampleIn} onChange={(e) => setProbDraft({ ...probDraft, sampleIn: e.target.value })} /></Field>
                <Field label="Sample Expected Output"><textarea className="fp-input" rows={2} placeholder="e.g. 120" value={probDraft.sampleOut} onChange={(e) => setProbDraft({ ...probDraft, sampleOut: e.target.value })} /></Field>
              </div>
              <div className="sg-g2">
                <Field label="Hidden Test Input (Optional)"><textarea className="fp-input" rows={2} placeholder="e.g. 6" value={probDraft.testIn} onChange={(e) => setProbDraft({ ...probDraft, testIn: e.target.value })} /></Field>
                <Field label="Hidden Expected Output (Optional)"><textarea className="fp-input" rows={2} placeholder="e.g. 720" value={probDraft.testOut} onChange={(e) => setProbDraft({ ...probDraft, testOut: e.target.value })} /></Field>
              </div>
              <div className="sg-row">
                <small style={{ color: '#64748b' }}>
                  {qs.length > 0 ? `Spin Problems will assign from these ${qs.length} problem(s).` : 'No custom problems yet — Spin Problems will use the section Question Bank.'}
                </small>
                <button
                  className="fp-btn fp-btn-primary fp-btn-sm"
                  onClick={async () => {
                    if (!probDraft.title.trim() || !probDraft.statement.trim()) return notify('Enter problem title and statement.');
                    const nextProb = {
                      id: `sp-q-${Date.now()}`,
                      title: probDraft.title.trim(),
                      statement: probDraft.statement.trim(),
                      starter_code: probDraft.starter_code,
                      lang: probDraft.lang,
                      samples: probDraft.sampleIn.trim() || probDraft.sampleOut.trim() ? [{ in: probDraft.sampleIn, out: probDraft.sampleOut }] : [],
                      tests: probDraft.testIn.trim() || probDraft.testOut.trim() ? [{ in: probDraft.testIn, out: probDraft.testOut }] : []
                    };
                    await act('', { questions: [...qs, nextProb] }, `Added problem "${nextProb.title}".`, 'PATCH');
                    setProbDraft({ title: '', statement: '', starter_code: '', lang: 'c', sampleIn: '', sampleOut: '', testIn: '', testOut: '' });
                  }}
                >
                  <Plus size={13} /> Add Problem to Sprint
                </button>
              </div>

              {qs.length > 0 && (
                <div className="sg-stack" style={{ marginTop: 6 }}>
                  {qs.map((p: any, i: number) => (
                    <div key={p.id || i} className="sg-row" style={{ padding: '8px 10px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 13 }}>
                      <div>
                        <b>P{i + 1}. {p.title}</b>{' '}
                        <span className="sg-chip">{(p.lang || 'c').toUpperCase()}</span>{' '}
                        <span className="sg-chip ok">{(p.samples?.length || 0) + (p.tests?.length || 0)} tests</span>
                        {p.statement && <div style={{ color: '#64748b', fontSize: 12, marginTop: 2 }}>{String(p.statement).slice(0, 110)}</div>}
                      </div>
                      <button className="fp-btn fp-btn-sm" onClick={() => void act('', { questions: qs.filter((_: any, j: number) => j !== i) }, 'Problem removed.', 'PATCH')}>
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="fp-card sg-card">
              <div className="sg-row">
                <strong>Add Teams or Import Excel/CSV</strong>
                <button className="fp-btn fp-btn-sm" onClick={() => setShowCsv(true)}><Upload size={13} /> Import Excel/CSV</button>
              </div>
              <div className="sg-row">
                <input className="fp-input" style={{ flex: 1, minWidth: 200 }} placeholder="Team name (e.g. Team Alpha)" value={teamName} onChange={(e) => setTeamName(e.target.value)} />
                <button className="fp-btn fp-btn-primary fp-btn-sm" onClick={async () => { if (!teamName.trim()) return notify('Enter team name.'); await act('/teams', { name: teamName.trim(), member_ids: teamMemberIds }, 'Team added.'); setTeamName(''); setTeamMemberIds([]); }}>
                  <Plus size={13} /> Add Team ({teamMemberIds.length})
                </button>
              </div>
              {detail.students.length > 0 && (
                <div className="sg-picker">
                  {detail.students.map((st: any) => (
                    <label key={st.id} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
                      <input type="checkbox" checked={teamMemberIds.includes(st.id)} onChange={() => setTeamMemberIds((p) => p.includes(st.id) ? p.filter((x) => x !== st.id) : [...p, st.id])} />
                      <span><b>{st.reg_no}</b> · {st.name}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            {detail.teams.length === 0 ? (
              <EmptyState icon={<Users size={26} />} title="No teams yet" message="Add teams above or import from Excel/CSV, then click Spin Problems." />
            ) : detail.teams.map((t: any) => {
              const d = marks[t.id] || { marks: '', remarks: '' };
              const sub = detail.submissions.find((s: any) => s.team_id === t.id) || null;
              return (
                <div key={t.id} className={`sg-team ${t.eliminated ? 'elim' : ''}`}>
                  <div className="sg-row">
                    <div className="sg-gap">
                      <strong>{t.name}</strong>
                      {t.eliminated && <span className="sg-status elim">Eliminated (R{t.eliminated_round || 1})</span>}
                      {t.revived && !t.eliminated && <span className="sg-chip ok">Brought Back</span>}
                      {t.extra_tries > 0 && <span className="sg-chip ok">+{t.extra_tries} Try</span>}
                      <span className="sg-chip">{(t.members || []).map((m: any) => `${m.name} (${m.reg_no})`).join(', ') || 'No members'}</span>
                    </div>
                    <div className="sg-gap">
                      {g.mode === 'levels_sprint' && (t.eliminated
                        ? <button className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => void act(`/teams/${t.id}/revive`, {}, `Brought ${t.name} back!`)}><RotateCcw size={12} /> Bring Team Back</button>
                        : <button className="fp-btn fp-btn-sm" onClick={() => void act(`/teams/${t.id}/eliminate`, {}, `Eliminated ${t.name}.`)}><XCircle size={12} /> Eliminate</button>)}
                      {g.mode === 'anytime_task' && <button className="fp-btn fp-btn-sm" onClick={() => void act(`/teams/${t.id}/retry`, {}, `Granted another try to ${t.name}.`)}><RotateCcw size={12} /> Another Try</button>}
                      {g.mode === 'lab_record' && (
                        <>
                          <button className="fp-btn fp-btn-sm" onClick={() => setRecordModal({ team: t, sub })}><Printer size={12} /> Record &amp; Print</button>
                          <button className="fp-btn fp-btn-sm" onClick={() => void downloadFile(`/faculty/sprint-games/${g.id}/teams/${t.id}/lab-record.pdf`, `lab-record-${t.id}.pdf`).catch((e) => notify(e.message))}><FileDown size={12} /> PDF</button>
                        </>
                      )}
                      {sub && <button className="fp-btn fp-btn-sm" onClick={() => void openReplay(sub.id)}><Film size={12} /> Replay ({sub.replay_count})</button>}
                      <button className="fp-btn fp-btn-sm" onClick={() => void act(`/teams/${t.id}`, undefined, 'Team deleted.', 'DELETE')}><Trash2 size={12} /></button>
                    </div>
                  </div>
                  <div className="sg-gap">
                    {[1, 2, 3].map((l) => t.assigned_problems?.[String(l)] ? <span key={l} className="sg-chip ok">L{l}: {t.assigned_problems[String(l)].title}</span> : null)}
                    {sub && <span className="sg-chip">L{sub.level_no} · {sub.tests_passed}/{sub.tests_total} tests · {sub.active_flags} flags</span>}
                  </div>
                  <div className="sg-gap">
                    <input className="fp-input" style={{ width: 92 }} type="number" step="0.5" placeholder="Marks" value={d.marks} onChange={(e) => setMarks((p) => ({ ...p, [t.id]: { ...d, marks: e.target.value } }))} />
                    <input className="fp-input" style={{ width: 220 }} placeholder="Remarks" value={d.remarks} onChange={(e) => setMarks((p) => ({ ...p, [t.id]: { ...d, remarks: e.target.value } }))} />
                    <button className="fp-btn fp-btn-sm" onClick={() => void act(`/teams/${t.id}/marks`, { marks: d.marks === '' ? null : Number(d.marks), remarks: d.remarks }, 'Marks saved.', 'PATCH')}><Save size={12} /> Save Marks</button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {subTab === 'control' && g.mode === 'live_quiz' && (
          <div className="sg-stack">
            <div className="fp-card sg-card">
              <div className="sg-row">
                <strong>Step-by-Step Projector Controls (Q{(g.current_level || 0) + 1}/{qs.length} · {g.quiz_phase})</strong>
                <div className="sg-gap">
                  <button className="fp-btn fp-btn-sm" onClick={() => void act('/quiz-step', { action: 'start' }, 'Started Q1')}>Start Q1</button>
                  <button className="fp-btn fp-btn-sm" onClick={() => void act('/quiz-step', { action: 'prev' })}><ChevronLeft size={13} /> Prev</button>
                  <button className="fp-btn fp-btn-sm" onClick={() => void act('/quiz-step', { action: 'reveal' }, 'Revealed')}>Reveal</button>
                  <button className="fp-btn fp-btn-sm" onClick={() => void act('/quiz-step', { action: 'leaderboard' })}>Leaderboard</button>
                  <button className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => void act('/quiz-step', { action: 'next' })}>Next <ChevronRight size={13} /></button>
                  <button className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => setProjector(true)}><Monitor size={13} /> Projector</button>
                </div>
              </div>
            </div>
            <div className="sg-g2">
              <div className="fp-card sg-card">
                <strong>Questions ({qs.length})</strong>
                <input className="fp-input" placeholder="Question prompt..." value={quizDraft.prompt} onChange={(e) => setQuizDraft({ ...quizDraft, prompt: e.target.value })} />
                <div className="sg-g2">
                  {quizDraft.opts.map((o, i) => <input key={i} className="fp-input" placeholder={`Option ${i + 1}`} value={o} onChange={(e) => setQuizDraft({ ...quizDraft, opts: quizDraft.opts.map((v, j) => j === i ? e.target.value : v) })} />)}
                </div>
                <div className="sg-row">
                  <select className="fp-input" style={{ width: 170 }} value={quizDraft.ans} onChange={(e) => setQuizDraft({ ...quizDraft, ans: Number(e.target.value) })}>
                    {[0, 1, 2, 3].map((i) => <option key={i} value={i}>Correct: Option {i + 1}</option>)}
                  </select>
                  <button className="fp-btn fp-btn-primary fp-btn-sm" onClick={async () => {
                    const opts = quizDraft.opts.map((o) => o.trim()).filter(Boolean);
                    if (!quizDraft.prompt.trim() || opts.length < 2) return notify('Enter prompt and at least 2 options.');
                    await act('', { questions: [...qs, { id: `q-${Date.now()}`, prompt: quizDraft.prompt.trim(), options: opts, answer_index: Math.min(quizDraft.ans, opts.length - 1), points: 10 }] }, 'Question added.', 'PATCH');
                    setQuizDraft({ prompt: '', opts: ['', '', '', ''], ans: 0 });
                  }}><Plus size={13} /> Add Question</button>
                </div>
                {qs.map((q: any, i: number) => (
                  <div key={q.id || i} className="sg-row" style={{ padding: '7px 10px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 13 }}>
                    <span><b>Q{i + 1}.</b> {q.prompt} <span className="sg-chip ok">{q.options?.[q.answer_index]}</span></span>
                    <button className="fp-btn fp-btn-sm" onClick={() => void act('', { questions: qs.filter((_: any, j: number) => j !== i) }, 'Removed.', 'PATCH')}><Trash2 size={12} /></button>
                  </div>
                ))}
              </div>
              <div className="fp-card sg-card">
                <div className="sg-row"><strong><Trophy size={14} /> Live Leaderboard</strong><button className="fp-btn fp-btn-sm" onClick={() => void loadDetail(g.id)}><RefreshCw size={12} /></button></div>
                <table className="fp-table">
                  <thead><tr><th>#</th><th>Student</th><th>Correct</th><th>Score</th></tr></thead>
                  <tbody>
                    {detail.quiz_leaderboard.length === 0 ? <tr><td colSpan={4} style={{ color: '#64748b' }}>Waiting for answers…</td></tr>
                      : detail.quiz_leaderboard.map((r: any, i: number) => <tr key={r.user_id}><td>{i + 1}</td><td><b>{r.name}</b> <small>{r.reg_no}</small></td><td>{r.correct}/{r.answered}</td><td><b>{r.score}</b></td></tr>)}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {subTab === 'control' && g.mode === 'duel' && (
          <div className="sg-stack">
            <div className="fp-card sg-card">
              <strong>Pair Students for Head-to-Head Rounds</strong>
              <div className="sg-row">
                <Field label="Round"><input className="fp-input" style={{ width: 72 }} type="number" min={1} value={duel.round} onChange={(e) => setDuel({ ...duel, round: Number(e.target.value) })} /></Field>
                <Field label="Type"><select className="fp-input" value={duel.qType} onChange={(e) => setDuel({ ...duel, qType: e.target.value as any })}><option value="mcq">MCQ Duel</option><option value="code">Coding Duel</option></select></Field>
                <Field label="Player 1"><select className="fp-input" value={duel.p1} onChange={(e) => setDuel({ ...duel, p1: e.target.value })}><option value="">Select…</option>{detail.students.map((s: any) => <option key={s.id} value={s.id}>{s.reg_no} · {s.name}</option>)}</select></Field>
                <Field label="Player 2"><select className="fp-input" value={duel.p2} onChange={(e) => setDuel({ ...duel, p2: e.target.value })}><option value="">Select…</option>{detail.students.map((s: any) => <option key={s.id} value={s.id}>{s.reg_no} · {s.name}</option>)}</select></Field>
                <div className="sg-gap" style={{ alignSelf: 'flex-end' }}>
                  <button className="fp-btn fp-btn-primary fp-btn-sm" disabled={!duel.p1 || !duel.p2 || duel.p1 === duel.p2} onClick={() => void act('/duels/pair', { pairs: [[duel.p1, duel.p2]], round_no: duel.round, question_type: duel.qType }, 'Match paired!')}><Swords size={13} /> Pair</button>
                  <button className="fp-btn fp-btn-sm" onClick={() => void act('/duels/pair', { auto: true, round_no: duel.round, question_type: duel.qType }, 'Auto-paired class!')}><Shuffle size={13} /> Auto-Pair</button>
                </div>
              </div>
            </div>
            {detail.duels.length === 0 ? <EmptyState icon={<Swords size={26} />} title="No duel matches yet" message="Pair two students or click Auto-Pair." />
              : detail.duels.map((d: any) => (
                <div key={d.id} className="sg-duel">
                  <div className="sg-row">
                    <div className="sg-gap"><span className="sg-chip">Round {d.round_no}</span><span className={`sg-status ${d.status === 'finished' ? 'closed' : 'active'}`}>{d.status}</span><small>{d.question?.prompt || d.question?.title}</small></div>
                    <div className="sg-gap">
                      <button className="fp-btn fp-btn-sm" onClick={() => void act(`/duels/${d.id}/decide`, {}, 'Match decided.')}>Auto Decide</button>
                      <button className="fp-btn fp-btn-sm" onClick={() => void act(`/duels/${d.id}`, undefined, 'Deleted.', 'DELETE')}><Trash2 size={12} /></button>
                    </div>
                  </div>
                  <div className="sg-duel-vs">
                    {[[d.player1, d.p1_score, d.p1_time_ms], [d.player2, d.p2_score, d.p2_time_ms]].map(([p, sc, ms]: any, i) => (
                      <React.Fragment key={p.id}>
                        {i === 1 && <strong style={{ textAlign: 'center', color: '#64748b' }}>VS</strong>}
                        <div className={`sg-duel-player ${d.winner_id === p.id ? 'win' : ''}`}>
                          <div className="sg-row">
                            <b>{p.name} ({p.reg_no})</b>
                            <button className="fp-btn fp-btn-sm" onClick={() => void act(`/duels/${d.id}/decide`, { winner_id: p.id }, `${p.name} wins!`)}>Set Winner</button>
                          </div>
                          <small style={{ color: '#475569' }}>Score: <b>{sc}</b> {ms != null ? `· ${(ms / 1000).toFixed(1)}s` : '· Pending'}</small>
                        </div>
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              ))}
          </div>
        )}

        {subTab === 'replay' && (
          <div className="fp-card sg-card">
            <div className="sg-row"><strong>Typing Replay per Level, Activity Flags &amp; Photos</strong><button className="fp-btn fp-btn-sm" onClick={() => void loadDetail(g.id)}><RefreshCw size={12} /></button></div>
            {detail.submissions.length === 0 ? <EmptyState icon={<Film size={26} />} title="No recordings yet" message="Student replays, flags, and photos appear here." /> : (
              <table className="fp-table">
                <thead><tr><th>Student</th><th>Level</th><th>Tests</th><th>Frames</th><th>Photos</th><th>Active Flags</th><th>Action</th></tr></thead>
                <tbody>
                  {detail.submissions.map((s: any) => (
                    <tr key={s.id}>
                      <td><b>{s.student.name}</b> <small>{s.student.reg_no}</small></td>
                      <td>L{s.level_no} (Try #{s.attempt_no})</td><td>{s.tests_passed}/{s.tests_total}</td><td>{s.replay_count}</td><td>{s.photos_count}</td>
                      <td><span className={`sg-chip ${s.active_flags > 0 ? 'warn' : 'ok'}`}>{s.active_flags}</span></td>
                      <td><button className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => void openReplay(s.id)}><Film size={12} /> Replay</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {subTab === 'report' && (
          <div className="fp-card sg-card">
            <div className="sg-row">
              <strong>Per-Question Analysis &amp; Student Answers</strong>
              <div className="sg-gap">
                <button className="fp-btn fp-btn-sm" onClick={() => void downloadFile(`/faculty/sprint-games/${g.id}/report.xls`, `game-report-${g.id}.xls`).catch((e) => notify(e.message))}><FileSpreadsheet size={13} /> Export Excel</button>
                <button className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => void downloadFile(`/faculty/sprint-games/${g.id}/report.pdf`, `game-report-${g.id}.pdf`).catch((e) => notify(e.message))}><FileDown size={13} /> Export PDF</button>
              </div>
            </div>
            {report && (
              <>
                <table className="fp-table">
                  <thead><tr><th>#</th><th>Question / Level</th><th>Attempts</th><th>Correct</th><th>Accuracy</th><th>Avg Time</th></tr></thead>
                  <tbody>
                    {report.per_question.length === 0 ? <tr><td colSpan={6} style={{ color: '#64748b' }}>No data yet.</td></tr>
                      : report.per_question.map((q: any) => <tr key={q.index}><td>Q{q.index}</td><td>{q.question}</td><td>{q.attempts}</td><td>{q.correct}</td><td><b>{q.accuracy_pct}%</b></td><td>{q.avg_ms ? `${(q.avg_ms / 1000).toFixed(1)}s` : '—'}</td></tr>)}
                  </tbody>
                </table>
                <table className="fp-table" style={{ marginTop: 10 }}>
                  <thead><tr><th>Reg No</th><th>Student</th><th>Team / Match</th><th>Score</th><th>Summary</th><th>Flags</th><th>Status</th></tr></thead>
                  <tbody>
                    {report.student_answers.length === 0 ? <tr><td colSpan={7} style={{ color: '#64748b' }}>No answers yet.</td></tr>
                      : report.student_answers.map((a: any, i: number) => <tr key={`${a.user_id}-${i}`}><td>{a.reg_no}</td><td><b>{a.name}</b></td><td>{a.team}</td><td><b>{a.score}</b></td><td>{a.summary}</td><td>{a.flags}</td><td>{a.status}</td></tr>)}
                  </tbody>
                </table>
              </>
            )}
          </div>
        )}

        {showCsv && (
          <Modal title="Import Teams from Excel / CSV" onClose={() => setShowCsv(false)}>
            <div className="sg-stack">
              <p style={{ margin: 0, fontSize: 13, color: '#64748b' }}>Paste from Excel or upload CSV: <b>Team Name, Reg No</b></p>
              <input type="file" accept=".csv,.txt,.tsv" onChange={(e) => { e.target.files?.[0]?.text().then(setCsvText).catch(() => {}); }} />
              <textarea className="fp-input" rows={6} value={csvText} onChange={(e) => setCsvText(e.target.value)} />
              <div className="sg-row">
                <button className="fp-btn" onClick={() => setShowCsv(false)}>Cancel</button>
                <button className="fp-btn fp-btn-primary" onClick={async () => { await act('/teams/import', { csv_text: csvText }, 'Teams imported.'); setShowCsv(false); }}>Import Teams</button>
              </div>
            </div>
          </Modal>
        )}

        {replay && (
          <Modal wide title={`Replay · ${replay.team_name} · L${replay.level_no} (${replay.student.name})`} onClose={() => { setPlaying(false); setReplay(null); }}>
            <div className="sg-stack">
              <div className="sg-row">
                <div className="sg-gap">
                  <button className="fp-btn fp-btn-primary fp-btn-sm" disabled={!replay.replay_frames?.length} onClick={() => { if (replayIdx >= replay.replay_frames.length - 1) setReplayIdx(0); setPlaying((p) => !p); }}>
                    {playing ? <Square size={12} /> : <Play size={12} />} {playing ? 'Pause' : 'Play'}
                  </button>
                  {[1, 2, 4].map((sp) => <button key={sp} className={`fp-btn fp-btn-sm ${speed === sp ? 'fp-btn-primary' : ''}`} onClick={() => setSpeed(sp)}>{sp}x</button>)}
                </div>
                <span className="sg-chip">Frame {replay.replay_frames?.length ? replayIdx + 1 : 0}/{replay.replay_frames?.length || 0}</span>
              </div>
              {replay.replay_frames?.length > 0 && <input type="range" min={0} max={replay.replay_frames.length - 1} value={replayIdx} onChange={(e) => { setPlaying(false); setReplayIdx(Number(e.target.value)); }} />}
              <pre className="sg-code">{replay.replay_frames?.[replayIdx]?.code ?? replay.code ?? '// No code'}</pre>
              <strong style={{ fontSize: 13 }}>Activity Flags ({(replay.flags || []).length})</strong>
              {(replay.flags || []).length === 0 ? <span className="sg-chip ok"><CheckCircle2 size={12} /> Clean session</span>
                : (replay.flags || []).map((fl: any, i: number) => {
                  const k = String(fl.id || i);
                  return (
                    <div key={k} className={`sg-flag-row ${fl.forgiven ? 'forgiven' : ''}`}>
                      <span><b>{fl.type}</b> · {fl.detail} {fl.forgiven ? '(Forgiven)' : ''}</span>
                      <button className="fp-btn fp-btn-sm" onClick={async () => { await act(`/submissions/${replay.id}/forgive-flag`, { flag_id: k, forgiven: !fl.forgiven }, fl.forgiven ? 'Flag restored.' : 'Leave / flag forgiven.'); await openReplay(replay.id); }}>
                        {fl.forgiven ? 'Undo' : 'Forgive Leave'}
                      </button>
                    </div>
                  );
                })}
              {replay.photos?.length > 0 && <div className="sg-photos">{replay.photos.map((ph: any, i: number) => <img key={i} src={ph.data_url} alt={`Snap ${i + 1}`} />)}</div>}
            </div>
          </Modal>
        )}

        {recordModal && (
          <Modal wide title={`Lab Record · ${recordModal.team.name}`} onClose={() => setRecordModal(null)}>
            <div className="sg-stack">
              <div className="sg-gap">
                <button className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => window.print()}><Printer size={13} /> Print Record Page</button>
                <button className="fp-btn fp-btn-sm" onClick={() => void downloadFile(`/faculty/sprint-games/${g.id}/teams/${recordModal.team.id}/lab-record.pdf`, `lab-record-${recordModal.team.id}.pdf`).catch((e) => notify(e.message))}><FileDown size={13} /> PDF</button>
              </div>
              <div className="sg-record-sheet sg-print-area">
                <div>
                  <h2 style={{ margin: 0 }}>{g.title} — Lab Record</h2>
                  <small>Team: <b>{recordModal.team.name}</b> · Members: {(recordModal.team.members || []).map((m: any) => `${m.name} (${m.reg_no})`).join(', ') || '—'} · Marks: <b>{recordModal.team.marks ?? 'Pending'}</b></small>
                </div>
                <div><h3>1. Aim</h3><p style={{ whiteSpace: 'pre-wrap' }}>{recordModal.sub?.aim || '(Not submitted)'}</p></div>
                <div><h3>2. Algorithm</h3><p style={{ whiteSpace: 'pre-wrap' }}>{recordModal.sub?.algorithm || '(Not submitted)'}</p></div>
                <div><h3>3. Program ({recordModal.sub?.lang || 'c'})</h3><pre className="sg-code">{recordModal.sub?.code || '// Not submitted'}</pre></div>
                <div><h3>4. Output</h3><pre className="sg-code">{recordModal.sub?.output || 'No output.'}</pre></div>
              </div>
            </div>
          </Modal>
        )}

        {projector && g.mode === 'live_quiz' && (
          <div className="sg-projector" role="dialog" aria-label="Live Quiz Projector">
            <div className="sg-proj-head">
              <div className="sg-gap"><span className="sg-status active">LIVE PROJECTOR</span><strong>{g.title}</strong><small style={{ color: '#a1a1aa' }}>Q{(g.current_level || 0) + 1}/{qs.length} · {g.quiz_phase}</small></div>
              <button className="fp-btn fp-btn-sm" onClick={() => setProjector(false)}>Exit Projector</button>
            </div>
            <div className="sg-proj-body">
              {g.quiz_phase === 'leaderboard' || g.quiz_phase === 'ended' ? (
                <>
                  <h1 className="sg-proj-q">{g.quiz_phase === 'ended' ? 'Final Standings' : 'Live Leaderboard'}</h1>
                  {detail.quiz_leaderboard.slice(0, 8).map((r: any, i: number) => (
                    <div key={r.user_id} className="sg-proj-opt"><span className="sg-proj-opt-idx">#{i + 1}</span><span style={{ flex: 1 }}>{r.name} ({r.reg_no})</span><span style={{ color: '#10b981' }}>{r.score} pts</span></div>
                  ))}
                </>
              ) : curQ ? (
                <>
                  <h1 className="sg-proj-q">Q{(g.current_level || 0) + 1}. {curQ.prompt}</h1>
                  <div className="sg-proj-opts">
                    {(curQ.options || []).map((opt: string, i: number) => (
                      <div key={i} className={`sg-proj-opt ${g.quiz_phase === 'reveal' && i === Number(curQ.answer_index) ? 'correct' : ''}`}>
                        <span className="sg-proj-opt-idx">{String.fromCharCode(65 + i)}</span><span>{opt}</span>
                      </div>
                    ))}
                  </div>
                </>
              ) : null}
            </div>
            <div className="sg-proj-foot">
              <div className="sg-gap">
                <button className="fp-btn fp-btn-sm" onClick={() => void act('/quiz-step', { action: 'start' })}>Start Q1</button>
                <button className="fp-btn fp-btn-sm" onClick={() => void act('/quiz-step', { action: 'prev' })}><ChevronLeft size={14} /> Prev</button>
                <button className="fp-btn fp-btn-sm" onClick={() => void act('/quiz-step', { action: 'reveal' })}>Reveal</button>
                <button className="fp-btn fp-btn-sm" onClick={() => void act('/quiz-step', { action: 'leaderboard' })}>Leaderboard</button>
                <button className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => void act('/quiz-step', { action: 'next' })}>Next <ChevronRight size={14} /></button>
              </div>
              <button className="fp-btn fp-btn-sm" onClick={() => void act('/quiz-step', { action: 'end' }, 'Quiz ended')}>End Quiz</button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="fp-page">
      {toast && <Toast message={toast} />}
      <PageHeader
        title="Team Sprints & Class Games"
        subtitle="Team code sprints, 3-round levels, anytime tasks, lab-record sprints, strict typing & replay, live projector quizzes, duels, reports & games log."
        actions={
          <div className="sg-gap">
            <SegmentedControl value={topView} onChange={(v) => setTopView(v as any)} options={[{ value: 'games', label: `Games (${games.length})` }, { value: 'log', label: 'Games Log' }]} />
            <button className="fp-btn fp-btn-primary" onClick={() => setShowCreate(true)}><Plus size={15} /> New Sprint / Game</button>
          </div>
        }
      />

      {topView === 'log' ? (
        <div className="fp-card sg-card">
          <div className="sg-row">
            <strong><History size={15} /> Games Log — Every Game a Student Played</strong>
            <div className="sg-gap">
              <select className="fp-input" style={{ width: 220 }} value={logFilter.studentId} onChange={(e) => setLogFilter({ ...logFilter, studentId: e.target.value })}>
                <option value="">All Students</option>
                {log.students.map((s: any) => <option key={s.id} value={s.id}>{s.reg_no} · {s.name}</option>)}
              </select>
              <select className="fp-input" style={{ width: 185 }} value={logFilter.mode} onChange={(e) => setLogFilter({ ...logFilter, mode: e.target.value })}>
                <option value="">All Modes</option>
                {MODES.map((m) => <option key={m.key} value={m.key}>{m.title}</option>)}
              </select>
              <button className="fp-btn fp-btn-sm" onClick={() => void loadLog()}><RefreshCw size={13} /></button>
            </div>
          </div>
          <table className="fp-table">
            <thead><tr><th>Date</th><th>Student</th><th>Game</th><th>Mode</th><th>Team / Match</th><th>Score</th><th>Result</th><th>Flags</th></tr></thead>
            <tbody>
              {log.entries.length === 0 ? <tr><td colSpan={8} style={{ color: '#64748b' }}>No games played yet.</td></tr>
                : log.entries.map((e: any) => (
                  <tr key={e.key}>
                    <td>{new Date(e.played_at).toLocaleString()}</td>
                    <td><b>{e.student.name}</b> <small>{e.student.reg_no}</small></td>
                    <td>{e.game_title}</td><td><span className="sg-chip">{e.mode_label}</span></td><td>{e.team_or_match}</td><td><b>{e.score}</b></td><td>{e.result}</td><td>{e.flags}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div style={{ marginBottom: 14 }}>
            <SegmentedControl value={modeFilter} onChange={setModeFilter} options={[{ value: 'all', label: 'All' }, ...MODES.map((m) => ({ value: m.key, label: m.title }))]} />
          </div>
          {loading ? <p style={{ color: '#64748b' }}>Loading…</p> : games.length === 0 ? (
            <EmptyState icon={<Swords size={28} />} title="No sprints or class games yet" message="Create a Team Code Sprint, Levels Sprint, Anytime Task, Lab-Record Sprint, Live Class Quiz, or Duel." />
          ) : (
            <div className="sg-grid">
              {games.map((g: any) => (
                <div key={g.id} className="fp-card sg-card">
                  <div className="sg-row"><span className="sg-chip ok">{g.mode_label}</span><span className={`sg-status ${g.status}`}>{g.status}</span></div>
                  <h3 style={{ margin: 0, cursor: 'pointer' }} onClick={() => void openGame(g.id)}>{g.title}</h3>
                  <div className="sg-gap">
                    {TEAM_MODES.has(g.mode) && <span className="sg-chip">{g._count?.teams || 0} Teams</span>}
                    {g.mode === 'duel' && <span className="sg-chip">{g._count?.duels || 0} Matches</span>}
                    {g.mode === 'live_quiz' && <span className="sg-chip">{g.questions_count} Qs</span>}
                    <span className="sg-chip">{g._count?.submissions || 0} Subs</span>
                  </div>
                  <div className="sg-row" style={{ marginTop: 'auto', paddingTop: 8, borderTop: '1px solid #e2e8f0' }}>
                    <button className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => void openGame(g.id)}>Open</button>
                    <button className="fp-btn fp-btn-sm" onClick={async () => { await apiRequest(`/faculty/sprint-games/${g.id}`, { method: 'DELETE' }); notify('Deleted.'); await loadGames(); }}><Trash2 size={13} /></button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {showCreate && (
        <Modal wide title="Create Sprint or Class Game" onClose={() => setShowCreate(false)}>
          <form className="sg-stack" onSubmit={async (e) => {
            e.preventDefault();
            try {
              const c = await apiRequest<any>('/faculty/sprint-games', {
                method: 'POST',
                body: JSON.stringify({
                  title: form.title.trim() || `${MODE_LABEL[form.mode]} ${new Date().toLocaleDateString()}`,
                  mode: form.mode, class_id: form.class_id ? Number(form.class_id) : (selectedClassId !== 'all' ? Number(selectedClassId) : null),
                  strict_typing: form.strict_typing, refuse_phones: form.refuse_phones, capture_photos: form.capture_photos,
                  level_minutes: [form.l1, form.l2, form.l3], closes_at: form.closes_at || undefined
                })
              });
              setShowCreate(false); setForm((f) => ({ ...f, title: '' })); notify('Created.'); await loadGames(); await openGame(c.id);
            } catch (err: any) { notify(err.message); }
          }}>
            <div className="sg-g2">
              {MODES.map((m) => (
                <button key={m.key} type="button" className={`sg-mode-card ${form.mode === m.key ? 'sel' : ''}`} onClick={() => setForm({ ...form, mode: m.key })}>
                  <strong>{m.title}</strong><span>{m.desc}</span>
                </button>
              ))}
            </div>
            <Field label="Title"><input className="fp-input" required placeholder={`e.g. Week 8 ${MODE_LABEL[form.mode]}`} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
            <div className="sg-g2">
              <Field label="Section"><select className="fp-input" value={form.class_id} onChange={(e) => setForm({ ...form, class_id: e.target.value })}><option value="">All My Sections</option>{classes.map((c: any) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</select></Field>
              {form.mode === 'anytime_task' && <Field label="Closing Time"><input className="fp-input" type="datetime-local" value={form.closes_at} onChange={(e) => setForm({ ...form, closes_at: e.target.value })} /></Field>}
            </div>
            {TEAM_MODES.has(form.mode) && (
              <>
                <div className="sg-g3">
                  <Field label="L1 Min"><input className="fp-input" type="number" min={1} value={form.l1} onChange={(e) => setForm({ ...form, l1: Number(e.target.value) })} /></Field>
                  <Field label="L2 Min"><input className="fp-input" type="number" min={1} value={form.l2} onChange={(e) => setForm({ ...form, l2: Number(e.target.value) })} /></Field>
                  <Field label="L3 Min"><input className="fp-input" type="number" min={1} value={form.l3} onChange={(e) => setForm({ ...form, l3: Number(e.target.value) })} /></Field>
                </div>
                <div className="sg-gap">
                  <label className={`sg-check ${form.strict_typing ? 'on' : ''}`}><input type="checkbox" checked={form.strict_typing} onChange={(e) => setForm({ ...form, strict_typing: e.target.checked })} /> Strict Typing</label>
                  <label className={`sg-check ${form.refuse_phones ? 'on' : ''}`}><input type="checkbox" checked={form.refuse_phones} onChange={(e) => setForm({ ...form, refuse_phones: e.target.checked })} /> Refuse Phones</label>
                  <label className={`sg-check ${form.capture_photos ? 'on' : ''}`}><input type="checkbox" checked={form.capture_photos} onChange={(e) => setForm({ ...form, capture_photos: e.target.checked })} /> Capture Photos</label>
                </div>
              </>
            )}
            <div className="sg-row"><button type="button" className="fp-btn" onClick={() => setShowCreate(false)}>Cancel</button><button type="submit" className="fp-btn fp-btn-primary">Create &amp; Open</button></div>
          </form>
        </Modal>
      )}
    </div>
  );
};
