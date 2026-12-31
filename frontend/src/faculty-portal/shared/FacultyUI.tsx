import React from 'react';
import { Search, X, CheckCircle2, AlertCircle } from 'lucide-react';
import './faculty-ui.css';

export interface KpiItem {
  label: React.ReactNode;
  value: React.ReactNode;
  meta: string;
  tone?: 'accent' | 'green';
}

export const PageHeader: React.FC<{
  eyebrow?: string;
  badges?: React.ReactNode;
  title: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  kpis?: KpiItem[];
  footer?: React.ReactNode;
}> = ({ eyebrow, badges, title, subtitle, actions, kpis, footer }) => (
  <section className="fp-card">
    <div className="fp-header-top">
      <div>
        {eyebrow && <span className="fp-eyebrow">{eyebrow}</span>}
        {badges && <div className="fp-actions" style={{ marginBottom: '6px' }}>{badges}</div>}
        <h1 className="fp-title">{title}</h1>
        {subtitle && <div className="fp-subtitle">{subtitle}</div>}
      </div>
      {actions && <div className="fp-actions">{actions}</div>}
    </div>
    {kpis && kpis.length > 0 && (
      <div className="fp-kpis">
        {kpis.map((k, i) => (
          <div key={i} className="fp-kpi">
            <div className="fp-kpi-label">{k.label}</div>
            <div className={`fp-kpi-value ${k.tone || ''}`}>{k.value}</div>
            <div className="fp-kpi-meta">{k.meta}</div>
          </div>
        ))}
      </div>
    )}
    {footer}
  </section>
);

export const Modal: React.FC<{
  title: string;
  subtitle?: string;
  wide?: boolean;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ title, subtitle, wide, onClose, children }) => (
  <div className="fp-backdrop" onClick={onClose}>
    <div
      className={`fp-modal ${wide ? 'wide' : ''}`}
      onClick={(e) => e.stopPropagation()}
      role="dialog"
      aria-modal="true"
    >
      <div className="fp-modal-head">
        <div>
          <h3>{title}</h3>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <button type="button" className="fp-icon-btn" onClick={onClose} aria-label="Close">
          <X size={15} />
        </button>
      </div>
      {children}
    </div>
  </div>
);

export const SearchInput: React.FC<{
  value: string;
  onChange: (val: string) => void;
  placeholder: string;
}> = ({ value, onChange, placeholder }) => (
  <div className="fp-search">
    <Search size={14} className="fp-search-icon" />
    <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    {value && (
      <button type="button" className="fp-search-clear" onClick={() => onChange('')} aria-label="Clear">
        <X size={13} />
      </button>
    )}
  </div>
);

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange
}: {
  options: { value: T; label: React.ReactNode; count?: number; disabled?: boolean }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="fp-segment" role="tablist">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          role="tab"
          disabled={opt.disabled}
          aria-selected={value === opt.value}
          className={`fp-seg-btn ${value === opt.value ? 'active' : ''}`}
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
          {opt.count !== undefined && <span className="fp-seg-count">{opt.count}</span>}
        </button>
      ))}
    </div>
  );
}

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  message: string;
  action?: React.ReactNode;
}> = ({ icon, title, message, action }) => (
  <div className="fp-empty">
    <div className="fp-empty-icon">{icon}</div>
    <h3>{title}</h3>
    <p>{message}</p>
    {action}
  </div>
);

export const Field: React.FC<{
  label: React.ReactNode;
  right?: React.ReactNode;
  children: React.ReactNode;
}> = ({ label, right, children }) => (
  <div className="fp-field">
    <div className="fp-row-between" style={{ marginBottom: right ? '5px' : 0 }}>
      <label style={{ marginBottom: right ? 0 : undefined }}>{label}</label>
      {right}
    </div>
    {children}
  </div>
);

export const Toast: React.FC<{ message: string }> = ({ message }) =>
  message ? (
    <div className="fp-toast" role="status">
      <CheckCircle2 size={15} />
      <span>{message}</span>
    </div>
  ) : null;

export const Alert: React.FC<{ kind: 'error' | 'success'; children: React.ReactNode }> = ({ kind, children }) => (
  <div className={`fp-alert ${kind}`}>
    {kind === 'error' ? <AlertCircle size={15} /> : <CheckCircle2 size={15} />}
    <div>{children}</div>
  </div>
);

export const Avatar: React.FC<{
  src?: string | null;
  name?: string;
  size?: number;
}> = ({ src, name, size = 34 }) => {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  const initials = parts.length >= 2 ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase() : String(name || '?').slice(0, 2).toUpperCase();
  return (
    <span className="fp-avatar" style={{ width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.36)) }}>
      {src ? <img src={src} alt={name || 'Avatar'} /> : initials}
    </span>
  );
};

export function compressPhotoFile(file: File, maxDim = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) return reject(new Error('Please choose an image file (PNG, JPG, or WebP).'));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unsupported.'));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
