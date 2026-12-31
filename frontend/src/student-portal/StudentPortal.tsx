import React, { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import './StudentPortal.css';
import { User, Progress, Topic, Question, Track, DailyStatus, Exam } from '../types';
import { apiRequest } from '../api/client';
import {
  fetchStudentBootstrap,
  hydrateL1FromL2,
  invalidateStudentDynamicCaches,
  readStudentBootstrapCache,
  writeStudentBootstrapCache,
  StudentBootstrapLeaderboard
} from '../api/cache';
import { preloadTab, scheduleIdleChunkPreload, tabLoaders } from './tabPreload';

import { TopBar } from '../top-bar';
import { SideBar } from '../side-bar/SideBar';
import { HomeDashboard } from './home-dashboard/HomeDashboard';
import { MobileNav } from './mobile-nav/MobileNav';
import { DesktopRequiredModal } from '../pop-up';

const MyCourses = lazy(() =>
  tabLoaders.courses().then((m) => ({ default: m.MyCourses }))
);
const StudentLabs = lazy(() =>
  tabLoaders.labs().then((m) => ({ default: m.StudentLabs }))
);
const StudentProjects = lazy(() =>
  tabLoaders.projects().then((m) => ({ default: m.StudentProjects }))
);
const StudentMarksCertificates = lazy(() =>
  tabLoaders['marks-certificates']().then((m) => ({ default: m.StudentMarksCertificates }))
);
const StudentVideos = lazy(() =>
  tabLoaders.videos().then((m) => ({ default: m.StudentVideos }))
);
const Practice = lazy(() => tabLoaders['practice-topics']().then((m) => ({ default: m.Practice })));
const ProblemSolving = lazy(() =>
  tabLoaders['problem-solving']().then((m) => ({ default: m.ProblemSolving }))
);
const InterviewPrep = lazy(() =>
  tabLoaders['interview-prep']().then((m) => ({ default: m.InterviewPrep }))
);
const MockInterview = lazy(() =>
  tabLoaders['mock-interview']().then((m) => ({ default: m.MockInterview }))
);
const Playground = lazy(() =>
  tabLoaders.playground().then((m) => ({ default: m.Playground }))
);
const Leaderboard = lazy(() =>
  tabLoaders.leaderboard().then((m) => ({ default: m.Leaderboard }))
);
const StudentExam = lazy(() =>
  tabLoaders['student-exam']().then((m) => ({ default: m.StudentExam }))
);
const StudentRemedial = lazy(() =>
  tabLoaders.remedial().then((m) => ({ default: m.StudentRemedial }))
);
const StudentSprintGames = lazy(() =>
  tabLoaders['sprints-games']().then((m) => ({ default: m.StudentSprintGames }))
);
const MyProgress = lazy(() =>
  tabLoaders.progress().then((m) => ({ default: m.MyProgress }))
);
const MySubmissions = lazy(() =>
  tabLoaders.submissions().then((m) => ({ default: m.MySubmissions }))
);
const Discuss = lazy(() => tabLoaders.discuss().then((m) => ({ default: m.Discuss })));
const Contribute = lazy(() =>
  tabLoaders.contribute().then((m) => ({ default: m.Contribute }))
);
const AccountSettings = lazy(() =>
  tabLoaders.settings().then((m) => ({ default: m.AccountSettings }))
);

interface StudentPortalProps {
  user: User;
  onUserUpdated?: (user: User) => void;
  onLogout: () => void;
  onNavigateGlobal: (view: string, arg?: any) => void;
}

const BANK_STALE_MS = 30000; // Avoid redundant /bank fetches within 30s
const BANK_POLL_MS = 120000; // Poll for newly published faculty questions every 2 min

const TabLoader: React.FC = () => (
  <div className="cr-skel-page" aria-label="Loading section">
    <div className="cr-skel cr-skel-hero" style={{ height: '92px' }} />
    <div className="cr-skel-kpis">
      <div className="cr-skel cr-skel-kpi" />
      <div className="cr-skel cr-skel-kpi" />
      <div className="cr-skel cr-skel-kpi" />
      <div className="cr-skel cr-skel-kpi" />
    </div>
    <div className="cr-skel-card">
      {[0, 1, 2, 3, 4].map((k) => (
        <div key={k} className="cr-skel-row">
          <span className="cr-skel cr-skel-avatar" />
          <div className="cr-skel-stack">
            <span className="cr-skel cr-skel-line" style={{ width: `${55 + (k % 3) * 12}%` }} />
            <span className="cr-skel cr-skel-line-sm" />
          </div>
          <span className="cr-skel cr-skel-pill" />
        </div>
      ))}
    </div>
  </div>
);

export const StudentPortal: React.FC<StudentPortalProps> = ({
  user,
  onUserUpdated,
  onLogout,
  onNavigateGlobal
}) => {
  const initialCacheRef = useRef(readStudentBootstrapCache(user));
  const initialCache = initialCacheRef.current;

  const [activeTab, setActiveTab] = useState<string>('home');
  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(null);
  const [initialLoading, setInitialLoading] = useState<boolean>(() => !initialCache);
  const [progress, setProgress] = useState<Progress>(
    () =>
      initialCache?.progress || {
        xp: 0,
        completed: [],
        attempts: 0,
        streak: 0,
        best_streak: 0
      }
  );
  const [topics, setTopics] = useState<Topic[]>(() => initialCache?.topics || []);
  const [tracks, setTracks] = useState<Track[]>(() => initialCache?.tracks || []);
  const [questions, setQuestions] = useState<Question[]>(() => initialCache?.items || []);
  const [dailyId, setDailyId] = useState<string>(() => initialCache?.daily || '');
  const [dailyStatus, setDailyStatus] = useState<DailyStatus | null>(
    () => initialCache?.dailyStatus || null
  );
  const [leaderboard, setLeaderboard] = useState<StudentBootstrapLeaderboard | null>(
    () => initialCache?.leaderboard || null
  );
  const [upcomingExams, setUpcomingExams] = useState<Exam[] | null>(
    () => initialCache?.exams || null
  );
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(null);
  const [desktopNotice, setDesktopNotice] = useState<{ label: string; desc?: string } | null>(null);

  const bankInFlightRef = useRef<Promise<void> | null>(null);
  const lastBankFetchRef = useRef<number>(0);
  const hasMountedRef = useRef<boolean>(false);

  const persistSnapshot = useCallback(
    (patch: Partial<{
      progress: Progress;
      tracks: Track[];
      topics: Topic[];
      items: Question[];
      daily: string;
      dailyStatus: DailyStatus | null;
      leaderboard: StudentBootstrapLeaderboard | undefined;
      exams: Exam[] | undefined;
    }>) => {
      const prev = readStudentBootstrapCache(user);
      writeStudentBootstrapCache(user, {
        user,
        progress: patch.progress ?? prev?.progress ?? progress,
        tracks: patch.tracks ?? prev?.tracks ?? tracks,
        topics: patch.topics ?? prev?.topics ?? topics,
        items: patch.items ?? prev?.items ?? questions,
        summary: true,
        daily: patch.daily ?? prev?.daily ?? dailyId,
        dailyStatus:
          patch.dailyStatus !== undefined ? patch.dailyStatus : (prev?.dailyStatus ?? dailyStatus),
        leaderboard: patch.leaderboard ?? prev?.leaderboard ?? leaderboard ?? undefined,
        exams: patch.exams ?? prev?.exams ?? upcomingExams ?? undefined
      });
    },
    [user, progress, tracks, topics, questions, dailyId, dailyStatus, leaderboard, upcomingExams]
  );

  const refreshBank = useCallback(async (force = false) => {
    const now = Date.now();
    if (!force && now - lastBankFetchRef.current < BANK_STALE_MS) {
      return;
    }
    if (bankInFlightRef.current) {
      return bankInFlightRef.current;
    }

    const req = (async () => {
      try {
        const bankRes = await apiRequest<{
          tracks: Track[];
          topics: Topic[];
          items: Question[];
          daily: string;
          dailyStatus?: DailyStatus;
        }>('/bank?summary=1');
        lastBankFetchRef.current = Date.now();
        if (bankRes?.tracks) setTracks(bankRes.tracks);
        if (bankRes?.topics) setTopics(bankRes.topics);
        if (bankRes?.items) setQuestions(bankRes.items);
        if (bankRes?.daily) setDailyId(bankRes.daily);
        if (bankRes?.dailyStatus) setDailyStatus(bankRes.dailyStatus);

        const prev = readStudentBootstrapCache(user);
        if (bankRes?.items) {
          writeStudentBootstrapCache(user, {
            user,
            progress: prev?.progress || {
              xp: 0,
              completed: [],
              attempts: 0,
              streak: 0,
              best_streak: 0
            },
            tracks: bankRes.tracks || prev?.tracks || [],
            topics: bankRes.topics || prev?.topics || [],
            items: bankRes.items,
            summary: true,
            daily: bankRes.daily || prev?.daily || '',
            dailyStatus: bankRes.dailyStatus ?? prev?.dailyStatus ?? null,
            leaderboard: prev?.leaderboard,
            exams: prev?.exams
          });
        }
      } catch (err) {
        console.error('Failed to refresh question bank:', err);
      } finally {
        bankInFlightRef.current = null;
      }
    })();

    bankInFlightRef.current = req;
    return req;
  }, [user]);

  useEffect(() => {
    let active = true;
    // Hydrate L1 RAM from L2 IndexedDB and schedule idle chunk preload so tab switches are instant
    hydrateL1FromL2(user);
    const cancelIdlePreload = scheduleIdleChunkPreload();

    // Single bootstrap round-trip (joins the prefetch started in App.tsx with zero duplicate request)
    async function loadInitial() {
      try {
        const boot = await fetchStudentBootstrap(false);
        if (!active || !boot) return;
        lastBankFetchRef.current = Date.now();
        if (boot.user && onUserUpdated) onUserUpdated(boot.user);
        if (boot.progress) setProgress(boot.progress);
        if (boot.tracks) setTracks(boot.tracks);
        if (boot.topics) setTopics(boot.topics);
        if (boot.items) setQuestions(boot.items);
        if (boot.daily) setDailyId(boot.daily);
        if (boot.dailyStatus !== undefined) setDailyStatus(boot.dailyStatus || null);
        if (boot.leaderboard) setLeaderboard(boot.leaderboard);
        if (boot.exams) setUpcomingExams(boot.exams);
      } catch (err) {
        console.error('Failed to bootstrap student portal:', err);
      } finally {
        if (active) setInitialLoading(false);
      }
    }
    void loadInitial();

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshBank(false);
      }
    };
    const onFocus = () => {
      void refreshBank(false);
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);

    // Refresh question bank every 2 min while visible
    const bankInterval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshBank(true);
      }
    }, BANK_POLL_MS);

    // Pulse heartbeat every 60s
    const pulseInterval = setInterval(() => {
      apiRequest('/pulse', { method: 'POST' }).catch(() => {});
    }, 60000);

    return () => {
      active = false;
      cancelIdlePreload();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(bankInterval);
      clearInterval(pulseInterval);
    };
  }, [refreshBank, onUserUpdated, user]);

  // On subsequent tab switches (skip initial mount), refresh bank only if stale
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    if (activeTab !== 'problem-solving') {
      void refreshBank(false);
    }
  }, [activeTab, refreshBank]);

  const isMobileViewport = () => typeof window !== 'undefined' && window.innerWidth <= 768;

  const handleSelectQuestion = (qid: string) => {
    const q = questions.find((item) => item.id === qid);
    if (isMobileViewport() && q?.type === 'code') {
      setDesktopNotice({ label: q.title });
      return;
    }
    setActiveQuestionId(qid);
    setActiveTab('problem-solving');
  };

  const handleSelectTopic = (tid: string | null) => {
    setSelectedTopicId(tid);
    setActiveTab('practice-topics');
  };

  const handleSolvedSuccess = (awarded: number, updatedProgress?: Progress, dailyBonus?: number) => {
    const nextProgress: Progress = updatedProgress
      ? updatedProgress
      : {
          ...progress,
          xp: progress.xp + awarded,
          completed:
            activeQuestionId && !progress.completed.includes(activeQuestionId)
              ? [...progress.completed, activeQuestionId]
              : progress.completed
        };

    setProgress(nextProgress);

    let nextDailyStatus = dailyStatus;
    if (dailyBonus && dailyBonus > 0 && dailyStatus) {
      nextDailyStatus = {
        ...dailyStatus,
        completedToday: true,
        streak: updatedProgress?.streak ?? dailyStatus.streak + 1,
        weekHistory: dailyStatus.weekHistory.map((d) =>
          d.isToday ? { ...d, completed: true } : d
        )
      };
      setDailyStatus(nextDailyStatus);
    }

    persistSnapshot({ progress: nextProgress, dailyStatus: nextDailyStatus });
    invalidateStudentDynamicCaches();
  };

  const handleNavigateTab = (tab: string, resetTopic = false) => {
    if (isMobileViewport() && tab === 'mock-interview') {
      setDesktopNotice({
        label: 'Timed Mock Interview (30 min)',
        desc: 'Mock interviews include coding challenges and fullscreen proctoring. Please open CampusReady on a laptop or desktop computer to take a mock interview.'
      });
      return;
    }
    setActiveTab(tab);
    setActiveQuestionId(null);
    if (resetTopic) {
      setSelectedTopicId(null);
    }
  };

  const isExamFocusMode =
    activeTab === 'problem-solving' || activeTab === 'mock-interview' || activeTab === 'playground';

  return (
    <div className={`student-portal-wrapper ${isExamFocusMode ? '' : 'has-mobile-nav'}`}>
      {!isExamFocusMode && (
        <TopBar
          user={user}
          progress={progress}
          activeTab={activeTab}
          activeQuestionId={activeQuestionId}
          selectedTopicId={selectedTopicId}
          questions={questions}
          onNavigateTab={handleNavigateTab}
          onPrefetchTab={preloadTab}
          onSelectQuestion={handleSelectQuestion}
          onNavigateGlobal={onNavigateGlobal}
          onLogout={onLogout}
        />
      )}

      {/* Main Body: Left Sidebar + Center/Right Content */}
      <div className={`student-portal-body ${isExamFocusMode ? 'focus-mode' : ''}`}>
        {!isExamFocusMode && (
          <SideBar
            activeTab={activeTab}
            selectedCourseId={selectedCourseId}
            onNavigateTab={(tab) => {
              if (tab === 'courses') setSelectedCourseId(null);
              handleNavigateTab(tab);
            }}
            onSelectCourse={(courseId) => {
              setSelectedCourseId(courseId);
              handleNavigateTab('courses');
            }}
            onPrefetchTab={preloadTab}
            user={user}
            progress={progress}
            onLogout={onLogout}
          />
        )}

        <main
          className={`student-portal-main ${
            activeTab === 'problem-solving' || activeTab === 'playground' ? 'solver-fullscreen' : ''
          }`}
        >
          {activeTab === 'home' && (
            <HomeDashboard
              user={user}
              progress={progress}
              topics={topics}
              questions={questions}
              tracks={tracks}
              dailyQuestion={questions.find((q) => q.id === dailyId)}
              dailyStatus={dailyStatus}
              initialLoading={initialLoading}
              initialLeaderboard={leaderboard}
              initialExams={upcomingExams}
              onSelectTopic={handleSelectTopic}
              onSelectQuestion={handleSelectQuestion}
              onNavigate={(tab) => handleNavigateTab(tab)}
            />
          )}

          <Suspense fallback={<TabLoader />}>
            {activeTab === 'practice-topics' && (
              <Practice
                topics={topics}
                questions={questions}
                progress={progress}
                selectedTopicId={selectedTopicId}
                onSelectTopic={setSelectedTopicId}
                onSelectQuestion={handleSelectQuestion}
              />
            )}

            {activeTab === 'problem-solving' && activeQuestionId && (
              <ProblemSolving
                questionId={activeQuestionId}
                questions={questions}
                onSelectQuestion={handleSelectQuestion}
                onBack={() => setActiveTab('practice-topics')}
                onBackHome={() => {
                  setActiveTab('home');
                  setActiveQuestionId(null);
                }}
                onSolvedSuccess={handleSolvedSuccess}
              />
            )}

            {activeTab === 'interview-prep' && (
              <InterviewPrep
                questions={questions}
                progress={progress}
                topics={topics}
                onStartMock={() => handleNavigateTab('mock-interview')}
                onSelectQuestion={handleSelectQuestion}
              />
            )}

            {activeTab === 'mock-interview' && (
              <MockInterview
                questions={questions.filter((q) => q.interview)}
                onFinish={() => setActiveTab('interview-prep')}
                onBackHome={() => setActiveTab('home')}
              />
            )}

            {activeTab === 'playground' && <Playground onBack={() => handleNavigateTab('home')} />}

            {activeTab === 'progress' && (
              <MyProgress
                user={user}
                progress={progress}
                topics={topics}
                questions={questions}
                onProgressUpdated={setProgress}
                onSelectTopic={handleSelectTopic}
                onSelectQuestion={handleSelectQuestion}
                onNavigateTab={(tab) => handleNavigateTab(tab)}
                onOpenMaze={() => onNavigateGlobal('maze')}
              />
            )}

            {activeTab === 'submissions' && (
              <MySubmissions
                progress={progress}
                questions={questions}
                topics={topics}
                onSelectQuestion={handleSelectQuestion}
                onOpenMaze={() => onNavigateGlobal('maze')}
                onOpenPlayground={() => handleNavigateTab('playground')}
                onNavigateTab={(tab) => handleNavigateTab(tab)}
              />
            )}

            {activeTab === 'discuss' && (
              <Discuss topics={topics} onSelectTopic={handleSelectTopic} />
            )}

            {activeTab === 'contribute' && <Contribute topics={topics} />}

            {activeTab === 'settings' && (
              <AccountSettings user={user} onUserUpdated={onUserUpdated} onLogout={onLogout} />
            )}

            {activeTab === 'leaderboard' && <Leaderboard currentRegNo={user.reg_no} />}

            {activeTab === 'courses' && (
              <MyCourses
                topics={topics}
                initialCourseId={selectedCourseId}
                onCourseSelectionChange={setSelectedCourseId}
                onOpenMaze={() => onNavigateGlobal('maze')}
                onSelectTopic={handleSelectTopic}
                onOpenPractice={() => handleNavigateTab('practice-topics')}
                onEnterExam={(examId) => onNavigateGlobal('exam', examId)}
              />
            )}

            {activeTab === 'labs' && (
              <StudentLabs onSelectQuestion={handleSelectQuestion} />
            )}

            {activeTab === 'projects' && <StudentProjects />}

            {activeTab === 'marks-certificates' && <StudentMarksCertificates />}

            {activeTab === 'videos' && <StudentVideos />}

            {activeTab === 'student-exam' && (
              <StudentExam onEnterExam={(examId) => onNavigateGlobal('exam', examId)} />
            )}

            {activeTab === 'remedial' && <StudentRemedial />}
            {activeTab === 'sprints-games' && <StudentSprintGames />}
          </Suspense>
        </main>
      </div>

      {!isExamFocusMode && (
        <MobileNav
          user={user}
          progress={progress}
          activeTab={activeTab}
          onNavigateTab={handleNavigateTab}
          onPrefetchTab={preloadTab}
          onNavigateGlobal={onNavigateGlobal}
          onLogout={onLogout}
        />
      )}

      <DesktopRequiredModal
        isOpen={Boolean(desktopNotice)}
        itemLabel={desktopNotice?.label}
        description={desktopNotice?.desc}
        onClose={() => setDesktopNotice(null)}
      />
    </div>
  );
};
