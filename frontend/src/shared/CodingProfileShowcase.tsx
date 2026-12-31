import React from 'react';
import {
  Award,
  Building2,
  Calendar,
  Code2,
  ExternalLink,
  GitFork,
  Link2,
  MapPin,
  Star,
  TrendingUp,
  Trophy
} from 'lucide-react';
import './CodingProfileShowcase.css';

export interface CodingProfileData {
  github_handle: string;
  github_repos: number;
  github_stars: number;
  github_followers: number;
  github_bio: string;
  linkedin_url: string;
  leetcode_handle: string;
  leetcode_solved: number;
  leetcode_week: number;
  codeforces_handle: string;
  codeforces_solved: number;
  codeforces_rating: number;
  codeforces_week: number;
  codechef_handle: string;
  codechef_solved: number;
  codechef_rating: number;
  codechef_week: number;
  hackerrank_handle: string;
  hackerrank_solved: number;
  hackerrank_week: number;
  total_solved: number;
  total_week: number;
  last_synced_at?: string | null;
  details?: {
    github?: {
      name?: string | null;
      location?: string | null;
      company?: string | null;
      blog?: string | null;
      following?: number;
      total_forks?: number;
      created_at?: string | null;
      top_languages?: Array<{ name: string; count: number; pct: number }>;
      top_repos?: Array<{
        name: string;
        description: string;
        language: string;
        stars: number;
        forks: number;
        url: string;
        updated_at?: string | null;
      }>;
    };
    leetcode?: { easy?: number; medium?: number; hard?: number; ranking?: number };
    codeforces?: { rank?: string | null; max_rank?: string | null; max_rating?: number };
    codechef?: { stars?: number; max_rating?: number };
    hackerrank?: { badges?: Array<{ name: string; stars: number; solved: number }> };
  };
}

const LANG_COLORS: Record<string, string> = {
  TypeScript: '#3178c6',
  JavaScript: '#eab308',
  Python: '#3572a5',
  Java: '#b07219',
  'C++': '#f34b7d',
  C: '#555555',
  'C#': '#178600',
  Go: '#00add8',
  Rust: '#dea584',
  HTML: '#e34c26',
  CSS: '#563d7c',
  SCSS: '#c6538c',
  Shell: '#89e051',
  Kotlin: '#a97bff',
  Dart: '#00b4ab',
  PHP: '#4f5d95',
  Ruby: '#701516',
  Swift: '#f05138',
  Jupyter: '#da5b0b'
};

const langColor = (lang: string) => LANG_COLORS[lang] || '#6366f1';

export const CodingProfileShowcase: React.FC<{ profile: CodingProfileData }> = ({ profile }) => {
  const details = profile.details || {};
  const gh = details.github;
  const lc = details.leetcode;
  const cf = details.codeforces;
  const cc = details.codechef;
  const hr = details.hackerrank;

  const linkedPlatforms = [
    profile.github_handle && 'GitHub',
    profile.linkedin_url && 'LinkedIn',
    profile.leetcode_handle && 'LeetCode',
    profile.codeforces_handle && 'Codeforces',
    profile.codechef_handle && 'CodeChef',
    profile.hackerrank_handle && 'HackerRank'
  ].filter(Boolean) as string[];

  const unlinkedPlatforms = [
    !profile.github_handle && 'GitHub',
    !profile.linkedin_url && 'LinkedIn',
    !profile.leetcode_handle && 'LeetCode',
    !profile.codeforces_handle && 'Codeforces',
    !profile.codechef_handle && 'CodeChef',
    !profile.hackerrank_handle && 'HackerRank'
  ].filter(Boolean) as string[];

  const bestRating = Math.max(profile.codeforces_rating || 0, profile.codechef_rating || 0);
  const joinedYear = gh?.created_at ? new Date(gh.created_at).getFullYear() : null;

  const cpCards = [
    profile.leetcode_handle || profile.leetcode_solved > 0
      ? {
          key: 'lc',
          abbr: 'LC',
          name: 'LeetCode',
          handle: profile.leetcode_handle,
          url: profile.leetcode_handle ? `https://leetcode.com/u/${profile.leetcode_handle}` : '',
          solved: profile.leetcode_solved,
          week: profile.leetcode_week,
          extra: (
            <>
              {lc && (lc.easy || lc.medium || lc.hard) ? (
                <div className="cps-diff-row">
                  <span className="cps-pill green">Easy {lc.easy ?? 0}</span>
                  <span className="cps-pill amber">Med {lc.medium ?? 0}</span>
                  <span className="cps-pill red">Hard {lc.hard ?? 0}</span>
                  {lc.ranking ? <span className="cps-pill">Rank #{lc.ranking.toLocaleString()}</span> : null}
                </div>
              ) : null}
            </>
          )
        }
      : null,
    profile.codeforces_handle || profile.codeforces_solved > 0
      ? {
          key: 'cf',
          abbr: 'CF',
          name: 'Codeforces',
          handle: profile.codeforces_handle,
          url: profile.codeforces_handle ? `https://codeforces.com/profile/${profile.codeforces_handle}` : '',
          solved: profile.codeforces_solved,
          week: profile.codeforces_week,
          extra: (
            <div className="cps-diff-row">
              {profile.codeforces_rating > 0 && <span className="cps-pill blue">Rating {profile.codeforces_rating}</span>}
              {cf?.rank && <span className="cps-pill" style={{ textTransform: 'capitalize' }}>{cf.rank}</span>}
              {cf?.max_rating ? <span className="cps-pill">Max {cf.max_rating}</span> : null}
            </div>
          )
        }
      : null,
    profile.codechef_handle || profile.codechef_solved > 0
      ? {
          key: 'cc',
          abbr: 'CC',
          name: 'CodeChef',
          handle: profile.codechef_handle,
          url: profile.codechef_handle ? `https://www.codechef.com/users/${profile.codechef_handle}` : '',
          solved: profile.codechef_solved,
          week: profile.codechef_week,
          extra: (
            <div className="cps-diff-row">
              {profile.codechef_rating > 0 && <span className="cps-pill amber">Rating {profile.codechef_rating}</span>}
              {cc?.stars ? <span className="cps-pill amber">{'★'.repeat(Math.min(7, cc.stars))}</span> : null}
              {cc?.max_rating ? <span className="cps-pill">Max {cc.max_rating}</span> : null}
            </div>
          )
        }
      : null,
    profile.hackerrank_handle || profile.hackerrank_solved > 0
      ? {
          key: 'hr',
          abbr: 'HR',
          name: 'HackerRank',
          handle: profile.hackerrank_handle,
          url: profile.hackerrank_handle ? `https://www.hackerrank.com/profile/${profile.hackerrank_handle}` : '',
          solved: profile.hackerrank_solved,
          week: profile.hackerrank_week,
          extra: hr?.badges?.length ? (
            <div className="cps-diff-row">
              {hr.badges.map((b) => (
                <span key={b.name} className="cps-pill green">
                  <Award size={11} /> {b.name} {b.stars > 0 ? `${b.stars}★` : ''}
                </span>
              ))}
            </div>
          ) : null
        }
      : null
  ].filter(Boolean) as Array<{
    key: string;
    abbr: string;
    name: string;
    handle: string;
    url: string;
    solved: number;
    week: number;
    extra: React.ReactNode;
  }>;

  return (
    <div className="cps">
      {/* Spacious 3-Column Summary Strip */}
      <div className="cps-kpis">
        <div className="cps-kpi">
          <span className="cps-kpi-label"><Code2 size={12} /> Problems Solved</span>
          <span className="cps-kpi-val">{profile.total_solved.toLocaleString()}</span>
          <span className={`cps-kpi-meta ${profile.total_week > 0 ? 'green' : ''}`}>
            {profile.total_week > 0 ? `+${profile.total_week} this week` : 'Across coding platforms'}
          </span>
        </div>
        <div className="cps-kpi">
          <span className="cps-kpi-label"><Trophy size={12} /> Peak Rating</span>
          <span className="cps-kpi-val">{bestRating > 0 ? bestRating : '—'}</span>
          <span className="cps-kpi-meta">{bestRating > 0 ? 'Codeforces / CodeChef' : 'No contest rating yet'}</span>
        </div>
        <div className="cps-kpi">
          <span className="cps-kpi-label"><TrendingUp size={12} /> Connected</span>
          <span className="cps-kpi-val">{linkedPlatforms.length} / 6</span>
          <span className="cps-kpi-meta">{linkedPlatforms.join(', ') || 'None linked'}</span>
        </div>
      </div>

      {/* GitHub Rich Developer Card */}
      {profile.github_handle && (
        <div className="cps-card">
          <div className="cps-card-head">
            <div className="cps-brand">
              <div className="cps-brand-icon gh">GH</div>
              <div>
                <div className="cps-title">
                  <span>{gh?.name || 'GitHub'}</span>
                  <span className="cps-pill">@{profile.github_handle}</span>
                </div>
                <div className="cps-sub">
                  {gh?.company && <span><Building2 size={11} style={{ verticalAlign: -1 }} /> {gh.company}</span>}
                  {gh?.location && <span><MapPin size={11} style={{ verticalAlign: -1 }} /> {gh.location}</span>}
                  {joinedYear && <span><Calendar size={11} style={{ verticalAlign: -1 }} /> Member since {joinedYear}</span>}
                </div>
              </div>
            </div>
            <a href={`https://github.com/${profile.github_handle}`} target="_blank" rel="noreferrer" className="cps-ext-btn">
              View GitHub <ExternalLink size={12} />
            </a>
          </div>

          {profile.github_bio && <p className="cps-bio">{profile.github_bio}</p>}

          <div className="cps-mini-stats">
            <div className="cps-mini-stat">
              <strong>{profile.github_repos}</strong>
              <span>Public Repos</span>
            </div>
            <div className="cps-mini-stat">
              <strong>{profile.github_stars}</strong>
              <span>Total Stars</span>
            </div>
            <div className="cps-mini-stat">
              <strong>{profile.github_followers}</strong>
              <span>Followers</span>
            </div>
            <div className="cps-mini-stat">
              <strong>{gh?.total_forks ?? gh?.following ?? 0}</strong>
              <span>{gh?.total_forks !== undefined ? 'Repo Forks' : 'Following'}</span>
            </div>
          </div>

          {gh?.top_languages && gh.top_languages.length > 0 && (
            <div>
              <div className="cps-section-label">Top Languages</div>
              <div className="cps-lang-bar">
                {gh.top_languages.map((l) => (
                  <div
                    key={l.name}
                    style={{ width: `${Math.max(4, l.pct)}%`, background: langColor(l.name) }}
                    title={`${l.name}: ${l.pct}% (${l.count} repos)`}
                  />
                ))}
              </div>
              <div className="cps-lang-legend">
                {gh.top_languages.map((l) => (
                  <span key={l.name} className="cps-lang-item">
                    <span className="cps-lang-dot" style={{ background: langColor(l.name) }} />
                    <strong>{l.name}</strong> {l.pct}%
                  </span>
                ))}
              </div>
            </div>
          )}

          {gh?.top_repos && gh.top_repos.length > 0 && (
            <div>
              <div className="cps-section-label">Featured Repositories</div>
              <div className="cps-repo-grid">
                {gh.top_repos.map((repo) => (
                  <a key={repo.name} href={repo.url} target="_blank" rel="noreferrer" className="cps-repo">
                    <div>
                      <div className="cps-repo-name">
                        <span>{repo.name}</span>
                        <ExternalLink size={11} />
                      </div>
                      {repo.description && <p className="cps-repo-desc">{repo.description}</p>}
                    </div>
                    <div className="cps-repo-foot">
                      {repo.language && (
                        <span className="cps-lang-item" style={{ fontSize: 11.5 }}>
                          <span className="cps-lang-dot" style={{ background: langColor(repo.language) }} />
                          {repo.language}
                        </span>
                      )}
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        <Star size={11} /> {repo.stars}
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        <GitFork size={11} /> {repo.forks}
                      </span>
                    </div>
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* LinkedIn Profile Card */}
      {profile.linkedin_url && (
        <div className="cps-card">
          <div className="cps-card-head" style={{ alignItems: 'center' }}>
            <div className="cps-brand">
              <div className="cps-brand-icon li">in</div>
              <div style={{ minWidth: 0 }}>
                <div className="cps-title">LinkedIn Profile</div>
                <div className="cps-sub" style={{ wordBreak: 'break-all' }}>{profile.linkedin_url}</div>
              </div>
            </div>
            <a href={profile.linkedin_url} target="_blank" rel="noreferrer" className="cps-ext-btn">
              Open LinkedIn <ExternalLink size={12} />
            </a>
          </div>
        </div>
      )}

      {/* Competitive Programming Platforms */}
      {cpCards.length > 0 && (
        <div className="cps-plat-grid">
          {cpCards.map((p) => (
            <div key={p.key} className="cps-card">
              <div className="cps-card-head" style={{ alignItems: 'center' }}>
                <div className="cps-brand">
                  <div className={`cps-brand-icon ${p.key}`}>{p.abbr}</div>
                  <div>
                    <div className="cps-title">{p.name}</div>
                    {p.handle && <div className="cps-sub">@{p.handle}</div>}
                  </div>
                </div>
                {p.url && (
                  <a href={p.url} target="_blank" rel="noreferrer" className="cps-ext-btn">
                    Profile <ExternalLink size={11} />
                  </a>
                )}
              </div>
              <div className="cps-plat-num-row">
                <div className="cps-plat-big">
                  {p.solved.toLocaleString()}
                  <small>solved</small>
                </div>
                {p.week > 0 && <span className="cps-pill green">+{p.week} this week</span>}
              </div>
              {p.extra}
            </div>
          ))}
        </div>
      )}

      {/* Subtle footer for platforms not linked yet */}
      {unlinkedPlatforms.length > 0 && (
        <div className="cps-unlinked">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Link2 size={13} /> Not linked yet:
          </span>
          {unlinkedPlatforms.map((name) => (
            <span key={name} className="cps-unlinked-chip">{name}</span>
          ))}
        </div>
      )}
    </div>
  );
};
