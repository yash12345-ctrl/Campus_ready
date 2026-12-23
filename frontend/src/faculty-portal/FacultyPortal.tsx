import React, { useState, useEffect } from 'react';
import './FacultyPortal.css';
import { User } from '../types';
import { apiRequest } from '../api/client';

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
  const [classes, setClasses] = useState<any[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>('all');
  const [overview, setOverview] = useState<any>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    async function loadData() {
      try {
        const [clsList, ov] = await Promise.all([
          apiRequest('/faculty/classes'),
          apiRequest(`/faculty/overview?class=${selectedClassId === 'all' ? 'all' : selectedClassId}`)
        ]);
        setClasses(Array.isArray(clsList) ? clsList : []);
        setOverview(ov);
      } catch (err) {
        console.error(err);
      }
    }
    loadData();
  }, [selectedClassId, user.class_id, refreshKey]);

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
        </main>
      </div>
    </div>
  );
};
