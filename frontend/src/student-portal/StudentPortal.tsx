import React, { useState, useEffect, useCallback } from 'react';
import './StudentPortal.css';
import { User, Progress, Topic, Question, Track } from '../types';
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

interface StudentPortalProps {
  user: User;
  onLogout: () => void;
  onNavigateGlobal: (view: string, arg?: any) => void;
}

export const StudentPortal: React.FC<StudentPortalProps> = ({
  user,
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
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(null);

  const refreshBank = useCallback(async () => {
    try {
      const bankRes = await apiRequest<{ tracks: Track[]; topics: Topic[]; items: Question[]; daily: string }>('/bank');
      if (bankRes?.tracks) setTracks(bankRes.tracks);
      if (bankRes?.topics) setTopics(bankRes.topics);
      if (bankRes?.items) setQuestions(bankRes.items);
      if (bankRes?.daily) setDailyId(bankRes.daily);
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

  const handleSelectQuestion = (qid: string) => {
    setActiveQuestionId(qid);
    setActiveTab('problem-solving');
  };

  const handleSelectTopic = (tid: string | null) => {
    setSelectedTopicId(tid);
    setActiveTab('practice-topics');
  };

  const handleSolvedSuccess = (awarded: number) => {
    setProgress((prev) => ({
      ...prev,
      xp: prev.xp + awarded,
      completed: activeQuestionId ? [...prev.completed, activeQuestionId] : prev.completed
    }));
  };

  const handleNavigateTab = (tab: string, resetTopic = false) => {
    setActiveTab(tab);
    setActiveQuestionId(null);
    if (resetTopic) {
      setSelectedTopicId(null);
    }
  };

  const isExamFocusMode = activeTab === 'problem-solving' || activeTab === 'mock-interview';

  return (
    <div className="student-portal-wrapper">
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
            onNavigateTab={(tab) => {
              setActiveTab(tab);
              setActiveQuestionId(null);
            }}
            user={user}
            progress={progress}
            onLogout={onLogout}
          />
        )}

        <main className={`student-portal-main ${activeTab === 'problem-solving' ? 'solver-fullscreen' : ''}`}>
          {activeTab === 'home' && (
            <HomeDashboard
              user={user}
              progress={progress}
              topics={topics}
              questions={questions}
              tracks={tracks}
              dailyQuestion={questions.find((q) => q.id === dailyId)}
              onSelectTopic={handleSelectTopic}
              onSelectQuestion={handleSelectQuestion}
              onNavigate={(tab) => {
                setActiveTab(tab);
                setActiveQuestionId(null);
              }}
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
              onStartMock={() => setActiveTab('mock-interview')}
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

          {activeTab === 'playground' && <Playground />}

          {activeTab === 'leaderboard' && <Leaderboard currentRegNo={user.reg_no} />}

          {activeTab === 'student-exam' && (
            <StudentExam onEnterExam={(examId) => onNavigateGlobal('exam', examId)} />
          )}
        </main>
      </div>
    </div>
  );
};
