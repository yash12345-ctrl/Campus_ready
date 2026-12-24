import React, { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { User } from './types';
import {
  apiRequest,
  ApiError,
  getToken,
  clearToken,
  getCachedUser,
  setCachedUser,
  isTokenExpired,
  refreshSessionIfNeeded,
  SESSION_EXPIRED_EVENT,
  TOKEN_STORAGE_KEY
} from './api/client';
import {
  fetchStudentBootstrap,
  prefetchStudentBootstrap,
  resetRuntimeCaches
} from './api/cache';
import { Login } from './login/Login';
import { StudentPortal } from './student-portal/StudentPortal';

const FacultyPortal = lazy(() =>
  import('./faculty-portal/FacultyPortal').then((m) => ({ default: m.FacultyPortal }))
);
const RobotMaze = lazy(() =>
  import('./robot-maze/RobotMaze').then((m) => ({ default: m.RobotMaze }))
);
const ProctoredExam = lazy(() =>
  import('./proctored-exam/ProctoredExam').then((m) => ({ default: m.ProctoredExam }))
);
const LiveExamMonitor = lazy(() =>
  import('./live-exam-monitor/LiveExamMonitor').then((m) => ({ default: m.LiveExamMonitor }))
);

// Kick off student bootstrap fetch immediately on page load before React finishes mounting
prefetchStudentBootstrap();

const SESSION_REFRESH_INTERVAL_MS = 30 * 60 * 1000; // Check sliding refresh every 30 min

const PageFallback: React.FC = () => (
  <div className="cr-skel-page" aria-label="Loading workspace">
    <div className="cr-skel cr-skel-hero" />
    <div className="cr-skel-kpis">
      <div className="cr-skel cr-skel-kpi" />
      <div className="cr-skel cr-skel-kpi" />
      <div className="cr-skel cr-skel-kpi" />
      <div className="cr-skel cr-skel-kpi" />
    </div>
    <div className="cr-skel-card">
      {[0, 1, 2, 3].map((k) => (
        <div key={k} className="cr-skel-row">
          <span className="cr-skel cr-skel-avatar" />
          <div className="cr-skel-stack">
            <span className="cr-skel cr-skel-line" style={{ width: '62%' }} />
            <span className="cr-skel cr-skel-line-sm" />
          </div>
          <span className="cr-skel cr-skel-pill" />
        </div>
      ))}
    </div>
  </div>
);

function readInitialCachedUser(): User | null {
  const token = getToken();
  if (!token || isTokenExpired(token)) return null;
  return getCachedUser();
}

export const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(readInitialCachedUser);
  const [loading, setLoading] = useState<boolean>(() => {
    const token = getToken();
    return Boolean(token && !isTokenExpired(token) && !readInitialCachedUser());
  });
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [globalView, setGlobalView] = useState<'default' | 'maze' | 'exam' | 'monitor'>('default');
  const [activeExamId, setActiveExamId] = useState<number | null>(null);

  const resetToLogin = useCallback((notice: string | null = null) => {
    resetRuntimeCaches();
    setUser(null);
    setGlobalView('default');
    setActiveExamId(null);
    setSessionNotice(notice);
  }, []);

  const syncCurrentUser = useCallback(async (isInitialBoot = false) => {
    const token = getToken();
    if (!token) {
      if (isInitialBoot) setLoading(false);
      return;
    }

    if (isTokenExpired(token)) {
      clearToken();
      resetToLogin('Your session has expired. Please sign in again.');
      if (isInitialBoot) setLoading(false);
      return;
    }

    try {
      const cached = getCachedUser();
      // For returning students on initial boot, reuse the single /student/bootstrap request instead of firing /me separately
      if (isInitialBoot && cached?.role === 'student') {
        const boot = await fetchStudentBootstrap(false);
        if (boot.user) {
          setUser(boot.user);
          setCachedUser(boot.user);
        }
        setSessionNotice(null);
        void refreshSessionIfNeeded(false);
      } else {
        const me = await apiRequest<User>('/me');
        setUser(me);
        setCachedUser(me);
        setSessionNotice(null);
        void refreshSessionIfNeeded(false);
      }
    } catch (err) {
      if (err instanceof ApiError && err.isAuthError) {
        clearToken();
        resetToLogin(err.message || 'Your session has expired. Please sign in again.');
      } else if (isInitialBoot) {
        // Transient network / server restart error: preserve session if cached user exists
        const cached = getCachedUser();
        if (cached) {
          setUser(cached);
        }
      }
    } finally {
      if (isInitialBoot) setLoading(false);
    }
  }, [resetToLogin]);

  // Initial auth verification on app boot (non-blocking when cached user exists)
  useEffect(() => {
    void syncCurrentUser(true);
  }, [syncCurrentUser]);

  // Global session-expired listener + multi-tab logout sync
  useEffect(() => {
    const onSessionExpired = (e: Event) => {
      const detail = (e as CustomEvent<{ message?: string }>).detail;
      resetToLogin(detail?.message || 'Your session has expired. Please sign in again.');
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === TOKEN_STORAGE_KEY && !e.newValue) {
        resetToLogin('You were signed out in another tab.');
      }
    };

    window.addEventListener(SESSION_EXPIRED_EVENT, onSessionExpired);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SESSION_EXPIRED_EVENT, onSessionExpired);
      window.removeEventListener('storage', onStorage);
    };
  }, [resetToLogin]);

  // Keep active sessions alive & recover after temporary offline/sleep
  useEffect(() => {
    if (!user) return;

    const refreshInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshSessionIfNeeded(false);
      }
    }, SESSION_REFRESH_INTERVAL_MS);

    const onWake = () => {
      if (document.visibilityState === 'visible') {
        void refreshSessionIfNeeded(false);
      }
    };

    const onOnline = () => {
      void syncCurrentUser(false);
    };

    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('online', onOnline);
    return () => {
      window.clearInterval(refreshInterval);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('online', onOnline);
    };
  }, [user, syncCurrentUser]);

  const handleLoginSuccess = (u: User) => {
    setCachedUser(u);
    setSessionNotice(null);
    setUser(u);
  };

  const handleUserUpdated = (u: User) => {
    setCachedUser(u);
    setUser(u);
  };

  const handleLogout = () => {
    clearToken();
    resetToLogin(null);
  };

  const handleNavigateGlobal = (view: string, arg?: any) => {
    if (view === 'maze') {
      setGlobalView('maze');
    } else if (view === 'exam') {
      setActiveExamId(arg);
      setGlobalView('exam');
    } else if (view === 'monitor') {
      setActiveExamId(arg);
      setGlobalView('monitor');
    } else {
      setGlobalView('default');
      setActiveExamId(null);
    }
  };

  if (loading) {
    return <PageFallback />;
  }

  let screen: React.ReactNode;

  if (!user) {
    screen = <Login initialNotice={sessionNotice} onLoginSuccess={handleLoginSuccess} />;
  } else if (globalView === 'maze') {
    screen = <RobotMaze onBack={() => setGlobalView('default')} />;
  } else if (globalView === 'exam' && activeExamId !== null) {
    screen = <ProctoredExam examId={activeExamId} onExit={() => setGlobalView('default')} />;
  } else if (globalView === 'monitor' && activeExamId !== null) {
    screen = <LiveExamMonitor examId={activeExamId} onBack={() => setGlobalView('default')} />;
  } else if (user.role === 'faculty') {
    screen = (
      <FacultyPortal
        user={user}
        onLogout={handleLogout}
        onMonitorExam={(examId) => {
          setActiveExamId(examId);
          setGlobalView('monitor');
        }}
      />
    );
  } else {
    screen = (
      <StudentPortal
        user={user}
        onUserUpdated={handleUserUpdated}
        onLogout={handleLogout}
        onNavigateGlobal={handleNavigateGlobal}
      />
    );
  }

  return <Suspense fallback={<PageFallback />}>{screen}</Suspense>;
};

export default App;
