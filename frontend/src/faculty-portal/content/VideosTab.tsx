import React, { useState, useEffect, useMemo } from 'react';
import { apiRequest } from '../../api/client';
import { User } from '../../types';
import { PageHeader, Modal, SearchInput, EmptyState, Field, Toast, Alert } from '../shared/FacultyUI';
import {
  Video,
  Plus,
  Pencil,
  Trash2,
  Users,
  CheckCircle2,
  ExternalLink,
  Play,
  Calendar,
  Layers,
  GraduationCap
} from 'lucide-react';

interface StudentWatchRow {
  id: string;
  reg_no: string;
  name: string;
  watched_sec: number;
  pct: number;
  completed: boolean;
  last_watched_at: string | null;
}

interface VideoRow {
  id: number;
  title: string;
  description: string;
  url: string;
  duration_sec: number;
  topic: string;
  course_id: number | null;
  course: { id: number; code: string; name: string } | null;
  class_id: number | null;
  class: { id: number; code: string; name: string } | null;
  created_at: string;
  total_students: number;
  watched_count: number;
  completed_count: number;
  avg_pct: number;
  student_progress: StudentWatchRow[];
}

function getYouTubeId(url: string): string | null {
  const m = String(url || '').match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/
  );
  return m ? m[1] : null;
}

function getVimeoId(url: string): string | null {
  const m = String(url || '').match(/vimeo\.com\/(?:video\/)?(\d+)/);
  return m ? m[1] : null;
}

function getVideoMeta(url: string) {
  const yt = getYouTubeId(url);
  if (yt) {
    return {
      source: 'YouTube',
      thumb: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${yt}?autoplay=1`,
      isMp4: false
    };
  }
  const vm = getVimeoId(url);
  if (vm) {
    return {
      source: 'Vimeo',
      thumb: null,
      embedUrl: `https://player.vimeo.com/video/${vm}?autoplay=1`,
      isMp4: false
    };
  }
  const isMp4 = /\.(mp4|webm|ogg)(\?|$)/i.test(url);
  return { source: isMp4 ? 'Video File' : 'Video Link', thumb: null, embedUrl: null, isMp4 };
}

export const VideosTab: React.FC<{ user: User; classes: any[]; selectedClassId: string }> = ({
  user,
  classes,
  selectedClassId
}) => {
  const [videos, setVideos] = useState<VideoRow[]>([]);
  const [courses, setCourses] = useState<any[]>([]);
  const [summary, setSummary] = useState({ total_videos: 0, total_completions: 0, avg_completion_pct: 0 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [progressVideo, setProgressVideo] = useState<VideoRow | null>(null);
  const [previewVideo, setPreviewVideo] = useState<VideoRow | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editingVideo, setEditingVideo] = useState<VideoRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');

  const [form, setForm] = useState({
    title: '',
    url: '',
    topic: '',
    course_id: '',
    class_id:
      selectedClassId && selectedClassId !== 'all'
        ? selectedClassId
        : user.is_admin
          ? ''
          : String(classes[0]?.id || ''),
    description: ''
  });

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((c) => (c === msg ? '' : c)), 3600);
  };

  const load = async () => {
    setLoading(true);
    try {
      const qs = selectedClassId && selectedClassId !== 'all' ? `?class_id=${selectedClassId}` : '';
      const [vRes, cRes] = await Promise.all([
        apiRequest<{ videos: VideoRow[]; summary: typeof summary }>(`/faculty/videos${qs}`),
        apiRequest<{ courses: any[] }>(`/faculty/courses${qs}`).catch(() => ({ courses: [] }))
      ]);
      setVideos(vRes.videos || []);
      setSummary(vRes.summary || { total_videos: 0, total_completions: 0, avg_completion_pct: 0 });
      setCourses(cRes.courses || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [selectedClassId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return videos;
    return videos.filter((v) =>
      `${v.title} ${v.topic} ${v.description} ${v.course?.code || ''} ${v.class?.code || ''}`.toLowerCase().includes(q)
    );
  }, [videos, search]);

  const openCreateModal = () => {
    setEditingVideo(null);
    setErr('');
    setForm({
      title: '',
      url: '',
      topic: '',
      course_id: '',
      class_id:
        selectedClassId && selectedClassId !== 'all'
          ? selectedClassId
          : user.is_admin
            ? ''
            : String(classes[0]?.id || ''),
      description: ''
    });
    setShowModal(true);
  };

  const openEditModal = (v: VideoRow) => {
    setEditingVideo(v);
    setErr('');
    setForm({
      title: v.title,
      url: v.url,
      topic: v.topic || '',
      course_id: v.course_id ? String(v.course_id) : '',
      class_id: v.class_id ? String(v.class_id) : '',
      description: v.description || ''
    });
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErr('');
    const payload = {
      title: form.title.trim(),
      url: form.url.trim(),
      topic: form.topic.trim() || null,
      course_id: form.course_id ? Number(form.course_id) : null,
      class_id: form.class_id ? Number(form.class_id) : null,
      description: form.description.trim() || null
    };
    try {
      if (editingVideo) {
        await apiRequest(`/faculty/videos/${editingVideo.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload)
        });
        notify(`Updated "${payload.title}".`);
      } else {
        await apiRequest('/faculty/videos', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        notify('Published video lesson.');
      }
      setShowModal(false);
      setEditingVideo(null);
      await load();
    } catch (e: any) {
      setErr(e.message || 'Failed to save video lesson');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (v: VideoRow) => {
    if (!confirm(`Delete video lesson "${v.title}"?`)) return;
    try {
      await apiRequest(`/faculty/videos/${v.id}`, { method: 'DELETE' });
      if (progressVideo?.id === v.id) setProgressVideo(null);
      if (previewVideo?.id === v.id) setPreviewVideo(null);
      await load();
      notify(`Deleted "${v.title}".`);
    } catch (e: any) {
      notify(e.message || 'Failed to delete video.');
    }
  };

  const draftThumb = getVideoMeta(form.url).thumb;

  return (
    <div className="fp-page">
      <Toast message={toast} />

      <PageHeader
        eyebrow="Content · Video Lessons"
        title="Video Lessons & Watch Progress"
        subtitle="Publish lecture videos for courses or sections and monitor each student's watch percentage and completion status."
        actions={
          <button type="button" className="fp-btn fp-btn-primary" onClick={openCreateModal}>
            <Plus size={14} /> Add Video Lesson
          </button>
        }
        kpis={[
          { label: <><Video size={13} /> Video Lessons</>, value: summary.total_videos, meta: 'Published across scope' },
          { label: <><CheckCircle2 size={13} /> Completions</>, value: summary.total_completions, meta: 'Students reached ≥ 85%', tone: 'green' },
          { label: <><Users size={13} /> Avg Watch Progress</>, value: `${summary.avg_completion_pct}%`, meta: 'Across all assigned videos', tone: 'accent' }
        ]}
      />

      <section className="fp-card">
        <div className="fp-toolbar">
          <SearchInput value={search} onChange={setSearch} placeholder="Search video title, topic, or course..." />
          <span className="fp-pill">{filtered.length} {filtered.length === 1 ? 'video' : 'videos'}</span>
        </div>

        {loading ? (
          <EmptyState icon={<Video size={19} />} title="Loading video lessons..." message="Fetching published lessons and student watch progress." />
        ) : !filtered.length ? (
          <EmptyState
            icon={<Video size={19} />}
            title="No video lessons yet"
            message="Add a YouTube, Vimeo, or MP4 video lesson to track student watch progress."
            action={
              <button type="button" className="fp-btn fp-btn-primary" onClick={openCreateModal}>
                <Plus size={14} /> Add First Video
              </button>
            }
          />
        ) : (
          <div className="fp-grid">
            {filtered.map((v) => {
              const meta = getVideoMeta(v.url);
              return (
                <article key={v.id} className="fp-item" style={{ overflow: 'hidden' }}>
                  {/* 16:9 Thumbnail / Preview Cover */}
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setPreviewVideo(v)}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setPreviewVideo(v); }}
                    style={{
                      position: 'relative',
                      aspectRatio: '16 / 9',
                      background: meta.thumb
                        ? '#0f172a'
                        : 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #1d4ed8 100%)',
                      cursor: 'pointer',
                      overflow: 'hidden',
                      borderBottom: '1px solid var(--fp-line)'
                    }}
                  >
                    {meta.thumb && (
                      <img
                        src={meta.thumb}
                        alt={v.title}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', opacity: 0.92 }}
                      />
                    )}
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        background: 'linear-gradient(to top, rgba(15,23,42,0.68) 0%, rgba(15,23,42,0.12) 55%, rgba(15,23,42,0.22) 100%)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}
                    >
                      <span
                        style={{
                          width: 48,
                          height: 48,
                          borderRadius: '50%',
                          background: 'rgba(255,255,255,0.94)',
                          color: '#18181b',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          boxShadow: '0 8px 24px rgba(0,0,0,0.3)'
                        }}
                      >
                        <Play size={20} fill="currentColor" style={{ marginLeft: 2 }} />
                      </span>
                    </div>

                    <div
                      style={{
                        position: 'absolute',
                        top: 10,
                        left: 10,
                        right: 10,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 6
                      }}
                    >
                      <span
                        style={{
                          padding: '3px 9px',
                          borderRadius: 999,
                          background: 'rgba(15,23,42,0.78)',
                          color: '#ffffff',
                          fontSize: 11,
                          fontWeight: 600,
                          backdropFilter: 'blur(4px)'
                        }}
                      >
                        {meta.source}
                      </span>
                      {v.course && (
                        <span
                          style={{
                            padding: '3px 9px',
                            borderRadius: 999,
                            background: 'rgba(37,99,235,0.92)',
                            color: '#ffffff',
                            fontSize: 11,
                            fontWeight: 600
                          }}
                        >
                          {v.course.code}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="fp-item-body" style={{ gap: 10 }}>
                    <h3
                      className="fp-item-title"
                      title={v.title}
                      style={{
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                        lineHeight: 1.35,
                        minHeight: '2.7em'
                      }}
                    >
                      {v.title}
                    </h3>

                    <div className="fp-meta-tags">
                      {v.class && <span><Layers size={11} /> {v.class.code}</span>}
                      {v.course && <span><GraduationCap size={11} /> {v.course.name}</span>}
                      {v.topic && <span>#{v.topic}</span>}
                      <span><Calendar size={11} /> {new Date(v.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                    </div>

                    {v.description && (
                      <p
                        className="fp-muted-text"
                        style={{
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                          margin: 0
                        }}
                      >
                        {v.description}
                      </p>
                    )}

                    {/* Watch Progress Summary Box */}
                    <div
                      style={{
                        marginTop: 'auto',
                        padding: '10px 12px',
                        borderRadius: 10,
                        background: '#fafafa',
                        border: '1px solid #ececee',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 7
                      }}
                    >
                      <div className="fp-row-between" style={{ fontSize: 12 }}>
                        <span style={{ fontWeight: 600, color: '#18181b' }}>
                          {v.completed_count}/{v.total_students} completed
                        </span>
                        <span className="fp-muted-text">Avg {v.avg_pct}%</span>
                      </div>
                      <div style={{ height: 6, borderRadius: 999, background: '#e4e4e7', overflow: 'hidden' }}>
                        <div
                          style={{
                            width: `${v.avg_pct}%`,
                            height: '100%',
                            background: v.avg_pct >= 80 ? '#16a34a' : '#2563eb',
                            transition: 'width 0.2s ease'
                          }}
                        />
                      </div>
                      <div className="fp-muted-text" style={{ fontSize: 11.5 }}>
                        {v.watched_count} started · {Math.max(0, v.total_students - v.watched_count)} not started
                      </div>
                    </div>
                  </div>

                  {/* Card Footer */}
                  <div className="fp-item-foot">
                    <button
                      type="button"
                      className="fp-btn fp-btn-secondary fp-btn-sm"
                      style={{ flex: 1 }}
                      onClick={() => setProgressVideo(v)}
                    >
                      <Users size={13} /> Watch Progress
                    </button>
                    <button
                      type="button"
                      className="fp-btn fp-btn-secondary fp-btn-sm"
                      title="Edit video lesson"
                      onClick={() => openEditModal(v)}
                    >
                      <Pencil size={13} />
                    </button>
                    <a
                      href={v.url}
                      target="_blank"
                      rel="noreferrer"
                      className="fp-btn fp-btn-secondary fp-btn-sm"
                      title="Open original video link"
                    >
                      <ExternalLink size={13} />
                    </a>
                    <button
                      type="button"
                      className="fp-btn fp-btn-secondary fp-btn-sm"
                      title="Delete video lesson"
                      onClick={() => void handleDelete(v)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Inline Video Preview Modal */}
      {previewVideo && (() => {
        const meta = getVideoMeta(previewVideo.url);
        return (
          <Modal
            title={previewVideo.title}
            subtitle={`${meta.source}${previewVideo.course ? ` · ${previewVideo.course.code} — ${previewVideo.course.name}` : ''}${previewVideo.class ? ` · ${previewVideo.class.code}` : ''}`}
            wide
            onClose={() => setPreviewVideo(null)}
          >
            <div className="fp-form" style={{ gap: 14 }}>
              {meta.embedUrl ? (
                <div style={{ position: 'relative', paddingTop: '56.25%', borderRadius: 12, overflow: 'hidden', background: '#000' }}>
                  <iframe
                    src={meta.embedUrl}
                    title={previewVideo.title}
                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              ) : meta.isMp4 ? (
                <video controls autoPlay src={previewVideo.url} style={{ width: '100%', borderRadius: 12, background: '#000' }} />
              ) : (
                <EmptyState
                  icon={<Video size={19} />}
                  title="External Video Link"
                  message="This video URL cannot be embedded directly. Open it in a new tab."
                  action={
                    <a href={previewVideo.url} target="_blank" rel="noreferrer" className="fp-btn fp-btn-primary">
                      <ExternalLink size={14} /> Open Video
                    </a>
                  }
                />
              )}
              {previewVideo.description && <p className="fp-muted-text" style={{ margin: 0 }}>{previewVideo.description}</p>}
              <div className="fp-modal-foot">
                <a href={previewVideo.url} target="_blank" rel="noreferrer" className="fp-btn fp-btn-secondary">
                  <ExternalLink size={13} /> Open in New Tab
                </a>
                <button type="button" className="fp-btn fp-btn-primary" onClick={() => setPreviewVideo(null)}>
                  Close
                </button>
              </div>
            </div>
          </Modal>
        );
      })()}

      {/* Student Watch Progress Modal */}
      {progressVideo && (
        <Modal
          title="Student Watch Progress"
          subtitle={`${progressVideo.title} · ${progressVideo.completed_count}/${progressVideo.total_students} completed (Avg ${progressVideo.avg_pct}%)`}
          wide
          onClose={() => setProgressVideo(null)}
        >
          <div className="fp-form" style={{ gap: 14 }}>
            <div className="fp-table-wrap" style={{ maxHeight: 420 }}>
              <table className="fp-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Watch Progress</th>
                    <th>Status</th>
                    <th>Last Watched</th>
                  </tr>
                </thead>
                <tbody>
                  {!progressVideo.student_progress.length ? (
                    <tr><td colSpan={4} className="fp-muted-text">No students in this section yet.</td></tr>
                  ) : (
                    progressVideo.student_progress.map((sp) => (
                      <tr key={sp.id}>
                        <td>
                          <strong>{sp.name}</strong>
                          <div className="fp-muted-text"><code>{sp.reg_no}</code></div>
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <div style={{ width: 110, height: 7, borderRadius: 999, background: '#f4f4f5', overflow: 'hidden' }}>
                              <div style={{ width: `${sp.pct}%`, height: '100%', background: sp.completed ? '#16a34a' : '#2563eb' }} />
                            </div>
                            <span style={{ fontSize: 12.5, fontWeight: 600 }}>{sp.pct}%</span>
                          </div>
                        </td>
                        <td>
                          <span className={`fp-pill ${sp.completed ? 'green' : sp.pct > 0 ? 'amber' : ''}`}>
                            {sp.completed ? 'Completed' : sp.pct > 0 ? 'In Progress' : 'Not Started'}
                          </span>
                        </td>
                        <td className="fp-muted-text">
                          {sp.last_watched_at ? new Date(sp.last_watched_at).toLocaleString() : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="fp-modal-foot">
              <button type="button" className="fp-btn fp-btn-primary" onClick={() => setProgressVideo(null)}>
                Close
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Add / Edit Video Lesson Modal */}
      {showModal && (
        <Modal
          title={editingVideo ? 'Edit Video Lesson' : 'Add Video Lesson'}
          subtitle={editingVideo ? 'Update title, video URL, course, section, or description.' : 'Paste a YouTube, Vimeo, or direct MP4 URL.'}
          wide
          onClose={() => { setShowModal(false); setEditingVideo(null); }}
        >
          {err && <Alert kind="error">{err}</Alert>}
          <form className="fp-form" onSubmit={handleSubmit}>
            <Field label="Lesson Title *">
              <input required placeholder="e.g. Pointers & Memory Layout Explained" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </Field>
            <Field label="Video URL *">
              <input required type="url" placeholder="https://www.youtube.com/watch?v=..." value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />
            </Field>
            {draftThumb && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 10, borderRadius: 10, background: '#fafafa', border: '1px solid #e4e4e7' }}>
                <img src={draftThumb} alt="Video preview" style={{ width: 112, height: 63, objectFit: 'cover', borderRadius: 6 }} />
                <div>
                  <strong style={{ fontSize: 13 }}>YouTube video detected</strong>
                  <div className="fp-muted-text">Thumbnail &amp; inline player will render automatically for students and faculty.</div>
                </div>
              </div>
            )}
            <div className="fp-form-grid">
              <Field label="Course (optional)">
                <select value={form.course_id} onChange={(e) => setForm({ ...form, course_id: e.target.value })}>
                  <option value="">All / No specific course</option>
                  {courses.map((c) => (
                    <option key={c.id} value={String(c.id)}>{c.code} — {c.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="Section">
                <select value={form.class_id} onChange={(e) => setForm({ ...form, class_id: e.target.value })} required={!user.is_admin && !form.course_id}>
                  {user.is_admin && <option value="">All Sections</option>}
                  {classes.map((c) => (
                    <option key={c.id} value={String(c.id)}>{c.code} — {c.name}</option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Topic Tag (optional)">
              <input placeholder="e.g. pointers" value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} />
            </Field>
            <Field label="Description (optional)">
              <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
            <div className="fp-modal-foot">
              <button type="button" className="fp-btn fp-btn-secondary" onClick={() => { setShowModal(false); setEditingVideo(null); }}>Cancel</button>
              <button type="submit" className="fp-btn fp-btn-primary" disabled={saving}>
                {saving ? 'Saving...' : editingVideo ? 'Save Changes' : 'Publish Video'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
