import { DailyStatus, Exam, LeaderboardEntry, Progress, Question, Topic, Track, User } from '../types';
import { apiRequest, ApiError, getCachedUser, getToken, isTokenExpired, setCachedUser } from './client';

const CACHE_PREFIX = 'cq_cache:v1:';
const DEFAULT_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours stale window

export interface StudentBootstrapLeaderboard {
  top: LeaderboardEntry[];
  me: LeaderboardEntry | null;
  online: number;
}

export interface StudentBootstrapPayload {
  user?: User;
  progress: Progress;
  tracks: Track[];
  topics: Topic[];
  items: Question[];
  summary?: boolean;
  daily: string;
  dailyStatus?: DailyStatus | null;
  date?: string;
  leaderboard?: StudentBootstrapLeaderboard;
  exams?: Exam[];
}

export interface FacultyOverviewCache {
  classes: any[];
  overview: any;
}

interface CacheEnvelope<T> {
  ts: number;
  data: T;
}

function readCache<T>(key: string, maxAgeMs = DEFAULT_MAX_AGE_MS): T | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEnvelope<T>;
    if (!parsed || typeof parsed.ts !== 'number' || !('data' in parsed)) return null;
    if (Date.now() - parsed.ts > maxAgeMs) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

function writeCache<T>(key: string, data: T): void {
  try {
    const envelope: CacheEnvelope<T> = { ts: Date.now(), data };
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(envelope));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

function userCacheId(user: Pick<User, 'id' | 'reg_no'> | null | undefined): string | null {
  if (!user) return null;
  return user.id || user.reg_no || null;
}

export function readStudentBootstrapCache(
  user: Pick<User, 'id' | 'reg_no'> | null | undefined
): StudentBootstrapPayload | null {
  const id = userCacheId(user);
  if (!id) return null;
  return readCache<StudentBootstrapPayload>(`student:${id}`);
}

export function writeStudentBootstrapCache(
  user: Pick<User, 'id' | 'reg_no'> | null | undefined,
  data: StudentBootstrapPayload
): void {
  const id = userCacheId(user);
  if (!id) return;
  writeCache(`student:${id}`, data);
}

export function readFacultyCache(
  user: Pick<User, 'id' | 'reg_no'> | null | undefined,
  classId: string
): FacultyOverviewCache | null {
  const id = userCacheId(user);
  if (!id) return null;
  return readCache<FacultyOverviewCache>(`faculty:${id}:${classId}`);
}

export function writeFacultyCache(
  user: Pick<User, 'id' | 'reg_no'> | null | undefined,
  classId: string,
  data: FacultyOverviewCache
): void {
  const id = userCacheId(user);
  if (!id) return;
  writeCache(`faculty:${id}:${classId}`, data);
}

let bootstrapInFlight: Promise<StudentBootstrapPayload> | null = null;
let lastBootstrapData: StudentBootstrapPayload | null = null;
let lastBootstrapAt = 0;

export function resetRuntimeCaches(): void {
  bootstrapInFlight = null;
  lastBootstrapData = null;
  lastBootstrapAt = 0;
  questionDetailCache.clear();
  questionDetailInFlight.clear();
}

/**
 * Fetches all initial Student Portal data in a single round-trip (/api/student/bootstrap),
 * deduplicating concurrent calls between App.tsx and StudentPortal.tsx.
 */
export async function fetchStudentBootstrap(force = false): Promise<StudentBootstrapPayload> {
  const now = Date.now();
  if (!force && lastBootstrapData && now - lastBootstrapAt < 5000) {
    return lastBootstrapData;
  }
  if (bootstrapInFlight) {
    return bootstrapInFlight;
  }

  const req = (async () => {
    try {
      const data = await apiRequest<StudentBootstrapPayload>('/student/bootstrap');
      lastBootstrapData = data;
      lastBootstrapAt = Date.now();
      const targetUser = data.user || getCachedUser();
      if (data.user) {
        setCachedUser(data.user);
      }
      if (targetUser) {
        writeStudentBootstrapCache(targetUser, data);
      }
      return data;
    } catch (err) {
      // Graceful fallback if running against an older backend without /student/bootstrap
      if (err instanceof ApiError && err.status === 404) {
        const [progRes, bankRes, boardRes, examsRes] = await Promise.all([
          apiRequest<Progress>('/progress').catch(() => ({
            xp: 0,
            completed: [],
            attempts: 0,
            streak: 0,
            best_streak: 0
          })),
          apiRequest<{
            tracks: Track[];
            topics: Topic[];
            items: Question[];
            daily: string;
            dailyStatus?: DailyStatus;
          }>('/bank?summary=1'),
          apiRequest<StudentBootstrapLeaderboard>('/leaderboard').catch(() => undefined),
          apiRequest<Exam[]>('/exams').catch(() => [])
        ]);

        const fallback: StudentBootstrapPayload = {
          progress: progRes,
          tracks: bankRes.tracks || [],
          topics: bankRes.topics || [],
          items: bankRes.items || [],
          daily: bankRes.daily || '',
          dailyStatus: bankRes.dailyStatus || null,
          leaderboard: boardRes
            ? {
                top: (boardRes.top || []).slice(0, 5),
                me: boardRes.me || null,
                online: boardRes.online || 1
              }
            : undefined,
          exams: Array.isArray(examsRes) ? examsRes.slice(0, 10) : []
        };
        lastBootstrapData = fallback;
        lastBootstrapAt = Date.now();
        const targetUser = getCachedUser();
        if (targetUser) {
          writeStudentBootstrapCache(targetUser, fallback);
        }
        return fallback;
      }
      throw err;
    } finally {
      bootstrapInFlight = null;
    }
  })();

  bootstrapInFlight = req;
  return req;
}

/**
 * Starts the student bootstrap fetch immediately during App boot when a valid cached student
 * session exists, eliminating the render-then-fetch waterfall.
 */
export function prefetchStudentBootstrap(): void {
  const token = getToken();
  if (!token || isTokenExpired(token)) return;
  const cachedUser = getCachedUser();
  if (!cachedUser || cachedUser.role !== 'student') return;
  void fetchStudentBootstrap(false).catch(() => {});
}

// In-memory full question detail cache (populated lazily when opening a problem)
const questionDetailCache = new Map<string, Question>();
const questionDetailInFlight = new Map<string, Promise<Question>>();

export function isFullQuestion(q: Question | null | undefined): boolean {
  if (!q) return false;
  if (q.type === 'mcq') {
    return Array.isArray(q.options) && (q.q !== undefined || q.statement !== undefined);
  }
  return q.starter !== undefined && q.statement !== undefined;
}

export function getCachedQuestionDetail(id: string): Question | null {
  return questionDetailCache.get(id) || null;
}

export async function fetchQuestionDetail(id: string): Promise<Question> {
  const hit = questionDetailCache.get(id);
  if (hit) return hit;

  const pending = questionDetailInFlight.get(id);
  if (pending) return pending;

  const req = (async () => {
    try {
      const q = await apiRequest<Question>(`/questions/${encodeURIComponent(id)}`);
      questionDetailCache.set(id, q);
      if (q.id && q.id !== id) questionDetailCache.set(q.id, q);
      return q;
    } finally {
      questionDetailInFlight.delete(id);
    }
  })();

  questionDetailInFlight.set(id, req);
  return req;
}

export async function fetchQuestionsBatch(ids: string[]): Promise<Question[]> {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  const missing = uniqueIds.filter((id) => !questionDetailCache.has(id));

  if (missing.length > 0) {
    const res = await apiRequest<{ items: Question[] }>(
      `/questions?ids=${encodeURIComponent(missing.join(','))}`
    );
    for (const q of res?.items || []) {
      questionDetailCache.set(q.id, q);
      if (q.slug) questionDetailCache.set(q.slug, q);
    }
  }

  return uniqueIds
    .map((id) => questionDetailCache.get(id))
    .filter((q): q is Question => Boolean(q));
}
