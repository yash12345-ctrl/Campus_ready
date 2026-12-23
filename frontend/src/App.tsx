import React, { useState, useEffect, useCallback } from 'react';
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

import { Login } from './login/Login';
import { StudentPortal } from './student-portal/StudentPortal';
import { FacultyPortal } from './faculty-portal/FacultyPortal';
import { RobotMaze } from './robot-maze/RobotMaze';
import { ProctoredExam } from './proctored-exam/ProctoredExam';
import { LiveExamMonitor } from './live-exam-monitor/LiveExamMonitor';

const SESSION_REFRESH_INTERVAL_MS = 30 * 60 * 1000; // Check sliding refresh every 30 min

export const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [globalView, setGlobalView] = useState<'default' | 'maze' | 'exam' | 'monitor'>('default');
  const [activeExamId, setActiveExamId] = useState<number | null>(null);

  const resetToLogin = useCallback((notice: string | null = null) => {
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
      const me = await apiRequest<User>('/me');
      setUser(me);
      setCachedUser(me);
      setSessionNotice(null);
      // Extend sliding session in background if approaching expiry
      void refreshSessionIfNeeded(false);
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

  // Initial auth check on app boot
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
    return (
      <div style={{ height: '100vh', display: 'grid', placeItems: 'center', background: 'var(--paper)' }}>
        <p style={{ color: 'var(--muted)', fontWeight: 600 }}>Loading CampusReady Platform...</p>
      </div>
    );
  }

  if (!user) {
    return <Login initialNotice={sessionNotice} onLoginSuccess={handleLoginSuccess} />;
  }

  // Global special views
  if (globalView === 'maze') {
    return <RobotMaze onBack={() => setGlobalView('default')} />;
  }

  if (globalView === 'exam' && activeExamId !== null) {
    return <ProctoredExam examId={activeExamId} onExit={() => setGlobalView('default')} />;
  }

  if (globalView === 'monitor' && activeExamId !== null) {
    return <LiveExamMonitor examId={activeExamId} onBack={() => setGlobalView('default')} />;
  }

  // Role based dashboards
  if (user.role === 'faculty') {
    return (
      <FacultyPortal
        user={user}
        onLogout={handleLogout}
        onMonitorExam={(examId) => {
          setActiveExamId(examId);
          setGlobalView('monitor');
        }}
      />
    );
  }

  return (
    <StudentPortal
      user={user}
      onUserUpdated={handleUserUpdated}
      onLogout={handleLogout}
      onNavigateGlobal={handleNavigateGlobal}
    />
  );
};

export default App;
