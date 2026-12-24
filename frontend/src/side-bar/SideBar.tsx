import React from 'react';
import './SideBar.css';
import { User, Progress } from '../types';
import {
  LayoutDashboard,
  BarChart2,
  Code2,
  MessageSquare,
  GitPullRequest,
  Settings,
  LogOut
} from 'lucide-react';

interface SideBarProps {
  activeTab: string;
  onNavigateTab: (tab: string) => void;
  onPrefetchTab?: (tab: string) => void;
  user: User;
  progress: Progress;
  onLogout: () => void;
}

export const SideBar: React.FC<SideBarProps> = ({
  activeTab,
  onNavigateTab,
  onPrefetchTab,
  progress,
  onLogout
}) => {
  const prefetch = (tab: string) => () => onPrefetchTab?.(tab);
  return (
    <aside className="apple-sidebar" aria-label="Sidebar Navigation">
      <div className="apple-sidebar-sections">
        {/* Workspace Group */}
        <div className="apple-sidebar-group">
          <div className="apple-sidebar-label">Workspace</div>

          <button
            className={`apple-sidebar-link ${activeTab === 'home' ? 'active' : ''}`}
            onClick={() => onNavigateTab('home')}
            id="sidebar-link-dashboard"
          >
            <span className="apple-sidebar-link-main">
              <LayoutDashboard size={16} />
              <span>Dashboard</span>
            </span>
          </button>

          <button
            className={`apple-sidebar-link ${activeTab === 'progress' ? 'active' : ''}`}
            onMouseEnter={prefetch('progress')}
            onFocus={prefetch('progress')}
            onClick={() => onNavigateTab('progress')}
            id="sidebar-link-progress"
          >
            <span className="apple-sidebar-link-main">
              <BarChart2 size={16} />
              <span>My Progress</span>
            </span>
          </button>

          <button
            className={`apple-sidebar-link ${activeTab === 'submissions' ? 'active' : ''}`}
            onMouseEnter={prefetch('submissions')}
            onFocus={prefetch('submissions')}
            onClick={() => onNavigateTab('submissions')}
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
            className={`apple-sidebar-link ${activeTab === 'discuss' ? 'active' : ''}`}
            onMouseEnter={prefetch('discuss')}
            onFocus={prefetch('discuss')}
            onClick={() => onNavigateTab('discuss')}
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
            className={`apple-sidebar-link ${activeTab === 'contribute' ? 'active' : ''}`}
            onMouseEnter={prefetch('contribute')}
            onFocus={prefetch('contribute')}
            onClick={() => onNavigateTab('contribute')}
            id="sidebar-link-contribute"
          >
            <span className="apple-sidebar-link-main">
              <GitPullRequest size={16} />
              <span>Contribute</span>
            </span>
          </button>

          <button
            className={`apple-sidebar-link ${activeTab === 'settings' ? 'active' : ''}`}
            onMouseEnter={prefetch('settings')}
            onFocus={prefetch('settings')}
            onClick={() => onNavigateTab('settings')}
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
  );
};
