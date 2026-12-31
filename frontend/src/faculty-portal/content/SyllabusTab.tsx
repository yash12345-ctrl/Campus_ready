import React, { useState, useEffect, useMemo } from 'react';
import { apiRequest } from '../../api/client';
import { PageHeader, Modal, EmptyState, Field, Toast, Alert } from '../shared/FacultyUI';
import { ListChecks, Plus, CheckSquare, Square, Trash2, BookOpen, CheckCircle2 } from 'lucide-react';

interface SyllabusItem {
  id: number;
  course_id: number;
  topic_id: string | null;
  title: string;
  unit: string;
  description: string | null;
  covered: boolean;
  covered_at: string | null;
}

interface CourseSyllabus {
  id: number;
  code: string;
  name: string;
  semester: string;
  class: { id: number; code: string; name: string } | null;
  summary: { total: number; covered: number; pct: number };
  items: SyllabusItem[];
}

export const SyllabusTab: React.FC<{ selectedClassId: string }> = ({ selectedClassId }) => {
  const [courses, setCourses] = useState<CourseSyllabus[]>([]);
  const [topics, setTopics] = useState<Array<{ id: string; name: string }>>([]);
  const [pickedCourseId, setPickedCourseId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');

  const [form, setForm] = useState({ unit: 'Unit 1', title: '', topic_id: '', description: '' });

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((c) => (c === msg ? '' : c)), 3500);
  };

  const load = async () => {
    setLoading(true);
    try {
      const qs = selectedClassId && selectedClassId !== 'all' ? `?class_id=${selectedClassId}` : '';
      const [sylRes, bankRes] = await Promise.all([
        apiRequest<{ courses: CourseSyllabus[] }>(`/faculty/syllabus${qs}`),
        apiRequest<{ topics: Array<{ id: string; name: string }> }>('/faculty/question-bank').catch(() => ({ topics: [] }))
      ]);
      const list = sylRes.courses || [];
      setCourses(list);
      setTopics(bankRes.topics || []);
      setPickedCourseId((cur) => (cur && list.some((c) => c.id === cur) ? cur : list[0]?.id ?? null));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [selectedClassId]);

  const activeCourse = useMemo(() => courses.find((c) => c.id === pickedCourseId) || null, [courses, pickedCourseId]);

  const totalTopics = courses.reduce((s, c) => s + c.summary.total, 0);
  const totalCovered = courses.reduce((s, c) => s + c.summary.covered, 0);

  const handleToggleCovered = async (item: SyllabusItem) => {
    if (!activeCourse) return;
    try {
      const res = await apiRequest<{ items: SyllabusItem[]; summary: CourseSyllabus['summary'] }>(
        `/faculty/courses/${activeCourse.id}/syllabus/${item.id}`,
        { method: 'PATCH', body: JSON.stringify({ covered: !item.covered }) }
      );
      setCourses((prev) =>
        prev.map((c) => (c.id === activeCourse.id ? { ...c, items: res.items, summary: res.summary } : c))
      );
      notify(`${item.title} marked as ${!item.covered ? 'covered' : 'pending'}.`);
    } catch (e: any) {
      notify(e.message || 'Failed to update syllabus item');
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCourse) return;
    setSaving(true);
    setErr('');
    try {
      const res = await apiRequest<{ items: SyllabusItem[]; summary: CourseSyllabus['summary'] }>(
        `/faculty/courses/${activeCourse.id}/syllabus`,
        {
          method: 'POST',
          body: JSON.stringify({
            unit: form.unit.trim() || 'Unit 1',
            title: form.title.trim(),
            topic_id: form.topic_id || null,
            description: form.description.trim() || null
          })
        }
      );
      setCourses((prev) =>
        prev.map((c) => (c.id === activeCourse.id ? { ...c, items: res.items, summary: res.summary } : c))
      );
      setShowAdd(false);
      setForm({ unit: form.unit, title: '', topic_id: '', description: '' });
      notify('Added syllabus topic.');
    } catch (e: any) {
      setErr(e.message || 'Failed to add topic');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: SyllabusItem) => {
    if (!activeCourse || !confirm(`Remove "${item.title}" from syllabus?`)) return;
    try {
      await apiRequest(`/faculty/courses/${activeCourse.id}/syllabus/${item.id}`, { method: 'DELETE' });
      await load();
      notify(`Removed "${item.title}".`);
    } catch (e: any) {
      notify(e.message || 'Failed to delete topic');
    }
  };

  const groupedByUnit = useMemo(() => {
    if (!activeCourse) return [];
    const map = new Map<string, SyllabusItem[]>();
    for (const it of activeCourse.items) {
      const u = it.unit || 'Unit 1';
      if (!map.has(u)) map.set(u, []);
      map.get(u)!.push(it);
    }
    return Array.from(map.entries());
  }, [activeCourse]);

  return (
    <div className="fp-page">
      <Toast message={toast} />

      <PageHeader
        eyebrow="Content · Course Syllabus"
        title="Syllabus & Topic Coverage"
        subtitle="Organize syllabus units by course and mark topics covered. Students see live syllabus progress under My Courses."
        actions={
          activeCourse ? (
            <button type="button" className="fp-btn fp-btn-primary" onClick={() => { setErr(''); setShowAdd(true); }}>
              <Plus size={14} /> Add Syllabus Topic
            </button>
          ) : null
        }
        kpis={[
          { label: <><BookOpen size={13} /> Courses</>, value: courses.length, meta: 'With syllabus tracking' },
          { label: <><ListChecks size={13} /> Syllabus Topics</>, value: totalTopics, meta: 'Across visible courses' },
          { label: <><CheckCircle2 size={13} /> Covered</>, value: `${totalCovered}/${totalTopics}`, meta: `${totalTopics ? Math.round((totalCovered / totalTopics) * 100) : 0}% overall coverage`, tone: 'green' }
        ]}
      />

      {loading ? (
        <section className="fp-card">
          <EmptyState icon={<ListChecks size={19} />} title="Loading syllabus..." message="Fetching courses and syllabus units." />
        </section>
      ) : !courses.length ? (
        <section className="fp-card">
          <EmptyState icon={<ListChecks size={19} />} title="No courses yet" message="Create a course under the Courses tab first, then manage its syllabus topics here." />
        </section>
      ) : (
        <section className="fp-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="fp-actions" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
            <div className="fp-actions" style={{ gap: 10 }}>
              <label style={{ fontSize: 13, fontWeight: 600 }}>Course:</label>
              <select
                className="fp-select"
                value={pickedCourseId || ''}
                onChange={(e) => setPickedCourseId(Number(e.target.value))}
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name} ({c.summary.covered}/{c.summary.total} covered)
                  </option>
                ))}
              </select>
            </div>
            {activeCourse && (
              <div className="fp-actions" style={{ gap: 10 }}>
                <span className="fp-pill">{activeCourse.semester}</span>
                {activeCourse.class && <span className="fp-pill">{activeCourse.class.code}</span>}
                <span className="fp-pill green">{activeCourse.summary.covered}/{activeCourse.summary.total} Covered ({activeCourse.summary.pct}%)</span>
              </div>
            )}
          </div>

          {activeCourse && (
            <>
              <div style={{ height: 8, borderRadius: 999, background: '#f4f4f5', overflow: 'hidden' }}>
                <div style={{ width: `${activeCourse.summary.pct}%`, height: '100%', background: '#16a34a', transition: 'width 0.2s ease' }} />
              </div>

              {!activeCourse.items.length ? (
                <EmptyState
                  icon={<ListChecks size={18} />}
                  title="No syllabus topics in this course yet"
                  message="Add topics and mark them covered as you teach them."
                  action={
                    <button type="button" className="fp-btn fp-btn-primary" onClick={() => setShowAdd(true)}>
                      <Plus size={14} /> Add First Topic
                    </button>
                  }
                />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {groupedByUnit.map(([unit, unitItems]) => (
                    <div key={unit} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#71717a' }}>
                        {unit} ({unitItems.filter((i) => i.covered).length}/{unitItems.length} covered)
                      </div>
                      {unitItems.map((it) => (
                        <div
                          key={it.id}
                          className="fp-card"
                          style={{
                            padding: '12px 14px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 12,
                            background: it.covered ? '#f0fdf4' : '#ffffff',
                            borderColor: it.covered ? '#bbf7d0' : '#e4e4e7'
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => void handleToggleCovered(it)}
                            style={{
                              display: 'flex',
                              alignItems: 'flex-start',
                              gap: 10,
                              background: 'transparent',
                              border: 'none',
                              textAlign: 'left',
                              cursor: 'pointer',
                              flex: 1,
                              padding: 0
                            }}
                          >
                            {it.covered ? (
                              <CheckSquare size={18} color="#15803d" style={{ flexShrink: 0, marginTop: 1 }} />
                            ) : (
                              <Square size={18} color="#a1a1aa" style={{ flexShrink: 0, marginTop: 1 }} />
                            )}
                            <div>
                              <strong style={{ fontSize: 14, color: '#18181b' }}>{it.title}</strong>
                              {it.description && <div className="fp-muted-text" style={{ marginTop: 2 }}>{it.description}</div>}
                              <div className="fp-actions" style={{ gap: 6, marginTop: 4 }}>
                                {it.topic_id && <span className="fp-pill">Linked Topic: {it.topic_id}</span>}
                                <span className={`fp-pill ${it.covered ? 'green' : ''}`}>
                                  {it.covered
                                    ? `Covered${it.covered_at ? ` · ${new Date(it.covered_at).toLocaleDateString()}` : ''}`
                                    : 'Pending'}
                                </span>
                              </div>
                            </div>
                          </button>

                          <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => void handleDelete(it)}>
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {showAdd && activeCourse && (
        <Modal title={`Add Syllabus Topic — ${activeCourse.code}`} subtitle="Students in this course will see this topic and its covered status." onClose={() => setShowAdd(false)}>
          {err && <Alert kind="error">{err}</Alert>}
          <form className="fp-form" onSubmit={handleAdd}>
            <div className="fp-form-grid">
              <Field label="Unit">
                <input required placeholder="Unit 1" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
              </Field>
              <Field label="Link to Practice Topic (optional)">
                <select
                  value={form.topic_id}
                  onChange={(e) => {
                    const tid = e.target.value;
                    const tName = topics.find((t) => t.id === tid)?.name || '';
                    setForm({ ...form, topic_id: tid, title: form.title || tName });
                  }}
                >
                  <option value="">None</option>
                  {topics.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Topic Title *">
              <input required placeholder="e.g. Dynamic Memory Allocation (malloc / free)" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </Field>
            <Field label="Notes / Sub-topics (optional)">
              <textarea rows={2} placeholder="Brief overview of what is covered in this unit..." value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
            <div className="fp-modal-foot">
              <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setShowAdd(false)}>Cancel</button>
              <button type="submit" className="fp-btn fp-btn-primary" disabled={saving}>{saving ? 'Adding...' : 'Add Topic'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
