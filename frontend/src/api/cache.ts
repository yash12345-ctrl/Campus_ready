import { DailyStatus, Exam, LeaderboardEntry, Progress, Question, Topic, Track, User } from '../types';
import { apiRequest, ApiError, getCachedUser, getToken, isTokenExpired, setCachedUser } from './client';

/**
 * Multi-Layer Frontend Cache Architecture
 * ---------------------------------------
 * L1: In-memory RAM Map (0 ms synchronous lookup, LRU-bounded, request deduplication)
 * L2a: localStorage (synchronous boot cache for compact student/faculty bootstrap)
 * L2b: IndexedDB (async high-capacity persistent cache for tabs & problem details)
 * L3: Network SWR + HTTP ETag / 304 Not Modified + predictive hover/idle prefetching
 */

const LS_PREFIX = 'cq_cache:v1:';
const IDB_NAME = 'campusready_l2_v1';
const IDB_STORE = 'entries';
const MAX_L1_ENTRIES = 250;
const DEFAULT_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours persistent stale window
const DEFAULT_TAB_FRESH_MS = 15_000; // 15s fresh window before background revalidation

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

interface CacheEnvelope<T = unknown> {
  ts: number;
  stale?: boolean;
  data: T;
}

interface IdbRecord {
  key: string;
  ts: number;
  data: unknown;
}

// ---------- L1: In-Memory RAM Cache (LRU + In-Flight Deduplication) ----------
const l1Store = new Map<string, CacheEnvelope<any>>();
const tabInFlight = new Map<string, Promise<any>>();

function l1Set<T>(key: string, data: T, ts = Date.now()): void {
  if (l1Store.has(key)) {
    l1Store.delete(key);
  }
  l1Store.set(key, { ts, stale: false, data });
  if (l1Store.size > MAX_L1_ENTRIES) {
    const oldestKey = l1Store.keys().next().value;
    if (oldestKey !== undefined) l1Store.delete(oldestKey);
  }
}

function l1GetEntry<T>(key: string, maxAgeMs = DEFAULT_MAX_AGE_MS): CacheEnvelope<T> | null {
  const entry = l1Store.get(key) as CacheEnvelope<T> | undefined;
  if (!entry) return null;
  if (Date.now() - entry.ts > maxAgeMs) {
    l1Store.delete(key);
    return null;
  }
  // Refresh LRU recency
  l1Store.delete(key);
  l1Store.set(key, entry);
  return entry;
}

function l1MarkStale(prefix: string): void {
  for (const [k, entry] of l1Store.entries()) {
    if (k.includes(prefix)) {
      entry.stale = true;
    }
  }
}

// ---------- L2b: IndexedDB Persistent Cache (Non-blocking, High Capacity) ----------
let idbPromise: Promise<IDBDatabase | null> | null = null;

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (idbPromise) return idbPromise;

  idbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return idbPromise;
}

async function idbGet<T>(key: string, maxAgeMs = DEFAULT_MAX_AGE_MS): Promise<T | null> {
  const db = await openIdb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => {
        const rec = req.result as IdbRecord | undefined;
        if (!rec || typeof rec.ts !== 'number') {
          resolve(null);
          return;
        }
        if (Date.now() - rec.ts > maxAgeMs) {
          resolve(null);
          return;
        }
        resolve(rec.data as T);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function idbPut(key: string, data: unknown, ts = Date.now()): void {
  void openIdb().then((db) => {
    if (!db) return;
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put({ key, ts, data } satisfies IdbRecord);
    } catch {
      // Ignore quota / privacy errors
    }
  });
}

export function clearIdbCache(): void {
  void openIdb().then((db) => {
    if (!db) return;
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
    } catch {
      // Ignore
    }
  });
}

let hydratedForUserId: string | null = null;

/**
 * Eagerly hydrates L1 RAM from L2 IndexedDB in a single transaction right after boot,
 * so even after a full page reload every tab & previously viewed problem opens in 0 ms.
 */
export function hydrateL1FromL2(user?: Pick<User, 'id' | 'reg_no'> | null): void {
  const uid = userCacheId(user || getCachedUser());
  if (!uid || hydratedForUserId === uid) return;
  hydratedForUserId = uid;

  void openIdb().then((db) => {
    if (!db) return;
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => {
        const now = Date.now();
        const records = (req.result || []) as IdbRecord[];
        const userPrefix = `u:${uid}:`;
        for (const rec of records) {
          if (!rec || typeof rec.key !== 'string' || typeof rec.ts !== 'number') continue;
          if (now - rec.ts > DEFAULT_MAX_AGE_MS) continue;
          if (rec.key.startsWith(userPrefix) || rec.key.startsWith('q:')) {
            if (!l1Store.has(rec.key)) {
              // Mark hydrated L2 entries as stale so they render instantly AND revalidate silently
              l1Store.set(rec.key, { ts: rec.ts, stale: true, data: rec.data });
            }
          }
        }
      };
    } catch {
      // Ignore
    }
  });
}

// ---------- L2a: localStorage Synchronous Boot Cache ----------
function readLocalCache<T>(key: string, maxAgeMs = DEFAULT_MAX_AGE_MS): T | null {
  try {
    const raw = localStorage.getItem(LS_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEnvelope<T>;
    if (!parsed || typeof parsed.ts !== 'number' || !('data' in parsed)) return null;
    if (Date.now() - parsed.ts > maxAgeMs) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

function writeLocalCache<T>(key: string, data: T): void {
  try {
    const envelope: CacheEnvelope<T> = { ts: Date.now(), data };
    localStorage.setItem(LS_PREFIX + key, JSON.stringify(envelope));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

function userCacheId(user: Pick<User, 'id' | 'reg_no'> | null | undefined): string | null {
  if (!user) return null;
  return user.id || user.reg_no || null;
}

function scopedTabKey(tabKey: string, user?: Pick<User, 'id' | 'reg_no'> | null): string {
  const uid = userCacheId(user || getCachedUser()) || 'anon';
  return `u:${uid}:tab:${tabKey}`;
}

// ---------- Generic Multi-Layer Tab Cache API (L1 RAM -> L2 IndexedDB -> L3 SWR) ----------
export function getTabCacheSync<T>(tabKey: string, maxAgeMs = DEFAULT_MAX_AGE_MS): T | null {
  const entry = l1GetEntry<T>(scopedTabKey(tabKey), maxAgeMs);
  return entry ? entry.data : null;
}

export async function getTabCacheAsync<T>(
  tabKey: string,
  maxAgeMs = DEFAULT_MAX_AGE_MS
): Promise<T | null> {
  const fullKey = scopedTabKey(tabKey);
  const l1 = l1GetEntry<T>(fullKey, maxAgeMs);
  if (l1) return l1.data;

  const l2 = await idbGet<T>(fullKey, maxAgeMs);
  if (l2 !== null) {
    l1Store.set(fullKey, { ts: Date.now(), stale: true, data: l2 });
  }
  return l2;
}

export function setTabCache<T>(tabKey: string, data: T): void {
  const fullKey = scopedTabKey(tabKey);
  const now = Date.now();
  l1Set(fullKey, data, now);
  idbPut(fullKey, data, now);
}

export async function fetchTabSWR<T>(
  tabKey: string,
  fetcher: () => Promise<T>,
  options: { force?: boolean; freshMs?: number } = {}
): Promise<T> {
  const { force = false, freshMs = DEFAULT_TAB_FRESH_MS } = options;
  const fullKey = scopedTabKey(tabKey);
  const existing = l1GetEntry<T>(fullKey);

  if (!force && existing && !existing.stale && Date.now() - existing.ts < freshMs) {
    return existing.data;
  }

  const pending = tabInFlight.get(fullKey) as Promise<T> | undefined;
  if (pending) return pending;

  const req = Promise.resolve()
    .then(fetcher)
    .then((data) => {
      setTabCache(tabKey, data);
      return data;
    })
    .finally(() => {
      tabInFlight.delete(fullKey);
    });

  tabInFlight.set(fullKey, req);
  return req;
}

export function invalidateStudentDynamicCaches(): void {
  l1MarkStale(':tab:leaderboard');
  l1MarkStale(':tab:progress-analytics');
  l1MarkStale(':tab:submissions');
}

export function invalidateTabCache(tabKeyPrefix: string): void {
  l1MarkStale(`:tab:${tabKeyPrefix}`);
}

// ---------- Student & Faculty Bootstrap Caches (L1 + L2a localStorage) ----------
export function readStudentBootstrapCache(
  user: Pick<User, 'id' | 'reg_no'> | null | undefined
): StudentBootstrapPayload | null {
  const id = userCacheId(user);
  if (!id) return null;
  const l1 = l1GetEntry<StudentBootstrapPayload>(`student:${id}`);
  if (l1) return l1.data;
  const l2 = readLocalCache<StudentBootstrapPayload>(`student:${id}`);
  if (l2) l1Set(`student:${id}`, l2);
  return l2;
}

export function writeStudentBootstrapCache(
  user: Pick<User, 'id' | 'reg_no'> | null | undefined,
  data: StudentBootstrapPayload
): void {
  const id = userCacheId(user);
  if (!id) return;
  l1Set(`student:${id}`, data);
  writeLocalCache(`student:${id}`, data);
}

export function readFacultyCache(
  user: Pick<User, 'id' | 'reg_no'> | null | undefined,
  classId: string
): FacultyOverviewCache | null {
  const id = userCacheId(user);
  if (!id) return null;
  const key = `faculty:${id}:${classId}`;
  const l1 = l1GetEntry<FacultyOverviewCache>(key);
  if (l1) return l1.data;
  const l2 = readLocalCache<FacultyOverviewCache>(key);
  if (l2) l1Set(key, l2);
  return l2;
}

export function writeFacultyCache(
  user: Pick<User, 'id' | 'reg_no'> | null | undefined,
  classId: string,
  data: FacultyOverviewCache
): void {
  const id = userCacheId(user);
  if (!id) return;
  const key = `faculty:${id}:${classId}`;
  l1Set(key, data);
  writeLocalCache(key, data);
}

let bootstrapInFlight: Promise<StudentBootstrapPayload> | null = null;
let lastBootstrapData: StudentBootstrapPayload | null = null;
let lastBootstrapAt = 0;

export function resetRuntimeCaches(): void {
  bootstrapInFlight = null;
  lastBootstrapData = null;
  lastBootstrapAt = 0;
  hydratedForUserId = null;
  l1Store.clear();
  tabInFlight.clear();
  questionDetailInFlight.clear();
  clearIdbCache();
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
 * Starts the student bootstrap fetch + L2->L1 IndexedDB hydration immediately during App boot
 * when a valid cached student session exists.
 */
export function prefetchStudentBootstrap(): void {
  const token = getToken();
  if (!token || isTokenExpired(token)) return;
  const cachedUser = getCachedUser();
  if (!cachedUser) return;
  hydrateL1FromL2(cachedUser);
  if (cachedUser.role !== 'student') return;
  void fetchStudentBootstrap(false).catch(() => {});
}

// ---------- Multi-Layer Question Detail Cache (L1 RAM -> L2 IndexedDB -> L3 ETag HTTP) ----------
const questionDetailInFlight = new Map<string, Promise<Question>>();

export function isFullQuestion(q: Question | null | undefined): boolean {
  if (!q) return false;
  if (q.type === 'mcq') {
    return Array.isArray(q.options) && (q.q !== undefined || q.statement !== undefined);
  }
  return q.starter !== undefined && q.statement !== undefined;
}

export function getCachedQuestionDetail(id: string): Question | null {
  const entry = l1GetEntry<Question>(`q:${id}`);
  return entry ? entry.data : null;
}

function storeQuestionDetail(id: string, q: Question): void {
  const now = Date.now();
  l1Set(`q:${id}`, q, now);
  idbPut(`q:${id}`, q, now);
  if (q.id && q.id !== id) {
    l1Set(`q:${q.id}`, q, now);
    idbPut(`q:${q.id}`, q, now);
  }
}

export async function fetchQuestionDetail(id: string): Promise<Question> {
  const l1 = l1GetEntry<Question>(`q:${id}`);
  if (l1 && !l1.stale) return l1.data;

  // Check L2 IndexedDB before hitting network
  const l2 = l1 ? l1.data : await idbGet<Question>(`q:${id}`);
  if (l2) {
    l1Set(`q:${id}`, l2);
    // Silently refresh in background via ETag 304 so edits from faculty still arrive
    if (!questionDetailInFlight.has(id)) {
      const bg = apiRequest<Question>(`/questions/${encodeURIComponent(id)}`)
        .then((fresh) => {
          storeQuestionDetail(id, fresh);
          return fresh;
        })
        .catch(() => l2)
        .finally(() => {
          questionDetailInFlight.delete(id);
        });
      questionDetailInFlight.set(id, bg);
    }
    return l2;
  }

  const pending = questionDetailInFlight.get(id);
  if (pending) return pending;

  const req = (async () => {
    try {
      const q = await apiRequest<Question>(`/questions/${encodeURIComponent(id)}`);
      storeQuestionDetail(id, q);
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
  const missing: string[] = [];

  for (const id of uniqueIds) {
    const l1 = l1GetEntry<Question>(`q:${id}`);
    if (l1) continue;
    const l2 = await idbGet<Question>(`q:${id}`);
    if (l2) {
      l1Set(`q:${id}`, l2);
    } else {
      missing.push(id);
    }
  }

  if (missing.length > 0) {
    const res = await apiRequest<{ items: Question[] }>(
      `/questions?ids=${encodeURIComponent(missing.join(','))}`
    );
    for (const q of res?.items || []) {
      storeQuestionDetail(q.id, q);
      if (q.slug) storeQuestionDetail(q.slug, q);
    }
  }

  return uniqueIds
    .map((id) => getCachedQuestionDetail(id))
    .filter((q): q is Question => Boolean(q));
}

// ---------- Predictive Tab Data Prefetchers (for Hover / Idle Warmup) ----------
export function prefetchTabData(tab: string): void {
  const token = getToken();
  if (!token || isTokenExpired(token)) return;

  switch (tab) {
    case 'leaderboard':
      void fetchTabSWR('leaderboard', () => apiRequest('/leaderboard'), { freshMs: 20_000 }).catch(
        () => {}
      );
      break;
    case 'progress':
      void fetchTabSWR(
        'progress-analytics',
        async () => {
          const [analyticsRes, boardRes] = await Promise.allSettled([
            apiRequest('/progress/analytics'),
            apiRequest('/leaderboard')
          ]);
          return {
            analytics: analyticsRes.status === 'fulfilled' ? analyticsRes.value : null,
            board: boardRes.status === 'fulfilled' ? boardRes.value : null
          };
        },
        { freshMs: 20_000 }
      ).catch(() => {});
      break;
    case 'submissions':
      void fetchTabSWR('submissions', () => apiRequest('/submissions'), { freshMs: 20_000 }).catch(
        () => {}
      );
      break;
    case 'discuss':
      void fetchTabSWR('discussions', () => apiRequest('/discussions'), { freshMs: 20_000 }).catch(
        () => {}
      );
      break;
    case 'contribute':
      void fetchTabSWR('contributions', () => apiRequest('/contributions'), {
        freshMs: 30_000
      }).catch(() => {});
      break;
    default:
      // Intentionally do NOT cache student-exam / proctored-exam / live-monitor
      break;
  }
}
