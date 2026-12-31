import React, { useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../../api/client';
import {
  PageHeader,
  Modal,
  SearchInput,
  SegmentedControl,
  EmptyState
} from '../../faculty-portal/shared/FacultyUI';
import {
  VideoLessonPlayer,
  PlayableVideo,
  WatchProgressPayload,
  extractYouTubeId,
  formatWatchTime
} from '../../shared/VideoLessonPlayer';
import { Video, Play, CheckCircle2 } from 'lucide-react';

interface StudentVideoItem extends PlayableVideo {
  topic?: string | null;
  course?: { id: number; code: string; name: string } | null;
  created_at?: string;
  my_progress: WatchProgressPayload;
}

export const StudentVideos: React.FC = () => {
  const [videos, setVideos] = useState<StudentVideoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'in_progress' | 'completed' | 'unwatched'>('all');
  const [watching, setWatching] = useState<PlayableVideo | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        setLoading(true);
        const res = await apiRequest<{ videos: StudentVideoItem[] }>('/student/videos');
        if (active) setVideos(Array.isArray(res?.videos) ? res.videos : []);
      } catch (err) {
        console.error(err);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  const handleProgressSaved = (videoId: number, updated: WatchProgressPayload) => {
    setVideos((prev) =>
      prev.map((v) =>
        v.id === videoId
          ? {
              ...v,
              duration_sec: updated.duration_sec || v.duration_sec,
              my_progress: { ...v.my_progress, ...updated }
            }
          : v
      )
    );
  };

  const stats = useMemo(() => {
    const completed = videos.filter((v) => v.my_progress?.completed).length;
    const inProgress = videos.filter((v) => !v.my_progress?.completed && (v.my_progress?.pct || 0) > 0).length;
    const totalMin = Math.round(
      videos.reduce((s, v) => s + Number(v.my_progress?.watched_sec || 0), 0) / 60
    );
    return { total: videos.length, completed, inProgress, totalMin };
  }, [videos]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return videos.filter((v) => {
      const done = Boolean(v.my_progress?.completed);
      const pct = Number(v.my_progress?.pct || 0);
      if (filter === 'completed' && !done) return false;
      if (filter === 'in_progress' && (done || pct === 0)) return false;
      if (filter === 'unwatched' && (done || pct > 0)) return false;
      if (!q) return true;
      return (
        String(v.title || '').toLowerCase().includes(q) ||
        String(v.topic || '').toLowerCase().includes(q) ||
        String(v.course?.code || '').toLowerCase().includes(q) ||
        String(v.course?.name || '').toLowerCase().includes(q)
      );
    });
  }, [videos, search, filter]);

  return (
    <div className="fp-page">
      <PageHeader
        title="Video Lessons"
        subtitle="Watch all lecture videos shared for your courses and section — your watch progress tracks automatically inside CampusReady."
        kpis={[
          { label: 'Available Videos', value: stats.total, meta: 'all courses & section' },
          { label: 'Completed', value: stats.completed, meta: 'finished lessons', tone: 'green' },
          { label: 'In Progress', value: stats.inProgress, meta: 'continue watching', tone: 'accent' },
          { label: 'Watch Time', value: `${stats.totalMin}m`, meta: 'recorded total' }
        ]}
      />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', gap: '12px', flexWrap: 'wrap' }}>
        <SegmentedControl
          value={filter}
          onChange={(v) => setFilter(v as any)}
          options={[
            { value: 'all', label: `All (${videos.length})` },
            { value: 'in_progress', label: `In Progress (${stats.inProgress})` },
            { value: 'completed', label: `Completed (${stats.completed})` },
            { value: 'unwatched', label: 'Not Started' }
          ]}
        />
        <SearchInput value={search} onChange={setSearch} placeholder="Search title, topic, or course..." />
      </div>

      {loading ? (
        <div className="fp-card" style={{ padding: '32px', textAlign: 'center', color: 'var(--fp-muted)' }}>
          Loading video lessons…
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Video size={30} />}
          title={videos.length === 0 ? 'No video lessons available yet' : 'No matching videos'}
          message={
            videos.length === 0
              ? 'Videos published by your faculty for your section or enrolled courses will appear here.'
              : 'Try adjusting your search or filter.'
          }
        />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '16px' }}>
          {filtered.map((v) => {
            const ytId = extractYouTubeId(v.url);
            const prog = v.my_progress || { watched_sec: 0, pct: 0, completed: false };
            return (
              <article
                key={v.id}
                className="fp-card"
                style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column', cursor: 'pointer' }}
                onClick={() => setWatching(v)}
              >
                <div style={{ position: 'relative', aspectRatio: '16 / 9', background: '#0f172a', overflow: 'hidden' }}>
                  {ytId ? (
                    <img
                      src={`https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`}
                      alt={v.title}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  ) : (
                    <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', color: '#94a3b8' }}>
                      <Video size={36} />
                    </div>
                  )}
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      display: 'grid',
                      placeItems: 'center',
                      background: 'rgba(15, 23, 42, 0.2)'
                    }}
                  >
                    <span
                      style={{
                        width: '46px',
                        height: '46px',
                        borderRadius: '999px',
                        background: 'rgba(255, 255, 255, 0.94)',
                        color: '#0f172a',
                        display: 'grid',
                        placeItems: 'center',
                        boxShadow: '0 4px 16px rgba(0,0,0,0.28)'
                      }}
                    >
                      <Play size={18} fill="currentColor" />
                    </span>
                  </div>
                  {v.course && (
                    <span
                      style={{
                        position: 'absolute',
                        top: '10px',
                        left: '10px',
                        background: 'rgba(15, 23, 42, 0.84)',
                        color: '#fff',
                        fontSize: '11px',
                        fontWeight: 600,
                        padding: '3px 8px',
                        borderRadius: '6px'
                      }}
                    >
                      {v.course.code}
                    </span>
                  )}
                  {prog.completed && (
                    <span
                      style={{
                        position: 'absolute',
                        top: '10px',
                        right: '10px',
                        background: '#16a34a',
                        color: '#fff',
                        fontSize: '11px',
                        fontWeight: 700,
                        padding: '3px 8px',
                        borderRadius: '999px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                    >
                      <CheckCircle2 size={12} /> Watched
                    </span>
                  )}
                </div>

                <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '10px', flex: 1 }}>
                  <div>
                    <h3 style={{ margin: '0 0 4px', fontSize: '15px', fontWeight: 700, lineHeight: 1.35 }}>
                      {v.title}
                    </h3>
                    {(v.topic || v.course?.name) && (
                      <div style={{ fontSize: '12.5px', color: 'var(--fp-muted)' }}>
                        {[v.course?.name, v.topic].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </div>

                  <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px', color: 'var(--fp-muted)' }}>
                      <span>
                        {prog.watched_sec > 0
                          ? `Watched ${formatWatchTime(prog.watched_sec)}${v.duration_sec > 0 ? ` / ${formatWatchTime(v.duration_sec)}` : ''}`
                          : v.duration_sec > 0
                            ? `Length ${formatWatchTime(v.duration_sec)}`
                            : 'Not started'}
                      </span>
                      <span style={{ fontWeight: 600, color: prog.completed ? '#15803d' : 'var(--fp-ink)' }}>
                        {prog.completed ? '100%' : `${prog.pct}%`}
                      </span>
                    </div>
                    <div style={{ height: '6px', borderRadius: '999px', background: '#e2e8f0', overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${Math.min(100, prog.pct)}%`,
                          height: '100%',
                          background: prog.completed ? '#16a34a' : '#2563eb',
                          transition: 'width 0.25s ease'
                        }}
                      />
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {watching && (
        <Modal
          title={watching.title}
          subtitle="Playing inside CampusReady · Watch progress is tracked automatically in real time."
          wide
          onClose={() => setWatching(null)}
        >
          <VideoLessonPlayer video={watching} onProgressSaved={handleProgressSaved} />
        </Modal>
      )}
    </div>
  );
};
