import React, { useEffect, useState } from 'react';
import './SideBar.css';
import { User, Progress } from '../types';
import { apiRequest } from '../api/client';
import {
  LayoutDashboard,
  GraduationCap,
  ChevronRight,
  FlaskConical,
  FolderKanban,
  Award,
  RotateCcw,
  Swords,
  Video,
  BarChart2,
  Code2,
  MessageSquare,
  GitPullRequest,
  Settings,
  LogOut
} from 'lucide-react';

interface RegisteredCourseItem {
  id: number;
  code: string;
  name: string;
  status?: string;
}

interface SideBarProps {
  activeTab: string;
  selectedCourseId?: number | null;
  onNavigateTab: (tab: string) => void;
  onSelectCourse?: (courseId: number) => void;
  onPrefetchTab?: (tab: string) => void;
  user: User;
  progress: Progress;
  onLogout: () => void;
}

export const SideBar: React.FC<SideBarProps> = ({
  activeTab,
  selectedCourseId = null,
  onNavigateTab,
  onSelectCourse,
  onPrefetchTab,
  progress,
  onLogout
}) => {
  const [coursesHover, setCoursesHover] = useState(false);
  const [registeredCourses, setRegisteredCourses] = useState<RegisteredCourseItem[]>([]);
  const [coursesLoaded, setCoursesLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest<{ courses?: RegisteredCourseItem[] }>('/student/courses')
      .then((res) => {
        if (!active) return;
        setRegisteredCourses(Array.isArray(res?.courses) ? res.courses : []);
        setCoursesLoaded(true);
      })
      .catch(() => {
        if (active) setCoursesLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const prefetch = (tab: string) => () => onPrefetchTab?.(tab);
  const showCourseMenu = coursesHover;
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

          <div
            className="apple-sidebar-course-wrap"
            onMouseEnter={() => {
              setCoursesHover(true);
              onPrefetchTab?.('courses');
            }}
            onMouseLeave={() => setCoursesHover(false)}
          >
            <button
              className={`apple-sidebar-link ${activeTab === 'courses' ? 'active' : ''}`}
              onFocus={() => {
                setCoursesHover(true);
                onPrefetchTab?.('courses');
              }}
              onClick={() => onNavigateTab('courses')}
              id="sidebar-link-courses"
              aria-expanded={showCourseMenu}
            >
              <span className="apple-sidebar-link-main">
                <GraduationCap size={16} />
                <span>My Courses</span>
              </span>
              <ChevronRight className={`apple-sidebar-chevron ${showCourseMenu ? 'open' : ''}`} size={13} />
            </button>

            {showCourseMenu && (
              <div className="apple-sidebar-sublist" role="region" aria-label="Registered Courses">
                {!coursesLoaded ? (
                  <div className="apple-sidebar-subempty">Loading courses…</div>
                ) : registeredCourses.length === 0 ? (
                  <div className="apple-sidebar-subempty">No courses registered</div>
                ) : (
                  registeredCourses.map((c) => {
                    const isPicked = activeTab === 'courses' && selectedCourseId === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        className={`apple-sidebar-sublink ${isPicked ? 'active' : ''}`}
                        title={`${c.code} · ${c.name}`}
                        onClick={() => {
                          if (onSelectCourse) onSelectCourse(c.id);
                          else onNavigateTab('courses');
                        }}
                      >
                        <span className="apple-sidebar-subname">{c.name}</span>
                        <span className="apple-sidebar-subcode">{c.code}</span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          <button
            className={`apple-sidebar-link ${activeTab === 'labs' ? 'active' : ''}`}
            onMouseEnter={prefetch('labs')}
            onFocus={prefetch('labs')}
            onClick={() => onNavigateTab('labs')}
            id="sidebar-link-labs"
          >
            <span className="apple-sidebar-link-main">
              <FlaskConical size={16} />
              <span>Labs</span>
            </span>
          </button>

          <button
            className={`apple-sidebar-link ${activeTab === 'projects' ? 'active' : ''}`}
            onMouseEnter={prefetch('projects')}
            onFocus={prefetch('projects')}
            onClick={() => onNavigateTab('projects')}
            id="sidebar-link-projects"
          >
            <span className="apple-sidebar-link-main">
              <FolderKanban size={16} />
              <span>Projects &amp; Viva</span>
            </span>
          </button>

          <button
            className={`apple-sidebar-link ${activeTab === 'marks-certificates' ? 'active' : ''}`}
            onMouseEnter={prefetch('marks-certificates')}
            onFocus={prefetch('marks-certificates')}
            onClick={() => onNavigateTab('marks-certificates')}
            id="sidebar-link-marks-certificates"
          >
            <span className="apple-sidebar-link-main">
              <Award size={16} />
              <span>Marks &amp; Certs</span>
            </span>
          </button>

          <button
            className={`apple-sidebar-link ${activeTab === 'remedial' ? 'active' : ''}`}
            onMouseEnter={prefetch('remedial')}
            onFocus={prefetch('remedial')}
            onClick={() => onNavigateTab('remedial')}
            id="sidebar-link-remedial"
          >
            <span className="apple-sidebar-link-main">
              <RotateCcw size={16} />
              <span>Remedial Tests</span>
            </span>
          </button>

          <button
            className={`apple-sidebar-link ${activeTab === 'sprints-games' ? 'active' : ''}`}
            onMouseEnter={prefetch('sprints-games')}
            onFocus={prefetch('sprints-games')}
            onClick={() => onNavigateTab('sprints-games')}
            id="sidebar-link-sprints-games"
          >
            <span className="apple-sidebar-link-main">
              <Swords size={16} />
              <span>Sprints &amp; Games</span>
            </span>
          </button>

          <button
            className={`apple-sidebar-link ${activeTab === 'videos' ? 'active' : ''}`}
            onMouseEnter={prefetch('videos')}
            onFocus={prefetch('videos')}
            onClick={() => onNavigateTab('videos')}
            id="sidebar-link-videos"
          >
            <span className="apple-sidebar-link-main">
              <Video size={16} />
              <span>Videos</span>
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
