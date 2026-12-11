import React, { useState, useEffect, useRef } from 'react';
import './FacultyTopBar.css';
import { User } from '../../types';
import { LogOut, ChevronDown } from 'lucide-react';

interface FacultyTopBarProps {
  user: User;
  onSelectTab: (tab: string) => void;
  classes: any[];
  selectedClassId: string;
  onSelectClass: (classId: string) => void;
  onLogout: () => void;
}

export const FacultyTopBar: React.FC<FacultyTopBarProps> = ({
  user,
  onSelectTab,
  classes,
  selectedClassId,
  onSelectClass,
  onLogout
}) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const initial = (user.display_name || user.reg_no).charAt(0).toUpperCase();

  return (
    <header className="faculty-apple-topbar">
      <div className="faculty-apple-left">
        <div className="faculty-apple-brand" onClick={() => onSelectTab('students')}>
          <div className="faculty-apple-squircle">&lt;/&gt;</div>
          <div className="faculty-apple-title">
            Campus<span>Ready</span>
          </div>
          <span className="faculty-role-pill">FACULTY</span>
        </div>
      </div>

      <div className="faculty-apple-right">
        {classes.length > 0 && (
          <select
            className="faculty-class-select"
            value={selectedClassId}
            onChange={(e) => onSelectClass(e.target.value)}
            aria-label="Filter by Section"
          >
            <option value="all">All Sections</option>
            {classes.map((cls: any) => (
              <option key={cls.id} value={String(cls.id)}>
                {cls.code || cls.name}
              </option>
            ))}
          </select>
        )}

        <div className="faculty-avatar-wrap" ref={menuRef}>
          <button
            className="faculty-avatar-btn"
            onClick={() => setIsMenuOpen((prev) => !prev)}
            aria-label="Faculty Profile"
          >
            <span className="faculty-avatar-circle">{initial}</span>
            <span className="faculty-avatar-name">{user.display_name || user.reg_no}</span>
            <ChevronDown size={13} color="#64748b" />
          </button>

          {isMenuOpen && (
            <div className="faculty-popover">
              <div className="faculty-popover-header">
                <div className="faculty-popover-title">{user.display_name || user.reg_no}</div>
                <div className="faculty-popover-sub">
                  {user.reg_no} · {user.is_admin ? 'HOD & Admin' : 'Faculty'}
                </div>
              </div>
              <button
                className="faculty-popover-item"
                onClick={() => {
                  setIsMenuOpen(false);
                  onLogout();
                }}
              >
                <LogOut size={15} />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

