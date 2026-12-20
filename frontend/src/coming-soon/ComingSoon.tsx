import React from 'react';
import './ComingSoon.css';
import { ArrowLeft, ArrowRight, Clock, ShieldCheck, BarChart3, CalendarClock } from 'lucide-react';

export interface ComingSoonHighlight {
  icon?: React.ReactNode;
  title: string;
  desc: string;
}

export interface ComingSoonProps {
  title?: string;
  subtitle?: string;
  badge?: string;
  highlights?: ComingSoonHighlight[];
  primaryLabel?: string;
  onPrimaryAction?: () => void;
  onBack?: () => void;
}

const DEFAULT_HIGHLIGHTS: ComingSoonHighlight[] = [
  {
    icon: <CalendarClock size={17} strokeWidth={1.9} />,
    title: 'Scheduled Assessments',
    desc: 'Timed campus unit tests and placement screening rounds assigned directly to your section.'
  },
  {
    icon: <ShieldCheck size={17} strokeWidth={1.9} />,
    title: 'Proctored Environment',
    desc: 'Full-screen lockdown, live monitoring, and automatic submission when the timer ends.'
  },
  {
    icon: <BarChart3 size={17} strokeWidth={1.9} />,
    title: 'Verified Scorecards',
    desc: 'Instant test-case evaluation, faculty review, and section-level performance insights.'
  }
];

export const ComingSoon: React.FC<ComingSoonProps> = ({
  title = 'Proctored Exams',
  subtitle = 'Official timed campus assessments and proctored examinations for your section are currently being prepared and will open soon.',
  badge = 'Coming soon',
  highlights = DEFAULT_HIGHLIGHTS,
  primaryLabel = 'Explore practice problems',
  onPrimaryAction,
  onBack
}) => {
  return (
    <div className="cs-page">
      <div className="cs-card">
        <div className="cs-top">
          <span className="cs-badge">
            <Clock size={12} strokeWidth={2.2} />
            <span>{badge}</span>
          </span>

          <h1 className="cs-title">{title}</h1>
          <p className="cs-subtitle">{subtitle}</p>

          {(onPrimaryAction || onBack) && (
            <div className="cs-actions">
              {onPrimaryAction && (
                <button type="button" className="cs-btn cs-btn-primary" onClick={onPrimaryAction}>
                  <span>{primaryLabel}</span>
                  <ArrowRight size={14} strokeWidth={2} />
                </button>
              )}
              {onBack && (
                <button type="button" className="cs-btn cs-btn-secondary" onClick={onBack}>
                  <ArrowLeft size={14} strokeWidth={2} />
                  <span>Back to dashboard</span>
                </button>
              )}
            </div>
          )}
        </div>

        {highlights.length > 0 && (
          <div className="cs-grid" aria-label="Upcoming capabilities">
            {highlights.map((item) => (
              <div key={item.title} className="cs-feature">
                {item.icon && <div className="cs-feature-ico">{item.icon}</div>}
                <h2 className="cs-feature-title">{item.title}</h2>
                <p className="cs-feature-desc">{item.desc}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
