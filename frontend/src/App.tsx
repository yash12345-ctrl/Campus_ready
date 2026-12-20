import React, { useState, useEffect } from 'react';
import { User } from './types';
import { apiRequest, getToken, clearToken } from './api/client';

import { Login } from './login/Login';
import { StudentPortal } from './student-portal/StudentPortal';
import { FacultyPortal } from './faculty-portal/FacultyPortal';
import { RobotMaze } from './robot-maze/RobotMaze';
import { ProctoredExam } from './proctored-exam/ProctoredExam';
import { LiveExamMonitor } from './live-exam-monitor/LiveExamMonitor';

export const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [globalView, setGlobalView] = useState<'default' | 'maze' | 'exam' | 'monitor'>('default');
  const [activeExamId, setActiveExamId] = useState<number | null>(null);

  useEffect(() => {
    async function checkAuth() {
      const token = getToken();
      if (!token) {
        setLoading(false);
        return;
      }
      try {
        const me = await apiRequest<User>('/me');
        setUser(me);
      } catch (err) {
        clearToken();
      } finally {
        setLoading(false);
      }
    }
    checkAuth();
  }, []);

  const handleLogout = () => {
    clearToken();
    setUser(null);
    setGlobalView('default');
    setActiveExamId(null);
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
    return <Login onLoginSuccess={(u) => setUser(u)} />;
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
      onUserUpdated={setUser}
      onLogout={handleLogout}
      onNavigateGlobal={handleNavigateGlobal}
    />
  );
};

export default App;
