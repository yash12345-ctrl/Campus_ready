import React, { useState, useEffect, useMemo } from 'react';
import { apiRequest } from '../../api/client';
import { PageHeader, Modal, SearchInput, EmptyState, Field, Toast, Alert } from '../shared/FacultyUI';
import { UserPlus, Shield, Users, Layers, Pencil, Trash2, CheckCircle2, Ban } from 'lucide-react';

interface FacultyMember {
  id: string;
  reg_no: string;
  name: string;
  is_admin: boolean;
  active: boolean;
  last_login?: string | null;
  classes: { id: number; code: string; name?: string }[];
}

export const FacultyTab: React.FC<{ classes: { id: number; code: string; name: string }[] }> = ({ classes }) => {
  const [list, setList] = useState<FacultyMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState('');

  // Modal: 'add' or editing existing member
  const [modal, setModal] = useState<'add' | FacultyMember | null>(null);
  const [form, setForm] = useState({ reg_no: '', name: '', password: '', active: true, class_ids: [] as number[] });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((c) => (c === msg ? '' : c)), 3800);
  };

  const loadFaculty = async () => {
    setLoading(true);
    try {
      const data = await apiRequest<FacultyMember[]>('/admin/faculty');
      setList(Array.isArray(data) ? data : []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadFaculty(); }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q
      ? list.filter((f) => `${f.reg_no} ${f.name} ${f.classes.map((c) => c.code).join(' ')}`.toLowerCase().includes(q))
      : list;
  }, [list, search]);

  const openModal = (target: 'add' | FacultyMember) => {
    setModal(target);
    setErr('');
    setForm(
      target === 'add'
        ? { reg_no: '', name: '', password: '', active: true, class_ids: [] }
        : { reg_no: target.reg_no, name: target.name, password: '', active: target.active, class_ids: target.classes.map((c) => c.id) }
    );
  };

  const toggleClass = (cid: number) =>
    setForm((f) => ({
      ...f,
      class_ids: f.class_ids.includes(cid) ? f.class_ids.filter((x) => x !== cid) : [...f.class_ids, cid]
    }));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErr('');
    try {
      if (modal === 'add') {
        await apiRequest('/admin/faculty', { method: 'POST', body: JSON.stringify(form) });
        notify(`Added faculty "${form.name}" with ${form.class_ids.length} assigned section(s).`);
      } else if (modal) {
        const payload: any = { name: form.name, active: form.active, class_ids: form.class_ids };
        if (form.password.trim()) payload.password = form.password.trim();
        await apiRequest(`/admin/faculty/${modal.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        notify(`Updated monitoring assignments for "${form.name}".`);
      }
      setModal(null);
      await loadFaculty();
    } catch (e: any) {
      setErr(e.message || 'Failed to save faculty member');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (f: FacultyMember) => {
    if (!confirm(`Remove faculty account "${f.name}" (${f.reg_no})?`)) return;
    try {
      await apiRequest(`/admin/faculty/${f.id}`, { method: 'DELETE' });
      await loadFaculty();
      notify(`Removed faculty "${f.name}".`);
    } catch (e: any) {
      alert(e.message || 'Failed to remove faculty');
    }
  };

  const activeMonitors = list.filter((f) => f.active && !f.is_admin).length;
  const coveredSections = new Set(list.flatMap((f) => f.classes.map((c) => c.id))).size;

  return (
    <div className="fp-page">
      <Toast message={toast} />

      <PageHeader
        eyebrow="Administration · Shared Monitoring"
        title="Shared Section Monitoring"
        subtitle="Add co-faculty accounts and assign them to specific sections so multiple faculty can monitor rosters, exams, and student progress."
        actions={
          <button type="button" className="fp-btn fp-btn-primary" onClick={() => openModal('add')}>
            <UserPlus size={14} /> Add Faculty &amp; Assign
          </button>
        }
        kpis={[
          { label: <><Users size={13} /> Total Faculty</>, value: list.length, meta: 'Admin & co-faculty' },
          { label: <><CheckCircle2 size={13} /> Active Monitors</>, value: activeMonitors, meta: 'Co-faculty accounts', tone: 'green' },
          { label: <><Layers size={13} /> Sections Covered</>, value: coveredSections, meta: `Of ${classes.length} total sections`, tone: 'accent' },
          { label: <><Shield size={13} /> Admins</>, value: list.filter((f) => f.is_admin).length, meta: 'Full portal access' }
        ]}
      />

      <section className="fp-card">
        <div className="fp-toolbar">
          <SearchInput value={search} onChange={setSearch} placeholder="Search faculty by name, ID, or section..." />
          <span className="fp-pill">{filtered.length} faculty</span>
        </div>

        {loading ? (
          <EmptyState icon={<Users size={19} />} title="Loading faculty..." message="Fetching faculty monitoring directory." />
        ) : !filtered.length ? (
          <EmptyState
            icon={<Users size={19} />}
            title="No faculty members found"
            message="Add co-faculty and assign sections to share monitoring."
            action={<button className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => openModal('add')}><UserPlus size={13} /> Add Faculty</button>}
          />
        ) : (
          <div className="fp-rows">
            {filtered.map((f) => (
              <div key={f.id} className="fp-row-item">
                <div>
                  <div className="fp-actions">
                    <strong style={{ fontSize: 15 }}>{f.name}</strong>
                    <code className="fp-code">{f.reg_no}</code>
                    {f.is_admin && <span className="fp-pill blue"><Shield size={11} /> Main Admin</span>}
                    <span className={`fp-pill ${f.active ? 'green' : 'red'}`}>
                      {f.active ? <><CheckCircle2 size={11} /> Active</> : <><Ban size={11} /> Disabled</>}
                    </span>
                  </div>
                  <div className="fp-actions" style={{ marginTop: 8 }}>
                    {f.is_admin ? (
                      <span className="fp-muted-text">Monitors all sections automatically</span>
                    ) : f.classes.length ? (
                      f.classes.map((c) => <span key={c.id} className="fp-pill"><Layers size={11} /> {c.code}</span>)
                    ) : (
                      <span className="fp-muted-text">No sections assigned yet</span>
                    )}
                  </div>
                </div>
                {!f.is_admin && (
                  <div className="fp-actions">
                    <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => openModal(f)}>
                      <Pencil size={13} /> Assign Sections
                    </button>
                    <button type="button" className="fp-icon-btn danger" title="Remove faculty" onClick={() => handleDelete(f)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {modal && (
        <Modal
          title={modal === 'add' ? 'Add Faculty & Assign Sections' : `Edit Monitoring Access — ${modal.name}`}
          subtitle="Assigned faculty can monitor students, rosters, exams, and courses for their selected sections."
          wide
          onClose={() => setModal(null)}
        >
          {err && <Alert kind="error">{err}</Alert>}
          <form className="fp-form" onSubmit={handleSave}>
            <div className="fp-form-grid">
              <Field label="Faculty Login ID *">
                <input required disabled={modal !== 'add'} placeholder="e.g. FAC2026" value={form.reg_no} onChange={(e) => setForm({ ...form, reg_no: e.target.value })} />
              </Field>
              <Field label="Full Name *">
                <input required placeholder="e.g. Prof. Alan Turing" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </Field>
            </div>
            <Field label={modal === 'add' ? 'Temporary Password *' : 'Reset Password (optional)'}>
              <input type="password" required={modal === 'add'} minLength={8} placeholder="Min 8 characters" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </Field>
            <Field label={`Sections to Monitor (${form.class_ids.length} selected)`}>
              <div className="fp-picker">
                {classes.length ? classes.map((c) => (
                  <label key={c.id}>
                    <input type="checkbox" checked={form.class_ids.includes(c.id)} onChange={() => toggleClass(c.id)} />
                    <code>{c.code}</code> <span>{c.name}</span>
                  </label>
                )) : <span className="fp-muted-text" style={{ padding: 6 }}>No sections created yet.</span>}
              </div>
            </Field>
            {modal !== 'add' && (
              <label className="fp-checkbox">
                <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
                <span>Account active (uncheck to suspend access)</span>
              </label>
            )}
            <div className="fp-modal-foot">
              <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setModal(null)}>Cancel</button>
              <button type="submit" className="fp-btn fp-btn-primary" disabled={saving}>
                {saving ? 'Saving...' : modal === 'add' ? 'Create & Assign' : 'Save Changes'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
