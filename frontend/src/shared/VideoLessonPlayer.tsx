import React, { useEffect, useRef, useState } from 'react';
import { apiRequest } from '../api/client';
import { CheckCircle2, Clock } from 'lucide-react';

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
    __cqYtReadyQueue?: Array<() => void>;
  }
}

export interface WatchProgressPayload {
  watched_sec: number;
  duration_sec?: number;
  pct: number;
  completed: boolean;
  last_watched_at?: string | null;
}

export interface PlayableVideo {
  id: number;
  title: string;
  description?: string;
  url: string;
  duration_sec?: number;
  my_progress: WatchProgressPayload;
}

export function extractYouTubeId(url: string): string | null {
  const m = String(url || '').match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/
  );
  return m ? m[1] : null;
}

export function formatWatchTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function loadYouTubeApi(cb: () => void) {
  if (window.YT && window.YT.Player) {
    cb();
    return;
  }
  window.__cqYtReadyQueue = window.__cqYtReadyQueue || [];
  window.__cqYtReadyQueue.push(cb);
  if (!document.getElementById('cq-yt-iframe-api')) {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      const q = window.__cqYtReadyQueue || [];
      window.__cqYtReadyQueue = [];
      q.forEach((fn) => fn());
    };
    const tag = document.createElement('script');
    tag.id = 'cq-yt-iframe-api';
    tag.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(tag);
  }
}

export const VideoLessonPlayer: React.FC<{
  video: PlayableVideo;
  onProgressSaved?: (videoId: number, progress: WatchProgressPayload) => void;
}> = ({ video, onProgressSaved }) => {
  const ytId = extractYouTubeId(video.url);
  const isMp4 = /\.(mp4|webm|ogg)(\?|$)/i.test(video.url);

  const [watchedSec, setWatchedSec] = useState(video.my_progress?.watched_sec || 0);
  const [durationSec, setDurationSec] = useState(video.duration_sec || 0);
  const [pct, setPct] = useState(video.my_progress?.pct || 0);
  const [completed, setCompleted] = useState(Boolean(video.my_progress?.completed));
  const [playing, setPlaying] = useState(false);

  const ytHostRef = useRef<HTMLDivElement>(null);
  const watchedRef = useRef(video.my_progress?.watched_sec || 0);
  const durationRef = useRef(video.duration_sec || 0);
  const lastSavedSecRef = useRef(video.my_progress?.watched_sec || 0);
  const lastPosRef = useRef<number | null>(null);
  const onProgressRef = useRef(onProgressSaved);
  onProgressRef.current = onProgressSaved;

  const pushProgress = async (force = false) => {
    const w = Math.round(watchedRef.current);
    const d = Math.round(durationRef.current);
    if (!force && w <= lastSavedSecRef.current) return;
    lastSavedSecRef.current = Math.max(lastSavedSecRef.current, w);
    const calcPct = d > 0 ? Math.min(100, Math.round((w / d) * 100)) : pct;
    try {
      const saved = await apiRequest<WatchProgressPayload>(`/student/videos/${video.id}/progress`, {
        method: 'POST',
        body: JSON.stringify({ watched_sec: w, duration_sec: d || undefined, pct: calcPct })
      });
      setWatchedSec(saved.watched_sec);
      if (saved.duration_sec) setDurationSec(saved.duration_sec);
      setPct(saved.pct);
      setCompleted(saved.completed);
      onProgressRef.current?.(video.id, saved);
    } catch {
      // keep local state if network momentarily fails
    }
  };

  // Real-time tracking for embedded YouTube Player via YouTube IFrame API
  useEffect(() => {
    if (!ytId || !ytHostRef.current) return;
    let player: any = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let tickCount = 0;
    let disposed = false;

    loadYouTubeApi(() => {
      if (disposed || !ytHostRef.current) return;
      player = new window.YT.Player(ytHostRef.current, {
        videoId: ytId,
        width: '100%',
        height: '100%',
        playerVars: {
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          origin: window.location.origin
        },
        events: {
          onReady: (ev: any) => {
            const d = Math.round(ev.target.getDuration?.() || 0);
            if (d > 0) {
              durationRef.current = d;
              setDurationSec(d);
            }
          },
          onStateChange: (ev: any) => {
            const YTState = window.YT?.PlayerState;
            if (!YTState) return;
            if (ev.data === YTState.PLAYING) {
              setPlaying(true);
              const d = Math.round(player.getDuration?.() || 0);
              if (d > 0) {
                durationRef.current = d;
                setDurationSec(d);
              }
              lastPosRef.current = player.getCurrentTime?.() ?? null;
            } else {
              setPlaying(false);
              lastPosRef.current = null;
              if (ev.data === YTState.PAUSED || ev.data === YTState.ENDED) {
                void pushProgress(true);
              }
            }
          }
        }
      });

      timer = setInterval(() => {
        if (!player || typeof player.getPlayerState !== 'function') return;
        const YTState = window.YT?.PlayerState;
        if (player.getPlayerState() !== YTState?.PLAYING) return;

        const cur = Number(player.getCurrentTime?.() || 0);
        const dur = Math.round(Number(player.getDuration?.() || 0));
        if (dur > 0 && dur !== durationRef.current) {
          durationRef.current = dur;
          setDurationSec(dur);
        }

        // Only count real continuous playback (ignore forward seeking/skipping)
        if (lastPosRef.current !== null) {
          const delta = cur - lastPosRef.current;
          if (delta > 0 && delta <= 2.5) {
            watchedRef.current = dur > 0 ? Math.min(dur, watchedRef.current + delta) : watchedRef.current + delta;
            const nextSec = Math.round(watchedRef.current);
            const nextPct = dur > 0 ? Math.min(100, Math.round((watchedRef.current / dur) * 100)) : 0;
            setWatchedSec(nextSec);
            if (dur > 0) {
              setPct((prev) => Math.max(prev, nextPct));
              if (nextPct >= 85) setCompleted(true);
            }
          }
        }
        lastPosRef.current = cur;
        tickCount++;
        if (tickCount % 5 === 0) {
          void pushProgress(false);
        }
      }, 1000);
    });

    return () => {
      disposed = true;
      if (timer) clearInterval(timer);
      void pushProgress(true);
      try {
        player?.destroy?.();
      } catch {
        // ignore
      }
    };
  }, [ytId, video.id]);

  // Real-time tracking for direct HTML5 <video>
  const handleHtml5TimeUpdate = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const el = e.currentTarget;
    const dur = Math.round(el.duration || 0);
    if (dur > 0 && dur !== durationRef.current) {
      durationRef.current = dur;
      setDurationSec(dur);
    }
    const cur = el.currentTime || 0;
    if (!el.paused && lastPosRef.current !== null) {
      const delta = cur - lastPosRef.current;
      if (delta > 0 && delta <= 2.5) {
        watchedRef.current = dur > 0 ? Math.min(dur, watchedRef.current + delta) : watchedRef.current + delta;
        const nextSec = Math.round(watchedRef.current);
        const nextPct = dur > 0 ? Math.min(100, Math.round((watchedRef.current / dur) * 100)) : 0;
        setWatchedSec(nextSec);
        if (dur > 0) {
          setPct((prev) => Math.max(prev, nextPct));
          if (nextPct >= 85) setCompleted(true);
        }
        if (nextSec - lastSavedSecRef.current >= 5) {
          void pushProgress(false);
        }
      }
    }
    lastPosRef.current = cur;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {ytId ? (
        <div style={{ position: 'relative', paddingTop: '56.25%', borderRadius: 12, overflow: 'hidden', background: '#000' }}>
          <div ref={ytHostRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
        </div>
      ) : isMp4 ? (
        <video
          controls
          src={video.url}
          style={{ width: '100%', borderRadius: 12, background: '#000' }}
          onPlay={(e) => { setPlaying(true); lastPosRef.current = e.currentTarget.currentTime; }}
          onPause={() => { setPlaying(false); lastPosRef.current = null; void pushProgress(true); }}
          onTimeUpdate={handleHtml5TimeUpdate}
          onEnded={() => { setPlaying(false); void pushProgress(true); }}
        />
      ) : (
        <div style={{ position: 'relative', paddingTop: '56.25%', borderRadius: 12, overflow: 'hidden', background: '#000' }}>
          <iframe
            src={video.url}
            title={video.title}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
      )}

      {/* Live real-time watch progress bar */}
      <div
        style={{
          padding: '12px 14px',
          borderRadius: 10,
          background: completed ? '#f0fdf4' : '#fafafa',
          border: `1px solid ${completed ? '#bbf7d0' : '#e4e4e7'}`,
          display: 'flex',
          flexDirection: 'column',
          gap: 8
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', fontSize: 13 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, color: '#18181b' }}>
            {completed ? <CheckCircle2 size={15} color="#15803d" /> : <Clock size={14} color="#2563eb" />}
            Watched {formatWatchTime(watchedSec)}
            {durationSec > 0 ? ` / ${formatWatchTime(durationSec)}` : ''}
          </span>
          <span className={`fp-pill ${completed ? 'green' : pct > 0 ? 'accent' : ''}`}>
            {completed ? `Completed (${pct}%)` : playing ? `Tracking live · ${pct}%` : `${pct}% watched`}
          </span>
        </div>
        <div style={{ height: 7, borderRadius: 999, background: '#e4e4e7', overflow: 'hidden' }}>
          <div
            style={{
              width: `${pct}%`,
              height: '100%',
              background: completed ? '#16a34a' : '#2563eb',
              transition: 'width 0.3s ease'
            }}
          />
        </div>
        <div className="fp-muted-text" style={{ fontSize: 12 }}>
          Progress updates automatically as you watch the video here (reaches Completed at 85%+ watched).
        </div>
      </div>
    </div>
  );
};
