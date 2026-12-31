import React from 'react';
import './LabCoverBanner.css';
import { Calendar, Code2, Cpu, ListChecks, Lock } from 'lucide-react';

interface LabCoverBannerProps {
  kind: 'lab_set' | 'guided' | 'colab' | string;
  courseCode?: string | null;
  scheduledDate?: string | null;
  gpuType?: string;
  exerciseCount?: number;
  stepCount?: number;
  completedSteps?: number;
  labRoomOnly?: boolean;
  locked?: boolean;
  viaMakeup?: boolean;
  marksLabel?: string | null;
}

export const LabCoverBanner: React.FC<LabCoverBannerProps> = ({
  kind,
  courseCode,
  scheduledDate,
  gpuType = 'T4',
  exerciseCount = 0,
  stepCount = 0,
  completedSteps = 0,
  labRoomOnly = false,
  locked = false,
  viaMakeup = false,
  marksLabel = null
}) => {
  const safeKind = kind === 'colab' || kind === 'guided' ? kind : 'lab_set';
  const dateStr = scheduledDate
    ? new Date(scheduledDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : null;

  return (
    <div className={`lab-cover ${safeKind}`}>
      <div className="lab-cover-grid-bg" aria-hidden="true" />

      <div className="lab-cover-top">
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
          <span className={`lab-cover-chip ${safeKind === 'colab' ? 'amber' : safeKind === 'guided' ? 'green' : ''}`}>
            {safeKind === 'colab' ? (
              <>
                <Cpu size={12} /> Colab {gpuType} GPU
              </>
            ) : safeKind === 'guided' ? (
              <>
                <ListChecks size={12} /> Guided Lab
              </>
            ) : (
              <>
                <Code2 size={12} /> Lab Exercise Set
              </>
            )}
          </span>
          {courseCode && <span className="lab-cover-chip">{courseCode}</span>}
          {dateStr && (
            <span className="lab-cover-chip">
              <Calendar size={11} /> {dateStr}
            </span>
          )}
        </div>

        {labRoomOnly && (
          <span className={`lab-cover-chip ${locked ? 'red' : 'green'}`}>
            <Lock size={11} /> {locked ? 'Lab Room Only' : viaMakeup ? 'Make-up Open' : 'Lab Verified'}
          </span>
        )}
      </div>

      <div className="lab-cover-visual">
        {safeKind === 'colab' ? (
          <div className="lab-cover-window" aria-hidden="true">
            <div className="lab-cover-dots">
              <span style={{ background: '#f59e0b' }} />
              <span style={{ background: '#fbbf24' }} />
              <span style={{ background: '#22c55e' }} />
              <span style={{ width: 'auto', height: 'auto', marginLeft: '6px', color: '#94a3b8', fontSize: '10px' }}>
                starter_notebook.ipynb
              </span>
            </div>
            <div>
              <span style={{ color: '#fbbf24' }}>[1]</span>{' '}
              <span style={{ color: '#93c5fd' }}>import</span> torch{' '}
              <span style={{ color: '#64748b' }}># Free {gpuType} GPU</span>
            </div>
            <div style={{ color: '#86efac' }}>✓ CUDA ready · Auto-checks + Viva</div>
          </div>
        ) : safeKind === 'guided' ? (
          <div className="lab-cover-window" aria-hidden="true">
            <div className="lab-cover-dots">
              <span style={{ background: '#34d399' }} />
              <span style={{ background: '#10b981' }} />
              <span style={{ background: '#14b8a6' }} />
              <span style={{ width: 'auto', height: 'auto', marginLeft: '6px', color: '#94a3b8', fontSize: '10px' }}>
                step_checklist.sh
              </span>
            </div>
            <div style={{ color: '#6ee7b7' }}>
              ✓ Step-by-step walkthrough ({completedSteps}/{stepCount || 1})
            </div>
            <div style={{ color: '#cbd5e1' }}>$ track_progress --live</div>
          </div>
        ) : (
          <div className="lab-cover-window" aria-hidden="true">
            <div className="lab-cover-dots">
              <span style={{ background: '#f87171' }} />
              <span style={{ background: '#fbbf24' }} />
              <span style={{ background: '#4ade80' }} />
              <span style={{ width: 'auto', height: 'auto', marginLeft: '6px', color: '#94a3b8', fontSize: '10px' }}>
                lab_set.c
              </span>
            </div>
            <div>
              <span style={{ color: '#93c5fd' }}>int</span> main() {'{'} <span style={{ color: '#86efac' }}>/* {exerciseCount || 'Custom'} exercises */</span> {'}'}
            </div>
            <div style={{ color: '#93c5fd' }}>→ Personalized student exercise set</div>
          </div>
        )}

        {marksLabel && (
          <div className="lab-cover-badge-box">
            <span className="lab-cover-score">{marksLabel}</span>
          </div>
        )}
      </div>
    </div>
  );
};
