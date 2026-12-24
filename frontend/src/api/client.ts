import { User } from '../types';

export const API_BASE = '/api';
export const TOKEN_STORAGE_KEY = 'cq_token';
export const USER_STORAGE_KEY = 'cq_user';
export const SESSION_EXPIRED_EVENT = 'cr:session-expired';

// Refresh sliding token when fewer than 24 hours remain
const REFRESH_THRESHOLD_SEC = 24 * 60 * 60;

export class ApiError extends Error {
  status: number;
  code?: string;
  isAuthError: boolean;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.isAuthError = status === 401;
  }
}

export function getToken(): string | null {
  try {
    const persistent = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (persistent) return persistent;

    // Seamless one-time migration from legacy sessionStorage
    const legacy = sessionStorage.getItem(TOKEN_STORAGE_KEY);
    if (legacy) {
      localStorage.setItem(TOKEN_STORAGE_KEY, legacy);
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
      return legacy;
    }
  } catch {
    // Fallback if storage is restricted
    try {
      return sessionStorage.getItem(TOKEN_STORAGE_KEY);
    } catch {
      return null;
    }
  }
  return null;
}

export function setToken(token: string) {
  try {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    try {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }
}

export function getCachedUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

export function setCachedUser(user: User | null) {
  try {
    if (user) {
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(USER_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function clearToken() {
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
    // Clear any cached dashboard payloads scoped to the previous user
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith('cq_cache:')) {
        localStorage.removeItem(k);
      }
    }
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    sessionStorage.removeItem(USER_STORAGE_KEY);
    if (typeof indexedDB !== 'undefined') {
      try {
        const req = indexedDB.open('campusready_l2_v1', 1);
        req.onsuccess = () => {
          const db = req.result;
          try {
            if (db.objectStoreNames.contains('entries')) {
              db.transaction('entries', 'readwrite').objectStore('entries').clear();
            }
          } catch {
            // Ignore
          } finally {
            db.close();
          }
        };
      } catch {
        // Ignore IDB clear errors
      }
    }
  } catch {
    // Ignore
  }
}

/**
 * Decode JWT payload `exp` (in epoch seconds) without external libraries.
 */
export function getTokenExp(token: string | null): number | null {
  if (!token) return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    return typeof payload?.exp === 'number' ? payload.exp : null;
  } catch {
    return null;
  }
}

export function isTokenExpired(token: string | null, bufferSec = 30): boolean {
  const exp = getTokenExp(token);
  if (exp === null) return false;
  return Date.now() / 1000 >= exp - bufferSec;
}

function notifySessionExpired(message: string) {
  window.dispatchEvent(
    new CustomEvent(SESSION_EXPIRED_EVENT, {
      detail: { message }
    })
  );
}

let refreshInFlight: Promise<boolean> | null = null;

/**
 * Silently refreshes the JWT if it is approaching expiration (or when forced).
 * Never throws; returns true if refreshed or still fresh, false if unauthorized.
 */
export async function refreshSessionIfNeeded(force = false): Promise<boolean> {
  const token = getToken();
  if (!token) return false;

  if (isTokenExpired(token, 5)) {
    clearToken();
    notifySessionExpired('Your session has expired. Please sign in again.');
    return false;
  }

  const exp = getTokenExp(token);
  const nowSec = Date.now() / 1000;
  if (!force && exp !== null && exp - nowSec > REFRESH_THRESHOLD_SEC) {
    return true;
  }

  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const response = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      });

      if (response.status === 401) {
        const data = await response.json().catch(() => null);
        clearToken();
        notifySessionExpired(
          data?.error || 'Your session has expired. Please sign in again.'
        );
        return false;
      }

      // Gracefully ignore 404 if backend hasn't restarted yet with /auth/refresh
      if (!response.ok) return true;

      const data = await response.json().catch(() => null);
      if (data?.token) {
        setToken(data.token);
      }
      if (data?.user) {
        setCachedUser(data.user);
      }
      return true;
    } catch {
      // Transient network error — keep current session intact
      return true;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export async function apiRequest<T = any>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {})
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers
  });

  const data = await response.json().catch(() => null);

  if (response.status === 401 && endpoint !== '/auth/login' && endpoint !== '/auth/register') {
    const message = data?.error || 'Your session has expired. Please sign in again.';
    if (token) {
      clearToken();
      notifySessionExpired(message);
    }
    throw new ApiError(message, 401, data?.code || 'SESSION_EXPIRED');
  }

  if (!response.ok) {
    throw new ApiError(
      data?.error || `Request failed with status ${response.status}`,
      response.status,
      data?.code
    );
  }

  return data as T;
}
