import React, { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import './StudentPortal.css';
import { User, Progress, Topic, Question, Track, DailyStatus } from '../types';
import { apiRequest } from '../api/client';

import { TopBar } from '../top-bar';
import { SideBar } from '../side-bar/SideBar';
import { HomeDashboard } from './home-dashboard/HomeDashboard';
import { MobileNav } from './mobile-nav/MobileNav';
import { DesktopRequiredModal } from '../pop-up';

const Practice = lazy(() => import('../practice/Practice').then((m) => ({ default: m.Practice })));
const ProblemSolving = lazy(() =>
  import('./problem-solving/ProblemSolving').then((m) => ({ default: m.ProblemSolving }))
);
const InterviewPrep = lazy(() =>
  import('./interview-prep/InterviewPrep').then((m) => ({ default: m.InterviewPrep }))
);
const MockInterview = lazy(() =>
  import('./mock-interview/MockInterview').then((m) => ({ default: m.MockInterview }))
);
const Playground = lazy(() =>
  import('./playground/Playground').then((m) => ({ default: m.Playground }))
);
const Leaderboard = lazy(() =>
  import('./leaderboard/Leaderboard').then((m) => ({ default: m.Leaderboard }))
);
const StudentExam = lazy(() =>
  import('./student-exam/StudentExam').then((m) => ({ default: m.StudentExam }))
);
const MyProgress = lazy(() =>
  import('./my-progress/MyProgress').then((m) => ({ default: m.MyProgress }))
);
const MySubmissions = lazy(() =>
  import('./my-submissions/MySubmissions').then((m) => ({ default: m.MySubmissions }))
);
const Discuss = lazy(() => import('./discuss/Discuss').then((m) => ({ default: m.Discuss })));
const Contribute = lazy(() =>
  import('./contribute/Contribute').then((m) => ({ default: m.Contribute }))
);
const AccountSettings = lazy(() =>
  import('./settings/AccountSettings').then((m) => ({ default: m.AccountSettings }))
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
  <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: '14px' }}>
    Loading…
  </div>
);

export const StudentPortal: React.FC<StudentPortalProps> = ({
  user,
  onUserUpdated,
  onLogout,
  onNavigateGlobal
}) => {
  const [activeTab, setActiveTab] = useState<string>('home');
  const [progress, setProgress] = useState<Progress>({
    xp: 0,
    completed: [],
    attempts: 0,
    streak: 0,
    best_streak: 0
  });
  const [topics, setTopics] = useState<Topic[]>([]);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [dailyId, setDailyId] = useState<string>('');
  const [dailyStatus, setDailyStatus] = useState<DailyStatus | null>(null);
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(null);
  const [desktopNotice, setDesktopNotice] = useState<{ label: string; desc?: string } | null>(null);

  const bankInFlightRef = useRef<Promise<void> | null>(null);
  const lastBankFetchRef = useRef<number>(0);
  const hasMountedRef = useRef<boolean>(false);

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
        }>('/bank');
        lastBankFetchRef.current = Date.now();
        if (bankRes?.tracks) setTracks(bankRes.tracks);
        if (bankRes?.topics) setTopics(bankRes.topics);
        if (bankRes?.items) setQuestions(bankRes.items);
        if (bankRes?.daily) setDailyId(bankRes.daily);
        if (bankRes?.dailyStatus) setDailyStatus(bankRes.dailyStatus);
      } catch (err) {
        console.error('Failed to refresh question bank:', err);
      } finally {
        bankInFlightRef.current = null;
      }
    })();

    bankInFlightRef.current = req;
    return req;
  }, []);

  useEffect(() => {
    // Load progress and question bank in parallel (single initial fetch, no waterfall)
    async function loadInitial() {
      const [progRes] = await Promise.all([
        apiRequest<Progress>('/progress').catch((err) => {
          console.error('Failed to load student progress:', err);
          return null;
        }),
        refreshBank(true)
      ]);
      if (progRes) setProgress(progRes);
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
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(bankInterval);
      clearInterval(pulseInterval);
    };
  }, [refreshBank]);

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
    if (updatedProgress) {
      setProgress(updatedProgress);
    } else {
      setProgress((prev) => ({
        ...prev,
        xp: prev.xp + awarded,
        completed: activeQuestionId && !prev.completed.includes(activeQuestionId)
          ? [...prev.completed, activeQuestionId]
          : prev.completed
      }));
    }

    if (dailyBonus && dailyBonus > 0) {
      setDailyStatus((prev) =>
        prev
          ? {
              ...prev,
              completedToday: true,
              streak: updatedProgress?.streak ?? prev.streak + 1,
              weekHistory: prev.weekHistory.map((d) =>
                d.isToday ? { ...d, completed: true } : d
              )
            }
          : prev
      );
    }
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
            onNavigateTab={(tab) => handleNavigateTab(tab)}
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

            {activeTab === 'student-exam' && (
              <StudentExam onEnterExam={(examId) => onNavigateGlobal('exam', examId)} />
            )}
          </Suspense>
        </main>
      </div>

      {!isExamFocusMode && (
        <MobileNav
          user={user}
          progress={progress}
          activeTab={activeTab}
          onNavigateTab={handleNavigateTab}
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
