import React from 'react';
import { X, Clock } from 'lucide-react';
import './ForgotPasswordModal.css';

interface ForgotPasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  onResetSuccess?: () => void;
}

export const ForgotPasswordModal: React.FC<ForgotPasswordModalProps> = ({
  isOpen,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fpm-overlay" onClick={onClose} role="dialog" aria-modal="true">
      <div className="fpm-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="fpm-top-glow" />

        <button
          type="button"
          className="fpm-close-btn"
          onClick={onClose}
          aria-label="Close modal"
        >
          <X size={18} />
        </button>

        <div className="fpm-success-box">
          <div className="fpm-icon-wrap">
            <Clock size={30} />
          </div>
          <h2 className="fpm-title">Coming Soon</h2>
          <p className="fpm-success-sub">Under Development</p>

          <button
            type="button"
            className="fpm-submit-btn"
            onClick={onClose}
          >
            <span>Close</span>
          </button>
        </div>
      </div>
    </div>
  );
};
