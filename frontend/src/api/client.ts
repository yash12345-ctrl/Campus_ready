export const API_BASE = '/api';

export function getToken(): string | null {
  return sessionStorage.getItem('cq_token');
}

export function setToken(token: string) {
  sessionStorage.setItem('cq_token', token);
}

export function clearToken() {
  sessionStorage.removeItem('cq_token');
  sessionStorage.removeItem('cq_user');
  localStorage.removeItem('cq_token');
  localStorage.removeItem('cq_user');
}

export async function apiRequest<T = any>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {})
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers
  });

  if (response.status === 401 && endpoint !== '/auth/login') {
    clearToken();
    window.location.hash = '#/login';
    throw new Error('Session expired. Please log in again.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error || `Request failed with status ${response.status}`);
  }

  return data as T;
}
