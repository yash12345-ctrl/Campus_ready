import React, { useState, useEffect, useMemo } from 'react';
import { apiRequest } from '../../api/client';
import { User } from '../../types';
import { PageHeader, Modal, SearchInput, SegmentedControl, EmptyState, Field, Toast, Alert } from '../shared/FacultyUI';
import { Megaphone, Plus, Pencil, Eye, EyeOff, Pin, Trash2, Layers, Clock } from 'lucide-react';

interface AnnouncementItem {
  id: number;
  class_id: number | null;
  class: { id: number; code: string; name: string } | null;
  title: string;
  body: string;
  pinned: boolean;
  hidden: boolean;
  author: { id: string; reg_no: string; name: string } | null;
  created_at: string;
  updated_at: string;
}

const fmtDT = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export const AnnouncementTab: React.FC<{
  user: User;
  classes: { id: number; code: string; name: string }[];
  selectedClassId: string;
}> = ({ user, classes, selectedClassId }) => {
  const [items, setItems] = useState<AnnouncementItem[]>([]);
  const [counts, setCounts] = useState({ all: 0, visible: 0, hidden: 0 });
  const [loading, setLoading] = useState(true);
  const [visibility, setVisibility] = useState<'all' | 'visible' | 'hidden'>('all');
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState('');

  const [modal, setModal] = useState<'new' | AnnouncementItem | null>(null);
  const [form, setForm] = useState({ title: '', body: '', class_id: '', pinned: false, hidden: false });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((c) => (c === msg ? '' : c)), 3800);
  };

  const load = async () => {
    setLoading(true);
    try {
      const qs = selectedClassId && selectedClassId !== 'all' ? `?class_id=${selectedClassId}` : '';
      const res = await apiRequest<{ announcements: AnnouncementItem[]; counts: typeof counts }>(`/faculty/announcements${qs}`);
      setItems(res.announcements || []);
      setCounts(res.counts || { all: 0, visible: 0, hidden: 0 });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, [selectedClassId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(
      (a) =>
        (visibility === 'all' || (visibility === 'visible' ? !a.hidden : a.hidden)) &&
        (!q || `${a.title} ${a.body} ${a.class?.code || 'all'}`.toLowerCase().includes(q))
    );
  }, [items, visibility, search]);

  const openModal = (target: 'new' | AnnouncementItem) => {
    setModal(target);
    setErr('');
    if (target === 'new') {
      const defClass = selectedClassId !== 'all' ? selectedClassId : user.is_admin ? '' : classes[0]?.id ? String(classes[0].id) : '';
      setForm({ title: '', body: '', class_id: defClass, pinned: false, hidden: false });
    } else {
      setForm({
        title: target.title,
        body: target.body,
        class_id: target.class_id ? String(target.class_id) : '',
        pinned: target.pinned,
        hidden: target.hidden
      });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErr('');
    try {
      const payload = {
        title: form.title.trim(),
        body: form.body.trim(),
        class_id: form.class_id ? Number(form.class_id) : null,
        pinned: form.pinned,
        hidden: form.hidden
      };
      if (modal && modal !== 'new') {
        await apiRequest(`/faculty/announcements/${modal.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        notify('Announcement updated.');
      } else {
        await apiRequest('/faculty/announcements', { method: 'POST', body: JSON.stringify(payload) });
        notify('Announcement posted.');
      }
      setModal(null);
      await load();
    } catch (e: any) {
      setErr(e.message || 'Failed to save announcement');
    } finally {
      setSaving(false);
    }
  };

  const quickPatch = async (a: AnnouncementItem, patch: Partial<AnnouncementItem>, msg: string) => {
    try {
      await apiRequest(`/faculty/announcements/${a.id}`, { method: 'PATCH', body: JSON.stringify(patch) });
      await load();
      notify(msg);
    } catch (e: any) {
      alert(e.message || 'Update failed');
    }
  };

  const handleDelete = async (a: AnnouncementItem) => {
    if (!confirm(`Delete announcement "${a.title}"?`)) return;
    try {
      await apiRequest(`/faculty/announcements/${a.id}`, { method: 'DELETE' });
      await load();
      notify('Announcement deleted.');
    } catch (e: any) {
      alert(e.message || 'Delete failed');
    }
  };

  return (
    <div className="fp-page">
      <Toast message={toast} />

      <PageHeader
        eyebrow="Communication · Section Notices"
        title="Announcements"
        subtitle="Post, edit, pin, and hide announcements for a section. Hidden announcements are immediately removed from the student dashboard while kept here."
        actions={
          <button type="button" className="fp-btn fp-btn-primary" onClick={() => openModal('new')}>
            <Plus size={14} /> Post Announcement
          </button>
        }
        kpis={[
          { label: <><Megaphone size={13} /> Total</>, value: counts.all, meta: 'All posted notices' },
          { label: <><Eye size={13} /> Visible</>, value: counts.visible, meta: 'Shown to students', tone: 'green' },
          { label: <><EyeOff size={13} /> Hidden</>, value: counts.hidden, meta: 'Archived / hidden' },
          { label: <><Pin size={13} /> Pinned</>, value: items.filter((a) => a.pinned).length, meta: 'Highlighted at top', tone: 'accent' }
        ]}
      />

      <section className="fp-card">
        <div className="fp-toolbar">
          <SearchInput value={search} onChange={setSearch} placeholder="Search announcements..." />
          <SegmentedControl<'all' | 'visible' | 'hidden'>
            value={visibility}
            onChange={setVisibility}
            options={[
              { value: 'all', label: 'All', count: counts.all },
              { value: 'visible', label: 'Visible', count: counts.visible },
              { value: 'hidden', label: 'Hidden', count: counts.hidden }
            ]}
          />
        </div>

        {loading ? (
          <EmptyState icon={<Megaphone size={19} />} title="Loading announcements..." message="Fetching section announcements." />
        ) : !filtered.length ? (
          <EmptyState
            icon={<Megaphone size={19} />}
            title="No announcements found"
            message="Post an announcement to notify students in a section about exams, labs, or schedule updates."
            action={<button className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => openModal('new')}><Plus size={13} /> Post Announcement</button>}
          />
        ) : (
          <div className="fp-list" style={{ maxHeight: 'none', padding: 18 }}>
            {filtered.map((a) => (
              <article key={a.id} className={`fp-item ${a.hidden ? 'muted' : ''}`}>
                <div className="fp-item-body">
                  <div className="fp-row-between">
                    <div className="fp-actions">
                      <h3 className="fp-item-title">{a.title}</h3>
                      {a.pinned && <span className="fp-pill blue"><Pin size={10} /> Pinned</span>}
                      <span className={`fp-pill ${a.hidden ? 'amber' : 'green'}`}>
                        {a.hidden ? <><EyeOff size={10} /> Hidden</> : <><Eye size={10} /> Visible</>}
                      </span>
                      <span className="fp-pill">
                        <Layers size={10} /> {a.class ? a.class.code : 'All Sections'}
                      </span>
                    </div>
                    <div className="fp-actions">
                      <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => openModal(a)}>
                        <Pencil size={12} /> Edit
                      </button>
                      <button
                        type="button"
                        className="fp-btn fp-btn-secondary fp-btn-sm"
                        onClick={() => quickPatch(a, { hidden: !a.hidden }, a.hidden ? 'Announcement is now visible to students.' : 'Announcement hidden from students.')}
                      >
                        {a.hidden ? <><Eye size={12} /> Unhide</> : <><EyeOff size={12} /> Hide</>}
                      </button>
                      <button
                        type="button"
                        className="fp-icon-btn"
                        title={a.pinned ? 'Unpin' : 'Pin'}
                        onClick={() => quickPatch(a, { pinned: !a.pinned }, a.pinned ? 'Unpinned.' : 'Pinned to top.')}
                      >
                        <Pin size={13} />
                      </button>
                      <button type="button" className="fp-icon-btn danger" title="Delete" onClick={() => handleDelete(a)}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                  <p style={{ margin: '4px 0', fontSize: 13.5, color: 'var(--fp-ink-2)', whiteSpace: 'pre-wrap' }}>{a.body}</p>
                  <div className="fp-muted-text" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span>By {a.author?.name || 'Faculty'}</span>
                    <span>·</span>
                    <span><Clock size={11} style={{ verticalAlign: -1 }} /> {fmtDT(a.created_at)}</span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {modal && (
        <Modal
          title={modal === 'new' ? 'Post Announcement' : 'Edit Announcement'}
          subtitle="Visible announcements appear immediately on the Student Dashboard for the selected section."
          onClose={() => setModal(null)}
        >
          {err && <Alert kind="error">{err}</Alert>}
          <form className="fp-form" onSubmit={handleSave}>
            <Field label="Target Section *">
              <select required={!user.is_admin} value={form.class_id} onChange={(e) => setForm({ ...form, class_id: e.target.value })}>
                {user.is_admin && <option value="">All Sections</option>}
                {classes.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
              </select>
            </Field>
            <Field label="Title *">
              <input required placeholder="e.g. Lab Evaluation Schedule Updated" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </Field>
            <Field label="Message *">
              <textarea required rows={4} placeholder="Write the announcement details for students..." value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
            </Field>
            <div className="fp-actions" style={{ gap: 18 }}>
              <label className="fp-checkbox">
                <input type="checkbox" checked={form.pinned} onChange={(e) => setForm({ ...form, pinned: e.target.checked })} />
                <span>Pin to top</span>
              </label>
              <label className="fp-checkbox">
                <input type="checkbox" checked={form.hidden} onChange={(e) => setForm({ ...form, hidden: e.target.checked })} />
                <span>Save as hidden (not shown to students yet)</span>
              </label>
            </div>
            <div className="fp-modal-foot">
              <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setModal(null)}>Cancel</button>
              <button type="submit" className="fp-btn fp-btn-primary" disabled={saving}>
                {saving ? 'Saving...' : modal === 'new' ? 'Post Announcement' : 'Save Changes'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
