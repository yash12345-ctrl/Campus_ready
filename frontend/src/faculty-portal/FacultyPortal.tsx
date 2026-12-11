import React, { useState, useEffect } from 'react';
import './FacultyPortal.css';
import { User } from '../types';
import { apiRequest } from '../api/client';

import { FacultyTopBar } from './faculty-topbar/FacultyTopBar';
import { FacultySideBar } from './faculty-sidebar/FacultySideBar';
import { StudentTab } from './student-tab/StudentTab';
import { ExamTab } from './exam-tab/ExamTab';
import { PracticeTab } from './practice/PracticeTab';
import { QuestionTab } from './question/QuestionTab';
import { SectionTab } from './section/SectionTab';
import { FacultyTab } from './faculty-tab/FacultyTab';

interface FacultyPortalProps {
  user: User;
  onLogout: () => void;
  onMonitorExam: (examId: number) => void;
}

export const FacultyPortal: React.FC<FacultyPortalProps> = ({
  user,
  onLogout,
  onMonitorExam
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
          apiRequest(`/faculty/overview?class=${selectedClassId === 'all' ? (user.class_id || 1) : selectedClassId}`)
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
          {activeTab === 'students' && <StudentTab students={students} />}
          {activeTab === 'exams' && <ExamTab onMonitorExam={onMonitorExam} />}
          {activeTab === 'practice' && (
            <PracticeTab
              overview={overview}
              onRefresh={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {activeTab === 'questions' && <QuestionTab />}
          {activeTab === 'sections' && <SectionTab />}
          {activeTab === 'faculty' && <FacultyTab />}
        </main>
      </div>
    </div>
  );
};
