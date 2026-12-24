import React, { useState, useEffect } from 'react';
import './FacultyPortal.css';
import { User } from '../types';
import { apiRequest } from '../api/client';
import { readFacultyCache, writeFacultyCache } from '../api/cache';

import { FacultyTopBar } from './faculty-topbar/FacultyTopBar';
import { FacultySideBar } from './faculty-sidebar/FacultySideBar';
import { StudentTab } from './student-tab/StudentTab';
import { PracticeTab } from './practice/PracticeTab';
import { ComingSoon } from '../coming-soon';

interface FacultyPortalProps {
  user: User;
  onLogout: () => void;
  onMonitorExam: (examId: number) => void;
}

export const FacultyPortal: React.FC<FacultyPortalProps> = ({
  user,
  onLogout
}) => {
  const [activeTab, setActiveTab] = useState('students');
  const [selectedClassId, setSelectedClassId] = useState<string>('all');
  const initialCache = readFacultyCache(user, 'all');
  const [classes, setClasses] = useState<any[]>(() => initialCache?.classes || []);
  const [overview, setOverview] = useState<any>(() => initialCache?.overview || null);
  const [initialLoading, setInitialLoading] = useState<boolean>(() => !initialCache?.overview);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    const cached = readFacultyCache(user, selectedClassId);
    if (cached) {
      if (Array.isArray(cached.classes)) setClasses(cached.classes);
      if (cached.overview) {
        setOverview(cached.overview);
        setInitialLoading(false);
      }
    }

    async function loadData() {
      try {
        const [clsList, ov] = await Promise.all([
          apiRequest('/faculty/classes'),
          apiRequest(`/faculty/overview?class=${selectedClassId === 'all' ? 'all' : selectedClassId}`)
        ]);
        if (!active) return;
        const safeClasses = Array.isArray(clsList) ? clsList : [];
        setClasses(safeClasses);
        setOverview(ov);
        writeFacultyCache(user, selectedClassId, { classes: safeClasses, overview: ov });
      } catch (err) {
        console.error(err);
      } finally {
        if (active) setInitialLoading(false);
      }
    }
    void loadData();
    return () => {
      active = false;
    };
  }, [selectedClassId, user, refreshKey]);

  const students = overview?.students || [];

  return (
    <div className="faculty-portal-wrapper">
      <FacultyTopBar
        user={user}
        onSelectTab={setActiveTab}
        classes={classes}
        selectedClassId={selectedClassId}
        onSelectClass={setSelectedClassId}
        onLogout={onLogout}
      />

      <div className="faculty-portal-body">
        <FacultySideBar
          user={user}
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          studentCount={students.length}
          onLogout={onLogout}
        />

        <main className="faculty-portal-main">
          {initialLoading && !overview && (activeTab === 'students' || activeTab === 'practice') ? (
            <div className="cr-skel-page" aria-label="Loading faculty portal">
              <div className="cr-skel cr-skel-hero" style={{ height: '90px' }} />
              <div className="cr-skel-kpis">
                <div className="cr-skel cr-skel-kpi" />
                <div className="cr-skel cr-skel-kpi" />
                <div className="cr-skel cr-skel-kpi" />
                <div className="cr-skel cr-skel-kpi" />
              </div>
              <div className="cr-skel-card">
                {[0, 1, 2, 3, 4, 5].map((k) => (
                  <div key={k} className="cr-skel-row">
                    <span className="cr-skel cr-skel-avatar" />
                    <div className="cr-skel-stack">
                      <span className="cr-skel cr-skel-line" style={{ width: `${55 + (k % 3) * 14}%` }} />
                      <span className="cr-skel cr-skel-line-sm" />
                    </div>
                    <span className="cr-skel cr-skel-pill" />
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'students' && (
                <StudentTab
                  students={students}
                  onRefresh={() => setRefreshKey((k) => k + 1)}
                />
              )}
              {activeTab === 'exams' && (
                <ComingSoon
                  title="Proctored Examinations"
                  subtitle="This feature is coming soon and currently under development."
                  badge="Coming soon"
                  highlights={[]}
                  onBack={() => setActiveTab('students')}
                />
              )}
              {activeTab === 'practice' && (
                <PracticeTab
                  overview={overview}
                  onRefresh={() => setRefreshKey((k) => k + 1)}
                />
              )}
              {activeTab === 'questions' && (
                <ComingSoon
                  title="Custom Question Authoring"
                  subtitle="This feature is coming soon and currently under development."
                  badge="Coming soon"
                  highlights={[]}
                  onBack={() => setActiveTab('students')}
                />
              )}
              {activeTab === 'sections' && (
                <ComingSoon
                  title="Academic Sections"
                  subtitle="This feature is coming soon and currently under development."
                  badge="Coming soon"
                  highlights={[]}
                  onBack={() => setActiveTab('students')}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
};
