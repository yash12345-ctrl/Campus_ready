import React, { useState } from 'react';
import {
  User as UserIcon,
  Hash,
  School,
  GraduationCap,
  Layers,
  Lock,
  Eye,
  EyeOff,
  Phone,
  Mail,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Code2,
  Shield,
  Trophy,
  Check
} from 'lucide-react';
import { apiRequest, setToken } from '../../api/client';
import { User } from '../../types';
import './NewAccount.css';

interface NewAccountProps {
  onBackToLogin: () => void;
  onLoginSuccess?: (user: User) => void;
}

export const NewAccount: React.FC<NewAccountProps> = ({
  onBackToLogin,
  onLoginSuccess
}) => {
  // Form input states
  const [fullName, setFullName] = useState('');
  const [regNo, setRegNo] = useState('');
  const [collegeName, setCollegeName] = useState('');
  const [year, setYear] = useState('1');
  const [section, setSection] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // UI interaction states
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [createdUser, setCreatedUser] = useState<User | null>(null);

  // Real-time validations
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;
  const passwordsMismatch = confirmPassword.length > 0 && password !== confirmPassword;
  const isPasswordLengthOk = password.length >= 6;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!fullName.trim()) {
      setErrorMessage('Please enter your full name.');
      return;
    }

    if (!regNo.trim()) {
      setErrorMessage('Please enter your registration number.');
      return;
    }

    if (!collegeName.trim()) {
      setErrorMessage('Please enter your college or institution name.');
      return;
    }

    if (!password) {
      setErrorMessage('Please enter a secure password.');
      return;
    }

    if (password.length < 6) {
      setErrorMessage('Password must contain at least 6 characters.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match. Please verify both password fields.');
      return;
    }

    if (!email.trim()) {
      setErrorMessage('Please provide your personal email ID.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }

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

      if (res.token) {
        setToken(res.token);
      }

      setCreatedUser(res.user);
    } catch (err: any) {
      setErrorMessage(err.message || 'Unable to create account. Please check your information and try again.');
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

  return (
    <div className="na-fullscreen-root">
      {/* ================================================================
          LEFT PANEL: Immersive Showcase & Institutional Branding
          ================================================================ */}
      <aside className="na-showcase-panel">
        <div className="na-showcase-glow na-glow-1" aria-hidden="true" />
        <div className="na-showcase-glow na-glow-2" aria-hidden="true" />
        <div className="na-showcase-grid-bg" aria-hidden="true" />

        <div className="na-showcase-header">
          <button
            type="button"
            className="na-showcase-brand"
            onClick={onBackToLogin}
            title="Return to CampusReady AI Portal"
          >
            <span className="na-showcase-brand-mark" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 28 28" fill="none">
                <path d="M9 7L3 14L9 21" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M19 7L25 14L19 21" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M16 4L12 24" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
              </svg>
            </span>
            <span className="na-showcase-brand-text">
              CampusReady <span>AI</span>
            </span>
          </button>
        </div>

        <div className="na-showcase-body">
          <div className="na-showcase-badge">
            <Sparkles size={14} />
            <span>Student Onboarding & Access</span>
          </div>

          <h1 className="na-showcase-title">
            Empower Your Code. <br />
            <span className="gradient-text">Master Placements.</span>
          </h1>

          <p className="na-showcase-subtitle">
            Join thousands of engineering students mastering data structures, algorithms, and technical assessments with automated evaluations and live faculty benchmarks.
          </p>

          <div className="na-features-list">
            <div className="na-feature-card">
              <div className="na-feature-icon-box">
                <Code2 size={19} />
              </div>
              <div>
                <h3 className="na-feature-title">154+ Curated Challenges</h3>
                <p className="na-feature-desc">Multi-language compiler sandboxes (C, C++, Java, Python) with instant test verdicts.</p>
              </div>
            </div>

            <div className="na-feature-card">
              <div className="na-feature-icon-box">
                <Shield size={19} />
              </div>
              <div>
                <h3 className="na-feature-title">AI-Powered Proctoring</h3>
                <p className="na-feature-desc">Live webcam gaze tracking, tab-focus monitoring, and automated test evaluations.</p>
              </div>
            </div>

            <div className="na-feature-card">
              <div className="na-feature-icon-box">
                <Trophy size={19} />
              </div>
              <div>
                <h3 className="na-feature-title">University Leaderboards</h3>
                <p className="na-feature-desc">Real-time batch percentiles, XP streaks, and skill radar profiles.</p>
              </div>
            </div>
          </div>
        </div>

        <div className="na-showcase-footer">
          <div className="na-trust-tag">
            <span className="na-trust-dot" />
            <span>Academic Integrity & Placement System</span>
          </div>
        </div>
      </aside>

      {/* ================================================================
          RIGHT PANEL: Full-Screen Form Console
          ================================================================ */}
      <main className="na-form-panel">
        <header className="na-form-nav">
          <div className="na-portal-badge">
            <Sparkles size={14} color="#2563eb" />
            <span>INSTITUTIONAL REGISTRATION</span>
          </div>

          <button
            type="button"
            className="na-back-link"
            onClick={onBackToLogin}
          >
            <ArrowLeft size={15} />
            <span>Back to Sign In</span>
          </button>
        </header>

        <div className="na-form-container">
          {createdUser ? (
            /* Success Card State */
            <div className="na-success-container">
              <div className="na-success-badge-large">
                <CheckCircle2 size={44} />
              </div>
              <h2 className="na-success-heading">Account Created Successfully!</h2>
              <p className="na-success-sub">
                Welcome to <strong>CampusReady AI</strong>, <strong>{createdUser.display_name}</strong>.
                Your student profile has been provisioned and is ready for practice.
              </p>

              <div className="na-details-card">
                <div className="na-details-row">
                  <span className="na-details-label">Registration Number</span>
                  <span className="na-details-value">{createdUser.reg_no}</span>
                </div>
                {collegeName && (
                  <div className="na-details-row">
                    <span className="na-details-label">Institution / College</span>
                    <span className="na-details-value">{collegeName}</span>
                  </div>
                )}
                <div className="na-details-row">
                  <span className="na-details-label">Academic Year & Section</span>
                  <span className="na-details-value">Year {year} · Section {section || 'A'}</span>
                </div>
                {email && (
                  <div className="na-details-row">
                    <span className="na-details-label">Personal Email ID</span>
                    <span className="na-details-value">{email}</span>
                  </div>
                )}
                {phone && (
                  <div className="na-details-row">
                    <span className="na-details-label">Phone Number</span>
                    <span className="na-details-value">{phone}</span>
                  </div>
                )}
              </div>

              <button
                type="button"
                className="na-action-btn"
                onClick={handleEnterPortal}
              >
                <span>Enter Student Portal</span>
                <ArrowRight size={18} />
              </button>
            </div>
          ) : (
            /* Onboarding Form */
            <>
              <div className="na-form-header">
                <h1 className="na-form-title">Create New Account</h1>
                <p className="na-form-desc">
                  Provide your academic credentials to generate your institutional student account.
                </p>
              </div>

              {errorMessage && (
                <div className="na-alert-box" role="alert">
                  <AlertCircle size={18} className="na-alert-icon" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="na-inputs-grid" noValidate>
                {/* Row 1: Full Name & Registration Number */}
                <div className="na-grid-2col">
                  <div className="na-field-group">
                    <label className="na-field-label" htmlFor="na-fullname">
                      <span>Full Name <span className="na-required-star">*</span></span>
                    </label>
                    <div className="na-control-box">
                      <span className="na-icon-prefix">
                        <UserIcon size={17} />
                      </span>
                      <input
                        id="na-fullname"
                        type="text"
                        className="na-text-input"
                        placeholder="e.g. Yash Sharma"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        autoComplete="name"
                        required
                      />
                    </div>
                  </div>

                  <div className="na-field-group">
                    <label className="na-field-label" htmlFor="na-regno">
                      <span>Registration Number <span className="na-required-star">*</span></span>
                    </label>
                    <div className="na-control-box">
                      <span className="na-icon-prefix">
                        <Hash size={17} />
                      </span>
                      <input
                        id="na-regno"
                        type="text"
                        className="na-text-input"
                        placeholder="e.g. 21BCE1001"
                        value={regNo}
                        onChange={(e) => setRegNo(e.target.value.toUpperCase())}
                        autoCapitalize="characters"
                        required
                      />
                    </div>
                  </div>
                </div>

                {/* Row 2: College Name */}
                <div className="na-field-group">
                  <label className="na-field-label" htmlFor="na-college">
                    <span>College Name <span className="na-required-star">*</span></span>
                  </label>
                  <div className="na-control-box">
                    <span className="na-icon-prefix">
                      <School size={17} />
                    </span>
                    <input
                      id="na-college"
                      type="text"
                      className="na-text-input"
                      placeholder="e.g. Hindustan Institute of Technology & Science"
                      value={collegeName}
                      onChange={(e) => setCollegeName(e.target.value)}
                      required
                    />
                  </div>
                </div>

                {/* Row 3: Year & Section */}
                <div className="na-grid-2col">
                  <div className="na-field-group">
                    <label className="na-field-label" htmlFor="na-year">
                      <span>Year <span className="na-required-star">*</span></span>
                    </label>
                    <div className="na-control-box">
                      <span className="na-icon-prefix">
                        <GraduationCap size={17} />
                      </span>
                      <select
                        id="na-year"
                        className="na-text-input"
                        value={year}
                        onChange={(e) => setYear(e.target.value)}
                        required
                      >
                        <option value="1">1st Year (Freshman)</option>
                        <option value="2">2nd Year (Sophomore)</option>
                        <option value="3">3rd Year (Junior)</option>
                        <option value="4">4th Year (Senior)</option>
                      </select>
                    </div>
                  </div>

                  <div className="na-field-group">
                    <label className="na-field-label" htmlFor="na-section">
                      <span>Section</span>
                      <span className="na-optional-hint">e.g. A, B, CSE-1</span>
                    </label>
                    <div className="na-control-box">
                      <span className="na-icon-prefix">
                        <Layers size={17} />
                      </span>
                      <input
                        id="na-section"
                        type="text"
                        className="na-text-input"
                        placeholder="e.g. A"
                        value={section}
                        onChange={(e) => setSection(e.target.value.toUpperCase())}
                      />
                    </div>
                  </div>
                </div>

                {/* Row 4: Phone Number & Email ID */}
                <div className="na-grid-2col">
                  <div className="na-field-group">
                    <label className="na-field-label" htmlFor="na-phone">
                      <span>Phone Number <span className="na-optional-hint">(Mobile)</span></span>
                    </label>
                    <div className="na-control-box">
                      <span className="na-icon-prefix">
                        <Phone size={17} />
                      </span>
                      <input
                        id="na-phone"
                        type="tel"
                        className="na-text-input"
                        placeholder="e.g. +91 98765 43210"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        autoComplete="tel"
                      />
                    </div>
                  </div>

                  <div className="na-field-group">
                    <label className="na-field-label" htmlFor="na-email">
                      <span>Person Email ID <span className="na-required-star">*</span></span>
                    </label>
                    <div className="na-control-box">
                      <span className="na-icon-prefix">
                        <Mail size={17} />
                      </span>
                      <input
                        id="na-email"
                        type="email"
                        className="na-text-input"
                        placeholder="e.g. student@college.edu"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        autoComplete="email"
                        required
                      />
                    </div>
                  </div>
                </div>

                {/* Row 5: Password & Confirm Password */}
                <div className="na-grid-2col">
                  <div className="na-field-group">
                    <label className="na-field-label" htmlFor="na-password">
                      <span>Password <span className="na-required-star">*</span></span>
                    </label>
                    <div className="na-control-box">
                      <span className="na-icon-prefix">
                        <Lock size={17} />
                      </span>
                      <input
                        id="na-password"
                        type={showPassword ? 'text' : 'password'}
                        className="na-text-input"
                        placeholder="Min. 6 characters"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        autoComplete="new-password"
                        required
                      />
                      <button
                        type="button"
                        className="na-eye-toggle"
                        onClick={() => setShowPassword(!showPassword)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>

                  <div className="na-field-group">
                    <label className="na-field-label" htmlFor="na-confirm-password">
                      <span>Confirm Password <span className="na-required-star">*</span></span>
                    </label>
                    <div className="na-control-box">
                      <span className="na-icon-prefix">
                        <Lock size={17} />
                      </span>
                      <input
                        id="na-confirm-password"
                        type={showConfirmPassword ? 'text' : 'password'}
                        className="na-text-input"
                        placeholder="Re-enter password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        autoComplete="new-password"
                        required
                      />
                      <button
                        type="button"
                        className="na-eye-toggle"
                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                      >
                        {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                    {passwordsMatch && (
                      <span className="na-pass-badge na-pass-ok">
                        <Check size={13} strokeWidth={3} />
                        <span>Passwords match</span>
                      </span>
                    )}
                    {passwordsMismatch && (
                      <span className="na-pass-badge na-pass-err">
                        <AlertCircle size={13} />
                        <span>Passwords do not match</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Submit Action */}
                <button
                  type="submit"
                  className="na-action-btn"
                  disabled={loading}
                >
                  {loading ? (
                    <>
                      <div className="na-button-spinner" />
                      <span>Creating Your Account...</span>
                    </>
                  ) : (
                    <>
                      <span>Complete Registration</span>
                      <ArrowRight size={18} />
                    </>
                  )}
                </button>
              </form>

              {/* Already have an account prompt */}
              <p className="na-switch-account">
                Already registered?
                <button
                  type="button"
                  className="na-signin-trigger"
                  onClick={onBackToLogin}
                >
                  Sign in here
                </button>
              </p>
            </>
          )}
        </div>
      </main>
    </div>
  );
};
