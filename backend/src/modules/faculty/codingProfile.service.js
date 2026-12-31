'use strict';
const prisma = require('../../db/prisma');
const { bustPrefix } = require('../../db/cache');

const XP_PER_LEVEL = 70;
const LEVEL_NAMES = ['Beginner', 'Explorer', 'Scholar', 'Master', 'Grandmaster'];
const FETCH_TIMEOUT_MS = 8000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const UA = 'CampusReady/1.0 (+https://campusready.app)';

const httpErr = (status, msg) => Object.assign(new Error(msg), { status });

function levelFromXp(xp = 0) {
  const safeXp = Math.max(0, Number(xp) || 0);
  const level = Math.floor(safeXp / XP_PER_LEVEL) + 1;
  return { level, level_name: LEVEL_NAMES[Math.min(LEVEL_NAMES.length - 1, level - 1)] };
}

const nonNegInt = (v, max = 100000) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));

/**
 * Extracts a clean username/handle whether the user pasted a full profile URL or just a handle.
 * Examples:
 *  - "https://github.com/torvalds/" -> "torvalds"
 *  - "https://leetcode.com/u/yash_dev/" -> "yash_dev"
 *  - "https://codeforces.com/profile/tourist" -> "tourist"
 *  - "https://www.codechef.com/users/gennady" -> "gennady"
 *  - "https://www.hackerrank.com/profile/yash" -> "yash"
 */
function extractHandle(raw) {
  if (raw === undefined || raw === null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s) || s.includes('/')) {
    try {
      const url = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
      const parts = url.pathname.split('/').filter(Boolean);
      const skip = new Set(['u', 'profile', 'users', 'in', 'hackers']);
      const meaningful = parts.filter((p) => !skip.has(p.toLowerCase()));
      const pick = meaningful[0] || parts[parts.length - 1] || '';
      return pick.replace(/^@/, '').slice(0, 60) || null;
    } catch {
      return s.split('/').filter(Boolean).pop()?.replace(/^@/, '').slice(0, 60) || null;
    }
  }
  return s.replace(/^@/, '').slice(0, 60) || null;
}

function normalizeLinkedInUrl(raw) {
  if (raw === undefined || raw === null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  if (/^https?:\/\/(www\.)?linkedin\.com\/in\/[A-Za-z0-9._%-]+/i.test(s)) {
    return s.split('?')[0].replace(/\/+$/, '').slice(0, 200);
  }
  if (/^(www\.)?linkedin\.com\/in\/[A-Za-z0-9._%-]+/i.test(s)) {
    return `https://${s.split('?')[0].replace(/\/+$/, '')}`.slice(0, 200);
  }
  const handle = s.replace(/^@/, '').replace(/[^A-Za-z0-9._-]/g, '');
  return handle ? `https://www.linkedin.com/in/${handle}`.slice(0, 200) : null;
}

// ---------- Live Public Platform Fetchers ----------
async function fetchGitHub(handle) {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': UA };
  const [uRes, rRes] = await Promise.all([
    fetch(`https://api.github.com/users/${encodeURIComponent(handle)}`, { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }),
    fetch(`https://api.github.com/users/${encodeURIComponent(handle)}/repos?per_page=100&sort=updated`, { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
  ]);
  if (uRes.status === 404) throw new Error('GitHub user not found');
  if (!uRes.ok) throw new Error(`GitHub API HTTP ${uRes.status}`);
  const user = await uRes.json();
  const repos = rRes.ok ? await rRes.json() : [];
  const repoList = Array.isArray(repos) ? repos : [];
  const stars = repoList.reduce((sum, r) => sum + (Number(r.stargazers_count) || 0), 0);
  const totalForks = repoList.reduce((sum, r) => sum + (Number(r.forks_count) || 0), 0);

  // Compute top languages across public repositories
  const langCounts = {};
  let langTotal = 0;
  for (const r of repoList) {
    if (r.language) {
      langCounts[r.language] = (langCounts[r.language] || 0) + 1;
      langTotal++;
    }
  }
  const topLanguages = Object.entries(langCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name, count]) => ({
      name,
      count,
      pct: langTotal ? Math.round((count / langTotal) * 100) : 0
    }));

  // Top 4 featured repositories (prefer non-forks, sorted by stars then recent update)
  const ownRepos = repoList.filter((r) => !r.fork);
  const repoPool = ownRepos.length ? ownRepos : repoList;
  const topRepos = [...repoPool]
    .sort(
      (a, b) =>
        (Number(b.stargazers_count) || 0) - (Number(a.stargazers_count) || 0) ||
        new Date(b.pushed_at || b.updated_at || 0).getTime() - new Date(a.pushed_at || a.updated_at || 0).getTime()
    )
    .slice(0, 4)
    .map((r) => ({
      name: String(r.name || '').slice(0, 80),
      description: r.description ? String(r.description).trim().slice(0, 140) : '',
      language: r.language || '',
      stars: nonNegInt(r.stargazers_count, 10000000),
      forks: nonNegInt(r.forks_count, 10000000),
      url: r.html_url || `https://github.com/${handle}/${r.name}`,
      updated_at: r.pushed_at || r.updated_at || null
    }));

  let avatarDataUrl = null;
  if (user.avatar_url) {
    try {
      const sep = user.avatar_url.includes('?') ? '&' : '?';
      const imgRes = await fetch(`${user.avatar_url}${sep}s=160`, { signal: AbortSignal.timeout(5000) });
      if (imgRes.ok) {
        const mime = imgRes.headers.get('content-type')?.split(';')[0] || 'image/jpeg';
        const buf = Buffer.from(await imgRes.arrayBuffer());
        if (buf.length < 90000 && /^image\/(jpeg|jpg|png|webp)$/i.test(mime)) {
          avatarDataUrl = `data:${mime};base64,${buf.toString('base64')}`;
        }
      }
    } catch {
      // Optional avatar fetch
    }
  }

  return {
    github_repos: nonNegInt(user.public_repos, 10000000),
    github_followers: nonNegInt(user.followers, 10000000),
    github_stars: nonNegInt(stars, 10000000),
    github_bio: user.bio ? String(user.bio).trim().slice(0, 240) : null,
    avatarDataUrl,
    detail: {
      name: user.name ? String(user.name).trim().slice(0, 80) : null,
      location: user.location ? String(user.location).trim().slice(0, 80) : null,
      company: user.company ? String(user.company).trim().slice(0, 80) : null,
      blog: user.blog ? String(user.blog).trim().slice(0, 160) : null,
      following: nonNegInt(user.following, 10000000),
      total_forks: nonNegInt(totalForks, 10000000),
      created_at: user.created_at || null,
      top_languages: topLanguages,
      top_repos: topRepos
    }
  };
}

async function fetchLeetCode(handle) {
  const query = `
    query userProfile($username: String!) {
      matchedUser(username: $username) {
        username
        profile { ranking }
        submitStatsGlobal { acSubmissionNum { difficulty count } }
      }
      recentAcSubmissionList(username: $username, limit: 50) { titleSlug timestamp }
    }
  `;
  const res = await fetch('https://leetcode.com/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Referer: 'https://leetcode.com', 'User-Agent': UA },
    body: JSON.stringify({ query, variables: { username: handle } }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
  });
  if (!res.ok) throw new Error(`LeetCode HTTP ${res.status}`);
  const json = await res.json();
  const matched = json?.data?.matchedUser;
  if (!matched) throw new Error('LeetCode user not found');

  const stats = matched.submitStatsGlobal?.acSubmissionNum || [];
  const byDiff = (d) => nonNegInt(stats.find((x) => x.difficulty === d)?.count);
  const cutoffSec = Math.floor((Date.now() - WEEK_MS) / 1000);
  const weekSlugs = new Set(
    (json?.data?.recentAcSubmissionList || [])
      .filter((s) => Number(s.timestamp) >= cutoffSec)
      .map((s) => s.titleSlug)
  );

  return {
    leetcode_solved: byDiff('All'),
    leetcode_week: weekSlugs.size,
    detail: {
      easy: byDiff('Easy'),
      medium: byDiff('Medium'),
      hard: byDiff('Hard'),
      ranking: nonNegInt(matched.profile?.ranking || 0, 50000000)
    }
  };
}

async function fetchCodeforces(handle) {
  const [infoRes, statusRes] = await Promise.all([
    fetch(`https://codeforces.com/api/user.info?handles=${encodeURIComponent(handle)}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }),
    fetch(`https://codeforces.com/api/user.status?handle=${encodeURIComponent(handle)}&from=1&count=1000`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
  ]);
  const info = await infoRes.json().catch(() => null);
  if (!infoRes.ok || info?.status !== 'OK' || !info?.result?.[0]) {
    throw new Error(info?.comment || 'Codeforces handle not found');
  }
  const cfUser = info.result[0];
  const rating = nonNegInt(cfUser.rating || cfUser.maxRating || 0, 5000);

  const statusJson = await statusRes.json().catch(() => null);
  const subs = statusJson?.status === 'OK' && Array.isArray(statusJson.result) ? statusJson.result : [];
  const cutoffSec = Math.floor((Date.now() - WEEK_MS) / 1000);
  const allSolved = new Set();
  const weekSolved = new Set();
  for (const s of subs) {
    if (s.verdict !== 'OK' || !s.problem) continue;
    const key = `${s.problem.contestId || ''}-${s.problem.index || s.problem.name}`;
    allSolved.add(key);
    if (Number(s.creationTimeSeconds) >= cutoffSec) weekSolved.add(key);
  }

  return {
    codeforces_rating: rating,
    codeforces_solved: allSolved.size,
    codeforces_week: weekSolved.size,
    detail: {
      rank: cfUser.rank || null,
      max_rank: cfUser.maxRank || null,
      max_rating: nonNegInt(cfUser.maxRating || 0, 5000)
    }
  };
}

async function fetchCodeChef(handle) {
  const res = await fetch(`https://www.codechef.com/users/${encodeURIComponent(handle)}`, {
    headers: { 'User-Agent': UA, Accept: 'text/html' },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
  });
  if (res.status === 404) throw new Error('CodeChef user not found');
  if (!res.ok) throw new Error(`CodeChef HTTP ${res.status}`);
  const html = await res.text();
  if (/User does not exist|Page Not Found/i.test(html)) throw new Error('CodeChef user not found');

  const ratingMatch = html.match(/rating-number[^>]*>\s*(\d+)/i);
  const solvedMatch = html.match(/Total Problems Solved:\s*(\d+)/i) || html.match(/Fully Solved\s*\((\d+)\)/i);
  const maxMatch = html.match(/Highest Rating\s*(\d+)/i);
  const starsMatch = html.match(/rating-star[^>]*>([\s\S]*?)<\/div>/i);
  const stars = starsMatch ? (starsMatch[1].match(/&#9733;|★/g) || []).length : 0;
  return {
    codechef_rating: nonNegInt(ratingMatch?.[1] || 0, 5000),
    codechef_solved: nonNegInt(solvedMatch?.[1] || 0),
    detail: {
      stars,
      max_rating: nonNegInt(maxMatch?.[1] || 0, 5000)
    }
  };
}

async function fetchHackerRank(handle) {
  const headers = { 'User-Agent': UA, Accept: 'application/json' };
  const [bRes, rRes] = await Promise.all([
    fetch(`https://www.hackerrank.com/rest/hackers/${encodeURIComponent(handle)}/badges`, { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }),
    fetch(`https://www.hackerrank.com/rest/hackers/${encodeURIComponent(handle)}/recent_challenges?limit=50`, { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
  ]);
  if (bRes.status === 404) throw new Error('HackerRank user not found');
  if (!bRes.ok) throw new Error(`HackerRank HTTP ${bRes.status}`);
  const bJson = await bRes.json();
  const badges = Array.isArray(bJson?.models) ? bJson.models : [];
  const solvedTotal = badges.reduce((sum, b) => sum + (Number(b.solved) || 0), 0);

  let weekCount = 0;
  if (rRes.ok) {
    const rJson = await rRes.json().catch(() => null);
    const cutoff = Date.now() - WEEK_MS;
    weekCount = (rJson?.models || []).filter((m) => m.created_at && new Date(m.created_at).getTime() >= cutoff).length;
  }

  return {
    hackerrank_solved: nonNegInt(solvedTotal),
    hackerrank_week: nonNegInt(weekCount),
    detail: {
      badges: badges
        .filter((b) => (Number(b.stars) || 0) > 0 || (Number(b.solved) || 0) > 0)
        .sort((a, b) => (Number(b.stars) || 0) - (Number(a.stars) || 0))
        .slice(0, 6)
        .map((b) => ({
          name: String(b.badge_name || b.badge_type || '').slice(0, 40),
          stars: nonNegInt(b.stars, 10),
          solved: nonNegInt(b.solved)
        }))
    }
  };
}

function formatProfileRow(user) {
  const xp = user.progress?.xp ?? 0;
  const { level, level_name } = levelFromXp(xp);
  const cp = user.coding_profile || {};

  const lc = nonNegInt(cp.leetcode_solved);
  const cf = nonNegInt(cp.codeforces_solved);
  const cc = nonNegInt(cp.codechef_solved);
  const hr = nonNegInt(cp.hackerrank_solved);

  const lcW = nonNegInt(cp.leetcode_week);
  const cfW = nonNegInt(cp.codeforces_week);
  const ccW = nonNegInt(cp.codechef_week);
  const hrW = nonNegInt(cp.hackerrank_week);

  return {
    id: user.id,
    reg_no: user.reg_no,
    name: user.display_name || user.reg_no,
    avatar_url: user.avatar_url || null,
    class_id: user.class_id,
    class_code: user.class?.code || '',
    class_name: user.class?.name || '',
    xp,
    level,
    level_name,
    leetcode_handle: cp.leetcode_handle || '',
    leetcode_solved: lc,
    leetcode_week: lcW,
    codeforces_handle: cp.codeforces_handle || '',
    codeforces_solved: cf,
    codeforces_rating: nonNegInt(cp.codeforces_rating, 5000),
    codeforces_week: cfW,
    codechef_handle: cp.codechef_handle || '',
    codechef_solved: cc,
    codechef_rating: nonNegInt(cp.codechef_rating, 5000),
    codechef_week: ccW,
    hackerrank_handle: cp.hackerrank_handle || '',
    hackerrank_solved: hr,
    hackerrank_week: hrW,
    github_handle: cp.github_handle || '',
    github_repos: nonNegInt(cp.github_repos, 10000000),
    github_stars: nonNegInt(cp.github_stars, 10000000),
    github_followers: nonNegInt(cp.github_followers, 10000000),
    github_bio: cp.github_bio || '',
    linkedin_url: cp.linkedin_url || '',
    details: cp.profile_details && typeof cp.profile_details === 'object' ? cp.profile_details : {},
    total_solved: lc + cf + cc + hr,
    total_week: lcW + cfW + ccW + hrW,
    last_synced_at: cp.last_synced_at || cp.updated_at || null
  };
}

const USER_SELECT = {
  id: true, reg_no: true, display_name: true, avatar_url: true, class_id: true,
  class: { select: { code: true, name: true } },
  progress: { select: { xp: true } },
  coding_profile: true
};

function buildStudentWhere(fac, classIdFilter) {
  const where = { role: 'student', active: true };
  if (classIdFilter && classIdFilter !== 'all') {
    const cid = Number(classIdFilter);
    if (!Number.isInteger(cid) || cid <= 0) throw httpErr(400, 'Invalid section id.');
    if (!fac.admin && !fac.classes?.includes(cid)) throw httpErr(403, 'You do not have access to this section.');
    where.class_id = cid;
  } else if (!fac.admin) {
    where.class_id = { in: fac.classes || [] };
  }
  return where;
}

async function listCodingProfiles(fac, filters = {}) {
  const users = await prisma.user.findMany({
    where: buildStudentWhere(fac, filters.class_id),
    orderBy: { reg_no: 'asc' },
    select: USER_SELECT
  });

  const profiles = users.map(formatProfileRow);
  const summary = profiles.reduce(
    (acc, p) => {
      acc.students++;
      if (p.leetcode_handle || p.codeforces_handle || p.codechef_handle || p.hackerrank_handle || p.github_handle || p.total_solved > 0) {
        acc.linked++;
      }
      acc.total_solved += p.total_solved;
      acc.total_week += p.total_week;
      return acc;
    },
    { students: 0, linked: 0, total_solved: 0, total_week: 0 }
  );

  return { profiles, summary };
}

async function upsertCodingProfile(studentId, data, facInfo) {
  const student = await prisma.user.findUnique({ where: { id: studentId }, select: { id: true, role: true, class_id: true } });
  if (!student || student.role !== 'student') throw httpErr(404, 'Student not found.');
  if (!facInfo.self && !facInfo.admin && !(student.class_id != null && facInfo.classes?.includes(Number(student.class_id)))) {
    throw httpErr(403, 'You do not have access to this student.');
  }

  const payload = {
    leetcode_handle: extractHandle(data.leetcode_handle),
    leetcode_solved: nonNegInt(data.leetcode_solved),
    leetcode_week: nonNegInt(data.leetcode_week),
    codeforces_handle: extractHandle(data.codeforces_handle),
    codeforces_solved: nonNegInt(data.codeforces_solved),
    codeforces_rating: nonNegInt(data.codeforces_rating, 5000),
    codeforces_week: nonNegInt(data.codeforces_week),
    codechef_handle: extractHandle(data.codechef_handle),
    codechef_solved: nonNegInt(data.codechef_solved),
    codechef_rating: nonNegInt(data.codechef_rating, 5000),
    codechef_week: nonNegInt(data.codechef_week),
    hackerrank_handle: extractHandle(data.hackerrank_handle),
    hackerrank_solved: nonNegInt(data.hackerrank_solved),
    hackerrank_week: nonNegInt(data.hackerrank_week),
    ...(data.github_handle !== undefined ? { github_handle: extractHandle(data.github_handle) } : {}),
    ...(data.linkedin_url !== undefined ? { linkedin_url: normalizeLinkedInUrl(data.linkedin_url) } : {}),
    last_synced_at: new Date()
  };

  await prisma.codingProfile.upsert({
    where: { user_id: student.id },
    create: { user_id: student.id, ...payload },
    update: payload
  });

  const fresh = await prisma.user.findUnique({ where: { id: student.id }, select: USER_SELECT });
  return formatProfileRow(fresh);
}

/**
 * Paste profile links/usernames -> automatically fetches real stats from GitHub, LeetCode,
 * Codeforces, CodeChef, and HackerRank in parallel and stores them in PostgreSQL.
 */
async function syncCodingProfile(studentId, input = {}, facInfo = { self: true }) {
  const student = await prisma.user.findUnique({
    where: { id: studentId },
    select: { id: true, role: true, class_id: true, avatar_url: true, coding_profile: true }
  });
  if (!student || student.role !== 'student') throw httpErr(404, 'Student not found.');
  if (!facInfo.self && !facInfo.admin && !(student.class_id != null && facInfo.classes?.includes(Number(student.class_id)))) {
    throw httpErr(403, 'You do not have access to this student.');
  }

  const cur = student.coding_profile || {};
  const handles = {
    github_handle: input.github_handle !== undefined ? extractHandle(input.github_handle) : cur.github_handle || null,
    linkedin_url: input.linkedin_url !== undefined ? normalizeLinkedInUrl(input.linkedin_url) : cur.linkedin_url || null,
    leetcode_handle: input.leetcode_handle !== undefined ? extractHandle(input.leetcode_handle) : cur.leetcode_handle || null,
    codeforces_handle: input.codeforces_handle !== undefined ? extractHandle(input.codeforces_handle) : cur.codeforces_handle || null,
    codechef_handle: input.codechef_handle !== undefined ? extractHandle(input.codechef_handle) : cur.codechef_handle || null,
    hackerrank_handle: input.hackerrank_handle !== undefined ? extractHandle(input.hackerrank_handle) : cur.hackerrank_handle || null
  };

  const details = cur.profile_details && typeof cur.profile_details === 'object' ? { ...cur.profile_details } : {};
  const patch = { ...handles, last_synced_at: new Date() };
  const report = [];
  let fetchedGitHubAvatar = null;

  const jobs = [
    handles.github_handle && ['GitHub', () => fetchGitHub(handles.github_handle), (r) => {
      patch.github_repos = r.github_repos;
      patch.github_followers = r.github_followers;
      patch.github_stars = r.github_stars;
      patch.github_bio = r.github_bio;
      details.github = r.detail;
      fetchedGitHubAvatar = r.avatarDataUrl;
      return `${r.github_repos} repos · ★${r.github_stars}`;
    }],
    handles.leetcode_handle && ['LeetCode', () => fetchLeetCode(handles.leetcode_handle), (r) => {
      patch.leetcode_solved = r.leetcode_solved;
      patch.leetcode_week = r.leetcode_week;
      details.leetcode = r.detail;
      return `${r.leetcode_solved} solved (+${r.leetcode_week} this week)`;
    }],
    handles.codeforces_handle && ['Codeforces', () => fetchCodeforces(handles.codeforces_handle), (r) => {
      patch.codeforces_solved = r.codeforces_solved;
      patch.codeforces_rating = r.codeforces_rating;
      patch.codeforces_week = r.codeforces_week;
      details.codeforces = r.detail;
      return `${r.codeforces_solved} solved · rating ${r.codeforces_rating} (+${r.codeforces_week} this week)`;
    }],
    handles.codechef_handle && ['CodeChef', () => fetchCodeChef(handles.codechef_handle), (r) => {
      patch.codechef_solved = r.codechef_solved;
      patch.codechef_rating = r.codechef_rating;
      details.codechef = r.detail;
      return `${r.codechef_solved} solved · rating ${r.codechef_rating}`;
    }],
    handles.hackerrank_handle && ['HackerRank', () => fetchHackerRank(handles.hackerrank_handle), (r) => {
      patch.hackerrank_solved = r.hackerrank_solved;
      patch.hackerrank_week = r.hackerrank_week;
      details.hackerrank = r.detail;
      return `${r.hackerrank_solved} solved (+${r.hackerrank_week} this week)`;
    }]
  ].filter(Boolean);

  await Promise.all(
    jobs.map(async ([platform, fetcher, apply]) => {
      try {
        const res = await fetcher();
        report.push({ platform, ok: true, message: apply(res) });
      } catch (e) {
        report.push({ platform, ok: false, message: e?.message || 'Sync unavailable' });
      }
    })
  );

  if (handles.linkedin_url) {
    report.push({ platform: 'LinkedIn', ok: true, message: 'Profile link saved' });
  }

  patch.profile_details = details;

  await prisma.codingProfile.upsert({
    where: { user_id: student.id },
    create: { user_id: student.id, ...patch },
    update: patch
  });

  if (fetchedGitHubAvatar && (input.use_github_avatar || !student.avatar_url)) {
    await prisma.user.update({ where: { id: student.id }, data: { avatar_url: fetchedGitHubAvatar } });
    bustPrefix('faculty:overview:');
  }

  const fresh = await prisma.user.findUnique({ where: { id: student.id }, select: USER_SELECT });
  return { profile: formatProfileRow(fresh), syncReport: report };
}

async function importCodingProfilesCsv(csvText, facInfo) {
  const lines = String(csvText || '').trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) throw httpErr(400, 'CSV data is empty.');
  const start = /reg|login|leetcode/i.test(lines[0]) ? 1 : 0;
  let updated = 0;
  let skipped = 0;

  for (let i = start; i < lines.length; i++) {
    const p = lines[i].split(',').map((s) => s.trim());
    if (!p[0]) continue;
    const student = await prisma.user.findUnique({ where: { reg_no: p[0] }, select: { id: true, role: true, class_id: true } });
    if (!student || student.role !== 'student') { skipped++; continue; }
    if (!facInfo.admin && !(student.class_id != null && facInfo.classes?.includes(Number(student.class_id)))) { skipped++; continue; }

    await upsertCodingProfile(
      student.id,
      {
        leetcode_handle: p[1], leetcode_solved: p[2], leetcode_week: p[3],
        codeforces_handle: p[4], codeforces_solved: p[5], codeforces_week: p[6],
        codechef_handle: p[7], codechef_solved: p[8], codechef_week: p[9],
        hackerrank_handle: p[10], hackerrank_solved: p[11], hackerrank_week: p[12]
      },
      facInfo
    );
    updated++;
  }
  return { ok: true, updated, skipped };
}

const csvEsc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

async function exportCodingProfilesCsv(fac, filters = {}) {
  const { profiles } = await listCodingProfiles(fac, filters);
  const headers = [
    'Reg No', 'Name', 'Section', 'Level', 'XP',
    'GitHub', 'GitHub Repos', 'GitHub Stars', 'LinkedIn',
    'LeetCode Handle', 'LeetCode Total', 'LeetCode This Week',
    'Codeforces Handle', 'Codeforces Total', 'Codeforces Rating', 'Codeforces This Week',
    'CodeChef Handle', 'CodeChef Total', 'CodeChef Rating', 'CodeChef This Week',
    'HackerRank Handle', 'HackerRank Total', 'HackerRank This Week',
    'All Platforms Total', 'All Platforms This Week'
  ];
  const rows = profiles.map((p) => [
    p.reg_no, p.name, p.class_code, `Lv.${p.level} ${p.level_name}`, p.xp,
    p.github_handle, p.github_repos, p.github_stars, p.linkedin_url,
    p.leetcode_handle, p.leetcode_solved, p.leetcode_week,
    p.codeforces_handle, p.codeforces_solved, p.codeforces_rating, p.codeforces_week,
    p.codechef_handle, p.codechef_solved, p.codechef_rating, p.codechef_week,
    p.hackerrank_handle, p.hackerrank_solved, p.hackerrank_week,
    p.total_solved, p.total_week
  ]);
  return [headers, ...rows].map((r) => r.map(csvEsc).join(',')).join('\n');
}

async function getStudentCodingProfile(userId) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: USER_SELECT });
  if (!user) throw httpErr(404, 'User not found.');
  return formatProfileRow(user);
}

module.exports = {
  levelFromXp,
  listCodingProfiles,
  upsertCodingProfile,
  syncCodingProfile,
  importCodingProfilesCsv,
  exportCodingProfilesCsv,
  getStudentCodingProfile
};
