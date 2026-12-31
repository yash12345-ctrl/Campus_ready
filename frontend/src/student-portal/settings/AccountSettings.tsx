import React, { useEffect, useState } from 'react';
import './AccountSettings.css';
import { apiRequest, setToken } from '../../api/client';
import { User } from '../../types';
import { CodingProfileShowcase } from '../../shared/CodingProfileShowcase';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  RefreshCw,
  Save,
  ShieldCheck,
  Sliders,
  Trash2,
  Trophy,
  User as UserIcon
} from 'lucide-react';

interface AccountSettingsProps {
  user: User;
  onUserUpdated?: (next: User) => void;
  onLogout: () => void;
}

type SettingsTab = 'profile' | 'coding' | 'security' | 'preferences';

interface WorkspacePrefs {
  defaultLang: 'c' | 'cpp' | 'java' | 'python';
  editorTheme: 'light' | 'vs-dark';
  fontSize: number;
}

const PREFS_KEY = 'cr_workspace_prefs_v1';

const loadPrefs = (): WorkspacePrefs => {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { defaultLang: 'c', editorTheme: 'light', fontSize: 13.5 };
    return { defaultLang: 'c', editorTheme: 'light', fontSize: 13.5, ...JSON.parse(raw) };
  } catch {
    return { defaultLang: 'c', editorTheme: 'light', fontSize: 13.5 };
  }
};

const getInitials = (name?: string, fallback?: string) => {
  const s = (name || fallback || 'U').trim();
  const parts = s.split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return s.slice(0, 2).toUpperCase();
};

export const AccountSettings: React.FC<AccountSettingsProps> = ({
  user,
  onUserUpdated,
  onLogout
}) => {
  const [tab, setTab] = useState<SettingsTab>('profile');

  // Profile form state
  const [displayName, setDisplayName] = useState(user.display_name || '');
  const [email, setEmail] = useState(user.email || '');
  const [phone, setPhone] = useState(user.phone || '');
  const [college, setCollege] = useState(user.college || '');
  const [year, setYear] = useState(user.year ? String(user.year) : '');
  const [section, setSection] = useState(user.section || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Coding profiles state (paste links/usernames & auto-sync)
  const [links, setLinks] = useState({
    github_handle: '',
    linkedin_url: '',
    leetcode_handle: '',
    codeforces_handle: '',
    codechef_handle: '',
    hackerrank_handle: ''
  });
  const [syncedProfile, setSyncedProfile] = useState<any>(null);
  const [useGitHubAvatar, setUseGitHubAvatar] = useState(!user.avatar_url);
  const [syncReport, setSyncReport] = useState<Array<{ platform: string; ok: boolean; message: string }>>([]);
  const [savingCoding, setSavingCoding] = useState(false);
  const [codingMsg, setCodingMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [savingPass, setSavingPass] = useState(false);
  const [passMsg, setPassMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Workspace preferences
  const [prefs, setPrefs] = useState<WorkspacePrefs>(loadPrefs);
  const [prefsSaved, setPrefsSaved] = useState(false);
  const [draftCleared, setDraftCleared] = useState(false);

  // Fetch latest full user record from /api/me on mount
  useEffect(() => {
    let mounted = true;
    apiRequest<User>('/me')
      .then((me) => {
        if (!mounted || !me) return;
        setDisplayName(me.display_name || '');
        setEmail(me.email || '');
        setPhone(me.phone || '');
        setCollege(me.college || '');
        setYear(me.year ? String(me.year) : '');
        setSection(me.section || '');
        onUserUpdated?.(me);
      })
      .catch(() => {});
    apiRequest<any>('/student/coding-profile')
      .then((cp) => {
        if (!mounted || !cp) return;
        setSyncedProfile(cp);
        setLinks({
          github_handle: cp.github_handle ? `https://github.com/${cp.github_handle}` : '',
          linkedin_url: cp.linkedin_url || '',
          leetcode_handle: cp.leetcode_handle ? `https://leetcode.com/u/${cp.leetcode_handle}` : '',
          codeforces_handle: cp.codeforces_handle ? `https://codeforces.com/profile/${cp.codeforces_handle}` : '',
          codechef_handle: cp.codechef_handle ? `https://www.codechef.com/users/${cp.codechef_handle}` : '',
          hackerrank_handle: cp.hackerrank_handle ? `https://www.hackerrank.com/profile/${cp.hackerrank_handle}` : ''
        });
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [onUserUpdated]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    if (displayName.trim().length < 2) {
      setProfileMsg({ type: 'err', text: 'Full name must be at least 2 characters.' });
      return;
    }

    setSavingProfile(true);
    try {
      const updated = await apiRequest<User>('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          display_name: displayName.trim(),
          email: email.trim() || null,
          phone: phone.trim() || null,
          college: college.trim() || null,
          year: year ? Number(year) : null,
          section: section.trim() || null
        })
      });
      onUserUpdated?.(updated);
      setProfileMsg({ type: 'ok', text: 'Profile updated and saved.' });
    } catch (err: any) {
      setProfileMsg({
        type: 'err',
        text: err?.message || 'Unable to save profile. Restart the backend server if needed.'
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveCoding = async (e: React.FormEvent) => {
    e.preventDefault();
    setCodingMsg(null);
    setSyncReport([]);
    setSavingCoding(true);
    try {
      const res = await apiRequest<{
        profile: any;
        syncReport: Array<{ platform: string; ok: boolean; message: string }>;
      }>('/student/coding-profile/sync', {
        method: 'POST',
        body: JSON.stringify({ ...links, use_github_avatar: useGitHubAvatar })
      });
      if (res?.profile) {
        setSyncedProfile(res.profile);
        setLinks({
          github_handle: res.profile.github_handle ? `https://github.com/${res.profile.github_handle}` : '',
          linkedin_url: res.profile.linkedin_url || '',
          leetcode_handle: res.profile.leetcode_handle ? `https://leetcode.com/u/${res.profile.leetcode_handle}` : '',
          codeforces_handle: res.profile.codeforces_handle ? `https://codeforces.com/profile/${res.profile.codeforces_handle}` : '',
          codechef_handle: res.profile.codechef_handle ? `https://www.codechef.com/users/${res.profile.codechef_handle}` : '',
          hackerrank_handle: res.profile.hackerrank_handle ? `https://www.hackerrank.com/profile/${res.profile.hackerrank_handle}` : ''
        });
        if (res.profile.avatar_url && res.profile.avatar_url !== user.avatar_url) {
          onUserUpdated?.({ ...user, avatar_url: res.profile.avatar_url });
        }
      }
      setSyncReport(res?.syncReport || []);
      const okCount = (res?.syncReport || []).filter((r) => r.ok).length;
      setCodingMsg({
        type: 'ok',
        text: okCount
          ? `Synced ${okCount} profile${okCount > 1 ? 's' : ''} and updated your dashboard.`
          : 'Profile links saved.'
      });
    } catch (err: any) {
      setCodingMsg({ type: 'err', text: err?.message || 'Unable to sync coding profiles.' });
    } finally {
      setSavingCoding(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassMsg(null);
    if (!currentPassword) {
      setPassMsg({ type: 'err', text: 'Enter your current password.' });
      return;
    }
    if (newPassword.length < 10) {
      setPassMsg({ type: 'err', text: 'New password must be at least 10 characters long.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPassMsg({ type: 'err', text: 'New password and confirmation do not match.' });
      return;
    }

    setSavingPass(true);
    try {
      const res = await apiRequest<{ ok: boolean; token?: string }>('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword
        })
      });
      if (res?.token) {
        setToken(res.token);
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPassMsg({ type: 'ok', text: 'Password changed successfully.' });
    } catch (err: any) {
      setPassMsg({ type: 'err', text: err?.message || 'Failed to update password.' });
    } finally {
      setSavingPass(false);
    }
  };

  const handleSavePrefs = (next: WorkspacePrefs) => {
    setPrefs(next);
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      setPrefsSaved(true);
      setTimeout(() => setPrefsSaved(false), 1600);
    } catch {
      // ignore
    }
  };

  const handleClearLocalDrafts = () => {
    try {
      localStorage.removeItem('cr_playground_drafts_v1');
      localStorage.removeItem('cr_playground_snippets_v1');
      localStorage.removeItem('cr_maze_drafts_v2');
      setDraftCleared(true);
      setTimeout(() => setDraftCleared(false), 2200);
    } catch {
      // ignore
    }
  };

  const passStrength =
    newPassword.length === 0
      ? null
      : newPassword.length < 10
        ? { label: 'Too short (min 10 chars)', cls: 'weak' }
        : /[A-Z]/.test(newPassword) && /[0-9]/.test(newPassword) && /[^A-Za-z0-9]/.test(newPassword)
          ? { label: 'Strong password', cls: 'strong' }
          : { label: 'Good — add a number & symbol for stronger security', cls: 'medium' };

  return (
    <div className="as">
      {/* Header Summary Card */}
      <header className="as-header-card">
        <div className="as-profile-head">
          <div className="as-avatar" style={user.avatar_url ? { padding: 0, overflow: 'hidden' } : undefined}>
            {user.avatar_url ? (
              <img src={user.avatar_url} alt={displayName || user.reg_no} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} />
            ) : (
              getInitials(displayName || user.display_name, user.reg_no)
            )}
          </div>
          <div className="as-head-info">
            <div className="as-head-title-row">
              <h1>{displayName || user.display_name || user.reg_no}</h1>
              <span className="as-role-pill">{user.role.toUpperCase()}</span>
            </div>
            <p className="as-head-sub">
              <span>{user.reg_no}</span>
              {user.email && (
                <>
                  <span>·</span>
                  <span>{user.email}</span>
                </>
              )}
            </p>
          </div>
        </div>
      </header>

      {/* Two-Column Settings Shell */}
      <div className="as-shell">
        <nav className="as-nav" aria-label="Settings sections">
          <button
            type="button"
            className={`as-nav-item ${tab === 'profile' ? 'active' : ''}`}
            onClick={() => setTab('profile')}
          >
            <UserIcon size={15} />
            <span className="as-nav-full">Profile &amp; Academic Info</span>
            <span className="as-nav-short">Profile</span>
          </button>
          <button
            type="button"
            className={`as-nav-item ${tab === 'coding' ? 'active' : ''}`}
            onClick={() => setTab('coding')}
          >
            <Trophy size={15} />
            <span className="as-nav-full">Coding Profiles</span>
            <span className="as-nav-short">Coding</span>
          </button>
          <button
            type="button"
            className={`as-nav-item ${tab === 'security' ? 'active' : ''}`}
            onClick={() => setTab('security')}
          >
            <KeyRound size={15} />
            <span className="as-nav-full">Security &amp; Password</span>
            <span className="as-nav-short">Security</span>
          </button>
          <button
            type="button"
            className={`as-nav-item ${tab === 'preferences' ? 'active' : ''}`}
            onClick={() => setTab('preferences')}
          >
            <Sliders size={15} />
            <span className="as-nav-full">Workspace &amp; Session</span>
            <span className="as-nav-short">Workspace</span>
          </button>
        </nav>

        <section className="as-content">
          {tab === 'profile' && (
            <form className="as-card" onSubmit={handleSaveProfile}>
              <div className="as-card-head">
                <h2>Profile details</h2>
                <p>Keep your academic and contact details up to date across leaderboards and assessments.</p>
              </div>

              <div className="as-card-body">
                <div className="as-row-2">
                  <div className="as-field">
                    <label htmlFor="as-name">Full name</label>
                    <input
                      id="as-name"
                      type="text"
                      className="as-input"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      maxLength={80}
                      required
                    />
                  </div>
                  <div className="as-field">
                    <label htmlFor="as-reg">Registration number</label>
                    <input id="as-reg" type="text" className="as-input locked" value={user.reg_no} disabled />
                  </div>
                </div>

                <div className="as-row-2">
                  <div className="as-field">
                    <label htmlFor="as-email">Email address</label>
                    <input
                      id="as-email"
                      type="email"
                      className="as-input"
                      placeholder="name@college.edu"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                  <div className="as-field">
                    <label htmlFor="as-phone">Phone number</label>
                    <input
                      id="as-phone"
                      type="tel"
                      className="as-input"
                      placeholder="+91 9876543210"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </div>
                </div>

                <div className="as-field">
                  <label htmlFor="as-college">College / Institution</label>
                  <input
                    id="as-college"
                    type="text"
                    className="as-input"
                    placeholder="Your university or college name"
                    value={college}
                    onChange={(e) => setCollege(e.target.value)}
                  />
                </div>

                <div className="as-row-2">
                  <div className="as-field">
                    <label htmlFor="as-year">Year</label>
                    <select
                      id="as-year"
                      className="as-select"
                      value={year}
                      onChange={(e) => setYear(e.target.value)}
                    >
                      <option value="">Select year</option>
                      <option value="1">1st Year</option>
                      <option value="2">2nd Year</option>
                      <option value="3">3rd Year</option>
                      <option value="4">4th Year</option>
                    </select>
                  </div>
                  <div className="as-field">
                    <label htmlFor="as-sec">Section</label>
                    <input
                      id="as-sec"
                      type="text"
                      className="as-input"
                      placeholder="e.g. A"
                      value={section}
                      onChange={(e) => setSection(e.target.value)}
                      maxLength={20}
                    />
                  </div>
                </div>

                {profileMsg && (
                  <div className={`as-banner ${profileMsg.type}`}>{profileMsg.text}</div>
                )}
              </div>

              <div className="as-card-foot">
                <span className="as-foot-note">Registration number is managed by your institution.</span>
                <button type="submit" className="as-btn as-btn-primary" disabled={savingProfile}>
                  <Save size={14} />
                  <span>{savingProfile ? 'Saving...' : 'Save changes'}</span>
                </button>
              </div>
            </form>
          )}

          {tab === 'coding' && (
            <div className="as-stack">
              <form className="as-card" onSubmit={handleSaveCoding}>
                <div className="as-card-head">
                  <h2>Coding &amp; Developer Profiles</h2>
                  <p>Paste your profile links or usernames and click Save &amp; Sync — your stats, ratings, and weekly progress are fetched automatically.</p>
                </div>
                <div className="as-card-body">
                  <div className="as-row-2">
                    <div className="as-field">
                      <label htmlFor="as-gh">GitHub Profile Link or Username</label>
                      <input
                        id="as-gh"
                        className="as-input"
                        placeholder="https://github.com/username"
                        value={links.github_handle}
                        onChange={(e) => setLinks({ ...links, github_handle: e.target.value })}
                      />
                    </div>
                    <div className="as-field">
                      <label htmlFor="as-li">LinkedIn Profile Link</label>
                      <input
                        id="as-li"
                        className="as-input"
                        placeholder="https://www.linkedin.com/in/username"
                        value={links.linkedin_url}
                        onChange={(e) => setLinks({ ...links, linkedin_url: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="as-row-2">
                    <div className="as-field">
                      <label htmlFor="as-lc">LeetCode Profile Link or Username</label>
                      <input
                        id="as-lc"
                        className="as-input"
                        placeholder="https://leetcode.com/u/username"
                        value={links.leetcode_handle}
                        onChange={(e) => setLinks({ ...links, leetcode_handle: e.target.value })}
                      />
                    </div>
                    <div className="as-field">
                      <label htmlFor="as-cf">Codeforces Profile Link or Handle</label>
                      <input
                        id="as-cf"
                        className="as-input"
                        placeholder="https://codeforces.com/profile/handle"
                        value={links.codeforces_handle}
                        onChange={(e) => setLinks({ ...links, codeforces_handle: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="as-row-2">
                    <div className="as-field">
                      <label htmlFor="as-cc">CodeChef Profile Link or Username</label>
                      <input
                        id="as-cc"
                        className="as-input"
                        placeholder="https://www.codechef.com/users/username"
                        value={links.codechef_handle}
                        onChange={(e) => setLinks({ ...links, codechef_handle: e.target.value })}
                      />
                    </div>
                    <div className="as-field">
                      <label htmlFor="as-hr">HackerRank Profile Link or Username</label>
                      <input
                        id="as-hr"
                        className="as-input"
                        placeholder="https://www.hackerrank.com/profile/username"
                        value={links.hackerrank_handle}
                        onChange={(e) => setLinks({ ...links, hackerrank_handle: e.target.value })}
                      />
                    </div>
                  </div>

                  <label className="as-check-row">
                    <input
                      type="checkbox"
                      checked={useGitHubAvatar}
                      onChange={(e) => setUseGitHubAvatar(e.target.checked)}
                    />
                    <div>
                      <strong>Use my GitHub photo as my CampusReady avatar</strong>
                      <span>Imports your GitHub profile picture automatically when you sync.</span>
                    </div>
                  </label>

                  {codingMsg && (
                    <div className={`as-banner ${codingMsg.type}`}>
                      {codingMsg.type === 'ok' && <CheckCircle2 size={15} />}
                      <span>{codingMsg.text}</span>
                    </div>
                  )}

                  {syncReport.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {syncReport.map((item) => (
                        <span
                          key={item.platform}
                          className={`as-banner ${item.ok ? 'ok' : 'err'}`}
                          style={{ padding: '5px 10px', fontSize: 12 }}
                        >
                          <strong>{item.platform}:</strong> {item.message}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="as-card-foot">
                  <span className="as-foot-note">No login required — we fetch public stats automatically.</span>
                  <button type="submit" className="as-btn as-btn-primary" disabled={savingCoding}>
                    <RefreshCw size={14} className={savingCoding ? 'spin' : undefined} />
                    <span>{savingCoding ? 'Syncing profiles...' : 'Save & Sync Profiles'}</span>
                  </button>
                </div>
              </form>

              {syncedProfile && (
                syncedProfile.github_handle ||
                syncedProfile.linkedin_url ||
                syncedProfile.leetcode_handle ||
                syncedProfile.codeforces_handle ||
                syncedProfile.codechef_handle ||
                syncedProfile.hackerrank_handle ||
                syncedProfile.total_solved > 0
              ) && (
                <div className="as-card">
                  <div className="as-card-head">
                    <h2>Synced Profile Overview</h2>
                    <p>
                      {syncedProfile.last_synced_at
                        ? `Last synced ${new Date(syncedProfile.last_synced_at).toLocaleString()} · Visible on your faculty dashboard.`
                        : 'Visible on your faculty dashboard.'}
                    </p>
                  </div>
                  <div className="as-card-body">
                    <CodingProfileShowcase profile={syncedProfile} />
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'security' && (
            <form className="as-card" onSubmit={handleChangePassword}>
              <div className="as-card-head">
                <h2>Change password</h2>
                <p>Use a strong password of at least 10 characters with uppercase letters, numbers, and symbols.</p>
              </div>

              <div className="as-card-body">
                <div className="as-field">
                  <label htmlFor="as-cur-pw">Current password</label>
                  <div className="as-pw-wrap">
                    <input
                      id="as-cur-pw"
                      type={showCurrent ? 'text' : 'password'}
                      className="as-input"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      autoComplete="current-password"
                      required
                    />
                    <button
                      type="button"
                      className="as-pw-eye"
                      onClick={() => setShowCurrent((v) => !v)}
                      aria-label={showCurrent ? 'Hide password' : 'Show password'}
                    >
                      {showCurrent ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                <div className="as-row-2">
                  <div className="as-field">
                    <label htmlFor="as-new-pw">New password</label>
                    <div className="as-pw-wrap">
                      <input
                        id="as-new-pw"
                        type={showNew ? 'text' : 'password'}
                        className="as-input"
                        placeholder="Minimum 10 characters"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        autoComplete="new-password"
                        required
                      />
                      <button
                        type="button"
                        className="as-pw-eye"
                        onClick={() => setShowNew((v) => !v)}
                        aria-label={showNew ? 'Hide password' : 'Show password'}
                      >
                        {showNew ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                    {passStrength && (
                      <span className={`as-pw-strength ${passStrength.cls}`}>
                        {passStrength.label}
                      </span>
                    )}
                  </div>

                  <div className="as-field">
                    <label htmlFor="as-conf-pw">Confirm new password</label>
                    <input
                      id="as-conf-pw"
                      type={showNew ? 'text' : 'password'}
                      className="as-input"
                      placeholder="Re-enter new password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      autoComplete="new-password"
                      required
                    />
                  </div>
                </div>

                {passMsg && <div className={`as-banner ${passMsg.type}`}>{passMsg.text}</div>}
              </div>

              <div className="as-card-foot">
                <span className="as-foot-note">
                  <ShieldCheck size={14} /> Passwords are encrypted with bcrypt before storage.
                </span>
                <button type="submit" className="as-btn as-btn-primary" disabled={savingPass}>
                  <KeyRound size={14} />
                  <span>{savingPass ? 'Updating...' : 'Update password'}</span>
                </button>
              </div>
            </form>
          )}

          {tab === 'preferences' && (
            <div className="as-stack">
              <div className="as-card">
                <div className="as-card-head">
                  <h2>Coding workspace preferences</h2>
                  <p>Saved in your browser for Code Playground and Robot Maze.</p>
                </div>

                <div className="as-card-body">
                  <div className="as-row-2">
                    <div className="as-field">
                      <label htmlFor="as-pref-lang">Default language</label>
                      <select
                        id="as-pref-lang"
                        className="as-select"
                        value={prefs.defaultLang}
                        onChange={(e) =>
                          handleSavePrefs({
                            ...prefs,
                            defaultLang: e.target.value as WorkspacePrefs['defaultLang']
                          })
                        }
                      >
                        <option value="c">C (gnu17)</option>
                        <option value="cpp">C++ (gnu++17)</option>
                        <option value="java">Java (OpenJDK 22)</option>
                        <option value="python">Python (3.12)</option>
                      </select>
                    </div>

                    <div className="as-field">
                      <label htmlFor="as-pref-theme">Preferred editor theme</label>
                      <select
                        id="as-pref-theme"
                        className="as-select"
                        value={prefs.editorTheme}
                        onChange={(e) =>
                          handleSavePrefs({
                            ...prefs,
                            editorTheme: e.target.value as WorkspacePrefs['editorTheme']
                          })
                        }
                      >
                        <option value="light">Light</option>
                        <option value="vs-dark">Dark</option>
                      </select>
                    </div>
                  </div>

                  {prefsSaved && (
                    <div className="as-banner ok">
                      <CheckCircle2 size={14} /> Preferences saved locally.
                    </div>
                  )}
                </div>
              </div>

              <div className="as-card">
                <div className="as-card-head">
                  <h2>Local drafts &amp; session</h2>
                  <p>Manage cached Playground/Maze drafts or sign out of this browser.</p>
                </div>

                <div className="as-card-body">
                  <div className="as-action-row">
                    <div>
                      <strong>Clear local code drafts &amp; snippets</strong>
                      <p>Removes auto-saved Code Playground drafts and Robot Maze code from this browser.</p>
                    </div>
                    <button
                      type="button"
                      className="as-btn as-btn-secondary"
                      onClick={handleClearLocalDrafts}
                    >
                      <Trash2 size={14} />
                      <span>{draftCleared ? 'Cleared' : 'Clear drafts'}</span>
                    </button>
                  </div>

                  <div className="as-divider" />

                  <div className="as-action-row">
                    <div>
                      <strong>Sign out</strong>
                      <p>End your current authenticated session on this device.</p>
                    </div>
                    <button type="button" className="as-btn as-btn-danger" onClick={onLogout}>
                      <LogOut size={14} />
                      <span>Sign out</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
