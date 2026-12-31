import React, { useEffect, useRef, useState } from 'react';
import './Login.css';
import { apiRequest, setToken } from '../api/client';
import { User } from '../types';
import { NewAccount } from './new account/NewAccount';
import { ForgotPasswordModal } from './forget password/ForgotPasswordModal';
import { Eye, EyeOff, Loader2, Terminal, ShieldCheck, Bug, FlaskConical, GraduationCap, Award, ChevronRight, ArrowLeft } from 'lucide-react';

interface LoginProps {
  initialNotice?: string | null;
  onLoginSuccess: (user: User) => void;
}

const BrandMark: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M8 6L2 12L8 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M16 6L22 12L16 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M14 4L10 20" stroke="#10B981" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

const CURRENT_YEAR = new Date().getFullYear();

const PLATFORM_FEATURES = [
  {
    id: 'judge',
    short: 'Code Judge',
    role: 'student',
    icon: Terminal,
    path: 'workspace / code-judge',
    tag: '4 Languages',
    title: 'Multi-Language Code Judge',
    desc: 'Write, run, and verify solutions in C, C++20, Java, and Python against sample and hidden test cases with an interactive terminal.',
    metrics: [
      { label: 'Runtimes', value: 'GCC · G++20 · OpenJDK · Python 3' },
      { label: 'Verification', value: 'Sample + Hidden Suites', ok: true },
      { label: 'Modes', value: 'Full Program · Function-Only · Custom Stdin' }
    ],
    checks: ['150+ curated DSA & aptitude problems', 'Real-time compiler & terminal output', 'Daily streaks, XP & class leaderboard']
  },
  {
    id: 'exams',
    short: 'Proctored Exams',
    role: 'faculty',
    icon: ShieldCheck,
    path: 'assessment / proctored-exams',
    tag: 'Live Monitor',
    title: 'Proctored Exams & Company Pattern',
    desc: 'Run timed Part A MCQ blueprints and Part B coding rounds in one locked window with live video invigilation and instant script exports.',
    metrics: [
      { label: 'Exam Modes', value: 'Standard · Company Pattern · Debug + Viva' },
      { label: 'Live Controls', value: 'Video Wall · End · Extend · Allow Back', ok: true },
      { label: 'Reports', value: 'Answer Scripts PDF & Bulk ZIP · Attention Log' }
    ],
    checks: ['Per-exam camera, fullscreen & Chrome/Edge rules', 'Lab network IP restriction & session control', 'Faculty mark override & audit trail']
  },
  {
    id: 'remedial',
    short: 'Remedial Tests',
    role: 'faculty',
    icon: Bug,
    path: 'assessment / remedial-tests',
    tag: 'AI Camera',
    title: 'Remedial Tests & AI Proctoring',
    desc: 'Create Unit 5 Team Labs, 30-min Lab Tests, or CA2-from-CA1 plans with mark-based student selection and browser AI proctoring.',
    metrics: [
      { label: 'AI Checks', value: 'Phone · Second Person · Face Presence', ok: true },
      { label: 'Rubrics', value: '4 + 1 + 2 = 7   or   3 + 1 + 1 = 5' },
      { label: 'Second Chance', value: '1 Retry / Disqualified Team · Flag Penalties' }
    ],
    checks: ['Tick students by CA1/Lab marks or by hand', '1 random program per student · 10–30 min', 'Pass/Fail verdicts + per-student PDF & ZIP']
  },
  {
    id: 'labs',
    short: 'Labs & Projects',
    role: 'student',
    icon: FlaskConical,
    path: 'coursework / labs-projects',
    tag: 'Rubrics & Viva',
    title: 'Guided Labs, Projects & Viva',
    desc: 'Assign randomized lab sets, validate Colab notebooks, manage make-up requests, and evaluate team projects with timed viva rounds.',
    metrics: [
      { label: 'Lab Formats', value: 'Randomized Sets · Guided · Colab (.ipynb)' },
      { label: 'Project Viva', value: 'Team Rubrics · Standard & Hard Reopen', ok: true },
      { label: 'Grading', value: 'Excel Mark Import/Export · Viva PDF Scripts' }
    ],
    checks: ['Unique randomized lab sets per student', 'One-click make-up lab request & review', 'Late penalty & hard viva difficulty support']
  },
  {
    id: 'courses',
    short: 'Courses & Maze',
    role: 'student',
    icon: GraduationCap,
    path: 'learning / courses',
    tag: 'Semester Scope',
    title: 'Courses, Syllabus & Robot Maze',
    desc: 'Track semester courses, unit syllabus coverage, video lessons, Robot Maze coding puzzles, and timed technical mock interviews.',
    metrics: [
      { label: 'Course Content', value: 'Unit Syllabus · Video Watch % · Notices' },
      { label: 'Practice Tools', value: 'Robot Maze (10 Levels) · Mock Interviews', ok: true },
      { label: 'Community', value: 'Peer Discussions · Question Contributions' }
    ],
    checks: ['Semester start/end course visibility', 'Tracked video progress per student', '17 interview prep topics & timed mocks']
  },
  {
    id: 'marks',
    short: 'Marks & Certs',
    role: 'faculty',
    icon: Award,
    path: 'records / marks-certificates',
    tag: 'PDF & Sync',
    title: 'Internal Marks, Certs & Profiles',
    desc: 'Compute CA1, CA2, and Lab Tests into Total /50, release printable semester certificates, and sync external competitive coding profiles.',
    metrics: [
      { label: 'Internal Marks', value: 'CA1 + CA2 + Lab → CA3 & Total / 50' },
      { label: 'Certificates', value: 'Preview · Release · Withdraw · Bulk PDF/ZIP', ok: true },
      { label: 'Coding Sync', value: 'LeetCode · Codeforces · CodeChef · HackerRank' }
    ],
    checks: ['Direct Excel / CSV mark sheet import', 'Faculty-only misconduct penalties log', 'Weekly coding progress exports']
  }
] as const;

const CODE_PREVIEW: Array<{ ln: number; content: React.ReactNode }> = [
  { ln: 1, content: <><span className="lp-kw">vector</span>&lt;<span className="lp-kw">int</span>&gt; <span className="lp-fn">twoSum</span>(<span className="lp-kw">vector</span>&lt;<span className="lp-kw">int</span>&gt;&amp; nums, <span className="lp-kw">int</span> target) {'{'}</> },
  { ln: 2, content: <>  <span className="lp-kw">unordered_map</span>&lt;<span className="lp-kw">int</span>, <span className="lp-kw">int</span>&gt; seen;</> },
  { ln: 3, content: <>  <span className="lp-kw">for</span> (<span className="lp-kw">int</span> i = <span className="lp-ac">0</span>; i &lt; nums.size(); ++i) {'{'}</> },
  { ln: 4, content: <>    <span className="lp-kw">int</span> need = target - nums[i];</> },
  { ln: 5, content: <>    <span className="lp-kw">if</span> (seen.count(need)) <span className="lp-ac">return</span> {'{'}seen[need], i{'}'};</> },
  { ln: 6, content: <>    seen[nums[i]] = i;</> },
  { ln: 7, content: <>  {'}'}</> },
  { ln: 8, content: <>  <span className="lp-ac">return</span> {'{}'}; <span className="lp-cm">// O(n) time, O(n) space</span></> },
  { ln: 9, content: <>{'}'}</> }
];

export const Login: React.FC<LoginProps> = ({ initialNotice = null, onLoginSuccess }) => {
  const [view, setView] = useState<'login' | 'register'>('login');
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const transitionTimerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (transitionTimerRef.current) window.clearTimeout(transitionTimerRef.current);
  }, []);

  const switchView = (nextView: 'login' | 'register') => {
    if (nextView === view) return;
    if (transitionTimerRef.current) window.clearTimeout(transitionTimerRef.current);
    if (window.scrollY > 12) window.scrollTo({ top: 0, behavior: 'smooth' });

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setView(nextView);
      return;
    }

    setIsTransitioning(true);
    transitionTimerRef.current = window.setTimeout(() => {
      setView(nextView);
      setIsTransitioning(false);
      transitionTimerRef.current = null;
    }, 170);
  };

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [loading, setLoading] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<{ identifier?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(initialNotice);

  // Forced password change flow for newly provisioned institutional accounts
  const [mustChange, setMustChange] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [roleView, setRoleView] = useState<'all' | 'student' | 'faculty'>('all');
  const [activeFeatId, setActiveFeatId] = useState<string>(PLATFORM_FEATURES[0].id);
  const identifierRef = useRef<HTMLInputElement>(null);

  const visibleFeatures = roleView === 'all'
    ? PLATFORM_FEATURES
    : PLATFORM_FEATURES.filter((f) => f.role === roleView);
  const activeFeature = visibleFeatures.find((f) => f.id === activeFeatId) || visibleFeatures[0];
  const activeIndex = visibleFeatures.findIndex((f) => f.id === activeFeature.id) + 1;

  const focusSignIn = (info?: string) => {
    setFormError(null);
    if (info) setNotice(info);
    identifierRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    identifierRef.current?.focus();
  };

  const scrollToFeature = (featId?: string) => {
    if (featId) {
      setRoleView('all');
      setActiveFeatId(featId);
    }
    document.getElementById('platform-features')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const stageClass = isTransitioning ? 'is-exiting' : 'is-entering';

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setNotice(null);

    const nextErr: { identifier?: string; password?: string } = {};
    if (!identifier.trim()) nextErr.identifier = 'Enter your registration number or email.';
    if (!password) nextErr.password = 'Enter your password.';
    if (nextErr.identifier || nextErr.password) {
      setFieldErrors(nextErr);
      return;
    }

    setFieldErrors({});
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: User }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ reg_no: identifier.trim(), password })
      });
      setToken(res.token);
      if (res.user.must_change_password) {
        setMustChange(true);
      } else {
        onLoginSuccess(res.user);
      }
    } catch (err: any) {
      const msg = err?.message || 'Invalid credentials. Check your username and password.';
      setFormError(msg);
      if (/credential|password/i.test(msg)) {
        setFieldErrors({ password: 'Incorrect username or password.' });
      }
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (newPassword.length < 10) {
      setFieldErrors({ password: 'New password must be at least 10 characters.' });
      return;
    }
    setFieldErrors({});
    setLoading(true);
    try {
      const res = await apiRequest<{ ok: boolean; token?: string }>('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ current_password: password, new_password: newPassword })
      });
      if (res?.token) setToken(res.token);
      onLoginSuccess(await apiRequest<User>('/me'));
    } catch (err: any) {
      setFormError(err?.message || 'Failed to update password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="lp-page">
      {/* Premium Global Top Bar */}
      <header className="lp-topbar">
        <div className="lp-topbar-inner">
          <div className="lp-top-left">
            <a
              href="#top"
              className="lp-top-brand"
              onClick={(e) => {
                e.preventDefault();
                if (view === 'register') switchView('login');
                else focusSignIn();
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

          {view === 'login' ? (
            <nav className={`lp-top-nav lp-top-swap ${stageClass}`} aria-label="Global">
              {[
                { label: 'Practice', id: 'judge' },
                { label: 'Exams', id: 'exams' },
                { label: 'Remedial', id: 'remedial' },
                { label: 'Labs', id: 'labs' },
                { label: 'Courses', id: 'courses' },
                { label: 'Faculty', id: 'marks' }
              ].map((item) => (
                <button key={item.label} type="button" className="lp-top-link" onClick={() => scrollToFeature(item.id)}>
                  {item.label}
                </button>
              ))}
            </nav>
          ) : (
            <div className={`na-top-center lp-mono lp-top-swap ${stageClass}`} aria-hidden="true">
              student / registration
            </div>
          )}

          <div key={view} className={`lp-top-actions lp-top-swap ${stageClass}`}>
            {view === 'login' ? (
              <>
                <button type="button" className="lp-top-signin" onClick={() => focusSignIn()}>
                  Sign In
                </button>
                <button type="button" className="lp-top-cta" onClick={() => switchView('register')}>
                  <span>Get Started</span>
                  <ChevronRight size={13} />
                </button>
              </>
            ) : (
              <button type="button" className="lp-top-signin na-back-btn" onClick={() => switchView('login')}>
                <ArrowLeft size={13} />
                <span>Back to Sign In</span>
              </button>
            )}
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
      {view === 'register' ? (
        <NewAccount
          embedded
          stageClassName={stageClass}
          onBackToLogin={() => switchView('login')}
          onLoginSuccess={onLoginSuccess}
        />
      ) : (
        <>
      {/* Left Panel: Realistic Code/Judge Preview */}
      <aside className="lp-left" aria-label="Platform preview">
        <div className={`lp-panel-anim lp-panel-left ${stageClass}`}>
        <div className="lp-editor" aria-hidden="true">
          <div className="lp-editor-head">
            <div className="lp-editor-file lp-mono">
              <span className="lp-dots"><i /><i /><i /></span>
              <span>two_sum.cpp</span>
            </div>
            <span className="lp-editor-meta lp-mono">C++20 · O(n)</span>
          </div>

          <pre className="lp-code lp-mono">
            {CODE_PREVIEW.map((row) => (
              <div key={row.ln} className="lp-code-line">
                <span className="lp-ln">{row.ln}</span>
                <span>{row.content}</span>
              </div>
            ))}
          </pre>

          <div className="lp-judge">
            <div className="lp-status-row lp-mono">
              <span className="lp-status-ok">
                <span className="lp-status-dot" />
                Accepted • 4ms • Beats 98.4%
              </span>
              <span className="lp-status-mem">10.8 MB</span>
            </div>
            <div className="lp-cases lp-mono">
              <span className="lp-case-pill"><b>PASS</b> Case 1: [2,7,11,15], 9 → [0,1]</span>
              <span className="lp-case-pill"><b>PASS</b> Case 2: [3,2,4], 6 → [1,2]</span>
            </div>
          </div>
        </div>

        <p className="lp-proof">
          Trusted by 120,000+ engineers preparing for technical interviews.
        </p>
        </div>
      </aside>

      {/* Right Panel: Authentication Form */}
      <main className="lp-right">
        <div className={`lp-form-wrap lp-panel-anim lp-panel-right ${stageClass}`}>
          <div className="lp-brand lp-mobile-brand">
            <span className="lp-logo-box"><BrandMark /></span>
            <span className="lp-brand-name">CampusReady</span>
          </div>

          {!mustChange ? (
            <>
              <div className="lp-mob-pill lp-mono">
                <span className="lp-status-dot" />
                <span>Judge Online · C / C++20 / Java / Py3</span>
              </div>
              <h1 className="lp-heading">Sign in to CampusReady</h1>
              <p className="lp-sub">Enter your credentials to access your coding workspace.</p>

              {notice && <div className="lp-alert" role="status">{notice}</div>}
              {formError && <div className="lp-alert error" role="alert">{formError}</div>}

              <form className="lp-form" onSubmit={handleLogin} noValidate>
                <div className="lp-field">
                  <label htmlFor="lp-identifier" className="lp-label">Email or Username</label>
                  <input
                    ref={identifierRef}
                    id="lp-identifier"
                    type="text"
                    autoComplete="username"
                    placeholder="you@domain.edu or REGNO"
                    className={`lp-input ${fieldErrors.identifier ? 'is-error' : ''}`}
                    value={identifier}
                    onChange={(e) => {
                      setIdentifier(e.target.value);
                      if (fieldErrors.identifier) setFieldErrors((p) => ({ ...p, identifier: undefined }));
                    }}
                    aria-invalid={Boolean(fieldErrors.identifier)}
                  />
                  {fieldErrors.identifier && <p className="lp-field-err" role="alert">{fieldErrors.identifier}</p>}
                </div>

                <div className="lp-field">
                  <div className="lp-label-row">
                    <label htmlFor="lp-password" className="lp-label">Password</label>
                    <button type="button" className="lp-link-btn" onClick={() => setShowForgotPassword(true)}>
                      Forgot password?
                    </button>
                  </div>
                  <div className="lp-input-wrap">
                    <input
                      id="lp-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="••••••••••••"
                      className={`lp-input has-toggle ${fieldErrors.password ? 'is-error' : ''}`}
                      value={password}
                      onKeyUp={(e) => setCapsLock(e.getModifierState('CapsLock'))}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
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
                  {capsLock && !fieldErrors.password && <p className="lp-field-hint lp-mono">Caps Lock is on</p>}
                </div>

                <button type="submit" className="lp-submit" disabled={loading}>
                  {loading ? <><Loader2 size={15} className="lp-spin" /> Signing in…</> : 'Sign In'}
                </button>
              </form>

              <p className="lp-footer">
                Don&apos;t have an account?{' '}
                <button type="button" onClick={() => switchView('register')}>Create one</button>
              </p>

              {/* Compact Mobile-Only Judge Strip & Scroll Hint */}
              <div className="lp-mob-showcase">
                <div className="lp-mob-judge lp-mono" aria-hidden="true">
                  <span className="lp-status-ok">
                    <span className="lp-status-dot" />
                    Accepted • 4ms • Beats 98.4%
                  </span>
                  <span className="lp-mob-file">two_sum.cpp</span>
                </div>
                <div className="lp-mob-meta">
                  <span>Trusted by 120,000+ engineers</span>
                  <button type="button" className="lp-mob-explore" onClick={() => scrollToFeature('judge')}>
                    Features <ChevronRight size={12} />
                  </button>
                </div>
              </div>
            </>
          ) : (
            <>
              <h1 className="lp-heading">Update your password</h1>
              <p className="lp-sub">Set a new password (10+ characters) to activate your account.</p>

              {formError && <div className="lp-alert error" role="alert">{formError}</div>}

              <form className="lp-form" onSubmit={handlePasswordUpdate} noValidate>
                <div className="lp-field">
                  <label htmlFor="lp-new-pwd" className="lp-label">New Password</label>
                  <div className="lp-input-wrap">
                    <input
                      id="lp-new-pwd"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="Minimum 10 characters"
                      className={`lp-input has-toggle ${fieldErrors.password ? 'is-error' : ''}`}
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        if (fieldErrors.password) setFieldErrors({});
                      }}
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

                <button type="submit" className="lp-submit" disabled={loading}>
                  {loading ? <><Loader2 size={15} className="lp-spin" /> Updating…</> : 'Save & Continue'}
                </button>
              </form>
            </>
          )}
        </div>
      </main>
        </>
      )}

      </div>

      {/* Clean Airy Platform Capabilities Spotlight */}
      {view === 'login' && (
      <section id="platform-features" className={`lp-features lp-section-anim ${stageClass}`} aria-labelledby="lp-feat-heading">
        <div className="lp-feat-inner">
          <div className="lp-feat-top">
            <div className="lp-feat-head">
              <span className="lp-feat-eyebrow lp-mono">
                <span className="lp-status-dot" />
                Platform Capabilities
              </span>
              <h2 id="lp-feat-heading" className="lp-feat-title">
                Everything built into CampusReady.
              </h2>
              <p className="lp-feat-sub">
                One quiet, fast workspace for daily coding practice, proctored assessments, labs, and semester grading.
              </p>
            </div>

            <div className="lp-seg" role="tablist" aria-label="Filter by portal">
              {([
                { key: 'all', label: 'All' },
                { key: 'student', label: 'Student' },
                { key: 'faculty', label: 'Faculty' }
              ] as const).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={roleView === tab.key}
                  className={`lp-seg-btn ${roleView === tab.key ? 'active' : ''}`}
                  onClick={() => {
                    setRoleView(tab.key);
                    const nextList = tab.key === 'all' ? PLATFORM_FEATURES : PLATFORM_FEATURES.filter((f) => f.role === tab.key);
                    if (!nextList.some((f) => f.id === activeFeatId)) setActiveFeatId(nextList[0].id);
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="lp-tabs" role="tablist" aria-label="Platform modules">
            {visibleFeatures.map((feat) => {
              const Icon = feat.icon;
              const isActive = feat.id === activeFeature.id;
              return (
                <button
                  key={feat.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={`lp-tab ${isActive ? 'active' : ''}`}
                  onClick={() => setActiveFeatId(feat.id)}
                >
                  <Icon size={14} />
                  <span>{feat.short}</span>
                </button>
              );
            })}
          </div>

          <div className="lp-spotlight" role="tabpanel">
            <div className="lp-spot-copy">
              <span className="lp-spot-kicker lp-mono">
                0{activeIndex} / {activeFeature.short.toUpperCase()}
              </span>
              <h3>{activeFeature.title}</h3>
              <p className="lp-spot-desc">{activeFeature.desc}</p>
              <ul className="lp-spot-list">
                {activeFeature.checks.map((c) => <li key={c}>{c}</li>)}
              </ul>
              <button
                type="button"
                className="lp-spot-cta"
                onClick={() => focusSignIn(`Sign in to open ${activeFeature.title}.`)}
              >
                <span>Sign in to open</span>
                <ChevronRight size={14} />
              </button>
            </div>

            <div className="lp-spec-card">
              <div className="lp-spec-head lp-mono">
                <span className="lp-spec-path">
                  <span className="lp-dots"><i /><i /><i /></span>
                  <span>{activeFeature.path}</span>
                </span>
                <span className="lp-spec-badge">{activeFeature.tag}</span>
              </div>
              <div className="lp-spec-rows lp-mono">
                {activeFeature.metrics.map((m) => (
                  <div key={m.label} className="lp-spec-row">
                    <span className="lp-spec-lbl">{m.label}</span>
                    <span className={'ok' in m && m.ok ? 'lp-spec-ok' : 'lp-spec-val'}>{m.value}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
      )}

      {/* Apple-Style Global Bottom Footer */}
      {view === 'login' ? (
      <footer className="lp-global-footer" aria-label="Footer">
        <div className="lp-gf-inner">
          <p className="lp-gf-note">
            CampusReady requires an active institutional student registration number or faculty ID. Proctored exams and AI-monitored remedial assessments require Google Chrome or Microsoft Edge with camera access enabled.
          </p>

          <div className="lp-gf-cols">
            <div className="lp-gf-col">
              <h3>Platform</h3>
              <ul>
                <li><button type="button" onClick={() => focusSignIn('Sign in to access the coding practice bank.')}>Practice Bank</button></li>
                <li><button type="button" onClick={() => focusSignIn('Sign in to view scheduled proctored exams.')}>Proctored Exams</button></li>
                <li><button type="button" onClick={() => focusSignIn('Sign in to access assigned remedial tests.')}>Remedial Tests</button></li>
                <li><button type="button" onClick={() => focusSignIn('Sign in to view lab sets and guided labs.')}>Guided Labs</button></li>
                <li><button type="button" onClick={() => focusSignIn('Sign in to access team projects and viva.')}>Projects &amp; Viva</button></li>
              </ul>
            </div>

            <div className="lp-gf-col">
              <h3>Compilers &amp; Tools</h3>
              <ul>
                <li><button type="button" onClick={() => focusSignIn('Sign in to code in C and C++20.')}>C / C++20 Judge</button></li>
                <li><button type="button" onClick={() => focusSignIn('Sign in to code in Java and Python 3.')}>Java &amp; Python 3</button></li>
                <li><button type="button" onClick={() => focusSignIn('Sign in to launch the interactive Robot Maze.')}>Robot Maze</button></li>
                <li><button type="button" onClick={() => focusSignIn('Sign in with a faculty account to use Live Monitor.')}>Live Exam Monitor</button></li>
                <li><button type="button" onClick={() => focusSignIn('Sign in to view internal marks and certificates.')}>Marks &amp; Certificates</button></li>
              </ul>
            </div>

            <div className="lp-gf-col">
              <h3>Account</h3>
              <ul>
                <li><button type="button" onClick={() => focusSignIn()}>Sign In</button></li>
                <li><button type="button" onClick={() => switchView('register')}>Create Account</button></li>
                <li><button type="button" onClick={() => setShowForgotPassword(true)}>Forgot Password</button></li>
                <li><button type="button" onClick={() => focusSignIn('Sign in with your student Reg No to enter the Student Portal.')}>Student Portal</button></li>
                <li><button type="button" onClick={() => focusSignIn('Sign in with your faculty ID to enter the Faculty Portal.')}>Faculty Portal</button></li>
              </ul>
            </div>

            <div className="lp-gf-col">
              <h3>Security &amp; Status</h3>
              <ul>
                <li><button type="button" onClick={() => focusSignIn('Full-screen lockdown, single-tab enforcement, and webcam proctoring protect all exams.')}>Exam Proctoring</button></li>
                <li><button type="button" onClick={() => focusSignIn('All exam activity and code submissions follow institutional honor code policy.')}>Academic Integrity</button></li>
                <li><button type="button" onClick={() => focusSignIn('Lab network IP restrictions are configured per section by faculty.')}>Lab Network Control</button></li>
                <li>
                  <span className="lp-gf-status lp-mono">
                    <span className="lp-status-dot" />
                    All Systems Operational
                  </span>
                </li>
              </ul>
            </div>
          </div>

          <div className="lp-gf-bottom">
            <span>Copyright © {CURRENT_YEAR} CampusReady Inc. All rights reserved.</span>
            <div className="lp-gf-legal">
              <button type="button" onClick={() => focusSignIn('Student records and exam media are scoped strictly to your institution.')}>Privacy Policy</button>
              <span className="lp-gf-sep">|</span>
              <button type="button" onClick={() => focusSignIn('Use of CampusReady is governed by your institution academic policy.')}>Terms of Use</button>
              <span className="lp-gf-sep">|</span>
              <button type="button" onClick={() => focusSignIn('End-to-end session controls and encrypted account fields are active.')}>Security</button>
              <span className="lp-gf-sep">|</span>
              <button type="button" onClick={() => focusSignIn('Contact your faculty coordinator for section access or retests.')}>Support</button>
            </div>
            <span>India</span>
          </div>
        </div>
      </footer>
      ) : (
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
      )}

      <ForgotPasswordModal
        isOpen={showForgotPassword}
        onClose={() => setShowForgotPassword(false)}
        onResetSuccess={() => {
          setShowForgotPassword(false);
          setNotice('Password updated. Sign in with your new password.');
        }}
      />
    </div>
  );
};
