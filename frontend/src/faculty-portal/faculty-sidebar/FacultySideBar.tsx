import React from 'react';
import './FacultySideBar.css';
import { User } from '../../types';
import {
  Users,
  BookOpen,
  Code2,
  HelpCircle,
  Layers,
  Shield,
  LogOut
} from 'lucide-react';

interface FacultySideBarProps {
  user: User;
  activeTab: string;
  onSelectTab: (tab: string) => void;
  studentCount: number;
  onLogout: () => void;
}

export const FacultySideBar: React.FC<FacultySideBarProps> = ({
  user,
  activeTab,
  onSelectTab,
  studentCount,
  onLogout
}) => {
  return (
    <aside className="faculty-apple-sidebar" aria-label="Faculty Sidebar Navigation">
      <div className="faculty-sb-sections">
        <div className="faculty-sb-group">
          <div className="faculty-sb-label">Management</div>

          <button
            className={`faculty-sb-link ${activeTab === 'students' ? 'active' : ''}`}
            onClick={() => onSelectTab('students')}
          >
            <span className="faculty-sb-link-main">
              <Users size={16} />
              <span>Students</span>
            </span>
            {studentCount > 0 && (
              <span className="faculty-sb-badge">{studentCount}</span>
            )}
          </button>

          <button
            className={`faculty-sb-link ${activeTab === 'exams' ? 'active' : ''}`}
            onClick={() => onSelectTab('exams')}
          >
            <span className="faculty-sb-link-main">
              <BookOpen size={16} />
              <span>Exams</span>
            </span>
          </button>

          <button
            className={`faculty-sb-link ${activeTab === 'questions' ? 'active' : ''}`}
            onClick={() => onSelectTab('questions')}
          >
            <span className="faculty-sb-link-main">
              <HelpCircle size={16} />
              <span>Questions</span>
            </span>
          </button>

          <button
            className={`faculty-sb-link ${activeTab === 'sections' ? 'active' : ''}`}
            onClick={() => onSelectTab('sections')}
          >
            <span className="faculty-sb-link-main">
              <Layers size={16} />
              <span>Sections</span>
            </span>
          </button>
        </div>

        <div className="faculty-sb-group">
          <div className="faculty-sb-label">Insights &amp; Admin</div>

          <button
            className={`faculty-sb-link ${activeTab === 'practice' ? 'active' : ''}`}
            onClick={() => onSelectTab('practice')}
          >
            <span className="faculty-sb-link-main">
              <Code2 size={16} />
              <span>Practice</span>
            </span>
          </button>

          {user.is_admin && (
            <button
              className={`faculty-sb-link ${activeTab === 'faculty' ? 'active' : ''}`}
              onClick={() => onSelectTab('faculty')}
            >
              <span className="faculty-sb-link-main">
                <Shield size={16} />
                <span>Co-Faculty</span>
              </span>
            </button>
          )}
        </div>
      </div>

      <div className="faculty-sb-footer">
        <button className="faculty-sb-signout" onClick={onLogout}>
          <LogOut size={16} />
          <span>Sign Out</span>
        </button>
      </div>
    </aside>
  );
};

