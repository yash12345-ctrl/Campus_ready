import React, { useRef, useState } from 'react';
import './Login.css';
import { apiRequest, setToken } from '../api/client';
import { User } from '../types';
import { NewAccount } from './new account/NewAccount';
import { ForgotPasswordModal } from './forget password/ForgotPasswordModal';
import {
  Code2,
  BarChart3,
  Trophy,
  User as UserIcon,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  Info,
  Loader2,
  ShieldCheck,
  Terminal,
  Shield,
  Gamepad2,
  Brain,
  GraduationCap,
  Layers,
  Sparkles,
  BookOpen,
  Cpu,
  Check,
  ChevronRight
} from 'lucide-react';

interface LoginProps {
  initialNotice?: string | null;
  onLoginSuccess: (user: User) => void;
}

const BrandMark: React.FC<{ size?: number }> = ({ size = 24 }) => (
  <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
    <path d="M9 7L3 14L9 21" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M19 7L25 14L19 21" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M16 4L12 24" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
  </svg>
);

const FEATURES = [
  { icon: Code2, title: 'Solve Problems', desc: 'Practice DSA, algorithms & more' },
  { icon: BarChart3, title: 'Track Progress', desc: 'See your stats and improve consistently' },
  { icon: Trophy, title: 'Compete & Grow', desc: 'Take part in contests and climb the rankings' }
];

const STATS = [
  { value: '154+', label: 'Practice challenges' },
  { value: '4', label: 'Compilers (C, C++, Java, Python)' },
  { value: 'AI', label: 'Webcam proctoring' }
];

const MOBILE_TRUST = [
  { icon: Code2, value: '154+', label: 'Challenges' },
  { icon: Terminal, value: '4 Langs', label: 'C · C++ · Java · Py' },
  { icon: Shield, value: 'AI Live', label: 'Proctoring' }
];

const IS_DESKTOP = typeof window !== 'undefined' && window.innerWidth > 768;

const PLATFORM_FEATURES = [
  {
    icon: Terminal,
    tag: 'Interactive Sandbox',
    title: 'Zero-Latency Multi-Language Compiler',
    desc: 'Write, debug, and execute code in C, C++, Java, and Python with real-time test verification and standard input/output streaming.',
    badge: 'C · C++ · Java · Python'
  },
  {
    icon: Shield,
    tag: 'Anti-Cheat Engine',
    title: 'AI-Proctored Examination Suite',
    desc: 'Conduct secure university assessments with real-time face detection, tab-switching alerts, full-screen lockdown, and automated audit logs.',
    badge: 'Live Webcam AI'
  },
  {
    icon: Gamepad2,
    tag: 'Gamified Logic',
    title: 'Robot Maze Coding Challenge',
    desc: 'An interactive algorithmic maze puzzle where students write loops, conditions, and turn routines to guide robots out of dynamic grids.',
    badge: 'Algorithmic Visualizer'
  },
  {
    icon: Brain,
    tag: 'Placement Ready',
    title: 'AI Mock Interviews & Prep',
    desc: 'Company-specific interview tracks covering technical fundamentals, quantitative aptitude, and behavioral questions with instant scoring.',
    badge: '17 Core Topics'
  },
  {
    icon: Trophy,
    tag: 'Gamification',
    title: 'Live University Leaderboard & Streaks',
    desc: 'Drive daily practice habits with XP rewards, difficulty multipliers, 7-day streak tracking, and real-time class/department rankings.',
    badge: 'Real-time Rank'
  },
  {
    icon: GraduationCap,
    tag: 'Institutional Portal',
    title: 'Faculty Assessment & Analytics',
    desc: 'Complete faculty dashboard for scheduling proctored exams, authoring questions with hidden test cases, and viewing section pass-rate heatmaps.',
    badge: 'Faculty & Admin Suite'
  }
];

const TRACKS = [
  {
    icon: Code2,
    name: 'Programming & DSA',
    tagline: 'Foundations to Advanced Algorithms',
    count: '90+ Problems',
    topics: ['C Fundamentals', 'Loops & Pointers', 'Arrays & Strings', 'Data Structures', 'OOP Concepts'],
    color: 'blue'
  },
  {
    icon: Layers,
    name: 'Quantitative & Aptitude',
    tagline: 'Placement Screening Mastery',
    count: '34+ Problems',
    topics: ['Number Systems', 'Percentages & Profit', 'Time & Work', 'Logical Reasoning', 'Verbal Ability'],
    color: 'amber'
  },
  {
    icon: Cpu,
    name: 'Technical & CS Core',
    tagline: 'Core Engineering Subjects',
    count: '30+ Problems',
    topics: ['Database Systems (DBMS)', 'Operating Systems', 'Computer Networks', 'Software Engineering'],
    color: 'emerald'
  }
];

export const Login: React.FC<LoginProps> = ({ initialNotice = null, onLoginSuccess }) => {
  const [view, setView] = useState<'login' | 'register'>('login');
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [regNo, setRegNo] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(initialNotice);

  // Forced password change state
  const [mustChange, setMustChange] = useState(false);
  const [newPassword, setNewPassword] = useState('');

  const loginCardRef = useRef<HTMLDivElement>(null);
  const regInputRef = useRef<HTMLInputElement>(null);

  const scrollToLogin = () => {
    loginCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    regInputRef.current?.focus();
  };

  const showNotice = (msg: string) => {
    setError(null);
    setNotice(msg);
  };

  const handleCapsCheck = (e: React.KeyboardEvent<HTMLInputElement>) => {
    setCapsLock(e.getModifierState('CapsLock'));
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);

    try {
      const res = await apiRequest<{ token: string; user: User }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ reg_no: regNo.trim(), password })
      });

      setToken(res.token);
      if (res.user.must_change_password) {
        setMustChange(true);
      } else {
        onLoginSuccess(res.user);
      }
    } catch (err: any) {
      setError(err.message || 'Login failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);

    try {
      await apiRequest('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ current_password: password, new_password: newPassword })
      });

      const me = await apiRequest<User>('/me');
      onLoginSuccess(me);
    } catch (err: any) {
      setError(err.message || 'Failed to update password');
    } finally {
      setLoading(false);
    }
  };

  if (view === 'register') {
    return (
      <NewAccount
        onBackToLogin={() => setView('login')}
        onLoginSuccess={onLoginSuccess}
      />
    );
  }

  return (
    <div className="cr-auth-page">
      <div className="cr-bg-canvas" aria-hidden="true">
        <div className="cr-bg-grid" />
        <div className="cr-bg-glow cr-bg-glow-1" />
        <div className="cr-bg-glow cr-bg-glow-2" />
      </div>

      {/* Top Navigation */}
      <header className="cr-auth-navbar">
        <div className="cr-navbar-content">
          <a href="#" className="cr-brand-logo" aria-label="Campus Ready home">
            <span className="cr-brand-mark">
              <BrandMark size={22} />
            </span>
            <span className="cr-brand-text">
              Campus <span className="cr-brand-blue">Ready</span>
            </span>
            <span className="cr-beta-badge" aria-label="Beta version">Beta</span>
          </a>

          <nav className="cr-nav-links" aria-label="Primary">
            <a href="#features" className="cr-nav-item">Features</a>
            <a href="#tracks" className="cr-nav-item">Tracks</a>
            <a href="#proctoring" className="cr-nav-item">Proctoring</a>
            <a href="#faculty" className="cr-nav-item">For Faculty</a>
          </nav>

          <div className="cr-nav-actions">
            <button
              type="button"
              className="cr-nav-cta-btn"
              onClick={() => setView('register')}
            >
              <span className="cr-cta-full">Create Account</span>
              <span className="cr-cta-short">Sign up</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Dark Navy Hero Banner */}
      <div className="cr-m-hero cr-mobile-only">
        <div className="cr-m-hero-pattern" aria-hidden="true" />
        <div className="cr-m-hero-glow" aria-hidden="true" />
        <div className="cr-m-hero-inner">
          <div className="cr-m-hero-badge">
            <Sparkles size={12} />
            <span>Placement &amp; Assessment Portal</span>
          </div>
          <h1 className="cr-m-hero-title">
            {!mustChange ? 'Welcome back' : 'Set a new password'}
          </h1>
          <p className="cr-m-hero-sub">
            {!mustChange
              ? 'Sign in with your institution credentials to continue.'
              : 'Choose a new password to activate your account.'}
          </p>
        </div>
      </div>

      {/* Main Hero & Login Split View */}
      <main className="cr-auth-main">
        <div className="cr-auth-grid">
          {/* Left: Hero */}
          <section className="cr-hero-column">
            <div className="cr-pill-badge cr-anim" style={{ animationDelay: '0ms' }}>
              <span className="cr-pill-dot" />
              <span>For Higher Education & Placement Readiness</span>
            </div>

            <h1 className="cr-hero-title cr-anim" style={{ animationDelay: '60ms' }}>
              Practice. Solve. Get <br />
              <span className="cr-title-highlight">
                Campus Ready.
                <svg className="cr-highlight-swoosh" viewBox="0 0 260 16" fill="none" preserveAspectRatio="none" aria-hidden="true">
                  <path d="M3 12C60 3 180 -1 257 10" stroke="url(#crSwoosh)" strokeWidth="4" strokeLinecap="round" />
                  <defs>
                    <linearGradient id="crSwoosh" x1="0" y1="0" x2="260" y2="0" gradientUnits="userSpaceOnUse">
                      <stop stopColor="#60a5fa" />
                      <stop offset="1" stopColor="#2563eb" />
                    </linearGradient>
                  </defs>
                </svg>
              </span>
            </h1>

            <p className="cr-hero-subtitle cr-anim" style={{ animationDelay: '120ms' }}>
              Next-generation coding playground, AI-proctored university assessments, and adaptive placement practice engineered for ambitious computer science students.
            </p>

            <div className="cr-hero-body">
              <ul className="cr-feature-list">
                {FEATURES.map(({ icon: Icon, title, desc }, i) => (
                  <li key={title} className="cr-feature-item cr-anim" style={{ animationDelay: `${180 + i * 60}ms` }}>
                    <div className="cr-feature-icon-box">
                      <Icon size={19} strokeWidth={2.2} />
                    </div>
                    <div>
                      <h3 className="cr-feature-title">{title}</h3>
                      <p className="cr-feature-desc">{desc}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="cr-stats-strip cr-anim" style={{ animationDelay: '400ms' }}>
              {STATS.map((s) => (
                <div key={s.label} className="cr-stat">
                  <span className="cr-stat-value">{s.value}</span>
                  <span className="cr-stat-label">{s.label}</span>
                </div>
              ))}
            </div>
          </section>

          {/* Right: Login Card */}
          <section className="cr-card-column">
            <div ref={loginCardRef} className="cr-login-card cr-anim" style={{ animationDelay: '120ms' }}>
              <div className="cr-card-logo">
                <span className="cr-brand-mark small">
                  <BrandMark size={18} />
                </span>
                <span className="cr-card-logo-text">
                  Campus <span className="cr-brand-blue">Ready</span>
                </span>
                <span className="cr-beta-badge small" aria-label="Beta version">Beta</span>
              </div>

              {!mustChange ? (
                <>
                  <h2 className="cr-card-title">Welcome back</h2>
                  <p className="cr-card-subtitle">Log in with your institution credentials</p>
                </>
              ) : (
                <>
                  <h2 className="cr-card-title">Set a new password</h2>
                  <p className="cr-card-subtitle">One quick step before you continue.</p>
                </>
              )}

              {error && (
                <div className="cr-alert cr-alert-error" role="alert">
                  <AlertCircle size={16} />
                  <span>{error}</span>
                </div>
              )}

              {notice && !error && (
                <div className="cr-alert cr-alert-info" role="status">
                  <Info size={16} />
                  <span>{notice}</span>
                </div>
              )}

              {!mustChange ? (
                <form onSubmit={handleLogin} className="cr-form" noValidate={false}>
                  <div className="cr-form-group">
                    <label className="cr-label" htmlFor="cr-regno">Registration No. / Faculty ID</label>
                    <div className="cr-input-box">
                      <UserIcon size={17} className="cr-input-icon" />
                      <input
                        ref={regInputRef}
                        id="cr-regno"
                        type="text"
                        value={regNo}
                        onChange={(e) => setRegNo(e.target.value)}
                        placeholder="e.g. STUDENT001 / FACULTY001"
                        className="cr-input"
                        autoComplete="username"
                        autoCapitalize="characters"
                        spellCheck={false}
                        required
                        autoFocus={IS_DESKTOP}
                      />
                    </div>
                  </div>

                  <div className="cr-form-group">
                    <div className="cr-label-row">
                      <label className="cr-label" htmlFor="cr-password">Password</label>
                      <button
                        type="button"
                        className="cr-text-link"
                        onClick={() => setShowForgotPassword(true)}
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="cr-input-box">
                      <Lock size={17} className="cr-input-icon" />
                      <input
                        id="cr-password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        onKeyUp={handleCapsCheck}
                        onKeyDown={handleCapsCheck}
                        onBlur={() => setCapsLock(false)}
                        placeholder="Enter your password"
                        className="cr-input cr-input-pwd"
                        autoComplete="current-password"
                        required
                      />
                      <button
                        type="button"
                        className="cr-toggle-pwd-btn"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                    {capsLock && <p className="cr-field-hint">Caps Lock is on</p>}
                  </div>

                  <button type="submit" className="cr-submit-btn" disabled={loading}>
                    {loading ? (
                      <>
                        <Loader2 size={17} className="cr-spin" />
                        <span>Verifying credentials…</span>
                      </>
                    ) : (
                      <>
                        <span>Continue to Portal</span>
                        <ArrowRight size={17} className="cr-btn-arrow" />
                      </>
                    )}
                  </button>

                  <p className="cr-signup-prompt">
                    Don&apos;t have an account?{' '}
                    <button
                      type="button"
                      className="cr-text-link strong"
                      onClick={() => setView('register')}
                    >
                      Create new account
                    </button>
                  </p>
                </form>
              ) : (
                <form onSubmit={handlePasswordUpdate} className="cr-form">
                  <div className="cr-alert cr-alert-info">
                    <ShieldCheck size={16} />
                    <span>You're using a temporary password. Choose a new one with at least 10 characters.</span>
                  </div>

                  <div className="cr-form-group">
                    <label className="cr-label" htmlFor="cr-newpass">New password</label>
                    <div className="cr-input-box">
                      <Lock size={17} className="cr-input-icon" />
                      <input
                        id="cr-newpass"
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="At least 10 characters"
                        className="cr-input"
                        autoComplete="new-password"
                        minLength={10}
                        required
                        autoFocus
                      />
                    </div>
                    <div className="cr-strength">
                      <span className={`cr-strength-bar ${newPassword.length >= 10 ? 'ok' : newPassword.length > 0 ? 'weak' : ''}`} />
                      <span className="cr-field-hint muted">
                        {newPassword.length}/10 characters minimum
                      </span>
                    </div>
                  </div>

                  <button type="submit" className="cr-submit-btn" disabled={loading || newPassword.length < 10}>
                    {loading ? (
                      <>
                        <Loader2 size={17} className="cr-spin" />
                        <span>Saving…</span>
                      </>
                    ) : (
                      <>
                        <span>Update &amp; Continue</span>
                        <ArrowRight size={17} className="cr-btn-arrow" />
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>

            {!mustChange && (
              <div className="cr-m-extras cr-mobile-only">
                <div className="cr-m-divider">
                  <span>New to Campus Ready?</span>
                </div>
                <button
                  type="button"
                  className="cr-m-secondary-btn"
                  onClick={() => setView('register')}
                >
                  Create an account
                </button>

                <ul className="cr-m-trust">
                  {MOBILE_TRUST.map(({ icon: Icon, value, label }) => (
                    <li key={label}>
                      <span className="cr-m-trust-icon">
                        <Icon size={16} strokeWidth={2.2} />
                      </span>
                      <strong className="cr-m-trust-val">{value}</strong>
                      <span className="cr-m-trust-lbl">{label}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>
      </main>

      <footer className="cr-m-footer cr-mobile-only">
        <div className="cr-m-secure">
          <ShieldCheck size={13} />
          <span>Beta Version · Secure institutional sign-in</span>
        </div>
        <div className="cr-m-footer-links">
          <span>© {new Date().getFullYear()} CampusReady</span>
          <span className="bullet">·</span>
          <a href="#">Terms</a>
          <span className="bullet">·</span>
          <a href="#">Privacy</a>
          <span className="bullet">·</span>
          <a href="#">Help</a>
        </div>
      </footer>

      {/* Section 2: Curriculum Tracks */}
      <section id="tracks" className="cr-landing-section">
        <div className="cr-section-header">
          <div className="cr-pill-badge">
            <Sparkles size={13} />
            <span>Structured Curriculum</span>
          </div>
          <h2 className="cr-section-title">Curated Tracks for Placement & Academics</h2>
          <p className="cr-section-subtitle">
            Master fundamental computer science concepts and conquer campus placement recruitment rounds with our database-driven practice tracks.
          </p>
        </div>

        <div className="cr-tracks-grid">
          {TRACKS.map((track) => {
            const Icon = track.icon;
            return (
              <div key={track.name} className={`cr-track-card cr-track-${track.color}`}>
                <div className="cr-track-header">
                  <div className="cr-track-icon-box">
                    <Icon size={22} />
                  </div>
                  <span className="cr-track-pill">{track.count}</span>
                </div>

                <h3 className="cr-track-name">{track.name}</h3>
                <p className="cr-track-tagline">{track.tagline}</p>

                <ul className="cr-track-topics">
                  {track.topics.map((t) => (
                    <li key={t}>
                      <Check size={14} className="cr-check-icon" />
                      <span>{t}</span>
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  className="cr-track-cta"
                  onClick={() => scrollToLogin()}
                >
                  <span>Explore Track</span>
                  <ArrowRight size={15} />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 3: Full Feature Showcase Grid */}
      <section id="features" className="cr-landing-section cr-section-dark-tint">
        <div className="cr-section-header">
          <div className="cr-pill-badge">
            <Cpu size={13} />
            <span>Core Capabilities</span>
          </div>
          <h2 className="cr-section-title">Everything Needed for College-Level Excellence</h2>
          <p className="cr-section-subtitle">
            From zero-latency code compilation to proctored university semester assessments, CampusReady powers the complete academic cycle.
          </p>
        </div>

        <div className="cr-features-grid">
          {PLATFORM_FEATURES.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="cr-feature-card">
                <div className="cr-card-top-row">
                  <div className="cr-feature-card-icon">
                    <Icon size={22} />
                  </div>
                  <span className="cr-card-tag">{item.badge}</span>
                </div>
                <div className="cr-feature-card-category">{item.tag}</div>
                <h3 className="cr-feature-card-title">{item.title}</h3>
                <p className="cr-feature-card-desc">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 4: AI Proctoring & Security Highlight */}
      <section id="proctoring" className="cr-landing-section">
        <div className="cr-proctor-banner">
          <div className="cr-proctor-content">
            <div className="cr-pill-badge white">
              <ShieldCheck size={14} />
              <span>Institutional Grade Integrity</span>
            </div>
            <h2 className="cr-proctor-title">Proctored Online Examinations with Zero Compromise</h2>
            <p className="cr-proctor-desc">
              CampusReady includes built-in AI webcam tracking, multi-face alerts, tab-switch interception, and live proctor streams. Faculty members monitor live test sessions, inspect flags, and review audit logs seamlessly.
            </p>
            <div className="cr-proctor-badges">
              <div className="cr-proctor-chip">✓ Webcam Face Tracking</div>
              <div className="cr-proctor-chip">✓ Tab & Clipboard Lockdown</div>
              <div className="cr-proctor-chip">✓ Real-time Live Monitor</div>
              <div className="cr-proctor-chip">✓ Automated Code Evaluation</div>
            </div>
            <button
              type="button"
              className="cr-proctor-cta-btn"
              onClick={() => scrollToLogin()}
            >
              <span>Explore Faculty Proctor Suite</span>
              <ArrowRight size={16} />
            </button>
          </div>
          <div className="cr-proctor-visual">
            <div className="cr-visual-card">
              <div className="cr-visual-head">
                <div className="cr-visual-dots">
                  <span className="dot red" />
                  <span className="dot yellow" />
                  <span className="dot green" />
                </div>
                <span className="cr-visual-status">● Live Proctoring Active</span>
              </div>
              <div className="cr-visual-body">
                <div className="cr-proctor-metric">
                  <div className="metric-num">0</div>
                  <div className="metric-label">Critical Flags</div>
                </div>
                <div className="cr-proctor-metric">
                  <div className="metric-num">100%</div>
                  <div className="metric-label">Screen In-Focus</div>
                </div>
                <div className="cr-proctor-metric">
                  <div className="metric-num">42/42</div>
                  <div className="metric-label">Students Live</div>
                </div>
              </div>
              <div className="cr-visual-log">
                <span className="log-time">16:04:12</span>
                <span className="log-text">STUDENT001 passed 14/14 automated test cases</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 6: Premium Modern SaaS Footer */}
      <footer className="cr-footer">
        <div className="cr-footer-inner">
          <div className="cr-footer-main">
            {/* Column 1: Brand & Identity */}
            <div className="cr-footer-brand-col">
              <div className="cr-brand-logo footer-logo">
                <span className="cr-brand-mark">
                  <BrandMark size={20} />
                </span>
                <span className="cr-brand-text">
                  Campus <span className="cr-brand-blue">Ready</span>
                </span>
              </div>
              <p className="cr-footer-mission">
                Intelligent academic platform for computer science education, automated multi-language evaluations, and placement training.
              </p>
              <div className="cr-footer-system-status">
                <span className="status-ping-dot" />
                <span>All 154 Items Live · PostgreSQL 16 · Prisma ORM</span>
              </div>
            </div>

            {/* Column 2: Student Learning */}
            <div className="cr-footer-col">
              <h4 className="cr-footer-col-title">Learning & Practice</h4>
              <ul className="cr-footer-links">
                <li><a href="#tracks">Problem Bank (154 items)</a></li>
                <li><a href="#features">Multi-Language Playground</a></li>
                <li><a href="#features">Robot Maze Coding Game</a></li>
                <li><a href="#tracks">Campus Placement Tracks</a></li>
                <li><a href="#features">AI Technical Mock Interviews</a></li>
                <li><a href="#features">Campus Leaderboard & Badges</a></li>
              </ul>
            </div>

            {/* Column 3: Institutional Faculty */}
            <div className="cr-footer-col">
              <h4 className="cr-footer-col-title">Faculty & University</h4>
              <ul className="cr-footer-links">
                <li><a href="#proctoring">AI-Proctored Examinations</a></li>
                <li><a href="#proctoring">Live Exam Proctor Monitor</a></li>
                <li><a href="#faculty">Question Bank Authoring</a></li>
                <li><a href="#faculty">Class Performance Analytics</a></li>
                <li><a href="#faculty">Section & Batch Scheduling</a></li>
                <li><a href="#faculty">Automated Code Evaluator</a></li>
              </ul>
            </div>

            {/* Column 4: Technology & Security */}
            <div className="cr-footer-col">
              <h4 className="cr-footer-col-title">Security & Stack</h4>
              <ul className="cr-footer-links">
                <li><span className="cr-footer-badge-link">React 19 + TypeScript</span></li>
                <li><span className="cr-footer-badge-link">Node.js + Express Modular</span></li>
                <li><span className="cr-footer-badge-link">Local PostgreSQL via Prisma</span></li>
                <li><span className="cr-footer-badge-link">256-Bit TLS Session Security</span></li>
                <li><span className="cr-footer-badge-link">Full Anti-Cheat Audit Trails</span></li>
                <li><span className="cr-footer-badge-link">Role-Based Access (RBAC)</span></li>
              </ul>
            </div>
          </div>

          {/* Bottom Bar */}
          <div className="cr-footer-bottom">
            <div className="cr-footer-copy">
              © {new Date().getFullYear()} CampusReady AI. All academic rights reserved.
            </div>
            <div className="cr-footer-disclaimer">
              Built for Engineering Colleges, Technical Universities, and Placement Drives.
            </div>
            <div className="cr-footer-links-row">
              <a href="#tracks">Curriculum</a>
              <span className="bullet">·</span>
              <a href="#proctoring">Proctoring Standards</a>
              <span className="bullet">·</span>
              <a href="#faculty">Institution Admin</a>
            </div>
          </div>
        </div>
      </footer>

      <ForgotPasswordModal
        isOpen={showForgotPassword}
        onClose={() => setShowForgotPassword(false)}
        onResetSuccess={() => {
          showNotice('Password reset successful! Please log in with your new password.');
          setPassword('');
        }}
      />
    </div>
  );
};
