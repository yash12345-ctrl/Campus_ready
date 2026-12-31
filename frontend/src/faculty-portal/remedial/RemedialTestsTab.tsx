import React, { useState, useEffect, useCallback } from 'react';
import './RemedialTestsTab.css';
import { apiRequest, getToken } from '../../api/client';
import { User } from '../../types';
import { PageHeader, Modal, SearchInput, SegmentedControl, EmptyState, Field, Toast } from '../shared/FacultyUI';
import {
  Plus, Edit3, Trash2, ArrowLeft, Save, Users, Camera, CameraOff, ScanFace, Clock,
  Shuffle, Eye, EyeOff, FileDown, FileArchive, ShieldAlert, RotateCcw, CheckCircle2,
  XCircle, AlertTriangle, Sliders, UserCheck, Sparkles, Code2, Play, Square
} from 'lucide-react';

interface Props { user: User; classes: any[]; selectedClassId: string; }

const PRESETS = [
  { key: 'unit5_team_lab', title: 'Unit 5 Team Lab', desc: 'Team lab · 30m · 1 attempt · 4+1+2 = 7 · 1 retry/disq team', def: { title: 'Unit 5 Team Lab Remedial', duration_min: 30, max_attempts: 1, show_test_counts: true, camera_mode: 'ai_browser', rubric_preset: '4_1_2', pass_marks: 4 } },
  { key: 'lab_test_1_2', title: 'Lab Test 1/2 (30-Min)', desc: '30m test · 1–2 attempts · random program · AI camera', def: { title: 'Lab Test 1/2 Remedial (30-Min)', duration_min: 30, max_attempts: 2, show_test_counts: false, camera_mode: 'ai_browser', rubric_preset: '4_1_2', pass_marks: 4 } },
  { key: 'ca2_from_ca1', title: 'CA2 from CA1', desc: 'Pick low CA1 scorers · 20m · 3+1+1 = 5 · pass/fail', def: { title: 'CA2 Remedial (from CA1)', duration_min: 20, max_attempts: 1, show_test_counts: true, camera_mode: 'snapshots', rubric_preset: '3_1_1', pass_marks: 3 } }
] as const;

const CAM_LABELS: Record<string, string> = { off: 'Camera Off', snapshots: 'Snapshots', ai_browser: 'AI-in-Browser' };

async function downloadFile(path: string, fallback: string) {
  const token = getToken();
  const res = await fetch(`/api${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Download failed');
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: (res.headers.get('content-disposition')?.match(/filename="?([^"]+)"?/i)?.[1]) || fallback });
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const DEFAULT_FORM = {
  plan_type: 'lab_test_1_2', title: '', description: '', class_id: '', status: 'active',
  max_attempts: 1, one_random_program: true, duration_min: 30, show_test_counts: true,
  languages: ['c', 'cpp', 'java', 'python'], topic_filter: '', camera_mode: 'ai_browser',
  ai_check_phone: true, ai_check_second_person: true, ai_check_face: true, flag_limit: 3,
  rubric_preset: '4_1_2', pass_marks: 4, penalty_per_flag: 0.5, max_penalty: 3
};

export const RemedialTestsTab: React.FC<Props> = ({ user, classes, selectedClassId }) => {
  const [tests, setTests] = useState<any[]>([]);
  const [summary, setSummary] = useState({ total: 0, active: 0, enrolled_total: 0, passed_total: 0 });
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  const [activeId, setActiveId] = useState<number | null>(null);
  const [detail, setDetail] = useState<any | null>(null);
  const [tab, setTab] = useState<'students' | 'marking' | 'teams' | 'evidence'>('students');
  const [candidates, setCandidates] = useState<any>(null);

  // Selection & marking drafts
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [selMeta, setSelMeta] = useState<Record<string, { selection_source: string; source_mark_label: string }>>({});
  const [markSrc, setMarkSrc] = useState('ca1');
  const [threshold, setThreshold] = useState('7');
  const [incAbsent, setIncAbsent] = useState(true);
  const [stuQuery, setStuQuery] = useState('');
  const [drafts, setDrafts] = useState<Record<string, { scores: Record<string, string>; penalty: string; verdict: string; remarks: string }>>({});
  const [inspect, setInspect] = useState<any | null>(null);

  // Teams & penalties
  const [teamName, setTeamName] = useState('');
  const [teamMembers, setTeamMembers] = useState<string[]>([]);
  const [groupSize, setGroupSize] = useState(2);
  const [penPerFlag, setPenPerFlag] = useState('0.5');
  const [maxPen, setMaxPen] = useState('3');

  // Create/Edit modal
  const [modal, setModal] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [step, setStep] = useState<'plan' | 'camera' | 'rubric'>('plan');
  const [form, setForm] = useState({ ...DEFAULT_FORM });
  const [saving, setSaving] = useState(false);

  const notify = (msg: string) => { setToast(msg); window.setTimeout(() => setToast(null), 3000); };
  const setF = (patch: Partial<typeof DEFAULT_FORM>) => setForm((p) => ({ ...p, ...patch }));

  const applyDetail = useCallback((det: any) => {
    setDetail(det);
    const t = det.test;
    setPenPerFlag(String(t.penalty_per_flag ?? 0.5));
    setMaxPen(String(t.max_penalty ?? 3));
    setTicked(new Set((det.enrollments || []).map((e: any) => e.user_id)));
    const meta: typeof selMeta = {};
    const dr: typeof drafts = {};
    for (const e of det.enrollments || []) {
      meta[e.user_id] = { selection_source: e.selection_source || 'manual', source_mark_label: e.source_mark_label || '' };
      const scores: Record<string, string> = {};
      for (const ri of t.rubric_items || []) scores[ri.id] = e.rubric_scores?.[ri.id] != null ? String(e.rubric_scores[ri.id]) : '';
      dr[e.user_id] = { scores, penalty: String(e.flag_penalty ?? 0), verdict: e.verdict || 'pending', remarks: e.remarks || '' };
    }
    setSelMeta(meta);
    setDrafts(dr);
  }, []);

  const loadList = useCallback(async () => {
    try {
      const q = selectedClassId !== 'all' ? `?class_id=${selectedClassId}` : '';
      const res = await apiRequest<any>(`/faculty/remedial-tests${q}`);
      setTests(res.tests || []);
      if (res.summary) setSummary(res.summary);
    } catch (e: any) { notify(e.message || 'Failed to load remedial plans'); }
    finally { setLoading(false); }
  }, [selectedClassId]);

  const loadWorkspace = useCallback(async (id: number) => {
    try {
      const det = await apiRequest<any>(`/faculty/remedial-tests/${id}`);
      applyDetail(det);
      const clsQ = det.test.class_id ? `?class_id=${det.test.class_id}` : '';
      setCandidates(await apiRequest<any>(`/faculty/remedial-tests/candidates${clsQ}`));
    } catch (e: any) { notify(e.message || 'Failed to load plan'); }
  }, [applyDetail]);

  useEffect(() => {
    let ok = true;
    const q = selectedClassId !== 'all' ? `?class_id=${selectedClassId}` : '';
    apiRequest<any>(`/faculty/remedial-tests${q}`)
      .then((res) => { if (ok) { setTests(res.tests || []); if (res.summary) setSummary(res.summary); } })
      .catch((e: any) => { if (ok) notify(e.message || 'Failed to load'); })
      .finally(() => { if (ok) setLoading(false); });
    return () => { ok = false; };
  }, [selectedClassId]);

  useEffect(() => {
    if (!activeId) return;
    let ok = true;
    apiRequest<any>(`/faculty/remedial-tests/${activeId}`)
      .then(async (det) => {
        if (!ok) return;
        applyDetail(det);
        const cand = await apiRequest<any>(`/faculty/remedial-tests/candidates${det.test.class_id ? `?class_id=${det.test.class_id}` : ''}`);
        if (ok) setCandidates(cand);
      })
      .catch((e: any) => { if (ok) notify(e.message || 'Failed to load plan'); });
    return () => { ok = false; };
  }, [activeId, applyDetail]);

  const openNew = (presetKey = 'lab_test_1_2') => {
    const p = PRESETS.find((x) => x.key === presetKey) || PRESETS[1];
    setEditId(null);
    setStep('plan');
    setForm({ ...DEFAULT_FORM, ...p.def, plan_type: p.key, class_id: selectedClassId !== 'all' ? selectedClassId : (classes[0]?.id ? String(classes[0].id) : '') });
    setModal(true);
  };

  const openEdit = (t: any) => {
    setEditId(t.id);
    setStep('plan');
    setForm({
      plan_type: t.plan_type, title: t.title, description: t.description || '',
      class_id: t.class_id ? String(t.class_id) : '', status: t.status,
      max_attempts: t.max_attempts, one_random_program: t.one_random_program,
      duration_min: t.duration_min, show_test_counts: t.show_test_counts,
      languages: t.languages || ['c', 'cpp', 'java', 'python'], topic_filter: t.topic_filter || '',
      camera_mode: t.camera_mode, ai_check_phone: t.ai_check_phone,
      ai_check_second_person: t.ai_check_second_person, ai_check_face: t.ai_check_face,
      flag_limit: t.flag_limit, rubric_preset: t.rubric_preset, pass_marks: t.pass_marks,
      penalty_per_flag: t.penalty_per_flag, max_penalty: t.max_penalty
    });
    setModal(true);
  };

  const savePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return notify('Plan title is required');
    setSaving(true);
    try {
      const payload = { ...form, title: form.title.trim(), class_id: form.class_id ? Number(form.class_id) : null };
      if (editId) {
        await apiRequest(`/faculty/remedial-tests/${editId}`, { method: 'PATCH', body: JSON.stringify(payload) });
        notify('Plan updated');
        if (activeId === editId) await loadWorkspace(editId);
      } else {
        const res = await apiRequest<any>('/faculty/remedial-tests', { method: 'POST', body: JSON.stringify(payload) });
        notify('Plan created — tick students who take it');
        if (res?.test?.id) { setActiveId(res.test.id); setTab('students'); }
      }
      setModal(false);
      await loadList();
    } catch (err: any) { notify(err.message || 'Save failed'); }
    finally { setSaving(false); }
  };

  const runAction = async (msg: string, fn: () => Promise<any>, refreshWs = true) => {
    try {
      await fn();
      notify(msg);
      if (refreshWs && activeId) await loadWorkspace(activeId);
      await loadList();
    } catch (e: any) { notify(e.message || 'Action failed'); }
  };

  const tickByMarks = () => {
    const th = Number(threshold);
    if (!Number.isFinite(th)) return notify('Enter a valid threshold');
    const next = new Set(ticked);
    const meta = { ...selMeta };
    let count = 0;
    for (const s of candidates?.students || []) {
      let v: number | null = null, lbl = '';
      if (markSrc === 'ca1') { v = s.ca1; lbl = `CA1 ${v ?? 'Abs'}/${s.ca1_max}`; }
      else if (markSrc === 'ca2') { v = s.ca2; lbl = `CA2 ${v ?? 'Abs'}/${s.ca2_max}`; }
      else if (markSrc === 'lab_tests') { v = s.lab_tests; lbl = `Lab ${v ?? 'Abs'}/${s.lab_max}`; }
      else if (markSrc === 'internal_total') { v = s.internal_total; lbl = `Total ${v ?? 'Abs'}/${s.total_max}`; }
      else if (markSrc === 'latest_exam_pct') { v = s.latest_exam_pct; lbl = `Exam ${v ?? 'Abs'}%`; }
      else if (markSrc === 'avg_exam_pct') { v = s.avg_exam_pct; lbl = `Avg ${v ?? 'Abs'}%`; }
      else if (markSrc.startsWith('exam:')) { v = s.per_exam?.[markSrc.slice(5)] ?? null; lbl = `Exam ${v ?? 'Abs'}%`; }
      if (v === null ? incAbsent : v < th) {
        next.add(s.id);
        meta[s.id] = { selection_source: 'marks', source_mark_label: lbl };
        count++;
      }
    }
    setTicked(next);
    setSelMeta(meta);
    notify(`Ticked ${count} student(s) below ${th}`);
  };

  const saveMarkRow = (uid: string, verdictOverride?: string) => {
    const d = drafts[uid];
    if (!d || !activeId) return;
    const rubric_scores: Record<string, number> = {};
    for (const [k, v] of Object.entries(d.scores)) if (v !== '') rubric_scores[k] = Number(v);
    void runAction('Marking saved', () =>
      apiRequest(`/faculty/remedial-tests/${activeId}/marking/${uid}`, {
        method: 'PUT', body: JSON.stringify({ rubric_scores, flag_penalty: Number(d.penalty) || 0, verdict: verdictOverride || d.verdict, remarks: d.remarks })
      })
    );
  };

  const editorModal = modal && (
    <Modal wide title={editId ? 'Edit Remedial Plan' : 'Create Remedial Plan'} subtitle="Configure plan type, settings, camera/AI checks, and rubric." onClose={() => setModal(false)}>
      <div style={{ marginBottom: 14 }}>
        <SegmentedControl value={step} onChange={(v) => setStep(v as any)} options={[
          { value: 'plan', label: '1. Plan & Settings' },
          { value: 'camera', label: '2. Camera & AI' },
          { value: 'rubric', label: '3. Rubric & Penalties' }
        ]} />
      </div>
      <form onSubmit={savePlan} className="rem-stack">
        {step === 'plan' && (
          <>
            <Field label="Plan Preset">
              <div className="rem-g3">
                {PRESETS.map((p) => (
                  <button key={p.key} type="button" className={`rem-preset ${form.plan_type === p.key ? 'sel' : ''}`}
                    onClick={() => setF({ ...p.def, plan_type: p.key, title: editId ? form.title : p.def.title })}>
                    <strong>{p.title}</strong><span>{p.desc}</span>
                  </button>
                ))}
              </div>
            </Field>
            <div className="rem-g3">
              <Field label="Title *"><input className="fp-input" required value={form.title} onChange={(e) => setF({ title: e.target.value })} /></Field>
              <Field label="Section">
                <select className="fp-select" value={form.class_id} onChange={(e) => setF({ class_id: e.target.value })}>
                  {user.is_admin && <option value="">All Sections</option>}
                  {classes.map((c) => <option key={c.id} value={String(c.id)}>{c.code} · {c.name}</option>)}
                </select>
              </Field>
              <Field label="Status">
                <select className="fp-select" value={form.status} onChange={(e) => setF({ status: e.target.value })}>
                  <option value="active">Active</option><option value="draft">Draft</option><option value="closed">Closed</option>
                </select>
              </Field>
            </div>
            <div className="rem-g2">
              <Field label="Attempts (1 or 2)">
                <div className="rem-gap">
                  {[1, 2].map((n) => (
                    <button key={n} type="button" className={`fp-btn ${form.max_attempts === n ? 'fp-btn-primary' : ''}`} style={{ flex: 1 }} onClick={() => setF({ max_attempts: n })}>
                      {n} Attempt{n === 2 ? 's' : ''}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label={`Duration: ${form.duration_min} min (10–30)`}>
                <div className="rem-gap">
                  {[10, 15, 20, 25, 30].map((m) => (
                    <button key={m} type="button" className={`fp-btn fp-btn-sm ${form.duration_min === m ? 'fp-btn-primary' : ''}`} onClick={() => setF({ duration_min: m })}>{m}m</button>
                  ))}
                </div>
              </Field>
            </div>
            <div className="rem-g2">
              <label className={`rem-check ${form.one_random_program ? 'on' : ''}`}>
                <input type="checkbox" checked={form.one_random_program} onChange={(e) => setF({ one_random_program: e.target.checked })} />
                <Shuffle size={14} /> One random program per student
              </label>
              <label className={`rem-check ${form.show_test_counts ? 'on' : ''}`}>
                <input type="checkbox" checked={form.show_test_counts} onChange={(e) => setF({ show_test_counts: e.target.checked })} />
                {form.show_test_counts ? <Eye size={14} /> : <EyeOff size={14} />}
                {form.show_test_counts ? 'Show test counts' : 'Hide test counts'}
              </label>
            </div>
            <div className="rem-g2">
              <Field label="Languages">
                <div className="rem-gap">
                  {['c', 'cpp', 'java', 'python'].map((l) => (
                    <button key={l} type="button" className={`fp-btn fp-btn-sm ${form.languages.includes(l) ? 'fp-btn-primary' : ''}`}
                      onClick={() => setF({ languages: form.languages.includes(l) ? (form.languages.length > 1 ? form.languages.filter((x) => x !== l) : form.languages) : [...form.languages, l] })}>
                      {l.toUpperCase()}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label="Topic Filter (Optional)"><input className="fp-input" placeholder="e.g. arrays, loops" value={form.topic_filter} onChange={(e) => setF({ topic_filter: e.target.value })} /></Field>
            </div>
          </>
        )}

        {step === 'camera' && (
          <>
            <Field label="Camera Proctoring Mode">
              <div className="rem-g3">
                {[
                  { k: 'off', i: <CameraOff size={15} />, t: 'Camera Off', d: 'No webcam required' },
                  { k: 'snapshots', i: <Camera size={15} />, t: 'Snapshots', d: 'Periodic webcam photos' },
                  { k: 'ai_browser', i: <ScanFace size={15} />, t: 'AI-in-Browser', d: 'Phone, 2nd person & face checks' }
                ].map((c) => (
                  <button key={c.k} type="button" className={`rem-preset ${form.camera_mode === c.k ? 'sel' : ''}`} onClick={() => setF({ camera_mode: c.k })}>
                    <strong className="rem-gap">{c.i} {c.t}</strong><span>{c.d}</span>
                  </button>
                ))}
              </div>
            </Field>
            {form.camera_mode === 'ai_browser' && (
              <div className="rem-g3">
                <label className={`rem-check ${form.ai_check_phone ? 'on' : ''}`}><input type="checkbox" checked={form.ai_check_phone} onChange={(e) => setF({ ai_check_phone: e.target.checked })} /> Phone check</label>
                <label className={`rem-check ${form.ai_check_second_person ? 'on' : ''}`}><input type="checkbox" checked={form.ai_check_second_person} onChange={(e) => setF({ ai_check_second_person: e.target.checked })} /> Second person</label>
                <label className={`rem-check ${form.ai_check_face ? 'on' : ''}`}><input type="checkbox" checked={form.ai_check_face} onChange={(e) => setF({ ai_check_face: e.target.checked })} /> Face check</label>
              </div>
            )}
            <Field label="Auto-Submit Flag Limit">
              <input className="fp-input" type="number" min={1} max={20} style={{ width: 110 }} value={form.flag_limit} onChange={(e) => setF({ flag_limit: Number(e.target.value) || 3 })} />
            </Field>
          </>
        )}

        {step === 'rubric' && (
          <>
            <Field label="Rubric per Task">
              <div className="rem-g2">
                {[
                  { k: '4_1_2', t: '4 + 1 + 2 = 7', d: 'Logic (4) + Quality (1) + Execution & Viva (2)', pass: 4 },
                  { k: '3_1_1', t: '3 + 1 + 1 = 5', d: 'Logic (3) + Quality (1) + Execution & Viva (1)', pass: 3 }
                ].map((r) => (
                  <button key={r.k} type="button" className={`rem-preset ${form.rubric_preset === r.k ? 'sel' : ''}`} onClick={() => setF({ rubric_preset: r.k, pass_marks: r.pass })}>
                    <strong>{r.t}</strong><span>{r.d}</span>
                  </button>
                ))}
              </div>
            </Field>
            <div className="rem-g3">
              <Field label="Pass Marks"><input className="fp-input" type="number" step="0.5" value={form.pass_marks} onChange={(e) => setF({ pass_marks: Number(e.target.value) })} /></Field>
              <Field label="Penalty / Flag"><input className="fp-input" type="number" step="0.25" value={form.penalty_per_flag} onChange={(e) => setF({ penalty_per_flag: Number(e.target.value) })} /></Field>
              <Field label="Max Flag Penalty"><input className="fp-input" type="number" step="0.5" value={form.max_penalty} onChange={(e) => setF({ max_penalty: Number(e.target.value) })} /></Field>
            </div>
          </>
        )}

        <div className="rem-foot">
          <span style={{ fontSize: 12, color: 'var(--fp-muted)' }}>Step {step === 'plan' ? 1 : step === 'camera' ? 2 : 3} of 3</span>
          <div className="rem-gap">
            <button type="button" className="fp-btn" onClick={() => setModal(false)}>Cancel</button>
            <button type="submit" className="fp-btn fp-btn-primary" disabled={saving}><Save size={14} /> {saving ? 'Saving…' : editId ? 'Save Changes' : 'Create Plan'}</button>
          </div>
        </div>
      </form>
    </Modal>
  );

  // ---------- WORKSPACE ----------
  if (activeId && detail) {
    const { test: t, summary: s, enrollments = [], teams = [] } = detail;
    const enByUser = new Map<string, any>(enrollments.map((e: any) => [e.user_id, e]));
    const candList = (candidates?.students || []).filter((c: any) =>
      !stuQuery.trim() || `${c.name} ${c.reg_no}`.toLowerCase().includes(stuQuery.toLowerCase())
    );

    return (
      <div className="fp-page">
        <div className="fp-card rem-card" style={{ marginBottom: 14 }}>
          <div className="rem-row" style={{ alignItems: 'flex-start' }}>
            <div>
              <button className="fp-btn fp-btn-sm" style={{ marginBottom: 8 }} onClick={() => { setActiveId(null); setDetail(null); }}>
                <ArrowLeft size={14} /> Back
              </button>
              <div className="rem-gap">
                <h2 style={{ margin: 0, fontSize: 19 }}>{t.title}</h2>
                <span className="fp-pill">{t.plan_type_label}</span>
                <span className={`rem-status ${t.status}`}>{t.status}</span>
              </div>
              <div className="rem-gap" style={{ marginTop: 8 }}>
                <span className="rem-chip"><Clock size={12} /> {t.duration_min}m</span>
                <span className="rem-chip">{t.max_attempts} attempt{t.max_attempts === 2 ? 's' : ''}</span>
                <span className="rem-chip">{t.show_test_counts ? 'Counts shown' : 'Counts hidden'}</span>
                <span className={`rem-chip ${t.camera_mode === 'ai_browser' ? 'ai' : ''}`}>{CAM_LABELS[t.camera_mode]} (limit {t.flag_limit})</span>
                <span className="rem-chip">Rubric {t.rubric_label}</span>
              </div>
            </div>
            <div className="rem-gap">
              <button className="fp-btn fp-btn-sm" onClick={() => openEdit(t)}><Edit3 size={14} /> Edit</button>
              <button className="fp-btn fp-btn-sm" onClick={() => void runAction(`Marked ${t.status === 'active' ? 'closed' : 'active'}`, () => apiRequest(`/faculty/remedial-tests/${t.id}`, { method: 'PATCH', body: JSON.stringify({ status: t.status === 'active' ? 'closed' : 'active' }) }))}>
                {t.status === 'active' ? <><Square size={14} /> Close</> : <><Play size={14} /> Reopen</>}
              </button>
              <button className="fp-btn fp-btn-sm" onClick={() => void downloadFile(`/faculty/remedial-tests/${t.id}/report.pdf`, `remedial-${t.id}-report.pdf`).catch((e) => notify(e.message))}>
                <FileDown size={14} /> Report PDF
              </button>
              <button className="fp-btn fp-btn-primary fp-btn-sm" disabled={!enrollments.length} onClick={() => void downloadFile(`/faculty/remedial-tests/${t.id}/scripts.zip`, `remedial-${t.id}-pdfs.zip`).catch((e) => notify(e.message))}>
                <FileArchive size={14} /> All PDFs (ZIP)
              </button>
            </div>
          </div>
        </div>

        <div style={{ marginBottom: 14 }}>
          <SegmentedControl value={tab} onChange={(v) => setTab(v as any)} options={[
            { value: 'students', label: `1. Who Takes It (${s.enrolled})` },
            { value: 'marking', label: `2. Marking & Pass/Fail (${s.passed}P · ${s.failed}F)` },
            { value: 'teams', label: `3. Teams, Second Chance & Penalties (${teams.length})` },
            { value: 'evidence', label: `4. Code & AI Flags (${s.total_flags})` }
          ]} />
        </div>

        {tab === 'students' && (
          <div className="fp-card rem-card">
            <div className="rem-row">
              <h3 style={{ margin: 0 }} className="rem-gap"><UserCheck size={17} /> Tick Students by Marks or by Hand ({ticked.size})</h3>
              <div className="rem-gap">
                <button className="fp-btn fp-btn-sm" disabled={!enrollments.length} onClick={() => void runAction('Re-rolled random programs', () => apiRequest(`/faculty/remedial-tests/${t.id}/reassign-programs`, { method: 'POST' }))}>
                  <Shuffle size={14} /> Re-roll Programs
                </button>
                <button className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => void runAction(`Saved ${ticked.size} student(s)`, () => apiRequest(`/faculty/remedial-tests/${t.id}/students`, { method: 'PUT', body: JSON.stringify({ student_ids: [...ticked], selection_meta: selMeta }) }))}>
                  <Save size={14} /> Save Selection
                </button>
              </div>
            </div>
            <div className="rem-bar">
              <Field label="Marks Source">
                <select className="fp-select" value={markSrc} onChange={(e) => setMarkSrc(e.target.value)}>
                  <option value="ca1">CA1 Marks</option><option value="ca2">CA2 Marks</option>
                  <option value="lab_tests">Lab Tests</option><option value="internal_total">Internal Total</option>
                  <option value="latest_exam_pct">Latest Exam %</option><option value="avg_exam_pct">Avg Exam %</option>
                  {(candidates?.exams || []).map((ex: any) => <option key={ex.id} value={`exam:${ex.id}`}>Exam: {ex.title}</option>)}
                </select>
              </Field>
              <Field label="Below (<)"><input className="fp-input" type="number" step="0.5" value={threshold} onChange={(e) => setThreshold(e.target.value)} /></Field>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, paddingBottom: 10, fontSize: 13 }}>
                <input type="checkbox" checked={incAbsent} onChange={(e) => setIncAbsent(e.target.checked)} /> Include absent
              </label>
              <div className="rem-gap">
                <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" onClick={tickByMarks}><Sparkles size={13} /> Tick by Marks</button>
                <button type="button" className="fp-btn fp-btn-sm" onClick={() => setTicked(new Set((candidates?.students || []).map((x: any) => x.id)))}>All</button>
                <button type="button" className="fp-btn fp-btn-sm" onClick={() => setTicked(new Set())}>Clear</button>
              </div>
            </div>
            <div style={{ maxWidth: 300 }}><SearchInput value={stuQuery} onChange={setStuQuery} placeholder="Search students..." /></div>
            {!candList.length ? <EmptyState icon={<Users size={26} />} title="No students in section" message="Enroll students into this section first." /> : (
              <div style={{ overflowX: 'auto' }}>
                <table className="fp-table">
                  <thead><tr><th style={{ width: 40 }}>Pick</th><th>Student</th><th>CA1</th><th>CA2</th><th>Lab</th><th>Exam</th><th>Source</th><th>Assigned Program</th></tr></thead>
                  <tbody>
                    {candList.map((st: any) => {
                      const on = ticked.has(st.id), en = enByUser.get(st.id), m = selMeta[st.id];
                      return (
                        <tr key={st.id} style={on ? { background: '#f0f9ff' } : undefined}>
                          <td><input type="checkbox" checked={on} onChange={() => {
                            setTicked((p) => { const n = new Set(p); if (n.has(st.id)) n.delete(st.id); else n.add(st.id); return n; });
                            if (!on) setSelMeta((p) => ({ ...p, [st.id]: { selection_source: 'manual', source_mark_label: 'By hand' } }));
                          }} /></td>
                          <td><b>{st.name}</b><div style={{ fontSize: 12, color: 'var(--fp-muted)' }}>{st.reg_no}</div></td>
                          <td>{st.ca1 ?? '—'}</td><td>{st.ca2 ?? '—'}</td><td>{st.lab_tests ?? '—'}</td><td>{st.latest_exam_pct != null ? `${st.latest_exam_pct}%` : '—'}</td>
                          <td>{on ? <span className="fp-pill">{m?.selection_source === 'marks' ? m.source_mark_label : 'By Hand'}</span> : '—'}</td>
                          <td style={{ fontSize: 12.5 }}>{en ? en.assigned_program_title : on ? 'Assigned on Save' : '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {tab === 'marking' && (
          <div className="fp-card rem-card">
            <div className="rem-row">
              <div>
                <h3 style={{ margin: 0 }} className="rem-gap"><Sliders size={17} /> Rubric ({t.rubric_label}) &amp; Pass / Fail</h3>
                <span style={{ fontSize: 12.5, color: 'var(--fp-muted)' }}>Pass ≥ {t.pass_marks}/{t.rubric_total} · Avg {s.avg_score ?? '—'}/{t.rubric_total}</span>
              </div>
              <button className="fp-btn fp-btn-sm" onClick={() => void runAction('Applied activity flag penalties', () => apiRequest(`/faculty/remedial-tests/${t.id}/apply-penalties`, { method: 'POST', body: JSON.stringify({ penalty_per_flag: Number(penPerFlag) || 0, max_penalty: Number(maxPen) || 0, auto_verdict: true }) }))}>
                <AlertTriangle size={14} /> Apply Flag Penalties
              </button>
            </div>
            {!enrollments.length ? <EmptyState icon={<Sliders size={26} />} title="No students enrolled" message="Select students in Tab 1 first." /> : (
              <div style={{ overflowX: 'auto' }}>
                <table className="fp-table">
                  <thead>
                    <tr>
                      <th>Student</th><th>Attempts</th>
                      {t.rubric_items.map((ri: any) => <th key={ri.id} style={{ textAlign: 'center' }}>{ri.label.split(' ')[0]} (/{ri.max_marks})</th>)}
                      <th>Flags / Pen</th><th>Final</th><th>Pass / Fail</th><th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {enrollments.map((en: any) => {
                      const d = drafts[en.user_id] || { scores: {}, penalty: '0', verdict: 'pending', remarks: '' };
                      const any = t.rubric_items.some((ri: any) => d.scores[ri.id] !== '' && d.scores[ri.id] !== undefined);
                      const sum = t.rubric_items.reduce((a: number, ri: any) => a + (Number(d.scores[ri.id]) || 0), 0);
                      const net = any ? Math.max(0, Math.round((sum - (Number(d.penalty) || 0)) * 100) / 100) : null;
                      return (
                        <tr key={en.user_id}>
                          <td><b>{en.name}</b> {en.team_name && <span className="fp-pill">{en.team_name}</span>}<div style={{ fontSize: 12, color: 'var(--fp-muted)' }}>{en.reg_no} · {en.assigned_program_title}</div></td>
                          <td style={{ fontSize: 12 }}>{en.attempts_used}/{en.max_allowed_attempts}{en.latest_attempt ? ` (${en.latest_attempt.tests_passed}/${en.latest_attempt.tests_total})` : ''}</td>
                          {t.rubric_items.map((ri: any) => (
                            <td key={ri.id} style={{ textAlign: 'center' }}>
                              <input type="number" step="0.5" min={0} max={ri.max_marks} className="rem-num" value={d.scores[ri.id] ?? ''}
                                onChange={(e) => setDrafts((p) => ({ ...p, [en.user_id]: { ...d, scores: { ...d.scores, [ri.id]: e.target.value } } }))} />
                            </td>
                          ))}
                          <td>
                            <div className="rem-gap">
                              <span className={`rem-chip ${en.total_flags > 0 ? 'warn' : ''}`}>{en.total_flags}</span>
                              <input type="number" step="0.25" min={0} max={t.rubric_total} className="rem-num" value={d.penalty}
                                onChange={(e) => setDrafts((p) => ({ ...p, [en.user_id]: { ...d, penalty: e.target.value } }))} />
                            </div>
                          </td>
                          <td><b>{net != null ? `${net}/${t.rubric_total}` : '—'}</b></td>
                          <td>
                            <div className="rem-gap">
                              {(['pass', 'fail', 'disqualified'] as const).map((v) => (
                                <button key={v} type="button" className={`rem-vbtn ${v === 'disqualified' ? 'disq' : v} ${d.verdict === v ? 'on' : ''}`}
                                  onClick={() => { setDrafts((p) => ({ ...p, [en.user_id]: { ...d, verdict: v } })); saveMarkRow(en.user_id, v); }}>
                                  {v === 'disqualified' ? 'Disq' : v === 'pass' ? 'Pass' : 'Fail'}
                                </button>
                              ))}
                            </div>
                          </td>
                          <td>
                            <div className="rem-gap">
                              <button className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => saveMarkRow(en.user_id)}><Save size={13} /></button>
                              <button className="fp-btn fp-btn-sm" onClick={() => void downloadFile(`/faculty/remedial-tests/${t.id}/students/${en.user_id}.pdf`, `remedial-${t.id}-${en.reg_no}.pdf`).catch((e) => notify(e.message))}><FileDown size={13} /></button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {tab === 'teams' && (
          <div className="rem-stack">
            <div className="fp-card rem-card">
              <div className="rem-row">
                <h3 style={{ margin: 0 }} className="rem-gap"><AlertTriangle size={17} /> Activity Flag Penalties</h3>
                <button className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => void runAction('Penalties applied', () => apiRequest(`/faculty/remedial-tests/${t.id}/apply-penalties`, { method: 'POST', body: JSON.stringify({ penalty_per_flag: Number(penPerFlag) || 0, max_penalty: Number(maxPen) || 0, auto_verdict: true }) }))}>
                  <ShieldAlert size={14} /> Apply Penalties Now
                </button>
              </div>
              <div className="rem-g2">
                <Field label="Marks Deducted per Flag"><input className="fp-input" type="number" step="0.25" value={penPerFlag} onChange={(e) => setPenPerFlag(e.target.value)} /></Field>
                <Field label="Max Penalty Cap"><input className="fp-input" type="number" step="0.5" value={maxPen} onChange={(e) => setMaxPen(e.target.value)} /></Field>
              </div>
            </div>

            <div className="fp-card rem-card">
              <div className="rem-row">
                <h3 style={{ margin: 0 }} className="rem-gap"><Users size={17} /> Teams &amp; Second Chance (1 Retry per Disqualified Team)</h3>
                <div className="rem-gap">
                  <select className="fp-select" style={{ width: 'auto' }} value={groupSize} onChange={(e) => setGroupSize(Number(e.target.value))}>
                    {[2, 3, 4].map((n) => <option key={n} value={n}>Teams of {n}</option>)}
                  </select>
                  <button className="fp-btn fp-btn-sm" disabled={!enrollments.length} onClick={() => void runAction('Teams auto-grouped', () => apiRequest(`/faculty/remedial-tests/${t.id}/teams/auto-group`, { method: 'POST', body: JSON.stringify({ team_size: groupSize }) }))}>
                    <Shuffle size={13} /> Auto-Group
                  </button>
                </div>
              </div>
              <form className="rem-bar" style={{ gridTemplateColumns: '1fr 1.4fr auto' }} onSubmit={(e) => {
                e.preventDefault();
                if (!teamName.trim()) return notify('Team name required');
                void runAction('Team created', async () => {
                  await apiRequest(`/faculty/remedial-tests/${t.id}/teams`, { method: 'POST', body: JSON.stringify({ name: teamName.trim(), member_ids: teamMembers }) });
                  setTeamName(''); setTeamMembers([]);
                });
              }}>
                <Field label="Team Name"><input className="fp-input" placeholder="e.g. Unit 5 Team A" value={teamName} onChange={(e) => setTeamName(e.target.value)} /></Field>
                <Field label="Members">
                  <select className="fp-select" multiple size={2} value={teamMembers} onChange={(e) => setTeamMembers(Array.from(e.target.selectedOptions, (o) => o.value))}>
                    {enrollments.map((en: any) => <option key={en.user_id} value={en.user_id}>{en.reg_no} · {en.name}</option>)}
                  </select>
                </Field>
                <button type="submit" className="fp-btn fp-btn-primary fp-btn-sm" style={{ height: 38 }}><Plus size={14} /> Add Team</button>
              </form>

              {!teams.length ? <EmptyState icon={<Users size={26} />} title="No teams yet" message="Auto-group or create teams to manage disqualified-team retries." /> : (
                <div className="rem-grid">
                  {teams.map((tm: any) => (
                    <div key={tm.id} className={`rem-team ${tm.disqualified ? 'disq' : ''}`}>
                      <div className="rem-row">
                        <strong>{tm.name}</strong>
                        <span className={`rem-status ${tm.disqualified ? 'disq' : 'active'}`}>{tm.disqualified ? 'DISQUALIFIED' : tm.second_chance_used ? 'SECOND CHANCE' : 'ACTIVE'}</span>
                      </div>
                      <div style={{ fontSize: 12.5 }}>
                        {tm.members.map((m: any) => <div key={m.user_id} className="rem-row"><span>{m.name} ({m.reg_no})</span><b>{m.total_flags} flags</b></div>)}
                      </div>
                      {tm.disqualified_reason && <div style={{ fontSize: 12, color: '#991b1b' }}>Reason: {tm.disqualified_reason}</div>}
                      <div className="rem-foot">
                        {!tm.disqualified ? (
                          <button className="fp-btn fp-btn-sm" onClick={() => { const reason = prompt(`Disqualify ${tm.name}? Reason:`, 'Proctoring violation'); if (reason !== null) void runAction(`${tm.name} disqualified`, () => apiRequest(`/faculty/remedial-tests/${t.id}/teams/${tm.id}/disqualify`, { method: 'POST', body: JSON.stringify({ reason }) })); }}>
                            <XCircle size={13} /> Disqualify
                          </button>
                        ) : tm.can_grant_second_chance ? (
                          <button className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => { const note = prompt(`Grant 1 second-chance retry to ${tm.name}?`, 'Approved 1-time retry'); if (note !== null) void runAction(`Second chance granted to ${tm.name}`, () => apiRequest(`/faculty/remedial-tests/${t.id}/teams/${tm.id}/second-chance`, { method: 'POST', body: JSON.stringify({ note }) })); }}>
                            <RotateCcw size={13} /> Grant Second Chance (1 Retry)
                          </button>
                        ) : <span className="rem-chip warn">Retry Used (1/1)</span>}
                        <button className="fp-btn fp-btn-sm" onClick={() => { if (confirm('Delete team?')) void runAction('Team deleted', () => apiRequest(`/faculty/remedial-tests/${t.id}/teams/${tm.id}`, { method: 'DELETE' })); }}><Trash2 size={13} /></button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'evidence' && (
          <div className="fp-card rem-card">
            <h3 style={{ margin: 0 }} className="rem-gap"><Code2 size={17} /> Submitted Programs, AI Flags &amp; Snapshots</h3>
            {!enrollments.length ? <EmptyState icon={<Camera size={26} />} title="No submissions" message="Enroll students first." /> : enrollments.map((en: any) => (
              <div key={en.user_id} className="rem-team">
                <div className="rem-row">
                  <div>
                    <b>{en.name}</b> <span style={{ fontSize: 12, color: 'var(--fp-muted)' }}>({en.reg_no}) · {en.assigned_program_title}</span>
                    {en.latest_attempt?.auto_submitted && <span className="rem-chip warn" style={{ marginLeft: 8 }}>AUTO-SUBMITTED</span>}
                  </div>
                  <button className="fp-btn fp-btn-sm" onClick={() => setInspect(en)}><Eye size={13} /> Code &amp; Photos ({en.snapshots.length})</button>
                </div>
                {en.flags.length > 0 && <div className="rem-gap">{en.flags.slice(0, 8).map((f: any, i: number) => <span key={i} className="rem-chip warn">{f.type}: {f.detail}</span>)}</div>}
              </div>
            ))}
          </div>
        )}

        {inspect && (
          <Modal wide title={`Submission · ${inspect.name}`} subtitle={`${inspect.reg_no} · ${inspect.assigned_program_title}`} onClose={() => setInspect(null)}>
            <strong>Code ({inspect.latest_attempt?.lang?.toUpperCase() || '—'})</strong>
            <pre className="rem-code">{inspect.latest_attempt?.source_code || '// No code submitted'}</pre>
            <div style={{ marginTop: 12 }}>
              <strong>Snapshots ({inspect.snapshots.length})</strong>
              {inspect.snapshots.length ? (
                <div className="rem-snaps">{inspect.snapshots.map((sn: any, i: number) => <img key={i} src={sn.image} alt={sn.reason || 'snap'} />)}</div>
              ) : <p style={{ fontSize: 13, color: 'var(--fp-muted)' }}>No snapshots recorded.</p>}
            </div>
          </Modal>
        )}

        {editorModal}
        {toast && <Toast message={toast} />}
      </div>
    );
  }

  // ---------- DIRECTORY ----------
  const visible = tests.filter((t) => (filter === 'all' || t.plan_type === filter) && (!search.trim() || `${t.title} ${t.plan_type_label}`.toLowerCase().includes(search.toLowerCase())));

  return (
    <div className="fp-page">
      <PageHeader
        title="Remedial Tests"
        subtitle="Unit 5 Team Lab, Lab Test 1/2 (30-min), and CA2 from CA1 remedial plans with mark-based selection, AI camera checks, 4+1+2/3+1+1 rubrics, PDFs/ZIP, and second-chance retries."
        kpis={[
          { label: 'Plans', value: summary.total, meta: 'all types' },
          { label: 'Active', value: summary.active, meta: 'open now', tone: 'green' },
          { label: 'Enrolled', value: summary.enrolled_total, meta: 'students', tone: 'accent' },
          { label: 'Passed', value: summary.passed_total, meta: 'cleared' }
        ]}
        actions={<button className="fp-btn fp-btn-primary" onClick={() => openNew('lab_test_1_2')}><Plus size={15} /> New Remedial Plan</button>}
      />

      <div className="rem-g3" style={{ marginBottom: 14 }}>
        {PRESETS.map((p) => (
          <button key={p.key} type="button" className="rem-preset" onClick={() => openNew(p.key)}>
            <strong>+ {p.title}</strong><span>{p.desc}</span>
          </button>
        ))}
      </div>

      <div className="rem-row" style={{ marginBottom: 14 }}>
        <SegmentedControl value={filter} onChange={setFilter} options={[
          { value: 'all', label: `All (${tests.length})` },
          { value: 'unit5_team_lab', label: 'Unit 5 Team Lab' },
          { value: 'lab_test_1_2', label: 'Lab Test 1/2' },
          { value: 'ca2_from_ca1', label: 'CA2 from CA1' }
        ]} />
        <SearchInput value={search} onChange={setSearch} placeholder="Search plans..." />
      </div>

      {loading ? <div className="fp-card rem-card" style={{ textAlign: 'center', color: 'var(--fp-muted)' }}>Loading…</div>
        : !visible.length ? <EmptyState icon={<CheckCircle2 size={30} />} title="No remedial plans yet" message="Create a Unit 5 Team Lab, Lab Test 1/2, or CA2 from CA1 plan above." />
        : (
          <div className="rem-grid">
            {visible.map((t) => (
              <article key={t.id} className="fp-card rem-card">
                <div className="rem-row"><span className={`rem-status ${t.status}`}>{t.status}</span><span className="fp-pill">{t.plan_type_label}</span></div>
                <h3 className="rem-title" onClick={() => { setTab('students'); setActiveId(t.id); }}>{t.title}</h3>
                <div className="rem-gap">
                  <span className="rem-chip"><Clock size={12} /> {t.duration_min}m</span>
                  <span className="rem-chip">{t.max_attempts} att</span>
                  <span className={`rem-chip ${t.camera_mode === 'ai_browser' ? 'ai' : ''}`}>{CAM_LABELS[t.camera_mode]}</span>
                  <span className="rem-chip">{t.rubric_label}</span>
                </div>
                <div className="rem-stats">
                  <div><span>Enrolled</span><strong>{t.counts.enrolled}</strong></div>
                  <div><span>Pass</span><strong style={{ color: '#16a34a' }}>{t.counts.passed}</strong></div>
                  <div><span>Fail</span><strong style={{ color: '#dc2626' }}>{t.counts.failed}</strong></div>
                  <div><span>Flags</span><strong>{t.counts.total_flags}</strong></div>
                </div>
                <div className="rem-foot">
                  <button className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => { setTab('students'); setActiveId(t.id); }}>Open Plan</button>
                  <div className="rem-gap">
                    <button className="fp-btn fp-btn-sm" onClick={() => openEdit(t)} title="Edit"><Edit3 size={14} /></button>
                    <button className="fp-btn fp-btn-sm" onClick={() => void runAction(`Plan ${t.status === 'active' ? 'closed' : 'reopened'}`, () => apiRequest(`/faculty/remedial-tests/${t.id}`, { method: 'PATCH', body: JSON.stringify({ status: t.status === 'active' ? 'closed' : 'active' }) }), false)} title="Toggle status">
                      {t.status === 'active' ? <Square size={14} /> : <Play size={14} />}
                    </button>
                    <button className="fp-btn fp-btn-sm" onClick={() => { if (confirm('Delete remedial plan?')) void runAction('Plan deleted', () => apiRequest(`/faculty/remedial-tests/${t.id}`, { method: 'DELETE' }), false); }} title="Delete"><Trash2 size={14} /></button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

      {editorModal}
      {toast && <Toast message={toast} />}
    </div>
  );
};
