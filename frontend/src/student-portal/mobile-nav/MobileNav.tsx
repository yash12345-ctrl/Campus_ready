import React, { useEffect, useState } from 'react';
import './MobileNav.css';
import { User, Progress } from '../../types';
import {
  Home,
  Code2,
  FileCheck,
  Trophy,
  LayoutGrid,
  FlaskConical,
  FolderKanban,
  Award,
  Video,
  BarChart2,
  FileCode2,
  MessageSquare,
  Briefcase,
  Timer,
  Terminal,
  Bot,
  GitPullRequest,
  Settings,
  LogOut,
  Flame,
  Zap,
  X,
  ChevronRight
} from 'lucide-react';

interface MobileNavProps {
  user: User;
  progress: Progress;
  activeTab: string;
  onNavigateTab: (tab: string, resetTopic?: boolean) => void;
  onPrefetchTab?: (tab: string) => void;
  onNavigateGlobal: (view: string, arg?: any) => void;
  onLogout: () => void;
}

const PRIMARY = [
  { id: 'home', label: 'Home', icon: Home, match: ['home'] },
  { id: 'practice-topics', label: 'Practice', icon: Code2, match: ['practice-topics'] },
  { id: 'student-exam', label: 'Exams', icon: FileCheck, match: ['student-exam'] },
  { id: 'leaderboard', label: 'Ranks', icon: Trophy, match: ['leaderboard'] }
];

const MORE_TABS = [
  'labs',
  'projects',
  'marks-certificates',
  'videos',
  'progress',
  'submissions',
  'discuss',
  'interview-prep',
  'contribute',
  'settings'
];

const getInitials = (name?: string, fallback?: string) => {
  const src = (name || fallback || 'S').trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return src.slice(0, 2).toUpperCase();
};

export const MobileNav: React.FC<MobileNavProps> = ({
  user,
  progress,
  activeTab,
  onNavigateTab,
  onPrefetchTab,
  onNavigateGlobal,
  onLogout
}) => {
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    if (!sheetOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSheetOpen(false);
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [sheetOpen]);

  const go = (tab: string, reset = false) => {
    setSheetOpen(false);
    onNavigateTab(tab, reset);
    window.scrollTo({ top: 0 });
  };

  const isMoreActive = MORE_TABS.includes(activeTab);

  const sections: {
    title: string;
    items: { id: string; label: string; icon: React.ElementType; badge?: number; onClick: () => void }[];
  }[] = [
    {
      title: 'Workspace',
      items: [
        { id: 'labs', label: 'Labs', icon: FlaskConical, onClick: () => go('labs') },
        { id: 'projects', label: 'Projects & Viva', icon: FolderKanban, onClick: () => go('projects') },
        { id: 'marks-certificates', label: 'Marks & Certs', icon: Award, onClick: () => go('marks-certificates') },
        { id: 'videos', label: 'Videos', icon: Video, onClick: () => go('videos') },
        { id: 'progress', label: 'My Progress', icon: BarChart2, onClick: () => go('progress') },
        {
          id: 'submissions',
          label: 'Submissions',
          icon: FileCode2,
          badge: progress.completed.length || undefined,
          onClick: () => go('submissions')
        },
        { id: 'discuss', label: 'Discuss', icon: MessageSquare, onClick: () => go('discuss') }
      ]
    },
    {
      title: 'Prepare',
      items: [
        { id: 'interview-prep', label: 'Interview Prep', icon: Briefcase, onClick: () => go('interview-prep') },
        { id: 'mock-interview', label: 'Mock Interview', icon: Timer, onClick: () => go('mock-interview') },
        { id: 'playground', label: 'Playground', icon: Terminal, onClick: () => go('playground') },
        {
          id: 'maze',
          label: 'Robot Maze',
          icon: Bot,
          onClick: () => {
            setSheetOpen(false);
            onNavigateGlobal('maze');
          }
        }
      ]
    },
    {
      title: 'Account',
      items: [
        { id: 'contribute', label: 'Contribute', icon: GitPullRequest, onClick: () => go('contribute') },
        { id: 'settings', label: 'Settings', icon: Settings, onClick: () => go('settings') }
      ]
    }
  ];

  return (
    <>
      <nav className="mn-bar" aria-label="Mobile navigation">
        {PRIMARY.map(({ id, label, icon: Icon, match }) => {
          const active = !sheetOpen && match.includes(activeTab);
          return (
            <button
              key={id}
              type="button"
              className={`mn-item ${active ? 'active' : ''}`}
              onTouchStart={() => onPrefetchTab?.(id)}
              onMouseEnter={() => onPrefetchTab?.(id)}
              onClick={() => go(id, id === 'practice-topics')}
              aria-current={active ? 'page' : undefined}
            >
              <span className="mn-icon">
                <Icon size={21} strokeWidth={active ? 2.3 : 1.9} />
              </span>
              <span className="mn-label">{label}</span>
            </button>
          );
        })}
        <button
          type="button"
          className={`mn-item ${sheetOpen || isMoreActive ? 'active' : ''}`}
          onClick={() => setSheetOpen((v) => !v)}
          aria-expanded={sheetOpen}
        >
          <span className="mn-icon">
            <LayoutGrid size={21} strokeWidth={sheetOpen || isMoreActive ? 2.3 : 1.9} />
          </span>
          <span className="mn-label">More</span>
        </button>
      </nav>

      {sheetOpen && (
        <div className="mn-sheet-backdrop" onClick={() => setSheetOpen(false)}>
          <div
            className="mn-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="More options"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mn-sheet-handle" aria-hidden="true" />

            <div className="mn-sheet-head">
              <div className="mn-profile">
                <span className="mn-avatar">{getInitials(user.display_name, user.reg_no)}</span>
                <div className="mn-profile-text">
                  <strong>{user.display_name || user.reg_no}</strong>
                  <span>{user.reg_no} · Student</span>
                </div>
              </div>
              <button
                type="button"
                className="mn-close"
                onClick={() => setSheetOpen(false)}
                aria-label="Close menu"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mn-chips">
              <span className="mn-chip">
                <Flame size={14} className="mn-flame" />
                {progress.streak} day streak
              </span>
              <span className="mn-chip">
                <Zap size={14} className="mn-zap" />
                {progress.xp} XP
              </span>
            </div>

            <div className="mn-sheet-body">
              {sections.map((sec) => (
                <div key={sec.title} className="mn-section">
                  <div className="mn-section-title">{sec.title}</div>
                  <div className="mn-list">
                    {sec.items.map(({ id, label, icon: Icon, badge, onClick }) => (
                      <button
                        key={id}
                        type="button"
                        className={`mn-row ${activeTab === id ? 'active' : ''}`}
                        onTouchStart={() => onPrefetchTab?.(id)}
                        onMouseEnter={() => onPrefetchTab?.(id)}
                        onClick={onClick}
                      >
                        <span className="mn-row-icon">
                          <Icon size={17} strokeWidth={2} />
                        </span>
                        <span className="mn-row-label">{label}</span>
                        {badge ? <span className="mn-row-badge">{badge}</span> : null}
                        <ChevronRight size={16} className="mn-row-chev" />
                      </button>
                    ))}
                  </div>
                </div>
              ))}

              <button
                type="button"
                className="mn-signout"
                onClick={() => {
                  setSheetOpen(false);
                  onLogout();
                }}
              >
                <LogOut size={17} />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
