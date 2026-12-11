import React, { useState, useEffect } from 'react';
import './SideBar.css';
import { User, Progress } from '../types';
import {
  LayoutDashboard,
  BarChart2,
  Code2,
  Bookmark,
  MessageSquare,
  GraduationCap,
  GitPullRequest,
  Settings,
  X,
  CheckCircle,
  LogOut
} from 'lucide-react';

interface SideBarProps {
  activeTab: string;
  onNavigateTab: (tab: string) => void;
  user: User;
  progress: Progress;
  onLogout: () => void;
}

export const SideBar: React.FC<SideBarProps> = ({
  activeTab,
  onNavigateTab,
  user,
  progress,
  onLogout
}) => {
  const [activeModal, setActiveModal] = useState<string | null>(null);

  useEffect(() => {
    if (!activeModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveModal(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeModal]);

  const handleNavClick = (tabKey: string) => {
    if (tabKey === 'home') {
      setActiveModal(null);
      onNavigateTab('home');
    } else {
      setActiveModal(tabKey);
    }
  };

  return (
    <>
      <aside className="apple-sidebar" aria-label="Sidebar Navigation">
        <div className="apple-sidebar-sections">
          {/* Workspace Group */}
          <div className="apple-sidebar-group">
            <div className="apple-sidebar-label">Workspace</div>

            <button
              className={`apple-sidebar-link ${activeTab === 'home' && !activeModal ? 'active' : ''}`}
              onClick={() => handleNavClick('home')}
              id="sidebar-link-dashboard"
            >
              <span className="apple-sidebar-link-main">
                <LayoutDashboard size={16} />
                <span>Dashboard</span>
              </span>
            </button>

            <button
              className={`apple-sidebar-link ${activeModal === 'progress' ? 'active' : ''}`}
              onClick={() => handleNavClick('progress')}
              id="sidebar-link-progress"
            >
              <span className="apple-sidebar-link-main">
                <BarChart2 size={16} />
                <span>My Progress</span>
              </span>
            </button>

            <button
              className={`apple-sidebar-link ${activeModal === 'submissions' ? 'active' : ''}`}
              onClick={() => handleNavClick('submissions')}
              id="sidebar-link-submissions"
            >
              <span className="apple-sidebar-link-main">
                <Code2 size={16} />
                <span>My Submissions</span>
              </span>
              {progress.completed.length > 0 && (
                <span className="apple-sidebar-badge">{progress.completed.length}</span>
              )}
            </button>

            <button
              className={`apple-sidebar-link ${activeModal === 'bookmarks' ? 'active' : ''}`}
              onClick={() => handleNavClick('bookmarks')}
              id="sidebar-link-bookmarks"
            >
              <span className="apple-sidebar-link-main">
                <Bookmark size={16} />
                <span>Bookmarks</span>
              </span>
            </button>

            <button
              className={`apple-sidebar-link ${activeModal === 'discuss' ? 'active' : ''}`}
              onClick={() => handleNavClick('discuss')}
              id="sidebar-link-discuss"
            >
              <span className="apple-sidebar-link-main">
                <MessageSquare size={16} />
                <span>Discuss</span>
              </span>
            </button>
          </div>

          {/* Campus & Account Group */}
          <div className="apple-sidebar-group">
            <div className="apple-sidebar-label">Campus &amp; Tools</div>

            <button
              className={`apple-sidebar-link ${activeModal === 'faculty' ? 'active' : ''}`}
              onClick={() => handleNavClick('faculty')}
              id="sidebar-link-faculty"
            >
              <span className="apple-sidebar-link-main">
                <GraduationCap size={16} />
                <span>Faculty</span>
              </span>
            </button>

            <button
              className={`apple-sidebar-link ${activeModal === 'contribute' ? 'active' : ''}`}
              onClick={() => handleNavClick('contribute')}
              id="sidebar-link-contribute"
            >
              <span className="apple-sidebar-link-main">
                <GitPullRequest size={16} />
                <span>Contribute</span>
              </span>
            </button>

            <button
              className={`apple-sidebar-link ${activeModal === 'settings' ? 'active' : ''}`}
              onClick={() => handleNavClick('settings')}
              id="sidebar-link-settings"
            >
              <span className="apple-sidebar-link-main">
                <Settings size={16} />
                <span>Settings</span>
              </span>
            </button>
          </div>
        </div>

        <div className="apple-sidebar-footer">
          <button
            className="apple-sidebar-signout"
            onClick={onLogout}
            id="sidebar-btn-signout"
          >
            <LogOut size={16} />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Modal Dialogs for Sidebar items */}
      {activeModal && (
        <div className="apple-sb-modal-backdrop" onClick={() => setActiveModal(null)}>
          <div
            className="apple-sb-modal-sheet"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div className="apple-sb-modal-header">
              <h3>
                {activeModal === 'progress' && <><BarChart2 size={17} color="#71717a" /> Academic Progress</>}
                {activeModal === 'submissions' && <><Code2 size={17} color="#71717a" /> Recent Submissions</>}
                {activeModal === 'bookmarks' && <><Bookmark size={17} color="#71717a" /> Saved Bookmarks</>}
                {activeModal === 'discuss' && <><MessageSquare size={17} color="#71717a" /> Student Discussions</>}
                {activeModal === 'faculty' && <><GraduationCap size={17} color="#71717a" /> Faculty Connect</>}
                {activeModal === 'contribute' && <><GitPullRequest size={17} color="#71717a" /> Contribute Challenge</>}
                {activeModal === 'settings' && <><Settings size={17} color="#71717a" /> Account Settings</>}
              </h3>
              <button
                className="apple-sb-modal-close"
                onClick={() => setActiveModal(null)}
                aria-label="Close modal"
              >
                <X size={16} />
              </button>
            </div>

            <div className="apple-sb-modal-body">
              {activeModal === 'progress' && (
                <div>
                  <div className="apple-sb-stats-grid">
                    <div className="apple-sb-stat-card">
                      <div className="apple-sb-stat-label">Total XP Earned</div>
                      <div className="apple-sb-stat-val" style={{ color: '#0f172a' }}>{progress.xp} XP</div>
                    </div>
                    <div className="apple-sb-stat-card">
                      <div className="apple-sb-stat-label">Problems Completed</div>
                      <div className="apple-sb-stat-val" style={{ color: '#007aff' }}>{progress.completed.length}</div>
                    </div>
                    <div className="apple-sb-stat-card">
                      <div className="apple-sb-stat-label">Daily Streak</div>
                      <div className="apple-sb-stat-val" style={{ color: '#d97706' }}>{progress.streak} Days</div>
                    </div>
                    <div className="apple-sb-stat-card">
                      <div className="apple-sb-stat-label">Total Attempts</div>
                      <div className="apple-sb-stat-val" style={{ color: '#059669' }}>{progress.attempts}</div>
                    </div>
                  </div>
                  <p style={{ margin: 0, color: '#64748b', fontSize: '13px' }}>
                    Continue practicing in the Practice section to level up your scholar rank.
                  </p>
                </div>
              )}

              {activeModal === 'submissions' && (
                <div>
                  <p style={{ color: '#64748b', fontSize: '13px', marginTop: 0, marginBottom: '12px' }}>
                    You have solved <b>{progress.completed.length}</b> problem(s) in this session.
                  </p>
                  {progress.completed.length === 0 ? (
                    <div className="apple-sb-empty-box">
                      <p style={{ margin: 0, color: '#94a3b8' }}>
                        No submissions yet. Start solving problems from the dashboard!
                      </p>
                    </div>
                  ) : (
                    <ul className="apple-sb-list">
                      {progress.completed.slice(-5).map((id, idx) => (
                        <li key={idx} className="apple-sb-list-item">
                          <span style={{ fontWeight: 600, color: '#0f172a' }}>{id}</span>
                          <span style={{ color: '#16a34a', fontSize: '12px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <CheckCircle size={14} /> Accepted
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {activeModal === 'bookmarks' && (
                <div className="apple-sb-empty-box">
                  <Bookmark size={30} color="#94a3b8" style={{ marginBottom: '8px' }} />
                  <p style={{ margin: '0 0 6px', fontWeight: 600, color: '#0f172a' }}>No Bookmarks Saved Yet</p>
                  <p style={{ margin: 0, color: '#64748b', fontSize: '12.5px' }}>
                    Click the bookmark icon on any problem in Practice or Coding view to pin it here.
                  </p>
                </div>
              )}

              {activeModal === 'discuss' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div className="apple-sb-stat-card">
                    <div style={{ fontWeight: 600, color: '#0f172a', marginBottom: '4px' }}>
                      Optimal approaches for In-Place Array Reversal
                    </div>
                    <div style={{ fontSize: '12px', color: '#64748b' }}>
                      By Senior Peer · 24 replies · 1 hour ago
                    </div>
                  </div>
                  <div className="apple-sb-stat-card">
                    <div style={{ fontWeight: 600, color: '#0f172a', marginBottom: '4px' }}>
                      Tips for campus placement technical screening round
                    </div>
                    <div style={{ fontSize: '12px', color: '#64748b' }}>
                      By Placement Cell · 42 replies · Yesterday
                    </div>
                  </div>
                </div>
              )}

              {activeModal === 'faculty' && (
                <div>
                  <div
                    style={{
                      background: 'rgba(0, 122, 255, 0.08)',
                      padding: '14px',
                      borderRadius: '12px',
                      border: '1px solid rgba(0, 122, 255, 0.18)',
                      marginBottom: '12px'
                    }}
                  >
                    <div style={{ fontWeight: 600, color: '#0051d5', marginBottom: '4px' }}>
                      Assigned Section: {user.class?.name || `Section Class ${user.class_id || 1}`}
                    </div>
                    <div style={{ fontSize: '12.5px', color: '#007aff' }}>
                      Faculty: Dr. S. Ramanathan &amp; Prof. Ananya Iyer
                    </div>
                  </div>
                  <p style={{ fontSize: '13px', color: '#64748b', margin: 0 }}>
                    Faculty assignments and assessments appear directly under &quot;Challenges from your Faculty&quot; on your dashboard.
                  </p>
                </div>
              )}

              {activeModal === 'contribute' && (
                <div>
                  <p style={{ fontSize: '13px', color: '#64748b', marginTop: 0 }}>
                    Have an interesting interview question or bug report? Submit it to help classmates prepare.
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <input
                      type="text"
                      className="apple-sb-input"
                      placeholder="Question Title or Topic"
                    />
                    <textarea
                      rows={3}
                      className="apple-sb-textarea"
                      placeholder="Brief problem statement or interview source..."
                    />
                    <button
                      className="apple-sidebar-cta"
                      style={{ width: 'auto', alignSelf: 'flex-end', padding: '8px 18px' }}
                      onClick={() => {
                        alert('Thank you! Your contribution has been submitted to your faculty for review.');
                        setActiveModal(null);
                      }}
                    >
                      Submit for Review
                    </button>
                  </div>
                </div>
              )}

              {activeModal === 'settings' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#64748b', marginBottom: '4px' }}>
                      Full Name
                    </label>
                    <input
                      type="text"
                      className="apple-sb-input"
                      value={user.display_name || user.reg_no}
                      disabled
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#64748b', marginBottom: '4px' }}>
                      Register Number
                    </label>
                    <input
                      type="text"
                      className="apple-sb-input"
                      value={user.reg_no}
                      disabled
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#64748b', marginBottom: '4px' }}>
                      Role
                    </label>
                    <input
                      type="text"
                      className="apple-sb-input"
                      value={user.role.toUpperCase()}
                      disabled
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

