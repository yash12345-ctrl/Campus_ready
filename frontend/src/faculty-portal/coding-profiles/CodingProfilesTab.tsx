import React, { useState, useEffect, useMemo } from 'react';
import { apiRequest, getToken } from '../../api/client';
import { PageHeader, Modal, SearchInput, EmptyState, Field, Toast, Alert, Avatar } from '../shared/FacultyUI';
import { CodingProfileShowcase, CodingProfileData } from '../../shared/CodingProfileShowcase';
import { Trophy, Download, Upload, TrendingUp, Users, Code2, Zap } from 'lucide-react';

interface CodingProfileRow extends CodingProfileData {
  id: string;
  reg_no: string;
  name: string;
  avatar_url: string | null;
  class_code: string;
  xp: number;
  level: number;
  level_name: string;
}

interface Summary {
  students: number;
  linked: number;
  total_solved: number;
  total_week: number;
}

type SortKey = 'total' | 'week' | 'lc' | 'cf' | 'cc' | 'hr' | 'name';

export const CodingProfilesTab: React.FC<{ selectedClassId: string }> = ({ selectedClassId }) => {
  const [rows, setRows] = useState<CodingProfileRow[]>([]);
  const [summary, setSummary] = useState<Summary>({ students: 0, linked: 0, total_solved: 0, total_week: 0 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('week');
  const [toast, setToast] = useState('');

  const [selected, setSelected] = useState<CodingProfileRow | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((c) => (c === msg ? '' : c)), 3800);
  };

  const load = async () => {
    setLoading(true);
    try {
      const qs = selectedClassId && selectedClassId !== 'all' ? `?class_id=${selectedClassId}` : '';
      const res = await apiRequest<{ profiles: CodingProfileRow[]; summary: Summary }>(`/faculty/coding-profiles${qs}`);
      setRows(res.profiles || []);
      setSummary(res.summary || { students: 0, linked: 0, total_solved: 0, total_week: 0 });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, [selectedClassId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? rows.filter((r) =>
          `${r.reg_no} ${r.name} ${r.class_code} ${r.github_handle} ${r.linkedin_url} ${r.leetcode_handle} ${r.codeforces_handle} ${r.codechef_handle} ${r.hackerrank_handle}`
            .toLowerCase()
            .includes(q)
        )
      : rows;
    return [...list].sort((a, b) => {
      if (sortBy === 'week') return b.total_week - a.total_week || b.total_solved - a.total_solved;
      if (sortBy === 'lc') return b.leetcode_solved - a.leetcode_solved;
      if (sortBy === 'cf') return b.codeforces_solved - a.codeforces_solved;
      if (sortBy === 'cc') return b.codechef_solved - a.codechef_solved;
      if (sortBy === 'hr') return b.hackerrank_solved - a.hackerrank_solved;
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      return b.total_solved - a.total_solved;
    });
  }, [rows, search, sortBy]);

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErr('');
    try {
      const res = await apiRequest<{ updated: number; skipped: number }>('/faculty/coding-profiles/import', {
        method: 'POST',
        body: JSON.stringify({ csv: csvText })
      });
      setShowImport(false);
      setCsvText('');
      await load();
      notify(`Imported ${res.updated} coding profile(s)${res.skipped ? ` (${res.skipped} skipped)` : ''}.`);
    } catch (e: any) {
      setErr(e.message || 'Import failed');
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      const qs = selectedClassId && selectedClassId !== 'all' ? `?class_id=${selectedClassId}` : '';
      const token = getToken();
      const res = await fetch(`/api/faculty/coding-profiles/export.csv${qs}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `coding-profiles-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      notify('Downloaded coding-profiles CSV.');
    } catch (e: any) {
      alert(e.message || 'Failed to download CSV');
    }
  };

  const hasLinkedProfile = (r: CodingProfileRow) =>
    Boolean(
      r.github_handle ||
      r.linkedin_url ||
      r.leetcode_handle ||
      r.codeforces_handle ||
      r.codechef_handle ||
      r.hackerrank_handle ||
      r.total_solved > 0
    );

  return (
    <div className="fp-page">
      <Toast message={toast} />

      <PageHeader
        eyebrow="Insights · Competitive Coding Profiles"
        title="External Coding Profiles"
        subtitle="Click any student to inspect their full synced GitHub, LinkedIn, LeetCode, Codeforces, CodeChef, and HackerRank profile card."
        actions={
          <>
            <button type="button" className="fp-btn fp-btn-secondary" onClick={() => { setErr(''); setShowImport(true); }}>
              <Upload size={14} /> Import CSV
            </button>
            <button type="button" className="fp-btn fp-btn-primary" onClick={handleExportCsv}>
              <Download size={14} /> Download CSV
            </button>
          </>
        }
        kpis={[
          { label: <><Users size={13} /> Students</>, value: summary.students, meta: `${summary.linked} with coding profiles` },
          { label: <><Code2 size={13} /> Total Solved</>, value: summary.total_solved.toLocaleString(), meta: 'LC + CF + CC + HR' },
          { label: <><TrendingUp size={13} /> Solved This Week</>, value: `+${summary.total_week}`, meta: 'Across all 4 platforms', tone: 'green' },
          { label: <><Trophy size={13} /> Platforms</>, value: 6, meta: 'GitHub · LinkedIn · LC · CF · CC · HR', tone: 'accent' }
        ]}
      />

      <section className="fp-card">
        <div className="fp-toolbar">
          <SearchInput value={search} onChange={setSearch} placeholder="Search student name, ID, or handle..." />
          <div className="fp-actions">
            <select className="fp-select" value={sortBy} onChange={(e) => setSortBy(e.target.value as SortKey)}>
              <option value="week">Sort: This Week</option>
              <option value="total">Sort: Total Solved</option>
              <option value="lc">Sort: LeetCode</option>
              <option value="cf">Sort: Codeforces</option>
              <option value="cc">Sort: CodeChef</option>
              <option value="hr">Sort: HackerRank</option>
              <option value="name">Sort: Name</option>
            </select>
            <span className="fp-pill">{filtered.length} students</span>
          </div>
        </div>

        {loading ? (
          <EmptyState icon={<Trophy size={19} />} title="Loading coding profiles..." message="Fetching platform stats across your sections." />
        ) : !filtered.length ? (
          <EmptyState icon={<Trophy size={19} />} title="No students found" message="Import students into a section to start tracking their coding profiles." />
        ) : (
          <div className="fp-table-wrap" style={{ maxHeight: '640px' }}>
            <table className="fp-table">
              <thead>
                <tr>
                  <th>Student &amp; Level</th>
                  <th>LeetCode</th>
                  <th>Codeforces</th>
                  <th>CodeChef</th>
                  <th>HackerRank</th>
                  <th>This Week</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => setSelected(r)}
                    style={{ cursor: 'pointer' }}
                    title={`Click to view ${r.name}'s full coding profile card`}
                  >
                    <td>
                      <div className="fp-actions" style={{ flexWrap: 'nowrap', gap: 10 }}>
                        <Avatar src={r.avatar_url} name={r.name} size={34} />
                        <div>
                          <strong>{r.name}</strong>
                          <div className="fp-muted-text">
                            <code>{r.reg_no}</code> · Lv.{r.level} {r.level_name} · <Zap size={10} style={{ verticalAlign: -1 }} />{r.xp} XP
                          </div>
                          {(r.github_handle || r.linkedin_url) && (
                            <div className="fp-actions" style={{ gap: 6, marginTop: 4 }}>
                              {r.github_handle && (
                                <span className="fp-pill">GitHub · {r.github_repos} repos · ★{r.github_stars}</span>
                              )}
                              {r.linkedin_url && (
                                <span className="fp-pill accent">LinkedIn</span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td>
                      <strong>{r.leetcode_solved}</strong>{' '}
                      {r.leetcode_week > 0 && <span className="fp-pill green">+{r.leetcode_week} wk</span>}
                      {r.leetcode_handle && <div className="fp-muted-text">@{r.leetcode_handle}</div>}
                    </td>
                    <td>
                      <strong>{r.codeforces_solved}</strong>{' '}
                      {r.codeforces_rating > 0 && <span className="fp-pill">{r.codeforces_rating}</span>}{' '}
                      {r.codeforces_week > 0 && <span className="fp-pill green">+{r.codeforces_week} wk</span>}
                      {r.codeforces_handle && <div className="fp-muted-text">@{r.codeforces_handle}</div>}
                    </td>
                    <td>
                      <strong>{r.codechef_solved}</strong>{' '}
                      {r.codechef_rating > 0 && <span className="fp-pill">{r.codechef_rating}</span>}{' '}
                      {r.codechef_week > 0 && <span className="fp-pill green">+{r.codechef_week} wk</span>}
                      {r.codechef_handle && <div className="fp-muted-text">@{r.codechef_handle}</div>}
                    </td>
                    <td>
                      <strong>{r.hackerrank_solved}</strong>{' '}
                      {r.hackerrank_week > 0 && <span className="fp-pill green">+{r.hackerrank_week} wk</span>}
                      {r.hackerrank_handle && <div className="fp-muted-text">@{r.hackerrank_handle}</div>}
                    </td>
                    <td>
                      <span className={`fp-pill ${r.total_week > 0 ? 'green' : ''}`}>+{r.total_week}</span>
                      <div className="fp-muted-text">Total: {r.total_solved}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selected && (
        <Modal
          title="Student Coding Profile"
          subtitle={
            selected.last_synced_at
              ? `Last synced ${new Date(selected.last_synced_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`
              : 'Synced external developer & coding profiles'
          }
          wide
          onClose={() => setSelected(null)}
        >
          <div className="fp-form" style={{ gap: 20 }}>
            <div
              className="fp-actions"
              style={{
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 14,
                padding: '14px 16px',
                borderRadius: 12,
                background: '#fafafa',
                border: '1px solid #ececee'
              }}
            >
              <div className="fp-actions" style={{ gap: 14 }}>
                <Avatar src={selected.avatar_url} name={selected.name} size={50} />
                <div>
                  <strong style={{ fontSize: 17, display: 'block', lineHeight: 1.2 }}>{selected.name}</strong>
                  <div className="fp-muted-text" style={{ marginTop: 4 }}>
                    <code>{selected.reg_no}</code>
                    {selected.class_code ? ` · ${selected.class_code}` : ''}
                    {` · Lv.${selected.level} ${selected.level_name}`}
                  </div>
                </div>
              </div>
              <span className="fp-pill accent">
                <Zap size={12} /> {selected.xp} XP
              </span>
            </div>

            {!hasLinkedProfile(selected) ? (
              <EmptyState
                icon={<Code2 size={18} />}
                title="No coding profiles linked yet"
                message="This student has not synced any external profiles yet. Students can paste their GitHub, LinkedIn, LeetCode, Codeforces, CodeChef, or HackerRank links under Settings → Coding Profiles."
              />
            ) : (
              <CodingProfileShowcase profile={selected} />
            )}

            <div className="fp-modal-foot">
              <button type="button" className="fp-btn fp-btn-primary" onClick={() => setSelected(null)}>
                Close
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showImport && (
        <Modal
          title="Import Coding Profiles CSV"
          subtitle="Paste CSV rows: reg_no, lc_handle, lc_total, lc_week, cf_handle, cf_total, cf_week, cc_handle, cc_total, cc_week, hr_handle, hr_total, hr_week"
          wide
          onClose={() => setShowImport(false)}
        >
          {err && <Alert kind="error">{err}</Alert>}
          <form className="fp-form" onSubmit={handleImport}>
            <Field
              label="CSV Rows"
              right={
                <button
                  type="button"
                  className="fp-link-btn"
                  onClick={() =>
                    setCsvText(
                      `reg_no,lc_handle,lc_total,lc_week,cf_handle,cf_total,cf_week,cc_handle,cc_total,cc_week,hr_handle,hr_total,hr_week\n${rows[0]?.reg_no || 'STU001'},coder_lc,120,12,coder_cf,65,5,coder_cc,48,4,coder_hr,80,6`
                    )
                  }
                >
                  Insert sample
                </button>
              }
            >
              <textarea rows={6} className="fp-mono" required value={csvText} onChange={(e) => setCsvText(e.target.value)} />
            </Field>
            <div className="fp-modal-foot">
              <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setShowImport(false)}>Cancel</button>
              <button type="submit" className="fp-btn fp-btn-primary" disabled={saving || !csvText.trim()}>{saving ? 'Importing...' : 'Import CSV'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
