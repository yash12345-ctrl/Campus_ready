import React, { useEffect, useState } from 'react';
import { Laptop, Code2, X, Copy, Check, Sparkles } from 'lucide-react';
import './DesktopRequiredModal.css';

interface DesktopRequiredModalProps {
  isOpen: boolean;
  itemLabel?: string;
  description?: string;
  onClose: () => void;
}

export const DesktopRequiredModal: React.FC<DesktopRequiredModalProps> = ({
  isOpen,
  itemLabel,
  description,
  onClose
}) => {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures on restricted contexts
    }
  };

  return (
    <div
      className="drm-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="drm-title"
    >
      <div className="drm-card" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="drm-close"
          onClick={onClose}
          aria-label="Close popup"
        >
          <X size={17} />
        </button>

        <div className="drm-visual" aria-hidden="true">
          <div className="drm-icon-circle">
            <Laptop size={30} strokeWidth={1.9} />
            <span className="drm-icon-badge">
              <Code2 size={13} strokeWidth={2.3} />
            </span>
          </div>
        </div>

        {itemLabel && (
          <div className="drm-question-pill" title={itemLabel}>
            <span>{itemLabel}</span>
          </div>
        )}

        <h2 id="drm-title" className="drm-title">
          Switch to Laptop or Computer
        </h2>

        <p className="drm-desc">
          {description || (
            <>
              Coding questions require a full code editor and live compiler. Please open{' '}
              <strong>CampusReady</strong> on a laptop or desktop computer to write, run, and submit your code.
            </>
          )}
        </p>

        <div className="drm-tip">
          <Sparkles size={14} className="drm-tip-ico" />
          <span>MCQs, progress tracking, discussions, and rankings work seamlessly on mobile.</span>
        </div>

        <div className="drm-actions">
          <button type="button" className="drm-btn-primary" onClick={onClose}>
            Got it
          </button>
          <button type="button" className="drm-btn-secondary" onClick={handleCopyLink}>
            {copied ? <Check size={15} className="drm-check" /> : <Copy size={15} />}
            <span>{copied ? 'Link copied!' : 'Copy portal link'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
