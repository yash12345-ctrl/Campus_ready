import { prefetchTabData } from '../api/cache';

// Shared dynamic import loaders so React.lazy and hover/idle preload reuse the exact same module chunk
export const tabLoaders = {
  courses: () => import('./my-courses/MyCourses'),
  labs: () => import('./labs/StudentLabs'),
  projects: () => import('./projects/StudentProjects'),
  'marks-certificates': () => import('./marks-certificates/StudentMarksCertificates'),
  videos: () => import('./videos/StudentVideos'),
  'practice-topics': () => import('../practice/Practice'),
  'problem-solving': () => import('./problem-solving/ProblemSolving'),
  'interview-prep': () => import('./interview-prep/InterviewPrep'),
  'mock-interview': () => import('./mock-interview/MockInterview'),
  playground: () => import('./playground/Playground'),
  leaderboard: () => import('./leaderboard/Leaderboard'),
  'student-exam': () => import('./student-exam/StudentExam'),
  remedial: () => import('./remedial/StudentRemedial'),
  'sprints-games': () => import('./sprints/StudentSprintGames'),
  progress: () => import('./my-progress/MyProgress'),
  submissions: () => import('./my-submissions/MySubmissions'),
  discuss: () => import('./discuss/Discuss'),
  contribute: () => import('./contribute/Contribute'),
  settings: () => import('./settings/AccountSettings')
} as const;

export type PreloadableTab = keyof typeof tabLoaders;

const preloadedChunks = new Set<string>();

export function preloadTabChunk(tab: string): void {
  if (preloadedChunks.has(tab)) return;
  const loader = tabLoaders[tab as PreloadableTab];
  if (!loader) return;
  preloadedChunks.add(tab);
  void loader().catch(() => {
    preloadedChunks.delete(tab);
  });
}

/**
 * Preloads both the lazy JS chunk AND warms the L1/L2/L3 data cache for a tab.
 * Triggered on nav hover/focus/touch so clicking feels completely instant.
 */
export function preloadTab(tab: string): void {
  preloadTabChunk(tab);
  prefetchTabData(tab);
}

/**
 * Gently preloads the most common student tab chunks during browser idle time
 * after initial dashboard paint, preventing Suspense fallbacks on tab switches.
 */
export function scheduleIdleChunkPreload(): () => void {
  if (typeof window === 'undefined') return () => {};

  const priorityTabs: PreloadableTab[] = [
    'courses',
    'labs',
    'projects',
    'marks-certificates',
    'videos',
    'practice-topics',
    'problem-solving',
    'leaderboard',
    'progress',
    'submissions',
    'discuss',
    'interview-prep',
    'contribute',
    'student-exam',
    'remedial',
    'settings'
  ];

  let cancelled = false;
  let timerId: number | null = null;

  const runNext = (idx: number) => {
    if (cancelled || idx >= priorityTabs.length) return;
    preloadTabChunk(priorityTabs[idx]);
    const next = () => runNext(idx + 1);
    if ('requestIdleCallback' in window) {
      (window as unknown as { requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => void }).requestIdleCallback(next, { timeout: 2500 });
    } else {
      timerId = globalThis.setTimeout(next, 250) as unknown as number;
    }
  };

  timerId = globalThis.setTimeout(() => runNext(0), 1100) as unknown as number;

  return () => {
    cancelled = true;
    if (timerId !== null) globalThis.clearTimeout(timerId);
  };
}
