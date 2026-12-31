import React from 'react';
import './FacultySideBar.css';
import { User } from '../../types';
import {
  Users,
  BookOpen,
  Code2,
  HelpCircle,
  Layers,
  GraduationCap,
  Megaphone,
  Trophy,
  ShieldCheck,
  Video,
  ListChecks,
  GitPullRequest,
  FlaskConical,
  FolderKanban,
  Award,
  RotateCcw,
  Swords,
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
            className={`faculty-sb-link ${activeTab === 'remedial' ? 'active' : ''}`}
            onClick={() => onSelectTab('remedial')}
          >
            <span className="faculty-sb-link-main">
              <RotateCcw size={16} />
              <span>Remedial Tests</span>
            </span>
          </button>

          <button
            className={`faculty-sb-link ${activeTab === 'sprints-games' ? 'active' : ''}`}
            onClick={() => onSelectTab('sprints-games')}
          >
            <span className="faculty-sb-link-main">
              <Swords size={16} />
              <span>Sprints &amp; Games</span>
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

          <button
            className={`faculty-sb-link ${activeTab === 'courses' ? 'active' : ''}`}
            onClick={() => onSelectTab('courses')}
          >
            <span className="faculty-sb-link-main">
              <GraduationCap size={16} />
              <span>Courses</span>
            </span>
          </button>

          <button
            className={`faculty-sb-link ${activeTab === 'labs' ? 'active' : ''}`}
            onClick={() => onSelectTab('labs')}
          >
            <span className="faculty-sb-link-main">
              <FlaskConical size={16} />
              <span>Labs</span>
            </span>
          </button>

          <button
            className={`faculty-sb-link ${activeTab === 'projects' ? 'active' : ''}`}
            onClick={() => onSelectTab('projects')}
          >
            <span className="faculty-sb-link-main">
              <FolderKanban size={16} />
              <span>Projects &amp; Viva</span>
            </span>
          </button>

          <button
            className={`faculty-sb-link ${activeTab === 'marks-certificates' ? 'active' : ''}`}
            onClick={() => onSelectTab('marks-certificates')}
          >
            <span className="faculty-sb-link-main">
              <Award size={16} />
              <span>Marks &amp; Certificates</span>
            </span>
          </button>

          <button
            className={`faculty-sb-link ${activeTab === 'announcements' ? 'active' : ''}`}
            onClick={() => onSelectTab('announcements')}
          >
            <span className="faculty-sb-link-main">
              <Megaphone size={16} />
              <span>Announcements</span>
            </span>
          </button>

          <button
            className={`faculty-sb-link ${activeTab === 'videos' ? 'active' : ''}`}
            onClick={() => onSelectTab('videos')}
          >
            <span className="faculty-sb-link-main">
              <Video size={16} />
              <span>Videos</span>
            </span>
          </button>

          <button
            className={`faculty-sb-link ${activeTab === 'syllabus' ? 'active' : ''}`}
            onClick={() => onSelectTab('syllabus')}
          >
            <span className="faculty-sb-link-main">
              <ListChecks size={16} />
              <span>Syllabus</span>
            </span>
          </button>

          <button
            className={`faculty-sb-link ${activeTab === 'contributions' ? 'active' : ''}`}
            onClick={() => onSelectTab('contributions')}
          >
            <span className="faculty-sb-link-main">
              <GitPullRequest size={16} />
              <span>Contributions</span>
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

          <button
            className={`faculty-sb-link ${activeTab === 'coding-profiles' ? 'active' : ''}`}
            onClick={() => onSelectTab('coding-profiles')}
          >
            <span className="faculty-sb-link-main">
              <Trophy size={16} />
              <span>Coding Profiles</span>
            </span>
          </button>

          {user.is_admin && (
            <button
              className={`faculty-sb-link ${activeTab === 'monitoring' ? 'active' : ''}`}
              onClick={() => onSelectTab('monitoring')}
            >
              <span className="faculty-sb-link-main">
                <ShieldCheck size={16} />
                <span>Shared Monitoring</span>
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

