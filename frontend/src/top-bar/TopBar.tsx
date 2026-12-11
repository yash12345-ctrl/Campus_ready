import React, { useState, useEffect, useRef } from 'react';
import './TopBar.css';
import { User, Progress, Question } from '../types';
import {
  Flame,
  LogOut,
  Search,
  Bell,
  BarChart2,
  X,
  Code2,
  Trophy,
  Terminal,
  Bot,
  FileCheck,
  Briefcase,
  Timer,
  Sparkles
} from 'lucide-react';

interface TopBarProps {
  user: User;
  progress: Progress;
  activeTab: string;
  activeQuestionId: string | null;
  selectedTopicId: string | null;
  questions: Question[];
  onNavigateTab: (tab: string, resetTopic?: boolean) => void;
  onSelectQuestion: (qid: string) => void;
  onNavigateGlobal: (view: string, arg?: any) => void;
  onLogout: () => void;
}

type MenuKey = 'practice' | 'assessments' | 'campus';

interface MegaItem {
  id: string;
  title: string;
  desc: string;
  icon: React.ReactNode;
  onClick: () => void;
}

const getInitials = (name?: string, fallback?: string) => {
  const src = (name || fallback || 'S').trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return src.slice(0, 2).toUpperCase();
};

export const TopBar: React.FC<TopBarProps> = ({
  user,
  progress,
  activeTab,
  activeQuestionId,
  questions,
  onNavigateTab,
  onSelectQuestion,
  onNavigateGlobal,
  onLogout
}) => {
  const [openMenu, setOpenMenu] = useState<MenuKey | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [isAvatarOpen, setIsAvatarOpen] = useState(false);

  const headerWrapRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const avatarRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | null>(null);

  const cancelCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const scheduleCloseMenu = () => {
    cancelCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setOpenMenu(null);
    }, 140);
  };

  const handleOpenMenu = (menu: MenuKey) => {
    cancelCloseTimer();
    setIsNotifOpen(false);
    setIsAvatarOpen(false);
    setOpenMenu(menu);
  };

  // Keyboard shortcuts: Cmd/Ctrl + K for Search, Escape to close all menus/modals
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
        setOpenMenu(null);
        setIsNotifOpen(false);
        setIsAvatarOpen(false);
      } else if (e.key === 'Escape') {
        setIsSearchOpen(false);
        setOpenMenu(null);
        setIsNotifOpen(false);
        setIsAvatarOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Close popovers / mega-menu on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (notifRef.current && !notifRef.current.contains(target)) {
        setIsNotifOpen(false);
      }
      if (avatarRef.current && !avatarRef.current.contains(target)) {
        setIsAvatarOpen(false);
      }
      if (headerWrapRef.current && !headerWrapRef.current.contains(target)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => () => cancelCloseTimer(), []);

  const searchResults = searchQuery.trim()
    ? questions
        .filter(
          (q) =>
            q.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
            q.topic.toLowerCase().includes(searchQuery.toLowerCase())
        )
        .slice(0, 8)
    : [];

  const userInitials = getInitials(user.display_name, user.reg_no);
  const todayLabel = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric'
  }).format(new Date());

  const go = (fn: () => void) => {
    setOpenMenu(null);
    fn();
  };

  const dailyCandidate = questions.find((q) => q.type === 'code') || questions[0];

  const MEGA_SECTIONS: Record<MenuKey, { eyebrow: string; items: MegaItem[] }> = {
    practice: {
      eyebrow: 'EXPLORE PRACTICE',
      items: [
        {
          id: 'mega-practice',
          title: 'Practice Topics',
          desc: 'Structured coding, MCQ & aptitude tracks',
          icon: <Code2 size={17} strokeWidth={1.8} />,
          onClick: () => go(() => onNavigateTab('practice-topics', true))
        },
        {
          id: 'mega-challenges',
          title: 'Faculty Challenges',
          desc: 'Custom problems assigned to your class',
          icon: <Trophy size={17} strokeWidth={1.8} />,
          onClick: () => go(() => onNavigateTab('practice-topics', true))
        },
        {
          id: 'mega-playground',
          title: 'Code Playground',
          desc: 'Write, compile and run code in the IDE',
          icon: <Terminal size={17} strokeWidth={1.8} />,
          onClick: () => go(() => onNavigateTab('playground'))
        },
        {
          id: 'mega-maze',
          title: 'Robot Maze',
          desc: 'Interactive algorithmic pathfinding sandbox',
          icon: <Bot size={17} strokeWidth={1.8} />,
          onClick: () => go(() => onNavigateGlobal('maze'))
        }
      ]
    },
    assessments: {
      eyebrow: 'EXPLORE ASSESSMENTS',
      items: [
        {
          id: 'mega-exams',
          title: 'Proctored Exams',
          desc: 'Timed campus assessments & unit tests',
          icon: <FileCheck size={17} strokeWidth={1.8} />,
          onClick: () => go(() => onNavigateTab('student-exam'))
        },
        {
          id: 'mega-interview',
          title: 'Interview Prep',
          desc: 'Curated placement & technical questions',
          icon: <Briefcase size={17} strokeWidth={1.8} />,
          onClick: () => go(() => onNavigateTab('interview-prep'))
        },
        {
          id: 'mega-mock',
          title: 'Mock Interview',
          desc: '30-minute timed evaluation session',
          icon: <Timer size={17} strokeWidth={1.8} />,
          onClick: () => go(() => onNavigateTab('mock-interview'))
        }
      ]
    },
    campus: {
      eyebrow: 'EXPLORE CAMPUS',
      items: [
        {
          id: 'mega-leaderboard',
          title: 'Live Leaderboard',
          desc: 'See where you stand in your class',
          icon: <BarChart2 size={17} strokeWidth={1.8} />,
          onClick: () => go(() => onNavigateTab('leaderboard'))
        },
        {
          id: 'mega-daily',
          title: 'Daily Challenge',
          desc: 'Solve today’s featured problem for XP',
          icon: <Sparkles size={17} strokeWidth={1.8} />,
          onClick: () =>
            go(() =>
              dailyCandidate
                ? onSelectQuestion(dailyCandidate.id)
                : onNavigateTab('practice-topics', true)
            )
        }
      ]
    }
  };

  // Determine which top-level tab is currently active
  const isHomeActive = activeTab === 'home' && !activeQuestionId;
  const isPracticeActive = activeTab === 'practice-topics' || activeTab === 'playground';
  const isAssessmentsActive =
    activeTab === 'student-exam' ||
    activeTab === 'interview-prep' ||
    activeTab === 'mock-interview';
  const isCampusActive = activeTab === 'leaderboard';

  const activeMega = openMenu ? MEGA_SECTIONS[openMenu] : null;

  return (
    <>
      <div
        className="tb-shell"
        ref={headerWrapRef}
        onMouseLeave={scheduleCloseMenu}
        onMouseEnter={cancelCloseTimer}
      >
        <header className="tb-bar">
          {/* Left: Search Icon + Brand */}
          <div className="tb-left">
            <button
              type="button"
              className="tb-icon-btn"
              onClick={() => {
                setOpenMenu(null);
                setIsNotifOpen(false);
                setIsAvatarOpen(false);
                setIsSearchOpen(true);
              }}
              title="Search problems (⌘K)"
              aria-label="Search problems"
              id="btn-topbar-search"
            >
              <Search size={17} strokeWidth={1.9} />
            </button>

            <button
              type="button"
              className="tb-brand"
              onClick={() => go(() => onNavigateTab('home'))}
              id="brand-home-link"
            >
              <span className="tb-brand-mark" aria-hidden="true">
                <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
                  <path
                    d="M5.5 4L1.5 8l4 4M10.5 4l4 4-4 4"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              <span className="tb-brand-name">CampusReady</span>
            </button>
          </div>

          {/* Center: 4 Clean Top-Level Tabs */}
          <nav className="tb-nav" aria-label="Primary Navigation">
            <button
              type="button"
              className={`tb-nav-link ${isHomeActive && !openMenu ? 'active' : ''}`}
              onMouseEnter={() => {
                cancelCloseTimer();
                setOpenMenu(null);
              }}
              onClick={() => go(() => onNavigateTab('home'))}
              id="nav-tab-home"
            >
              Home
            </button>

            <button
              type="button"
              className={`tb-nav-link ${openMenu === 'practice' || (isPracticeActive && !openMenu) ? 'active' : ''}`}
              onMouseEnter={() => handleOpenMenu('practice')}
              onClick={() =>
                openMenu === 'practice' ? setOpenMenu(null) : handleOpenMenu('practice')
              }
              aria-expanded={openMenu === 'practice'}
              id="nav-tab-practice"
            >
              Practice
            </button>

            <button
              type="button"
              className={`tb-nav-link ${openMenu === 'assessments' || (isAssessmentsActive && !openMenu) ? 'active' : ''}`}
              onMouseEnter={() => handleOpenMenu('assessments')}
              onClick={() =>
                openMenu === 'assessments' ? setOpenMenu(null) : handleOpenMenu('assessments')
              }
              aria-expanded={openMenu === 'assessments'}
              id="nav-tab-assessments"
            >
              Assessments
            </button>

            <button
              type="button"
              className={`tb-nav-link ${openMenu === 'campus' || (isCampusActive && !openMenu) ? 'active' : ''}`}
              onMouseEnter={() => handleOpenMenu('campus')}
              onClick={() =>
                openMenu === 'campus' ? setOpenMenu(null) : handleOpenMenu('campus')
              }
              aria-expanded={openMenu === 'campus'}
              id="nav-tab-campus"
            >
              Campus
            </button>
          </nav>

          {/* Right: Live status / Streak & XP / Notifications / Avatar */}
          <div className="tb-right">
            <div className="tb-stats" title="Daily streak & XP">
              <span className="tb-stat">
                <Flame size={14} strokeWidth={2} className="tb-flame" />
                <span>{progress.streak}</span>
              </span>
              <span className="tb-stat-sep" />
              <span className="tb-stat">
                <span>{progress.xp}</span>
                <span className="tb-stat-unit">XP</span>
              </span>
            </div>

            {/* Notifications */}
            <div className="tb-popover-wrap" ref={notifRef}>
              <button
                type="button"
                className="tb-icon-btn"
                onClick={() => {
                  setOpenMenu(null);
                  setIsAvatarOpen(false);
                  setIsNotifOpen((prev) => !prev);
                }}
                title="Notifications"
                aria-label="Notifications"
                id="btn-topbar-notif"
              >
                <Bell size={17} strokeWidth={1.8} />
                <span className="tb-notif-dot" />
              </button>

              {isNotifOpen && (
                <div className="tb-popover tb-popover-notif">
                  <div className="tb-popover-header">
                    <div className="tb-popover-title">Campus Notifications</div>
                    <div className="tb-popover-subtitle">2 new announcements</div>
                  </div>
                  <div className="tb-notif-row">
                    <div className="tb-notif-row-title">Weekly Assessment Active</div>
                    <div className="tb-notif-row-desc">
                      Mid-Term Assessment is now live under Assessments → Proctored Exams.
                    </div>
                  </div>
                  <div className="tb-notif-row">
                    <div className="tb-notif-row-title">Faculty Question Assigned</div>
                    <div className="tb-notif-row-desc">
                      New custom challenge added for your class.
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Avatar */}
            <div className="tb-popover-wrap" ref={avatarRef}>
              <button
                type="button"
                className="tb-avatar"
                onClick={() => {
                  setOpenMenu(null);
                  setIsNotifOpen(false);
                  setIsAvatarOpen((prev) => !prev);
                }}
                title={`${user.display_name || user.reg_no} Profile`}
                aria-label="User Profile"
                id="btn-topbar-avatar"
              >
                {userInitials}
              </button>

              {isAvatarOpen && (
                <div className="tb-popover">
                  <div className="tb-popover-header">
                    <div className="tb-popover-title">{user.display_name || user.reg_no}</div>
                    <div className="tb-popover-subtitle">{user.reg_no} · Student</div>
                  </div>

                  <button
                    type="button"
                    className="tb-popover-item"
                    onClick={() => {
                      setIsAvatarOpen(false);
                      onNavigateTab('leaderboard');
                    }}
                  >
                    <BarChart2 size={15} />
                    <span>Rank &amp; Stats</span>
                  </button>

                  <button
                    type="button"
                    className="tb-popover-item danger"
                    onClick={() => {
                      setIsAvatarOpen(false);
                      onLogout();
                    }}
                    id="btn-dropdown-logout"
                  >
                    <LogOut size={15} />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Full-Width Mega Menu Dropdown */}
        {activeMega && (
          <div
            className="tb-mega"
            onMouseEnter={cancelCloseTimer}
            onMouseLeave={scheduleCloseMenu}
          >
            <div className="tb-mega-inner">
              {/* Column 1: Explore Items (2-col grid) */}
              <div className="tb-mega-main">
                <div className="tb-mega-eyebrow">{activeMega.eyebrow}</div>
                <div className="tb-mega-grid">
                  {activeMega.items.map((item) => (
                    <button
                      key={item.id}
                      id={item.id}
                      type="button"
                      className="tb-mega-item"
                      onClick={item.onClick}
                    >
                      <span className="tb-mega-ico">{item.icon}</span>
                      <span className="tb-mega-copy">
                        <span className="tb-mega-title">{item.title}</span>
                        <span className="tb-mega-desc">{item.desc}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Column 2: Today */}
              <div className="tb-mega-col">
                <div className="tb-mega-eyebrow">TODAY</div>
                <div className="tb-mega-date">{todayLabel}</div>
                <div className="tb-mega-status">
                  <span className="tb-status-dot" />
                  <span>Portal connected</span>
                </div>
                <div className="tb-mega-summary">
                  {progress.completed.length} solved · {progress.xp} XP · {progress.streak}d streak
                </div>
              </div>

              {/* Column 3: Account */}
              <div className="tb-mega-col tb-mega-account">
                <div className="tb-mega-eyebrow">ACCOUNT</div>
                <div className="tb-mega-user">
                  {(user.display_name || user.reg_no).toUpperCase()}
                </div>
                <div className="tb-mega-reg">{user.reg_no}</div>
                <button
                  type="button"
                  className="tb-mega-textlink"
                  onClick={() => go(() => onNavigateTab('leaderboard'))}
                >
                  Rank &amp; Stats
                </button>
                <button
                  type="button"
                  className="tb-mega-textlink"
                  onClick={() => go(onLogout)}
                >
                  Sign out
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Dimmed Backdrop under Mega Menu */}
      {activeMega && (
        <div className="tb-mega-backdrop" onClick={() => setOpenMenu(null)} aria-hidden="true" />
      )}

      {/* Spotlight Search Modal */}
      {isSearchOpen && (
        <div className="tb-spotlight-backdrop" onClick={() => setIsSearchOpen(false)}>
          <div
            className="tb-spotlight-box"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Search Problems"
          >
            <div className="tb-spotlight-input-row">
              <Search size={17} color="#71717a" />
              <input
                type="text"
                autoFocus
                placeholder="Search coding challenges, MCQ topics, or keywords..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <kbd className="tb-kbd">ESC</kbd>
              <button
                type="button"
                className="tb-icon-btn"
                onClick={() => setIsSearchOpen(false)}
                aria-label="Close search"
              >
                <X size={15} />
              </button>
            </div>

            <div className="tb-spotlight-results">
              {searchQuery.trim() === '' ? (
                <div className="tb-spotlight-empty">
                  Type a question title (e.g. &quot;Array&quot;, &quot;Linked List&quot;, &quot;Division&quot;) to jump straight to it.
                </div>
              ) : searchResults.length === 0 ? (
                <div className="tb-spotlight-empty">
                  No challenges matched &quot;{searchQuery}&quot;.
                </div>
              ) : (
                searchResults.map((item) => (
                  <div
                    key={item.id}
                    className="tb-spotlight-item"
                    onClick={() => {
                      setIsSearchOpen(false);
                      setSearchQuery('');
                      onSelectQuestion(item.id);
                    }}
                  >
                    <div>
                      <div className="tb-spotlight-title">{item.title}</div>
                      <div className="tb-spotlight-meta">
                        {item.topic.toUpperCase()} · {item.type === 'code' ? 'Coding' : 'MCQ'}
                      </div>
                    </div>
                    <span className="tb-spotlight-xp">+{item.xp} XP</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
