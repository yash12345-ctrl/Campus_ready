import React, { useState } from 'react';
import { Eye, EyeOff, Loader2, ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { apiRequest, setToken } from '../../api/client';
import { User } from '../../types';
import '../Login.css';
import './NewAccount.css';

interface NewAccountProps {
  onBackToLogin: () => void;
  onLoginSuccess?: (user: User) => void;
  embedded?: boolean;
  stageClassName?: string;
}

type FieldKey = 'fullName' | 'regNo' | 'collegeName' | 'email' | 'password' | 'confirmPassword';

const CURRENT_YEAR = new Date().getFullYear();

const BrandMark: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M8 6L2 12L8 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M16 6L22 12L16 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M14 4L10 20" stroke="#10B981" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

export const NewAccount: React.FC<NewAccountProps> = ({
  onBackToLogin,
  onLoginSuccess,
  embedded = false,
  stageClassName = ''
}) => {
  const [fullName, setFullName] = useState('');
  const [regNo, setRegNo] = useState('');
  const [collegeName, setCollegeName] = useState('');
  const [year, setYear] = useState('1');
  const [section, setSection] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [createdUser, setCreatedUser] = useState<User | null>(null);

  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;
  const passwordsMismatch = confirmPassword.length > 0 && password !== confirmPassword;

  const clearFieldError = (key: FieldKey) => {
    if (fieldErrors[key]) {
      setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const nextErr: Partial<Record<FieldKey, string>> = {};
    if (!fullName.trim()) nextErr.fullName = 'Enter your full name.';
    if (!regNo.trim()) nextErr.regNo = 'Enter your registration number.';
    if (!collegeName.trim()) nextErr.collegeName = 'Enter your college name.';
    if (!email.trim()) {
      nextErr.email = 'Enter your email address.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErr.email = 'Enter a valid email address.';
    }
    if (!password) {
      nextErr.password = 'Enter a password.';
    } else if (password.length < 8 || password.length > 128) {
      nextErr.password = 'Must be 8–128 characters.';
    }
    if (password && password !== confirmPassword) {
      nextErr.confirmPassword = 'Passwords do not match.';
    }

    if (Object.keys(nextErr).length > 0) {
      setFieldErrors(nextErr);
      return;
    }

    setFieldErrors({});
    setLoading(true);
    try {
      const payload = {
        full_name: fullName.trim(),
        reg_no: regNo.trim().toUpperCase(),
        college_name: collegeName.trim(),
        year: parseInt(year, 10) || 1,
        section: section.trim().toUpperCase() || 'A',
        password,
        phone: phone.trim(),
        email: email.trim().toLowerCase()
      };

      const res = await apiRequest<{
        ok: boolean;
        message: string;
        token: string;
        user: User;
      }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      if (res.token) setToken(res.token);
      setCreatedUser(res.user);
    } catch (err: any) {
      setFormError(err?.message || 'Unable to create account. Check your details and try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleEnterPortal = () => {
    if (createdUser && onLoginSuccess) {
      onLoginSuccess(createdUser);
    } else {
      onBackToLogin();
    }
  };

  const previewReg = regNo.trim() || '21BCE1001';
  const previewName = fullName.trim() || 'Yash Sharma';
  const previewSection = section.trim() || 'A';

  const panels = (
    <>
      {/* Left Panel: Live Account Provisioning Preview */}
      <aside className="lp-left" aria-label="Account provisioning preview">
        <div className={`lp-panel-anim lp-panel-left ${stageClassName}`}>
          <div className="lp-editor" aria-hidden="true">
            <div className="lp-editor-head">
              <div className="lp-editor-file lp-mono">
                <span className="lp-dots"><i /><i /><i /></span>
                <span>student_profile.json</span>
              </div>
              <span className="lp-editor-meta lp-mono">Role · Student</span>
            </div>

            <pre className="lp-code lp-mono">
              <div className="lp-code-line">
                <span className="lp-ln">1</span>
                <span>{'{'}</span>
              </div>
              <div className="lp-code-line">
                <span className="lp-ln">2</span>
                <span>  <span className="lp-kw">&quot;reg_no&quot;</span>: <span className="lp-ac">&quot;{previewReg}&quot;</span>,</span>
              </div>
              <div className="lp-code-line">
                <span className="lp-ln">3</span>
                <span>  <span className="lp-kw">&quot;name&quot;</span>: <span className="lp-fn">&quot;{previewName}&quot;</span>,</span>
              </div>
              <div className="lp-code-line">
                <span className="lp-ln">4</span>
                <span>  <span className="lp-kw">&quot;batch&quot;</span>: <span className="lp-fn">&quot;Year {year} · Sec {previewSection}&quot;</span>,</span>
              </div>
              <div className="lp-code-line">
                <span className="lp-ln">5</span>
                <span>  <span className="lp-kw">&quot;runtimes&quot;</span>: [<span className="lp-fn">&quot;C&quot;</span>, <span className="lp-fn">&quot;C++20&quot;</span>, <span className="lp-fn">&quot;Java&quot;</span>, <span className="lp-fn">&quot;Py3&quot;</span>],</span>
              </div>
              <div className="lp-code-line">
                <span className="lp-ln">6</span>
                <span>  <span className="lp-kw">&quot;access&quot;</span>: [<span className="lp-fn">&quot;practice&quot;</span>, <span className="lp-fn">&quot;exams&quot;</span>, <span className="lp-fn">&quot;labs&quot;</span>]</span>
              </div>
              <div className="lp-code-line">
                <span className="lp-ln">7</span>
                <span>{'}'} <span className="lp-cm">// instant sandbox provisioning</span></span>
              </div>
            </pre>

            <div className="lp-judge">
              <div className="lp-status-row lp-mono">
                <span className="lp-status-ok">
                  <span className="lp-status-dot" />
                  {createdUser ? 'Provisioned • Account Active' : 'Ready • Institutional Verification'}
                </span>
                <span className="lp-status-mem">4 Languages</span>
              </div>
              <div className="lp-cases lp-mono">
                <span className="lp-case-pill"><b>PASS</b> 150+ DSA Problems</span>
                <span className="lp-case-pill"><b>PASS</b> Proctored &amp; Remedial Suites</span>
              </div>
            </div>
          </div>

          <p className="lp-proof">
            One institutional account for coding practice, proctored exams, guided labs, and semester marks.
          </p>
        </div>
      </aside>

      {/* Right Panel: Registration Form / Success State */}
      <main className="lp-right na-right">
        <div className={`lp-form-wrap na-form-wrap lp-panel-anim lp-panel-right ${stageClassName}`}>
          <div className="lp-brand lp-mobile-brand">
            <span className="lp-logo-box"><BrandMark /></span>
            <span className="lp-brand-name">CampusReady</span>
          </div>

          {createdUser ? (
            <div className="na-success">
              <div className="na-success-eyebrow lp-mono">
                <span className="lp-status-dot" />
                Account Provisioned
              </div>
              <h1 className="lp-heading">Welcome, {createdUser.display_name}</h1>
              <p className="lp-sub">
                Your student workspace is active and linked to your institutional profile.
              </p>

              <div className="lp-spec-card na-summary-card">
                <div className="lp-spec-head lp-mono">
                  <span className="lp-spec-path">
                    <span className="lp-dots"><i /><i /><i /></span>
                    <span>account / summary</span>
                  </span>
                  <span className="lp-spec-badge">Active</span>
                </div>
                <div className="lp-spec-rows lp-mono">
                  <div className="lp-spec-row">
                    <span className="lp-spec-lbl">Registration No</span>
                    <span className="lp-spec-ok">{createdUser.reg_no}</span>
                  </div>
                  {collegeName && (
                    <div className="lp-spec-row">
                      <span className="lp-spec-lbl">Institution</span>
                      <span className="lp-spec-val">{collegeName}</span>
                    </div>
                  )}
                  <div className="lp-spec-row">
                    <span className="lp-spec-lbl">Year &amp; Section</span>
                    <span className="lp-spec-val">Year {year} · Section {section || 'A'}</span>
                  </div>
                  {email && (
                    <div className="lp-spec-row">
                      <span className="lp-spec-lbl">Email</span>
                      <span className="lp-spec-val">{email}</span>
                    </div>
                  )}
                  {phone && (
                    <div className="lp-spec-row">
                      <span className="lp-spec-lbl">Phone</span>
                      <span className="lp-spec-val">{phone}</span>
                    </div>
                  )}
                </div>
              </div>

              <button type="button" className="lp-submit" onClick={handleEnterPortal}>
                <span>Enter Student Portal</span>
                <ArrowRight size={15} />
              </button>
            </div>
          ) : (
            <>
              <h1 className="lp-heading">Create your account</h1>
              <p className="lp-sub">
                Enter your academic details to set up your CampusReady workspace.
              </p>

              {formError && <div className="lp-alert error" role="alert">{formError}</div>}

              <form className="lp-form na-form" onSubmit={handleSubmit} noValidate>
                <div className="na-row">
                  <div className="lp-field">
                    <label htmlFor="na-fullname" className="lp-label">Full Name</label>
                    <input
                      id="na-fullname"
                      type="text"
                      autoComplete="name"
                      placeholder="Yash Sharma"
                      className={`lp-input ${fieldErrors.fullName ? 'is-error' : ''}`}
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        clearFieldError('fullName');
                      }}
                      aria-invalid={Boolean(fieldErrors.fullName)}
                    />
                    {fieldErrors.fullName && <p className="lp-field-err" role="alert">{fieldErrors.fullName}</p>}
                  </div>

                  <div className="lp-field">
                    <label htmlFor="na-regno" className="lp-label">Registration Number</label>
                    <input
                      id="na-regno"
                      type="text"
                      autoCapitalize="characters"
                      placeholder="21BCE1001"
                      className={`lp-input lp-mono ${fieldErrors.regNo ? 'is-error' : ''}`}
                      value={regNo}
                      onChange={(e) => {
                        setRegNo(e.target.value.toUpperCase());
                        clearFieldError('regNo');
                      }}
                      aria-invalid={Boolean(fieldErrors.regNo)}
                    />
                    {fieldErrors.regNo && <p className="lp-field-err" role="alert">{fieldErrors.regNo}</p>}
                  </div>
                </div>

                <div className="lp-field">
                  <label htmlFor="na-college" className="lp-label">College Name</label>
                  <input
                    id="na-college"
                    type="text"
                    placeholder="Hindustan Institute of Technology & Science"
                    className={`lp-input ${fieldErrors.collegeName ? 'is-error' : ''}`}
                    value={collegeName}
                    onChange={(e) => {
                      setCollegeName(e.target.value);
                      clearFieldError('collegeName');
                    }}
                    aria-invalid={Boolean(fieldErrors.collegeName)}
                  />
                  {fieldErrors.collegeName && <p className="lp-field-err" role="alert">{fieldErrors.collegeName}</p>}
                </div>

                <div className="na-row">
                  <div className="lp-field">
                    <label htmlFor="na-year" className="lp-label">Academic Year</label>
                    <select
                      id="na-year"
                      className="lp-input na-select"
                      value={year}
                      onChange={(e) => setYear(e.target.value)}
                    >
                      <option value="1">1st Year (Freshman)</option>
                      <option value="2">2nd Year (Sophomore)</option>
                      <option value="3">3rd Year (Junior)</option>
                      <option value="4">4th Year (Senior)</option>
                    </select>
                  </div>

                  <div className="lp-field">
                    <div className="lp-label-row">
                      <label htmlFor="na-section" className="lp-label">Section</label>
                      <span className="na-hint">Optional</span>
                    </div>
                    <input
                      id="na-section"
                      type="text"
                      placeholder="A, B, CSE-1"
                      className="lp-input"
                      value={section}
                      onChange={(e) => setSection(e.target.value.toUpperCase())}
                    />
                  </div>
                </div>

                <div className="na-row">
                  <div className="lp-field">
                    <div className="lp-label-row">
                      <label htmlFor="na-phone" className="lp-label">Phone Number</label>
                      <span className="na-hint">Optional</span>
                    </div>
                    <input
                      id="na-phone"
                      type="tel"
                      autoComplete="tel"
                      placeholder="+91 98765 43210"
                      className="lp-input"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </div>

                  <div className="lp-field">
                    <label htmlFor="na-email" className="lp-label">Personal Email ID</label>
                    <input
                      id="na-email"
                      type="email"
                      autoComplete="email"
                      placeholder="student@college.edu"
                      className={`lp-input ${fieldErrors.email ? 'is-error' : ''}`}
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        clearFieldError('email');
                      }}
                      aria-invalid={Boolean(fieldErrors.email)}
                    />
                    {fieldErrors.email && <p className="lp-field-err" role="alert">{fieldErrors.email}</p>}
                  </div>
                </div>

                <div className="na-row">
                  <div className="lp-field">
                    <label htmlFor="na-password" className="lp-label">Password</label>
                    <div className="lp-input-wrap">
                      <input
                        id="na-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        placeholder="Min. 8 characters"
                        className={`lp-input has-toggle ${fieldErrors.password ? 'is-error' : ''}`}
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          clearFieldError('password');
                        }}
                        aria-invalid={Boolean(fieldErrors.password)}
                      />
                      <button
                        type="button"
                        className="lp-eye-btn"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                    {fieldErrors.password && <p className="lp-field-err" role="alert">{fieldErrors.password}</p>}
                  </div>

                  <div className="lp-field">
                    <label htmlFor="na-confirm-password" className="lp-label">Confirm Password</label>
                    <div className="lp-input-wrap">
                      <input
                        id="na-confirm-password"
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        placeholder="Re-enter password"
                        className={`lp-input has-toggle ${fieldErrors.confirmPassword || passwordsMismatch ? 'is-error' : ''}`}
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value);
                          clearFieldError('confirmPassword');
                        }}
                        aria-invalid={Boolean(fieldErrors.confirmPassword || passwordsMismatch)}
                      />
                      <button
                        type="button"
                        className="lp-eye-btn"
                        onClick={() => setShowConfirmPassword((v) => !v)}
                        aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                      >
                        {showConfirmPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                    {fieldErrors.confirmPassword ? (
                      <p className="lp-field-err" role="alert">{fieldErrors.confirmPassword}</p>
                    ) : passwordsMismatch ? (
                      <p className="lp-field-err" role="alert">Passwords do not match.</p>
                    ) : passwordsMatch ? (
                      <p className="na-match-ok lp-mono">
                        <Check size={12} /> Passwords match
                      </p>
                    ) : null}
                  </div>
                </div>

                <button type="submit" className="lp-submit" disabled={loading}>
                  {loading ? (
                    <>
                      <Loader2 size={15} className="lp-spin" />
                      <span>Creating account…</span>
                    </>
                  ) : (
                    <span>Create Account</span>
                  )}
                </button>
              </form>

              <p className="lp-footer">
                Already have an account?{' '}
                <button type="button" onClick={onBackToLogin}>Sign in</button>
              </p>
            </>
          )}
        </div>
      </main>
    </>
  );

  if (embedded) return panels;

  return (
    <div className="lp-page">
      <header className="lp-topbar">
        <div className="lp-topbar-inner">
          <div className="lp-top-left">
            <a
              href="#login"
              className="lp-top-brand"
              onClick={(e) => {
                e.preventDefault();
                onBackToLogin();
              }}
            >
              <span className="lp-top-emblem"><BrandMark /></span>
              <span>CampusReady</span>
            </a>
            <span className="lp-top-sep" aria-hidden="true" />
            <span className="lp-top-status lp-mono">
              <span className="lp-status-dot" />
              Judge Online
            </span>
          </div>

          <div className="na-top-center lp-mono" aria-hidden="true">
            student / registration
          </div>

          <div className="lp-top-actions">
            <button type="button" className="lp-top-signin na-back-btn" onClick={onBackToLogin}>
              <ArrowLeft size={13} />
              <span>Back to Sign In</span>
            </button>
          </div>
        </div>
      </header>

      <div className="lp-shell">
        <div className="lp-bg-media" aria-hidden="true">
          <video
            className="lp-bg-video"
            autoPlay
            loop
            muted
            playsInline
            preload="metadata"
            poster="/login-bg-poster.jpg"
          >
            <source src="/login-bg.mp4" type="video/mp4" />
          </video>
          <div className="lp-bg-scrim" />
        </div>
        {panels}
      </div>

      <footer className="lp-global-footer" aria-label="Footer">
        <div className="lp-gf-inner">
          <div className="lp-gf-bottom na-gf-bottom">
            <span>Copyright © {CURRENT_YEAR} CampusReady Inc. All rights reserved.</span>
            <span className="lp-gf-status lp-mono">
              <span className="lp-status-dot" />
              All Systems Operational
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
};
