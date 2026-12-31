import React, { useState, useEffect, useMemo, useRef } from 'react';
import { apiRequest } from '../../api/client';
import { PageHeader, Modal, SearchInput, SegmentedControl, EmptyState, Field, Toast, Alert, Avatar } from '../shared/FacultyUI';
import {
  Layers, Users, Plus, Upload, Pencil, BookOpen, Calendar, Building2,
  FileSpreadsheet, UserPlus, Trash2, KeyRound, RefreshCw, Award, X
} from 'lucide-react';

interface SectionRep {
  id: number;
  student_id: string;
  label: string;
  student: { id: string; reg_no: string; display_name: string };
}

interface SectionItem {
  id: number;
  code: string;
  name: string;
  dept?: string | null;
  year?: number | null;
  sec?: string | null;
  ay?: string | null;
  institution?: string | null;
  reps?: SectionRep[];
  _count?: { users?: number; courses?: number; exams?: number; reps?: number };
}

interface RosterStudent {
  id: string;
  reg_no: string;
  display_name: string;
  avatar_url?: string | null;
  email: string;
  must_change_password: boolean;
  xp: number;
  level?: number;
  level_name?: string;
  solved: number;
  is_rep?: boolean;
  rep_label?: string | null;
}

interface ImportResult {
  created: number;
  moved: number;
  updated: number;
  skipped: number;
  invalid: number;
  errors: { line: number; reg_no: string; error: string }[];
}

const EMPTY_FORM = { code: '', name: '', dept: '', year: '', sec: '', ay: '2026-27', institution: '' };

export const SectionTab: React.FC<{ classes?: SectionItem[]; onRefresh?: () => void }> = ({
  classes: initial,
  onRefresh
}) => {
  const [sections, setSections] = useState<SectionItem[]>(initial || []);
  const [loading, setLoading] = useState(!initial?.length);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(initial?.[0]?.id ?? null);
  const [roster, setRoster] = useState<RosterStudent[]>([]);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [rosterSearch, setRosterSearch] = useState('');
  const [toast, setToast] = useState('');

  // Create / Edit section modal state
  const [editing, setEditing] = useState<'new' | SectionItem | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');

  // Import roster modal state
  const [importTarget, setImportTarget] = useState<number | null>(null);
  const [importMode, setImportMode] = useState<'csv' | 'manual'>('csv');
  const [csvText, setCsvText] = useState('');
  const [rows, setRows] = useState([{ reg_no: '', password: '', display_name: '' }]);
  const [updatePw, setUpdatePw] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importErr, setImportErr] = useState('');
  const [importRes, setImportRes] = useState<ImportResult | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Class representative modal state
  const [repModal, setRepModal] = useState(false);
  const [repForm, setRepForm] = useState({ student_id: '', label: 'Class Representative' });
  const [repSaving, setRepSaving] = useState(false);
  const [repErr, setRepErr] = useState('');

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3800);
  };

  const loadSections = async () => {
    setLoading(true);
    try {
      const list = await apiRequest<SectionItem[]>('/faculty/classes');
      const safe = Array.isArray(list) ? list : [];
      setSections(safe);
      if (safe.length && !safe.some((s) => s.id === selectedId)) setSelectedId(safe[0].id);
    } finally {
      setLoading(false);
    }
  };

  const loadRoster = async (id: number) => {
    setRosterLoading(true);
    try {
      const data = await apiRequest<RosterStudent[]>(`/faculty/classes/${id}/students`);
      setRoster(Array.isArray(data) ? data : []);
    } catch {
      setRoster([]);
    } finally {
      setRosterLoading(false);
    }
  };

  useEffect(() => { void loadSections(); }, []);
  useEffect(() => { if (selectedId) void loadRoster(selectedId); else setRoster([]); }, [selectedId]);

  const active = useMemo(() => sections.find((s) => s.id === selectedId) || null, [sections, selectedId]);
  const filteredSections = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? sections.filter((s) => [s.code, s.name, s.dept, s.sec, s.ay, s.institution].some((v) => v && String(v).toLowerCase().includes(q))) : sections;
  }, [sections, search]);
  const filteredRoster = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    return q ? roster.filter((s) => `${s.reg_no} ${s.display_name} ${s.email}`.toLowerCase().includes(q)) : roster;
  }, [roster, rosterSearch]);

  const openSectionModal = (target: 'new' | SectionItem) => {
    setEditing(target);
    setFormErr('');
    setForm(
      target === 'new'
        ? EMPTY_FORM
        : {
            code: target.code || '', name: target.name || '', dept: target.dept || '',
            year: target.year ? String(target.year) : '', sec: target.sec || '',
            ay: target.ay || '', institution: target.institution || ''
          }
    );
  };

  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormErr('');
    try {
      const payload = {
        code: form.code.trim(), name: form.name.trim(), dept: form.dept.trim() || null,
        year: form.year ? Number(form.year) : null, sec: form.sec.trim() || null,
        ay: form.ay.trim() || null, institution: form.institution.trim() || null
      };
      if (editing && editing !== 'new') {
        await apiRequest(`/faculty/classes/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        notify(`Updated section "${payload.code}".`);
      } else {
        const created = await apiRequest<SectionItem>('/faculty/classes', { method: 'POST', body: JSON.stringify(payload) });
        setSelectedId(created.id);
        notify(`Created section "${created.code}".`);
      }
      setEditing(null);
      await loadSections();
      onRefresh?.();
    } catch (err: any) {
      setFormErr(err.message || 'Failed to save section');
    } finally {
      setSaving(false);
    }
  };

  const openImport = (id?: number) => {
    setImportTarget(id || selectedId || sections[0]?.id || null);
    setImportMode('csv');
    setCsvText('');
    setRows([{ reg_no: '', password: '', display_name: '' }]);
    setUpdatePw(false);
    setImportErr('');
    setImportRes(null);
  };

  const validManual = useMemo(() => rows.filter((r) => r.reg_no.trim() && r.password.trim()), [rows]);
  const csvRowCount = useMemo(() => {
    const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return 0;
    const h = lines[0].toLowerCase();
    return (h.includes('login') || h.includes('reg') || h.includes('id')) && (h.includes('pass') || h.includes('name'))
      ? Math.max(0, lines.length - 1)
      : lines.length;
  }, [csvText]);

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importTarget) return;
    setImporting(true);
    setImportErr('');
    setImportRes(null);
    try {
      const body = importMode === 'csv'
        ? { csv: csvText, updatePasswords: updatePw }
        : { students: validManual, updatePasswords: updatePw };
      const res = await apiRequest<ImportResult>(`/faculty/classes/${importTarget}/import`, {
        method: 'POST', body: JSON.stringify(body)
      });
      setImportRes(res);
      if (res.created || res.moved || res.updated) {
        setCsvText('');
        setRows([{ reg_no: '', password: '', display_name: '' }]);
        await loadSections();
        if (importTarget === selectedId) await loadRoster(importTarget);
        else setSelectedId(importTarget);
        onRefresh?.();
        notify(`Imported ${res.created} new, ${res.moved} moved${res.updated ? `, ${res.updated} updated` : ''}.`);
      }
    } catch (err: any) {
      setImportErr(err.message || 'Import failed');
    } finally {
      setImporting(false);
    }
  };

  const handleAssignRep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active || !repForm.student_id) return;
    setRepSaving(true);
    setRepErr('');
    try {
      await apiRequest(`/faculty/classes/${active.id}/reps`, {
        method: 'POST',
        body: JSON.stringify(repForm)
      });
      setRepModal(false);
      await Promise.all([loadSections(), loadRoster(active.id)]);
      onRefresh?.();
      notify('Named class representative.');
    } catch (e: any) {
      setRepErr(e.message || 'Failed to assign representative');
    } finally {
      setRepSaving(false);
    }
  };

  const handleRemoveRep = async (studentId: string) => {
    if (!active) return;
    try {
      await apiRequest(`/faculty/classes/${active.id}/reps/${studentId}`, { method: 'DELETE' });
      await Promise.all([loadSections(), loadRoster(active.id)]);
      onRefresh?.();
      notify('Removed class representative.');
    } catch (e: any) {
      alert(e.message || 'Failed to remove representative');
    }
  };

  const totalStudents = sections.reduce((sum, s) => sum + (s._count?.users || 0), 0);
  const totalCourses = sections.reduce((sum, s) => sum + (s._count?.courses || 0), 0);
  const ayText = Array.from(new Set(sections.map((s) => s.ay).filter(Boolean))).slice(0, 2).join(', ') || 'Current';

  return (
    <div className="fp-page">
      <Toast message={toast} />

      <PageHeader
        eyebrow="Management · Academic Sections"
        title="Sections & Student Rosters"
        subtitle="Create sections, edit section details, and import students from a roster using login ID and password."
        actions={
          <>
            <button type="button" className="fp-btn fp-btn-secondary" disabled={!sections.length} onClick={() => openImport()}>
              <Upload size={14} /> Import Roster
            </button>
            <button type="button" className="fp-btn fp-btn-primary" onClick={() => openSectionModal('new')}>
              <Plus size={14} /> Create Section
            </button>
          </>
        }
        kpis={[
          { label: <><Layers size={13} /> Sections</>, value: sections.length, meta: 'Active class groups' },
          { label: <><Users size={13} /> Students</>, value: totalStudents, meta: 'Enrolled across sections', tone: 'accent' },
          { label: <><BookOpen size={13} /> Linked Courses</>, value: totalCourses, meta: 'Assigned semester courses' },
          { label: <><Calendar size={13} /> Academic Year</>, value: ayText, meta: 'Configured terms' }
        ]}
      />

      <div className="fp-split">
        {/* Left: Sections list */}
        <section className="fp-card">
          <div className="fp-toolbar">
            <SearchInput value={search} onChange={setSearch} placeholder="Search sections..." />
            <span className="fp-pill">{filteredSections.length} sections</span>
          </div>

          {loading && !sections.length ? (
            <EmptyState icon={<Layers size={19} />} title="Loading sections..." message="Fetching academic sections." />
          ) : !filteredSections.length ? (
            <EmptyState
              icon={<Layers size={19} />}
              title="No sections found"
              message={search ? 'Try another search query.' : 'Create your first section to start enrolling students.'}
              action={!search && <button className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => openSectionModal('new')}><Plus size={13} /> Create Section</button>}
            />
          ) : (
            <div className="fp-list">
              {filteredSections.map((s) => (
                <article key={s.id} className={`fp-item clickable ${s.id === selectedId ? 'selected' : ''}`} onClick={() => setSelectedId(s.id)}>
                  <div className="fp-item-body">
                    <div className="fp-row-between">
                      <span className="fp-code">{s.code}</span>
                      <div className="fp-actions" onClick={(e) => e.stopPropagation()}>
                        <button type="button" className="fp-icon-btn" title="Edit details" onClick={() => openSectionModal(s)}><Pencil size={13} /></button>
                        <button type="button" className="fp-icon-btn" title="Import roster" onClick={() => openImport(s.id)}><Upload size={13} /></button>
                      </div>
                    </div>
                    <h3 className="fp-item-title">{s.name}</h3>
                    <div className="fp-meta-tags">
                      {s.dept && <span>{s.dept}</span>}
                      {s.year && <span>Year {s.year}</span>}
                      {s.sec && <span>Sec {s.sec}</span>}
                      {s.ay && <span>AY {s.ay}</span>}
                    </div>
                    {s.institution && <div className="fp-muted-text" style={{ display: 'flex', gap: 5, alignItems: 'center' }}><Building2 size={12} /> {s.institution}</div>}
                    <div className="fp-actions" style={{ paddingTop: 6, borderTop: '1px solid var(--fp-line-soft)', fontSize: 12, color: 'var(--fp-ink-2)' }}>
                      <span><Users size={12} style={{ verticalAlign: -2 }} /> {s._count?.users || 0} students</span>
                      <span><BookOpen size={12} style={{ verticalAlign: -2 }} /> {s._count?.courses || 0} courses</span>
                      {(s._count?.reps || 0) > 0 && <span><Award size={12} style={{ verticalAlign: -2 }} /> {s._count?.reps} rep(s)</span>}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Right: Selected section roster */}
        <section className="fp-card">
          {active ? (
            <>
              <div className="fp-toolbar" style={{ background: 'var(--fp-subtle)' }}>
                <div>
                  <div className="fp-actions">
                    <span className="fp-code">{active.code}</span>
                    <strong style={{ fontSize: 16 }}>{active.name}</strong>
                  </div>
                  <p className="fp-muted-text" style={{ marginTop: 4 }}>
                    {[active.dept, active.year && `Year ${active.year}`, active.sec && `Sec ${active.sec}`, active.ay && `AY ${active.ay}`, active.institution].filter(Boolean).join(' · ') || 'No extra metadata set'}
                  </p>
                </div>
                <div className="fp-actions">
                  <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => openSectionModal(active)}>
                    <Pencil size={13} /> Edit Details
                  </button>
                  <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => openImport(active.id)}>
                    <UserPlus size={13} /> Import Roster
                  </button>
                </div>
              </div>

              <div className="fp-toolbar" style={{ paddingBlock: 10 }}>
                <div className="fp-actions">
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--fp-ink-2)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Award size={13} /> Class Reps:
                  </span>
                  {active.reps?.length ? active.reps.map((r) => (
                    <span key={r.id} className="fp-pill blue">
                      {r.student?.display_name || r.student?.reg_no} ({r.label})
                      <button type="button" style={{ border: 'none', background: 'none', color: 'inherit', cursor: 'pointer', padding: 0, display: 'inline-flex' }} title="Remove rep" onClick={() => handleRemoveRep(r.student_id)}>
                        <X size={11} />
                      </button>
                    </span>
                  )) : <span className="fp-muted-text">None named yet</span>}
                </div>
                <button
                  type="button"
                  className="fp-btn fp-btn-secondary fp-btn-sm"
                  disabled={!roster.length}
                  onClick={() => {
                    const firstNonRep = roster.find((s) => !s.is_rep) || roster[0];
                    setRepForm({ student_id: firstNonRep?.id || '', label: 'Class Representative' });
                    setRepErr('');
                    setRepModal(true);
                  }}
                >
                  <Award size={13} /> Name Rep
                </button>
              </div>

              <div className="fp-toolbar">
                <SearchInput value={rosterSearch} onChange={setRosterSearch} placeholder="Filter roster by login ID or name..." />
                <div className="fp-actions">
                  <span className="fp-pill">{filteredRoster.length} students</span>
                  <button type="button" className="fp-icon-btn" title="Refresh" onClick={() => loadRoster(active.id)}><RefreshCw size={13} /></button>
                </div>
              </div>

              {rosterLoading ? (
                <EmptyState icon={<Users size={19} />} title="Loading roster..." message="Fetching enrolled students." />
              ) : !filteredRoster.length ? (
                <EmptyState
                  icon={<Users size={19} />}
                  title={rosterSearch ? 'No matching students' : 'No students enrolled yet'}
                  message="Import students from a roster with login IDs and passwords."
                  action={!rosterSearch && <button className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => openImport(active.id)}><Upload size={13} /> Import Roster</button>}
                />
              ) : (
                <div className="fp-table-wrap">
                  <table className="fp-table">
                    <thead><tr><th>Login ID</th><th>Student</th><th>Progress</th><th>Credentials</th><th>Rep</th></tr></thead>
                    <tbody>
                      {filteredRoster.map((st) => (
                        <tr key={st.id}>
                          <td><code className="fp-code">{st.reg_no}</code></td>
                          <td>
                            <div className="fp-actions" style={{ gap: 8, flexWrap: 'nowrap' }}>
                              <Avatar src={st.avatar_url} name={st.display_name} size={30} />
                              <div>
                                <div className="fp-actions" style={{ gap: 6 }}>
                                  <strong>{st.display_name}</strong>
                                  {st.is_rep && <span className="fp-pill blue"><Award size={10} /> {st.rep_label || 'CR'}</span>}
                                </div>
                                {st.email && <div className="fp-muted-text">{st.email}</div>}
                              </div>
                            </div>
                          </td>
                          <td>
                            <div><strong>Lv.{st.level || Math.floor((st.xp || 0) / 70) + 1}</strong> {st.level_name || 'Beginner'}</div>
                            <div className="fp-muted-text">{st.solved} solved · {st.xp} XP</div>
                          </td>
                          <td>
                            <span className={`fp-pill ${st.must_change_password ? 'amber' : 'green'}`}>
                              <KeyRound size={11} /> {st.must_change_password ? 'Roster password' : 'Active'}
                            </span>
                          </td>
                          <td>
                            {st.is_rep ? (
                              <button type="button" className="fp-link-btn" style={{ color: 'var(--fp-red)' }} onClick={() => handleRemoveRep(st.id)}>Remove</button>
                            ) : (
                              <button type="button" className="fp-link-btn" onClick={() => { setRepForm({ student_id: st.id, label: 'Class Representative' }); setRepErr(''); setRepModal(true); }}>Name CR</button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <EmptyState icon={<Layers size={19} />} title="Select a section" message="Pick a section on the left to inspect or import its roster." />
          )}
        </section>
      </div>

      {/* Create / Edit Section Modal */}
      {editing && (
        <Modal
          title={editing === 'new' ? 'Create New Section' : 'Edit Section Details'}
          subtitle="Configure section code, name, department, year, and academic term."
          onClose={() => setEditing(null)}
        >
          {formErr && <Alert kind="error">{formErr}</Alert>}
          <form className="fp-form" onSubmit={handleSaveSection}>
            <div className="fp-form-grid">
              <Field label="Section Code *"><input required placeholder="e.g. CSE-2026-B" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
              <Field label="Academic Year"><input placeholder="e.g. 2026-27" value={form.ay} onChange={(e) => setForm({ ...form, ay: e.target.value })} /></Field>
            </div>
            <Field label="Section Name *"><input required placeholder="e.g. B.Tech CSE - III Year - Sec B" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <div className="fp-form-grid">
              <Field label="Department"><input placeholder="Computer Science" value={form.dept} onChange={(e) => setForm({ ...form, dept: e.target.value })} /></Field>
              <Field label="Institution"><input placeholder="Institution name" value={form.institution} onChange={(e) => setForm({ ...form, institution: e.target.value })} /></Field>
            </div>
            <div className="fp-form-grid">
              <Field label="Year (1–6)">
                <select value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value })}>
                  <option value="">Not specified</option>
                  {[1, 2, 3, 4, 5, 6].map((y) => <option key={y} value={y}>Year {y}</option>)}
                </select>
              </Field>
              <Field label="Section Label"><input placeholder="e.g. A, B, C" value={form.sec} onChange={(e) => setForm({ ...form, sec: e.target.value })} /></Field>
            </div>
            <div className="fp-modal-foot">
              <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
              <button type="submit" className="fp-btn fp-btn-primary" disabled={saving}>{saving ? 'Saving...' : editing === 'new' ? 'Create Section' : 'Save Changes'}</button>
            </div>
          </form>
        </Modal>
      )}

      {/* Import Roster Modal */}
      {importTarget !== null && (
        <Modal
          title="Import Students from Roster"
          subtitle="Provision accounts with Login ID + Password and enroll them into a section."
          wide
          onClose={() => setImportTarget(null)}
        >
          {importErr && <Alert kind="error">{importErr}</Alert>}
          {importRes && (
            <Alert kind="success">
              <strong>Imported:</strong> {importRes.created} created, {importRes.moved} moved, {importRes.updated} updated, {importRes.skipped} skipped{importRes.invalid ? `, ${importRes.invalid} invalid` : ''}.
              {importRes.errors?.length > 0 && (
                <ul style={{ margin: '6px 0 0', paddingLeft: 18, color: 'var(--fp-red)', fontSize: 12 }}>
                  {importRes.errors.slice(0, 5).map((er, i) => <li key={i}>Row {er.line} ({er.reg_no || 'blank'}): {er.error}</li>)}
                </ul>
              )}
            </Alert>
          )}
          <form className="fp-form" onSubmit={handleImport}>
            <Field label="Target Section *">
              <select required value={importTarget} onChange={(e) => setImportTarget(Number(e.target.value))}>
                {sections.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
              </select>
            </Field>

            <SegmentedControl<'csv' | 'manual'>
              value={importMode}
              onChange={setImportMode}
              options={[
                { value: 'csv', label: <><FileSpreadsheet size={13} /> CSV / Paste Roster</> },
                { value: 'manual', label: <><UserPlus size={13} /> Roster Table</> }
              ]}
            />

            {importMode === 'csv' ? (
              <Field
                label={<>Roster (<code>login_id, password</code> or <code>login_id, name, password</code>)</>}
                right={
                  <div className="fp-actions">
                    <input ref={fileRef} type="file" accept=".csv,.txt,.tsv" hidden onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const r = new FileReader();
                      r.onload = () => setCsvText(String(r.result || ''));
                      r.readAsText(f);
                      e.target.value = '';
                    }} />
                    <button type="button" className="fp-link-btn" onClick={() => fileRef.current?.click()}><Upload size={12} /> Upload CSV</button>
                    <button type="button" className="fp-link-btn" onClick={() => setCsvText('login_id,name,password\nSTU202601,Aarav Kumar,Pass@2026\nSTU202602,Diya Nair,Pass@2026')}>Sample</button>
                  </div>
                }
              >
                <textarea rows={6} className="fp-mono" placeholder={'login_id,password\nRA2411001,Welcome@123\nRA2411002,Welcome@123'} value={csvText} onChange={(e) => setCsvText(e.target.value)} />
                <div className="fp-muted-text" style={{ marginTop: 4 }}>{csvRowCount ? `${csvRowCount} student row(s) detected.` : 'Supports comma, tab, or semicolon delimiters.'}</div>
              </Field>
            ) : (
              <div className="fp-form" style={{ gap: 8 }}>
                {rows.map((row, idx) => (
                  <div key={idx} className="fp-manual-row">
                    <input placeholder="Login ID *" value={row.reg_no} onChange={(e) => setRows((p) => p.map((r, i) => (i === idx ? { ...r, reg_no: e.target.value } : r)))} />
                    <input placeholder="Password *" value={row.password} onChange={(e) => setRows((p) => p.map((r, i) => (i === idx ? { ...r, password: e.target.value } : r)))} />
                    <input placeholder="Name (optional)" value={row.display_name} onChange={(e) => setRows((p) => p.map((r, i) => (i === idx ? { ...r, display_name: e.target.value } : r)))} />
                    <button type="button" className="fp-icon-btn danger" disabled={rows.length === 1} onClick={() => setRows((p) => p.filter((_, i) => i !== idx))}><Trash2 size={13} /></button>
                  </div>
                ))}
                <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setRows((p) => [...p, { reg_no: '', password: '', display_name: '' }])}>
                  <Plus size={13} /> Add Row
                </button>
              </div>
            )}

            <label className="fp-checkbox">
              <input type="checkbox" checked={updatePw} onChange={(e) => setUpdatePw(e.target.checked)} />
              <span>Reset passwords for existing students who appear in this roster</span>
            </label>

            <div className="fp-modal-foot">
              <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setImportTarget(null)}>Close</button>
              <button type="submit" className="fp-btn fp-btn-primary" disabled={importing || (importMode === 'csv' ? !csvText.trim() : !validManual.length)}>
                <Upload size={14} /> {importing ? 'Importing...' : `Import ${importMode === 'csv' ? csvRowCount || '' : validManual.length} Student(s)`}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {/* Name Class Representative Modal */}
      {repModal && active && (
        <Modal title={`Name Class Representative — ${active.code}`} subtitle="Designate a student representative for this section." onClose={() => setRepModal(false)}>
          {repErr && <Alert kind="error">{repErr}</Alert>}
          <form className="fp-form" onSubmit={handleAssignRep}>
            <Field label="Student *">
              <select required value={repForm.student_id} onChange={(e) => setRepForm({ ...repForm, student_id: e.target.value })}>
                {roster.map((st) => (
                  <option key={st.id} value={st.id}>{st.reg_no} — {st.display_name}{st.is_rep ? ' (Current Rep)' : ''}</option>
                ))}
              </select>
            </Field>
            <Field label="Role / Title">
              <input placeholder="e.g. Class Representative, Deputy CR, Lab Coordinator" value={repForm.label} onChange={(e) => setRepForm({ ...repForm, label: e.target.value })} />
            </Field>
            <div className="fp-modal-foot">
              <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setRepModal(false)}>Cancel</button>
              <button type="submit" className="fp-btn fp-btn-primary" disabled={repSaving}>{repSaving ? 'Saving...' : 'Save Representative'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
