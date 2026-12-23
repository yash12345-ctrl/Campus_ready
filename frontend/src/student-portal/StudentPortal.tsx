import React, { useState, useEffect, useCallback } from 'react';
import './StudentPortal.css';
import { User, Progress, Topic, Question, Track, DailyStatus } from '../types';
import { apiRequest } from '../api/client';

import { TopBar } from '../top-bar';
import { SideBar } from '../side-bar/SideBar';
import { HomeDashboard } from './home-dashboard/HomeDashboard';
import { Practice } from '../practice/Practice';
import { ProblemSolving } from './problem-solving/ProblemSolving';
import { InterviewPrep } from './interview-prep/InterviewPrep';
import { MockInterview } from './mock-interview/MockInterview';
import { Playground } from './playground/Playground';
import { Leaderboard } from './leaderboard/Leaderboard';
import { StudentExam } from './student-exam/StudentExam';
import { MyProgress } from './my-progress/MyProgress';
import { MySubmissions } from './my-submissions/MySubmissions';
import { Discuss } from './discuss/Discuss';
import { Contribute } from './contribute/Contribute';
import { AccountSettings } from './settings/AccountSettings';
import { MobileNav } from './mobile-nav/MobileNav';
import { DesktopRequiredModal } from '../pop-up';

interface StudentPortalProps {
  user: User;
  onUserUpdated?: (user: User) => void;
  onLogout: () => void;
  onNavigateGlobal: (view: string, arg?: any) => void;
}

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

  const refreshBank = useCallback(async () => {
    try {
      const bankRes = await apiRequest<{
        tracks: Track[];
        topics: Topic[];
        items: Question[];
        daily: string;
        dailyStatus?: DailyStatus;
      }>('/bank');
      if (bankRes?.tracks) setTracks(bankRes.tracks);
      if (bankRes?.topics) setTopics(bankRes.topics);
      if (bankRes?.items) setQuestions(bankRes.items);
      if (bankRes?.daily) setDailyId(bankRes.daily);
      if (bankRes?.dailyStatus) setDailyStatus(bankRes.dailyStatus);
    } catch (err) {
      console.error('Failed to refresh question bank:', err);
    }
  }, []);

  useEffect(() => {
    async function loadInitial() {
      try {
        const progRes = await apiRequest<Progress>('/progress');
        if (progRes) setProgress(progRes);
      } catch (err) {
        console.error('Failed to load student progress:', err);
      }
      await refreshBank();
    }
    loadInitial();

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        refreshBank();
      }
    };
    window.addEventListener('focus', refreshBank);
    document.addEventListener('visibilitychange', onVisible);

    // Refresh question bank every 15s while visible so newly published questions appear without manual reload
    const bankInterval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshBank();
      }
    }, 15000);

    // Pulse heartbeat every 60s
    const pulseInterval = setInterval(() => {
      apiRequest('/pulse', { method: 'POST' }).catch(() => {});
    }, 60000);

    return () => {
      window.removeEventListener('focus', refreshBank);
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(bankInterval);
      clearInterval(pulseInterval);
    };
  }, [refreshBank]);

  useEffect(() => {
    if (activeTab !== 'problem-solving') {
      refreshBank();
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
