import React, { useState, useEffect } from 'react';
import './FacultyPortal.css';
import { User } from '../types';
import { apiRequest } from '../api/client';
import { readFacultyCache, writeFacultyCache } from '../api/cache';

import { FacultyTopBar } from './faculty-topbar/FacultyTopBar';
import { FacultySideBar } from './faculty-sidebar/FacultySideBar';
import { StudentTab } from './student-tab/StudentTab';
import { PracticeTab } from './practice/PracticeTab';
import { SectionTab } from './section/SectionTab';
import { CourseTab } from './courses/CourseTab';
import { AnnouncementTab } from './announcements/AnnouncementTab';
import { CodingProfilesTab } from './coding-profiles/CodingProfilesTab';
import { FacultyTab } from './faculty-tab/FacultyTab';
import { QuestionTab } from './question/QuestionTab';
import { VideosTab } from './content/VideosTab';
import { SyllabusTab } from './content/SyllabusTab';
import { ContributionsTab } from './content/ContributionsTab';
import { LabTab } from './lab/LabTab';
import { ProjectsTab } from './projects/ProjectsTab';
import { MarksCertificatesTab } from './marks-certificates/MarksCertificatesTab';
import { ExamTab } from './exam-tab/ExamTab';
import { RemedialTestsTab } from './remedial/RemedialTestsTab';
import { SprintGamesTab } from './sprints/SprintGamesTab';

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
                  classes={classes}
                  onRefresh={() => setRefreshKey((k) => k + 1)}
                />
              )}
              {activeTab === 'exams' && (
                <ExamTab
                  user={user}
                  classes={classes}
                  selectedClassId={selectedClassId}
                  onMonitorExam={onMonitorExam}
                />
              )}
              {activeTab === 'remedial' && (
                <RemedialTestsTab
                  user={user}
                  classes={classes}
                  selectedClassId={selectedClassId}
                />
              )}
              {activeTab === 'sprints-games' && (
                <SprintGamesTab
                  user={user}
                  classes={classes}
                  selectedClassId={selectedClassId}
                />
              )}
              {activeTab === 'practice' && (
                <PracticeTab
                  user={user}
                  classes={classes}
                  selectedClassId={selectedClassId}
                  overview={overview}
                  onRefresh={() => setRefreshKey((k) => k + 1)}
                />
              )}
              {activeTab === 'questions' && (
                <QuestionTab
                  user={user}
                  classes={classes}
                  selectedClassId={selectedClassId}
                />
              )}
              {activeTab === 'sections' && (
                <SectionTab
                  classes={classes}
                  onRefresh={() => setRefreshKey((k) => k + 1)}
                />
              )}
              {activeTab === 'courses' && (
                <CourseTab
                  classes={classes}
                  selectedClassId={selectedClassId}
                  onMonitorExam={onMonitorExam}
                  onRefresh={() => setRefreshKey((k) => k + 1)}
                />
              )}
              {activeTab === 'labs' && (
                <LabTab
                  user={user}
                  classes={classes}
                  selectedClassId={selectedClassId}
                />
              )}
              {activeTab === 'projects' && (
                <ProjectsTab
                  user={user}
                  classes={classes}
                  selectedClassId={selectedClassId}
                />
              )}
              {activeTab === 'marks-certificates' && (
                <MarksCertificatesTab
                  user={user}
                  classes={classes}
                  selectedClassId={selectedClassId}
                />
              )}
              {activeTab === 'announcements' && (
                <AnnouncementTab
                  user={user}
                  classes={classes}
                  selectedClassId={selectedClassId}
                />
              )}
              {activeTab === 'videos' && (
                <VideosTab
                  user={user}
                  classes={classes}
                  selectedClassId={selectedClassId}
                />
              )}
              {activeTab === 'syllabus' && (
                <SyllabusTab selectedClassId={selectedClassId} />
              )}
              {activeTab === 'contributions' && (
                <ContributionsTab />
              )}
              {activeTab === 'coding-profiles' && (
                <CodingProfilesTab selectedClassId={selectedClassId} />
              )}
              {activeTab === 'monitoring' && user.is_admin && (
                <FacultyTab classes={classes} />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
};
