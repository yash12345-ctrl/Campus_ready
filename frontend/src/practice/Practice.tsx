import React, { useState } from 'react';
import './Practice.css';
import { Topic, Question, Progress } from '../types';
import {
  CheckCircle2,
  Circle,
  ArrowLeft,
  Code,
  CheckSquare,
  Search,
  Sparkles,
  Terminal,
  Calculator,
  GitBranch,
  Repeat,
  LayoutGrid,
  Layers,
  Type,
  Workflow,
  Crosshair,
  Cpu,
  Binary,
  Percent,
  BrainCircuit,
  BookOpen,
  HardDrive,
  Database,
  Globe,
  Code2
} from 'lucide-react';

interface TopicIconStyle {
  icon: React.ReactNode;
  bg: string;
  color: string;
  border: string;
}

function getTopicIcon(topicId: string, size = 22): TopicIconStyle {
  const props = { size, strokeWidth: 1.9 };
  switch (topicId) {
    case 'basics':
      return { icon: <Terminal {...props} />, bg: 'rgba(0, 122, 255, 0.1)', color: '#007aff', border: 'rgba(0, 122, 255, 0.16)' };
    case 'operators':
      return { icon: <Calculator {...props} />, bg: 'rgba(88, 86, 214, 0.1)', color: '#5856d6', border: 'rgba(88, 86, 214, 0.16)' };
    case 'conditions':
      return { icon: <GitBranch {...props} />, bg: 'rgba(255, 149, 0, 0.12)', color: '#d97706', border: 'rgba(255, 149, 0, 0.2)' };
    case 'loops':
      return { icon: <Repeat {...props} />, bg: 'rgba(6, 182, 212, 0.12)', color: '#0891b2', border: 'rgba(6, 182, 212, 0.2)' };
    case 'patterns':
      return { icon: <LayoutGrid {...props} />, bg: 'rgba(236, 72, 153, 0.1)', color: '#db2777', border: 'rgba(236, 72, 153, 0.16)' };
    case 'arrays':
      return { icon: <Layers {...props} />, bg: 'rgba(37, 99, 235, 0.1)', color: '#2563eb', border: 'rgba(37, 99, 235, 0.16)' };
    case 'strings':
      return { icon: <Type {...props} />, bg: 'rgba(147, 51, 234, 0.1)', color: '#9333ea', border: 'rgba(147, 51, 234, 0.16)' };
    case 'functions':
      return { icon: <Workflow {...props} />, bg: 'rgba(16, 185, 129, 0.12)', color: '#059669', border: 'rgba(16, 185, 129, 0.2)' };
    case 'pointers':
      return { icon: <Crosshair {...props} />, bg: 'rgba(14, 165, 233, 0.12)', color: '#0284c7', border: 'rgba(14, 165, 233, 0.2)' };
    case 'structs':
      return { icon: <Cpu {...props} />, bg: 'rgba(71, 85, 105, 0.1)', color: '#334155', border: 'rgba(71, 85, 105, 0.18)' };
    case 'bits':
      return { icon: <Binary {...props} />, bg: 'rgba(124, 58, 237, 0.1)', color: '#7c3aed', border: 'rgba(124, 58, 237, 0.16)' };
    case 'quant':
      return { icon: <Percent {...props} />, bg: 'rgba(245, 158, 11, 0.12)', color: '#b45309', border: 'rgba(245, 158, 11, 0.2)' };
    case 'logical':
      return { icon: <BrainCircuit {...props} />, bg: 'rgba(22, 163, 74, 0.1)', color: '#16a34a', border: 'rgba(22, 163, 74, 0.18)' };
    case 'verbal':
      return { icon: <BookOpen {...props} />, bg: 'rgba(225, 29, 72, 0.1)', color: '#e11d48', border: 'rgba(225, 29, 72, 0.16)' };
    case 'os':
      return { icon: <HardDrive {...props} />, bg: 'rgba(51, 65, 85, 0.1)', color: '#1e293b', border: 'rgba(51, 65, 85, 0.18)' };
    case 'dbms':
      return { icon: <Database {...props} />, bg: 'rgba(13, 148, 136, 0.1)', color: '#0d9488', border: 'rgba(13, 148, 136, 0.18)' };
    case 'networks':
      return { icon: <Globe {...props} />, bg: 'rgba(0, 122, 255, 0.1)', color: '#007aff', border: 'rgba(0, 122, 255, 0.16)' };
    default:
      return { icon: <Code2 {...props} />, bg: 'rgba(0, 122, 255, 0.1)', color: '#007aff', border: 'rgba(0, 122, 255, 0.16)' };
  }
}

interface PracticeProps {
  topics: Topic[];
  questions: Question[];
  progress: Progress;
  selectedTopicId?: string | null;
  onSelectTopic: (topicId: string | null) => void;
  onSelectQuestion: (questionId: string) => void;
}

export const Practice: React.FC<PracticeProps> = ({
  topics,
  questions,
  progress,
  selectedTopicId,
  onSelectTopic,
  onSelectQuestion
}) => {
  const [topicSearch, setTopicSearch] = useState('');
  const [topicFilter, setTopicFilter] = useState<'all' | 'in-progress' | 'completed'>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'code' | 'mcq'>('all');

  const currentTopic = topics.find((t) => t.id === selectedTopicId);
  const topicQuestions = selectedTopicId
    ? questions.filter((q) => q.topic === selectedTopicId)
    : [];

  if (currentTopic) {
    const filteredTopicQuestions = topicQuestions.filter((q) =>
      typeFilter === 'all' ? true : q.type === typeFilter
    );
    const solvedInTopic = topicQuestions.filter((q) =>
      progress.completed.includes(q.id)
    ).length;

    return (
      <div className="apple-practice-wrap">
        <button
          className="apple-back-pill"
          onClick={() => {
            setTypeFilter('all');
            onSelectTopic(null);
          }}
        >
          <ArrowLeft size={15} />
          <span>All Topics</span>
        </button>

        <div className="apple-detail-card">
          <div className="apple-detail-header">
            <div className="apple-detail-title-row">
              {(() => {
                const badge = getTopicIcon(currentTopic.id, 26);
                return (
                  <div
                    className="apple-detail-icon"
                    style={{
                      background: badge.bg,
                      color: badge.color,
                      borderColor: badge.border
                    }}
                  >
                    {badge.icon}
                  </div>
                );
              })()}
              <div>
                <h1>{currentTopic.name}</h1>
                <p>
                  {solvedInTopic} of {topicQuestions.length} problems solved
                </p>
              </div>
            </div>

            <div className="apple-segmented" role="tablist" aria-label="Filter problem type">
              <button
                className={`apple-segmented-btn ${typeFilter === 'all' ? 'active' : ''}`}
                onClick={() => setTypeFilter('all')}
              >
                All
              </button>
              <button
                className={`apple-segmented-btn ${typeFilter === 'code' ? 'active' : ''}`}
                onClick={() => setTypeFilter('code')}
              >
                Coding
              </button>
              <button
                className={`apple-segmented-btn ${typeFilter === 'mcq' ? 'active' : ''}`}
                onClick={() => setTypeFilter('mcq')}
              >
                MCQ
              </button>
            </div>
          </div>

          {currentTopic.notes && currentTopic.notes.length > 0 && (
            <div className="apple-concepts-box">
              <h4>
                <Sparkles size={14} />
                <span>Key Concepts</span>
              </h4>
              <ul>
                {currentTopic.notes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="apple-problem-list">
            {filteredTopicQuestions.length === 0 ? (
              <div className="apple-empty-state">
                No {typeFilter === 'all' ? '' : typeFilter.toUpperCase()} problems in this topic.
              </div>
            ) : (
              filteredTopicQuestions.map((q) => {
                const isSolved = progress.completed.includes(q.id);
                return (
                  <div
                    key={q.id}
                    className="apple-problem-row"
                    onClick={() => onSelectQuestion(q.id)}
                  >
                    <div className="apple-problem-left">
                      {isSolved ? (
                        <CheckCircle2 size={18} color="#16a34a" />
                      ) : (
                        <Circle size={18} color="#94a3b8" />
                      )}
                      <div>
                        <div className="apple-problem-title">{q.title}</div>
                        <div className="apple-problem-tags">
                          <span
                            className={`apple-tag ${q.type === 'code' ? 'apple-tag-code' : 'apple-tag-mcq'}`}
                          >
                            {q.type === 'code' ? (
                              <>
                                <Code size={11} /> Coding
                              </>
                            ) : (
                              <>
                                <CheckSquare size={11} /> MCQ
                              </>
                            )}
                          </span>
                          <span className="apple-tag">
                            {q.level === 1 ? 'Easy' : q.level === 2 ? 'Medium' : 'Hard'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <button className={`apple-solve-btn ${isSolved ? 'review' : ''}`}>
                      {isSolved ? 'Review' : 'Solve'}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    );
  }

  const filteredTopics = topics.filter((t) => {
    const matchesSearch = t.name.toLowerCase().includes(topicSearch.toLowerCase());
    if (!matchesSearch) return false;
    const count = questions.filter((q) => q.topic === t.id).length;
    const solved = questions.filter(
      (q) => q.topic === t.id && progress.completed.includes(q.id)
    ).length;
    if (topicFilter === 'completed') return count > 0 && solved === count;
    if (topicFilter === 'in-progress') return solved > 0 && solved < count;
    return true;
  });

  return (
    <div className="apple-practice-wrap">
      <div className="apple-practice-header">
        <div>
          <h1 className="apple-practice-title">Practice Curriculum</h1>
          <p className="apple-practice-sub">
            Select a topic to solve problems, review key concepts, and compile code.
          </p>
        </div>

        <div className="apple-practice-controls">
          <div className="apple-practice-search">
            <Search size={14} color="#64748b" />
            <input
              type="text"
              placeholder="Filter topics..."
              value={topicSearch}
              onChange={(e) => setTopicSearch(e.target.value)}
            />
          </div>

          <div className="apple-segmented" role="tablist" aria-label="Filter topics">
            <button
              className={`apple-segmented-btn ${topicFilter === 'all' ? 'active' : ''}`}
              onClick={() => setTopicFilter('all')}
            >
              All
            </button>
            <button
              className={`apple-segmented-btn ${topicFilter === 'in-progress' ? 'active' : ''}`}
              onClick={() => setTopicFilter('in-progress')}
            >
              In Progress
            </button>
            <button
              className={`apple-segmented-btn ${topicFilter === 'completed' ? 'active' : ''}`}
              onClick={() => setTopicFilter('completed')}
            >
              Completed
            </button>
          </div>
        </div>
      </div>

      {filteredTopics.length === 0 ? (
        <div className="apple-detail-card">
          <div className="apple-empty-state">No topics matched your filter.</div>
        </div>
      ) : (
        <div className="apple-topics-grid">
          {filteredTopics.map((t) => {
            const count = questions.filter((q) => q.topic === t.id).length;
            const solved = questions.filter(
              (q) => q.topic === t.id && progress.completed.includes(q.id)
            ).length;
            const pct = count ? Math.round((solved / count) * 100) : 0;
            const isDone = count > 0 && solved === count;
            const badge = getTopicIcon(t.id, 22);

            return (
              <div
                key={t.id}
                className="apple-topic-card"
                onClick={() => onSelectTopic(t.id)}
              >
                <div>
                  <div className="apple-topic-card-top">
                    <div
                      className="apple-topic-icon"
                      style={{
                        background: badge.bg,
                        color: badge.color,
                        borderColor: badge.border
                      }}
                    >
                      {badge.icon}
                    </div>
                    <span className={`apple-topic-pct ${isDone ? 'done' : ''}`}>
                      {pct}%
                    </span>
                  </div>
                  <h3 className="apple-topic-name" style={{ marginTop: '14px' }}>
                    {t.name}
                  </h3>
                  <p className="apple-topic-count">
                    {solved} / {count} problems solved
                  </p>
                </div>

                <div className="apple-progress-track">
                  <div
                    className={`apple-progress-fill ${isDone ? 'done' : ''}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

