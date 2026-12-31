import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest, getToken } from '../../api/client';
import { User } from '../../types';
import {
  PageHeader,
  Modal,
  SearchInput,
  SegmentedControl,
  EmptyState,
  Field,
  Toast,
  Alert
} from '../shared/FacultyUI';
import {
  FolderKanban,
  Plus,
  Users,
  Upload,
  FileSpreadsheet,
  FileDown,
  FileArchive,
  RotateCcw,
  Trash2,
  ArrowLeft,
  Save,
  BookOpen,
  ListChecks,
  Clock,
  Sparkles,
  CheckCircle2
} from 'lucide-react';

interface ProjectsTabProps {
  user: User;
  classes: any[];
  selectedClassId: string;
}

const SAMPLE_TEAM_LIST = `Team Alpha, STU001; STU002, Smart Attendance Portal, https://github.com/org/alpha
Team Beta, STU003; STU004, Route Optimization Engine, https://github.com/org/beta`;

const SAMPLE_MCQ_IMPORT = `Q: Which index structure does PostgreSQL use by default?
A) B-Tree
B) Hash Map
C) Trie
D) Skip List
ANS: A
DIFF: standard
MARKS: 5

Q: [Hard] Which concurrency anomaly is prevented by SERIALIZABLE but can occur under REPEATABLE READ?
A) Dirty Read
B) Write Skew
C) Lost Syntax
D) Null Join
ANS: B
DIFF: hard
MARKS: 5`;

function toDatetimeLocal(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function downloadBinary(path: string, fallbackName: string) {
  const token = getToken();
  const res = await fetch(`/api${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {}
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Download failed' }));
    throw new Error(err.error || 'Download failed');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const cd = res.headers.get('content-disposition') || '';
  const m = cd.match(/filename="?([^"]+)"?/i);
  a.download = m ? m[1] : fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const ProjectsTab: React.FC<ProjectsTabProps> = ({ user, classes, selectedClassId }) => {
  const [projects, setProjects] = useState<any[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [summary, setSummary] = useState({ total: 0, total_teams: 0, viva_submitted: 0, templates: 6 });
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');

  // Selected project detail workspace
  const [activeId, setActiveId] = useState<number | null>(null);
  const [detail, setDetail] = useState<any | null>(null);
  const [detailTab, setDetailTab] = useState<'teams' | 'marks' | 'mcqs' | 'viva'>('teams');

  // Create project modal
  const [showCreate, setShowCreate] = useState(false);
  const [createStep, setCreateStep] = useState<'basics' | 'rubric' | 'viva'>('basics');
  const [creating, setCreating] = useState(false);
  const [tplKey, setTplKey] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formSubject, setFormSubject] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formClassId, setFormClassId] = useState('');
  const [formRubric, setFormRubric] = useState<Array<{ id: string; label: string; max_marks: number }>>([
    { id: 'design', label: 'Design & Architecture', max_marks: 10 },
    { id: 'impl', label: 'Implementation', max_marks: 20 },
    { id: 'demo', label: 'Demo & Testing', max_marks: 10 },
    { id: 'viva', label: 'Viva Defense', max_marks: 10 }
  ]);
  const [formVivaOpens, setFormVivaOpens] = useState('');
  const [formVivaCloses, setFormVivaCloses] = useState('');
  const [formLatePenalty, setFormLatePenalty] = useState(10);
  const [formAllowLate, setFormAllowLate] = useState(true);

  // Team modals
  const [showAddTeam, setShowAddTeam] = useState(false);
  const [teamName, setTeamName] = useState('');
  const [teamTopic, setTeamTopic] = useState('');
  const [teamRepo, setTeamRepo] = useState('');
  const [teamMembers, setTeamMembers] = useState<string[]>([]);
  const [showImportTeams, setShowImportTeams] = useState(false);
  const [teamsImportText, setTeamsImportText] = useState(SAMPLE_TEAM_LIST);

  // Rubric marks drafts & Excel import modal
  const [rubricDrafts, setRubricDrafts] = useState<Record<number, { scores: Record<string, string>; remarks: string }>>({});
  const [showImportMarks, setShowImportMarks] = useState(false);
  const [marksImportText, setMarksImportText] = useState('');

  // MCQ import modal
  const [showImportMcqs, setShowImportMcqs] = useState(false);
  const [mcqImportText, setMcqImportText] = useState(SAMPLE_MCQ_IMPORT);

  // Viva window inline editor
  const [vivaWinDraft, setVivaWinDraft] = useState({ opens_at: '', closes_at: '', late_penalty_pct: 10, allow_late: true });
  const [savingVivaWin, setSavingVivaWin] = useState(false);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((c) => (c === msg ? '' : c)), 3500);
  };

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    try {
      const q = selectedClassId !== 'all' ? `?class_id=${selectedClassId}` : '';
      const [pRes, tRes] = await Promise.all([
        apiRequest<any>(`/faculty/projects${q}`),
        apiRequest<any>('/faculty/projects/templates')
      ]);
      setProjects(pRes.projects || []);
      if (pRes.summary) setSummary(pRes.summary);
      setTemplates(tRes.templates || []);
    } catch (err: any) {
      notify(err.message || 'Failed to load projects');
    } finally {
      setLoading(false);
    }
  }, [selectedClassId]);

  const loadDetail = useCallback(async (id: number) => {
    try {
      const res = await apiRequest<any>(`/faculty/projects/${id}`);
      setDetail(res);
      const drafts: Record<number, { scores: Record<string, string>; remarks: string }> = {};
      for (const t of res.teams || []) {
        const sc: Record<string, string> = {};
        for (const r of res.project?.rubric || []) {
          sc[r.id] = t.rubric_scores?.[r.id] !== undefined ? String(t.rubric_scores[r.id]) : '';
        }
        drafts[t.id] = { scores: sc, remarks: t.remarks || '' };
      }
      setRubricDrafts(drafts);
      const vc = res.project?.viva_config || {};
      setVivaWinDraft({
        opens_at: toDatetimeLocal(vc.opens_at),
        closes_at: toDatetimeLocal(vc.closes_at),
        late_penalty_pct: Number(vc.late_penalty_pct ?? 10),
        allow_late: vc.allow_late !== false
      });
    } catch (err: any) {
      notify(err.message || 'Failed to load project detail');
    }
  }, []);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  useEffect(() => {
    if (activeId) void loadDetail(activeId);
  }, [activeId, loadDetail]);

  const openCreateModal = () => {
    const now = new Date();
    const weekLater = new Date(now.getTime() + 7 * 86400_000);
    setCreateStep('basics');
    setTplKey('');
    setFormTitle('');
    setFormSubject('Custom');
    setFormDesc('');
    setFormClassId(selectedClassId !== 'all' ? selectedClassId : classes[0]?.id ? String(classes[0].id) : '');
    setFormRubric([
      { id: 'design', label: 'Design & Architecture', max_marks: 10 },
      { id: 'impl', label: 'Implementation', max_marks: 20 },
      { id: 'demo', label: 'Demo & Testing', max_marks: 10 },
      { id: 'viva', label: 'Viva Defense', max_marks: 10 }
    ]);
    setFormVivaOpens(toDatetimeLocal(now.toISOString()));
    setFormVivaCloses(toDatetimeLocal(weekLater.toISOString()));
    setFormLatePenalty(10);
    setFormAllowLate(true);
    setShowCreate(true);
  };

  const applyTemplate = (key: string) => {
    if (tplKey === key) {
      setTplKey('');
      setFormTitle('');
      setFormSubject('Custom');
      setFormDesc('');
      return;
    }
    setTplKey(key);
    const t = templates.find((item) => item.key === key);
    if (!t) return;
    setFormTitle(t.title);
    setFormSubject(t.subject);
    setFormDesc(t.description);
    setFormRubric(t.rubric.map((r: any) => ({ ...r })));
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await apiRequest<any>('/faculty/projects', {
        method: 'POST',
        body: JSON.stringify({
          template_key: tplKey || null,
          title: formTitle.trim(),
          subject: formSubject.trim() || 'Custom',
          description: formDesc.trim(),
          class_id: formClassId ? Number(formClassId) : null,
          rubric: formRubric,
          viva_config: {
            opens_at: formVivaOpens ? new Date(formVivaOpens).toISOString() : undefined,
            closes_at: formVivaCloses ? new Date(formVivaCloses).toISOString() : undefined,
            late_penalty_pct: Number(formLatePenalty) || 0,
            allow_late: formAllowLate
          }
        })
      });
      setShowCreate(false);
      await loadDirectory();
      if (res.project?.id) {
        setActiveId(res.project.id);
        setDetailTab('teams');
      }
      notify('Project created successfully');
    } catch (err: any) {
      notify(err.message || 'Failed to create project');
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteProject = async (id: number) => {
    if (!confirm('Delete this project?')) return;
    try {
      await apiRequest(`/faculty/projects/${id}`, { method: 'DELETE' });
      if (activeId === id) {
        setActiveId(null);
        setDetail(null);
      }
      await loadDirectory();
      notify('Project deleted');
    } catch (err: any) {
      notify(err.message || 'Delete failed');
    }
  };

  const handleAddTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId) return;
    try {
      await apiRequest(`/faculty/projects/${activeId}/teams`, {
        method: 'POST',
        body: JSON.stringify({ name: teamName.trim(), topic: teamTopic.trim(), repo_url: teamRepo.trim(), member_ids: teamMembers })
      });
      setShowAddTeam(false);
      setTeamName('');
      setTeamTopic('');
      setTeamRepo('');
      setTeamMembers([]);
      await loadDetail(activeId);
      notify('Team created');
    } catch (err: any) {
      notify(err.message || 'Failed to create team');
    }
  };

  const handleImportTeams = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId) return;
    try {
      const res = await apiRequest<any>(`/faculty/projects/${activeId}/teams/import`, {
        method: 'POST',
        body: JSON.stringify({ text: teamsImportText })
      });
      setShowImportTeams(false);
      await loadDetail(activeId);
      notify(`Imported ${res.imported} team(s)${res.warnings?.length ? ` (${res.warnings.length} warnings)` : ''}`);
    } catch (err: any) {
      notify(err.message || 'Import failed');
    }
  };

  const handleDeleteTeam = async (teamId: number) => {
    if (!activeId || !confirm('Remove this team?')) return;
    try {
      await apiRequest(`/faculty/projects/${activeId}/teams/${teamId}`, { method: 'DELETE' });
      await loadDetail(activeId);
      notify('Team removed');
    } catch (err: any) {
      notify(err.message || 'Failed to remove team');
    }
  };

  const handleSaveTeamRubric = async (teamId: number) => {
    if (!activeId) return;
    const d = rubricDrafts[teamId];
    if (!d) return;
    try {
      const scores: Record<string, number> = {};
      for (const [k, v] of Object.entries(d.scores)) {
        if (v !== '') scores[k] = Number(v);
      }
      await apiRequest(`/faculty/projects/${activeId}/teams/${teamId}/rubric`, {
        method: 'PUT',
        body: JSON.stringify({ rubric_scores: scores, remarks: d.remarks })
      });
      await loadDetail(activeId);
      notify('Team rubric marks saved');
    } catch (err: any) {
      notify(err.message || 'Failed to save rubric marks');
    }
  };

  const handleImportMarksSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId) return;
    try {
      const res = await apiRequest<any>(`/faculty/projects/${activeId}/marks/import`, {
        method: 'POST',
        body: JSON.stringify({ content: marksImportText })
      });
      setShowImportMarks(false);
      setMarksImportText('');
      await loadDetail(activeId);
      notify(`Updated marks for ${res.updated} team(s)`);
    } catch (err: any) {
      notify(err.message || 'Marks import failed');
    }
  };

  const handleImportMcqs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId) return;
    try {
      const res = await apiRequest<any>(`/faculty/projects/${activeId}/mcqs/import`, {
        method: 'POST',
        body: JSON.stringify({ text: mcqImportText })
      });
      setShowImportMcqs(false);
      await loadDetail(activeId);
      notify(`Imported ${res.imported} MCQ(s) (total: ${res.total})`);
    } catch (err: any) {
      notify(err.message || 'MCQ import failed');
    }
  };

  const handleSaveVivaWindow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId) return;
    setSavingVivaWin(true);
    try {
      await apiRequest(`/faculty/projects/${activeId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          viva_config: {
            opens_at: vivaWinDraft.opens_at ? new Date(vivaWinDraft.opens_at).toISOString() : undefined,
            closes_at: vivaWinDraft.closes_at ? new Date(vivaWinDraft.closes_at).toISOString() : undefined,
            late_penalty_pct: Number(vivaWinDraft.late_penalty_pct) || 0,
            allow_late: vivaWinDraft.allow_late
          }
        })
      });
      await loadDetail(activeId);
      notify('Viva window & late penalty updated');
    } catch (err: any) {
      notify(err.message || 'Failed to update viva window');
    } finally {
      setSavingVivaWin(false);
    }
  };

  const handleReopenHardViva = async (attemptId: number, name: string) => {
    if (!activeId || !confirm(`Reopen viva for ${name} with 3 brand-new HARD questions?`)) return;
    try {
      await apiRequest(`/faculty/projects/${activeId}/viva/${attemptId}/reopen`, { method: 'POST' });
      await loadDetail(activeId);
      notify(`Reopened viva for ${name} with 3 new HARD questions`);
    } catch (err: any) {
      notify(err.message || 'Reopen failed');
    }
  };

  const handleMarksFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMarksImportText(await file.text());
  };

  // =========================================================================
  // PROJECT DETAIL WORKSPACE
  // =========================================================================
  if (activeId && detail?.project) {
    const proj = detail.project;
    const rubric = proj.rubric || [];
    const teams = detail.teams || [];
    const attempts = detail.viva_attempts || [];
    const students = detail.students || [];

    return (
      <div className="fp-page">
        <Toast message={toast} />

        <div className="fp-card" style={{ padding: '18px 20px', marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <button type="button" className="fp-btn fp-btn-sm" style={{ marginBottom: 10 }} onClick={() => { setActiveId(null); setDetail(null); }}>
                <ArrowLeft size={14} /> Back to Projects
              </button>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <h2 style={{ margin: 0, fontSize: 20 }}>{proj.title}</h2>
                <span className="fp-pill">{proj.subject}</span>
                {proj.class && <span className="fp-pill">{proj.class.code}</span>}
                <span className="fp-pill fp-pill-green">Max {proj.max_marks} marks</span>
              </div>
              {proj.description && <p className="fp-muted-text" style={{ margin: '6px 0 0' }}>{proj.description}</p>}
            </div>

            <div className="fp-actions" style={{ gap: 8 }}>
              <button
                type="button"
                className="fp-btn fp-btn-sm"
                onClick={() => void downloadBinary(`/faculty/projects/${proj.id}/marks/export.xls`, `project-${proj.id}-marks.xls`).catch((e) => notify(e.message))}
              >
                <FileSpreadsheet size={14} /> Export Excel
              </button>
              <button
                type="button"
                className="fp-btn fp-btn-primary fp-btn-sm"
                disabled={!attempts.length}
                onClick={() => void downloadBinary(`/faculty/projects/${proj.id}/viva/scripts.zip`, `project-${proj.id}-viva-scripts.zip`).catch((e) => notify(e.message))}
              >
                <FileArchive size={14} /> Viva Scripts (ZIP)
              </button>
            </div>
          </div>
        </div>

        <div style={{ marginBottom: 16 }}>
          <SegmentedControl
            value={detailTab}
            onChange={(v) => setDetailTab(v as any)}
            options={[
              { value: 'teams', label: `Teams (${teams.length})` },
              { value: 'marks', label: 'Rubric Marks & Excel' },
              { value: 'mcqs', label: `MCQs (${(proj.mcq_bank || []).length})` },
              { value: 'viva', label: `Viva & Scripts (${attempts.length})` }
            ]}
          />
        </div>

        {/* TAB 1: TEAMS */}
        {detailTab === 'teams' && (
          <div className="fp-card" style={{ padding: '18px 20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h3 style={{ margin: 0 }}>Project Teams</h3>
                <p className="fp-muted-text" style={{ margin: '2px 0 0' }}>Create teams by hand or import a full team list.</p>
              </div>
              <div className="fp-actions" style={{ gap: 8 }}>
                <button type="button" className="fp-btn fp-btn-sm" onClick={() => setShowImportTeams(true)}>
                  <Upload size={14} /> Import from List
                </button>
                <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => setShowAddTeam(true)}>
                  <Plus size={14} /> Add Team by Hand
                </button>
              </div>
            </div>

            {!teams.length ? (
              <EmptyState icon={<Users size={26} />} title="No teams created yet" message="Add a team manually or import your class team list." />
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: 14 }}>
                {teams.map((t: any) => (
                  <div key={t.id} style={{ border: '1px solid var(--fp-border)', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ fontSize: 15 }}>{t.name}</strong>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        {t.total_marks !== null && <span className="fp-pill fp-pill-green">{t.total_marks}/{proj.max_marks}</span>}
                        <button type="button" className="fp-btn fp-btn-sm" onClick={() => void handleDeleteTeam(t.id)} title="Delete team">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                    {t.topic && <div style={{ fontSize: 13, color: '#334155' }}>Topic: <b>{t.topic}</b></div>}
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {(t.members || []).length === 0 ? (
                        <span className="fp-muted-text" style={{ fontSize: 12 }}>No members assigned</span>
                      ) : (
                        t.members.map((m: any) => (
                          <span key={m.id} className="fp-pill">{m.name} ({m.reg_no})</span>
                        ))
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: RUBRIC MARKS & EXCEL IMPORT/EXPORT */}
        {detailTab === 'marks' && (
          <div className="fp-card" style={{ padding: '18px 20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h3 style={{ margin: 0 }}>Rubric Marks per Team</h3>
                <p className="fp-muted-text" style={{ margin: '2px 0 0' }}>Enter criterion scores inline or import/export the Excel marks sheet.</p>
              </div>
              <div className="fp-actions" style={{ gap: 8 }}>
                <button type="button" className="fp-btn fp-btn-sm" onClick={() => setShowImportMarks(true)}>
                  <Upload size={14} /> Import Marks (Excel/CSV)
                </button>
                <button
                  type="button"
                  className="fp-btn fp-btn-primary fp-btn-sm"
                  onClick={() => void downloadBinary(`/faculty/projects/${proj.id}/marks/export.xls`, `project-${proj.id}-marks.xls`).catch((e) => notify(e.message))}
                >
                  <FileSpreadsheet size={14} /> Export Excel (.xls)
                </button>
              </div>
            </div>

            {!teams.length ? (
              <EmptyState icon={<ListChecks size={26} />} title="Create teams first" message="Add teams in the Teams tab to enter rubric marks." />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="fp-table">
                  <thead>
                    <tr>
                      <th>Team</th>
                      {rubric.map((r: any) => (
                        <th key={r.id}>{r.label} ({r.max_marks})</th>
                      ))}
                      <th>Total ({proj.max_marks})</th>
                      <th>Remarks</th>
                      <th>Save</th>
                    </tr>
                  </thead>
                  <tbody>
                    {teams.map((t: any) => {
                      const d = rubricDrafts[t.id] || { scores: {}, remarks: '' };
                      const liveTotal = rubric.reduce((s: number, r: any) => s + (Number(d.scores[r.id]) || 0), 0);
                      return (
                        <tr key={t.id}>
                          <td>
                            <strong>{t.name}</strong>
                            <div className="fp-muted-text" style={{ fontSize: 11.5 }}>{(t.members || []).map((m: any) => m.reg_no).join(', ')}</div>
                          </td>
                          {rubric.map((r: any) => (
                            <td key={r.id}>
                              <input
                                type="number"
                                step="0.5"
                                min={0}
                                max={r.max_marks}
                                style={{ width: 72, height: 32, padding: '0 8px', borderRadius: 6, border: '1px solid #d4d4d8' }}
                                value={d.scores[r.id] ?? ''}
                                onChange={(e) =>
                                  setRubricDrafts((prev) => ({
                                    ...prev,
                                    [t.id]: { ...d, scores: { ...d.scores, [r.id]: e.target.value } }
                                  }))
                                }
                              />
                            </td>
                          ))}
                          <td><strong>{liveTotal}</strong></td>
                          <td>
                            <input
                              placeholder="Remarks..."
                              style={{ width: 150, height: 32, padding: '0 8px', borderRadius: 6, border: '1px solid #d4d4d8' }}
                              value={d.remarks}
                              onChange={(e) =>
                                setRubricDrafts((prev) => ({
                                  ...prev,
                                  [t.id]: { ...d, remarks: e.target.value }
                                }))
                              }
                            />
                          </td>
                          <td>
                            <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => void handleSaveTeamRubric(t.id)}>
                              <Save size={13} /> Save
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: PROJECT MCQ IMPORT */}
        {detailTab === 'mcqs' && (
          <div className="fp-card" style={{ padding: '18px 20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h3 style={{ margin: 0 }}>Project MCQ Bank</h3>
                <p className="fp-muted-text" style={{ margin: '2px 0 0' }}>Imported MCQs (Standard &amp; Hard) automatically power student project vivas.</p>
              </div>
              <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => setShowImportMcqs(true)}>
                <Upload size={14} /> Import MCQs
              </button>
            </div>

            {!(proj.mcq_bank || []).length ? (
              <EmptyState icon={<BookOpen size={26} />} title="No custom MCQs imported yet" message="Import project MCQs (Standard or Hard) to customize the 3-question viva pool, or rely on the built-in subject viva bank." />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {proj.mcq_bank.map((q: any, idx: number) => (
                  <div key={q.id} style={{ border: '1px solid var(--fp-border)', borderRadius: 10, padding: '12px 14px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                      <strong style={{ fontSize: 13.5 }}>Q{idx + 1}. {q.question}</strong>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <span className={`fp-pill ${q.difficulty === 'hard' ? 'red' : 'green'}`}>{q.difficulty.toUpperCase()}</span>
                        <span className="fp-pill">{q.marks}m</span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 12.5, color: '#475569' }}>
                      {(q.options || []).map((o: string, oi: number) => (
                        <span key={oi} style={{ fontWeight: oi === q.answer ? 700 : 400, color: oi === q.answer ? '#15803d' : undefined }}>
                          {String.fromCharCode(65 + oi)}) {o} {oi === q.answer ? '✓' : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: VIVA WINDOW, REOPEN HARD, LATE PENALTY & ANSWER SCRIPTS */}
        {detailTab === 'viva' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <form className="fp-card" style={{ padding: '16px 20px' }} onSubmit={handleSaveVivaWindow}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}><Clock size={16} /> Viva Exam Window &amp; Late Penalty</h3>
                  <p className="fp-muted-text" style={{ margin: '2px 0 0' }}>Every student receives exactly 3 questions. Reopen any attempt with 3 brand-new Hard questions.</p>
                </div>
                <button type="submit" className="fp-btn fp-btn-primary fp-btn-sm" disabled={savingVivaWin}>
                  <Save size={13} /> {savingVivaWin ? 'Saving…' : 'Save Window'}
                </button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 150px auto', gap: 12, alignItems: 'end' }}>
                <Field label="Opens At">
                  <input className="fp-input" type="datetime-local" value={vivaWinDraft.opens_at} onChange={(e) => setVivaWinDraft({ ...vivaWinDraft, opens_at: e.target.value })} />
                </Field>
                <Field label="Closes At">
                  <input className="fp-input" type="datetime-local" value={vivaWinDraft.closes_at} onChange={(e) => setVivaWinDraft({ ...vivaWinDraft, closes_at: e.target.value })} />
                </Field>
                <Field label="Late Penalty (%)">
                  <input className="fp-input" type="number" min={0} max={100} value={vivaWinDraft.late_penalty_pct} onChange={(e) => setVivaWinDraft({ ...vivaWinDraft, late_penalty_pct: Number(e.target.value) })} />
                </Field>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 38, fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" style={{ width: 16, height: 16, margin: 0 }} checked={vivaWinDraft.allow_late} onChange={(e) => setVivaWinDraft({ ...vivaWinDraft, allow_late: e.target.checked })} />
                  Allow late
                </label>
              </div>
            </form>

            <div className="fp-card" style={{ padding: '18px 20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
                <h3 style={{ margin: 0 }}>Student Viva Attempts &amp; Answer Scripts</h3>
                <button
                  type="button"
                  className="fp-btn fp-btn-sm"
                  disabled={!attempts.length}
                  onClick={() => void downloadBinary(`/faculty/projects/${proj.id}/viva/scripts.zip`, `project-${proj.id}-viva-scripts.zip`).catch((e) => notify(e.message))}
                >
                  <FileArchive size={14} /> Download All Scripts (ZIP)
                </button>
              </div>

              {!attempts.length ? (
                <EmptyState icon={<CheckCircle2 size={26} />} title="No viva attempts yet" message="Once students take the 3-question project viva, their scores, late penalties, and PDF scripts appear here." />
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table className="fp-table">
                    <thead>
                      <tr>
                        <th>Student</th>
                        <th>Team</th>
                        <th>Attempt / Mode</th>
                        <th>Status</th>
                        <th>Score (Penalty)</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {attempts.map((a: any) => (
                        <tr key={a.id}>
                          <td>
                            <strong>{a.name}</strong>
                            <div className="fp-muted-text" style={{ fontSize: 12 }}>{a.reg_no}</div>
                          </td>
                          <td>{a.team_name}</td>
                          <td>
                            <span className={`fp-pill ${a.difficulty === 'hard' ? 'red' : ''}`}>
                              #{a.attempt_no} · {a.difficulty === 'hard' ? 'Hard Reopen' : 'Standard'}
                            </span>
                          </td>
                          <td>
                            <span className={`fp-pill ${a.status === 'submitted' ? 'fp-pill-green' : ''}`}>{a.status}</span>
                            {a.is_late && <span className="fp-pill amber" style={{ marginLeft: 4 }}>Late</span>}
                          </td>
                          <td>
                            <strong>{a.final_score} / {a.max_score}</strong>
                            {a.late_penalty > 0 && (
                              <div style={{ fontSize: 11.5, color: '#b45309' }}>Raw {a.raw_score} (−{a.late_penalty} late)</div>
                            )}
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              <button type="button" className="fp-btn fp-btn-sm" onClick={() => void handleReopenHardViva(a.id, a.name)}>
                                <RotateCcw size={13} /> Reopen Hard
                              </button>
                              <button
                                type="button"
                                className="fp-btn fp-btn-sm"
                                onClick={() => void downloadBinary(`/faculty/projects/${proj.id}/viva/${a.id}/script.pdf`, `viva-${a.reg_no}.pdf`).catch((e) => notify(e.message))}
                              >
                                <FileDown size={13} /> Script PDF
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* MODALS INSIDE WORKSPACE */}
        {showAddTeam && (
          <Modal title="Add Team by Hand" subtitle="Enter team name, project topic, and select student members." onClose={() => setShowAddTeam(false)}>
            <form className="fp-form" onSubmit={handleAddTeam}>
              <div className="fp-form-grid">
                <Field label="Team Name *">
                  <input required placeholder="e.g. Team Alpha" value={teamName} onChange={(e) => setTeamName(e.target.value)} />
                </Field>
                <Field label="Project Topic">
                  <input placeholder="e.g. Smart Campus Scheduler" value={teamTopic} onChange={(e) => setTeamTopic(e.target.value)} />
                </Field>
              </div>
              <Field label="Repository / Demo URL (optional)">
                <input placeholder="https://github.com/..." value={teamRepo} onChange={(e) => setTeamRepo(e.target.value)} />
              </Field>
              <Field label={`Select Members (${teamMembers.length} selected)`}>
                <div className="fp-picker" style={{ maxHeight: 170 }}>
                  {students.map((s: any) => {
                    const checked = teamMembers.includes(s.id);
                    return (
                      <label key={s.id}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => setTeamMembers(checked ? teamMembers.filter((id) => id !== s.id) : [...teamMembers, s.id])}
                        />
                        <span>{s.name} <small className="fp-muted-text">({s.reg_no})</small></span>
                      </label>
                    );
                  })}
                </div>
              </Field>
              <div className="fp-modal-foot">
                <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setShowAddTeam(false)}>Cancel</button>
                <button type="submit" className="fp-btn fp-btn-primary">Create Team</button>
              </div>
            </form>
          </Modal>
        )}

        {showImportTeams && (
          <Modal wide title="Import Teams from List" subtitle="Format per line: Team Name, RegNo1; RegNo2, Topic, RepoURL" onClose={() => setShowImportTeams(false)}>
            <form className="fp-form" onSubmit={handleImportTeams}>
              <textarea rows={7} className="fp-mono" required value={teamsImportText} onChange={(e) => setTeamsImportText(e.target.value)} />
              <div className="fp-modal-foot">
                <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setShowImportTeams(false)}>Cancel</button>
                <button type="submit" className="fp-btn fp-btn-primary"><Upload size={14} /> Import Teams</button>
              </div>
            </form>
          </Modal>
        )}

        {showImportMarks && (
          <Modal wide title="Import Marks Sheet (Excel .xls or CSV)" subtitle="Upload the exported .xls file after editing in Excel, or paste CSV rows." onClose={() => setShowImportMarks(false)}>
            <form className="fp-form" onSubmit={handleImportMarksSheet}>
              <Field label="Upload .xls or .csv File">
                <input type="file" accept=".xls,.xml,.csv,.txt" onChange={handleMarksFilePick} />
              </Field>
              <Field label="Or Paste Sheet Content (CSV / Excel XML)">
                <textarea rows={7} className="fp-mono" required placeholder="Team Name, Design & Architecture (10), Implementation (20), Remarks" value={marksImportText} onChange={(e) => setMarksImportText(e.target.value)} />
              </Field>
              <div className="fp-modal-foot">
                <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setShowImportMarks(false)}>Cancel</button>
                <button type="submit" className="fp-btn fp-btn-primary"><Upload size={14} /> Import Marks</button>
              </div>
            </form>
          </Modal>
        )}

        {showImportMcqs && (
          <Modal wide title="Import Project MCQs" subtitle="Supports Q: / A) / B) / ANS: / DIFF: standard|hard format or JSON array." onClose={() => setShowImportMcqs(false)}>
            <form className="fp-form" onSubmit={handleImportMcqs}>
              <textarea rows={11} className="fp-mono" required value={mcqImportText} onChange={(e) => setMcqImportText(e.target.value)} />
              <div className="fp-modal-foot">
                <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setShowImportMcqs(false)}>Cancel</button>
                <button type="submit" className="fp-btn fp-btn-primary"><Upload size={14} /> Import MCQs</button>
              </div>
            </form>
          </Modal>
        )}
      </div>
    );
  }

  // =========================================================================
  // MAIN PROJECTS DIRECTORY
  // =========================================================================
  const filtered = projects.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return p.title.toLowerCase().includes(q) || p.subject.toLowerCase().includes(q) || String(p.class?.code || '').toLowerCase().includes(q);
  });

  return (
    <div className="fp-page">
      <Toast message={toast} />

      <PageHeader
        eyebrow="Capstone & Mini-Projects"
        title="Projects & Viva"
        subtitle="Create projects from subject templates or custom rubrics, organize teams, import/export Excel marks sheets, import MCQs, and run 3-question vivas with hard reopens & PDF answer scripts."
        actions={
          <button type="button" className="fp-btn fp-btn-primary" onClick={openCreateModal}>
            <Plus size={15} /> New Project
          </button>
        }
        kpis={[
          { label: 'Projects', value: summary.total, meta: 'active projects' },
          { label: 'Teams', value: summary.total_teams, meta: 'registered teams', tone: 'accent' },
          { label: 'Vivas Submitted', value: summary.viva_submitted, meta: '3 questions each', tone: 'green' },
          { label: 'Subject Templates', value: summary.templates, meta: 'ready rubrics & vivas' }
        ]}
      />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, gap: 12, flexWrap: 'wrap' }}>
        <SearchInput value={search} onChange={setSearch} placeholder="Search projects, subjects, or sections..." />
        <span className="fp-pill">{filtered.length} project(s)</span>
      </div>

      {loading ? (
        <div className="fp-card" style={{ padding: 32, textAlign: 'center', color: 'var(--fp-muted)' }}>Loading projects…</div>
      ) : !filtered.length ? (
        <EmptyState
          icon={<FolderKanban size={30} />}
          title="No projects yet"
          message="Create your first project from a subject template (DSA, DBMS, AI/ML, OS, Web, CN) or build your own."
          action={<button type="button" className="fp-btn fp-btn-primary" onClick={openCreateModal}><Plus size={14} /> Create First Project</button>}
        />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(420px, 1fr))', gap: 16 }}>
          {filtered.map((p) => (
            <article key={p.id} className="fp-card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span className="fp-pill">{p.subject}</span>
                <span style={{ fontSize: 12.5, color: 'var(--fp-muted)' }}>
                  {p.class?.code || 'All Sections'} · Max {p.max_marks}m
                </span>
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: 17, cursor: 'pointer' }} onClick={() => { setActiveId(p.id); setDetailTab('teams'); }}>
                  {p.title}
                </h3>
                {p.description && <p className="fp-muted-text" style={{ margin: '4px 0 0', fontSize: 13 }}>{p.description}</p>}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, padding: '10px 12px', borderRadius: 10, background: '#f8fafc', border: '1px solid #eef2f6', fontSize: 12.5 }}>
                <div><span style={{ display: 'block', fontSize: 11, color: '#94a3b8' }}>Teams</span><strong>{p.counts.teams}</strong> ({p.counts.graded_teams} graded)</div>
                <div><span style={{ display: 'block', fontSize: 11, color: '#94a3b8' }}>Vivas Done</span><strong>{p.counts.viva_submitted}</strong></div>
                <div><span style={{ display: 'block', fontSize: 11, color: '#94a3b8' }}>MCQs</span><strong>{p.mcq_count}</strong></div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 10, borderTop: '1px solid #f1f5f9', marginTop: 'auto' }}>
                <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => { setActiveId(p.id); setDetailTab('teams'); }}>
                  Manage Project &amp; Viva
                </button>
                <button type="button" className="fp-btn fp-btn-sm" onClick={() => void handleDeleteProject(p.id)} title="Delete project">
                  <Trash2 size={14} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* CREATE PROJECT MODAL */}
      {showCreate && (
        <Modal
          wide
          title="Create Project & Viva"
          subtitle="Start from a subject template or configure your own custom project, rubric, and viva window."
          onClose={() => setShowCreate(false)}
        >
          <div style={{ marginBottom: 18 }}>
            <SegmentedControl
              value={createStep}
              onChange={(v) => setCreateStep(v as 'basics' | 'rubric' | 'viva')}
              options={[
                { value: 'basics', label: '1. Template & Basics' },
                { value: 'rubric', label: `2. Rubric (${formRubric.reduce((s, r) => s + r.max_marks, 0)}m)` },
                { value: 'viva', label: '3. Viva Schedule' }
              ]}
            />
          </div>

          <form className="fp-form" onSubmit={handleCreateProject} style={{ gap: 16 }}>
            {createStep === 'basics' && (
              <>
                <Field
                  label="Subject Template (optional)"
                  right={
                    tplKey ? (
                      <button type="button" className="fp-link-btn" onClick={() => applyTemplate(tplKey)}>
                        Clear template
                      </button>
                    ) : (
                      <span className="fp-muted-text" style={{ fontSize: 12 }}>Click a subject to prefill rubric &amp; viva bank</span>
                    )
                  }
                >
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
                    {templates.map((t) => {
                      const active = tplKey === t.key;
                      const shortName = t.subject.split('&')[0].trim();
                      return (
                        <button
                          key={t.key}
                          type="button"
                          onClick={() => applyTemplate(t.key)}
                          style={{
                            minWidth: 0,
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'flex-start',
                            gap: 4,
                            padding: '10px 12px',
                            borderRadius: 10,
                            border: active ? '1.5px solid #0f172a' : '1px solid #e2e8f0',
                            background: active ? '#f1f5f9' : '#ffffff',
                            color: '#0f172a',
                            textAlign: 'left',
                            cursor: 'pointer',
                            transition: 'border-color 0.15s, background 0.15s'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: 6 }}>
                            <span style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {shortName}
                            </span>
                            {active ? <CheckCircle2 size={14} style={{ flexShrink: 0, color: '#0f172a' }} /> : <Sparkles size={13} style={{ flexShrink: 0, color: '#94a3b8' }} />}
                          </div>
                          <span style={{ fontSize: 11.5, color: '#64748b' }}>
                            {t.max_marks} marks · {(t.standard_viva_count || 0) + (t.hard_viva_count || 0)} viva Qs
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </Field>

                <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: 14 }}>
                  <Field label="Project Title *">
                    <input
                      className="fp-input"
                      required
                      placeholder="e.g. Semester 4 DSA Capstone Project"
                      value={formTitle}
                      onChange={(e) => setFormTitle(e.target.value)}
                    />
                  </Field>
                  <Field label="Subject">
                    <input
                      className="fp-input"
                      placeholder="e.g. Data Structures"
                      value={formSubject}
                      onChange={(e) => setFormSubject(e.target.value)}
                    />
                  </Field>
                </div>

                <Field label="Section">
                  <select className="fp-select" value={formClassId} onChange={(e) => setFormClassId(e.target.value)} required={!user.is_admin}>
                    {user.is_admin && <option value="">All Sections</option>}
                    {classes.map((c) => <option key={c.id} value={String(c.id)}>{c.code} · {c.name}</option>)}
                  </select>
                </Field>

                <Field label="Description (optional)">
                  <textarea
                    rows={2}
                    placeholder="Brief project goals, deliverables, or submission instructions..."
                    value={formDesc}
                    onChange={(e) => setFormDesc(e.target.value)}
                  />
                </Field>
              </>
            )}

            {createStep === 'rubric' && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600, color: '#0f172a' }}>Team Evaluation Rubric</div>
                    <div className="fp-muted-text" style={{ fontSize: 12.5 }}>
                      Rubric columns export directly to Excel (.xls) and support bulk marks re-import.
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="fp-pill fp-pill-green">
                      Total: {formRubric.reduce((s, r) => s + r.max_marks, 0)} marks
                    </span>
                    <button
                      type="button"
                      className="fp-btn fp-btn-secondary fp-btn-sm"
                      onClick={() => setFormRubric([...formRubric, { id: `c_${Date.now().toString(36)}`, label: 'New Criterion', max_marks: 10 }])}
                    >
                      <Plus size={13} /> Add Criterion
                    </button>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 110px 38px', gap: 10, fontSize: 12, fontWeight: 600, color: '#64748b', padding: '0 2px' }}>
                  <span>Criterion Name</span>
                  <span>Max Marks</span>
                  <span />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {formRubric.map((r, idx) => (
                    <div key={r.id} style={{ display: 'grid', gridTemplateColumns: '1fr 110px 38px', gap: 10, alignItems: 'center' }}>
                      <input
                        className="fp-input"
                        placeholder="Criterion label"
                        value={r.label}
                        onChange={(e) => setFormRubric(formRubric.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))}
                      />
                      <input
                        className="fp-input"
                        type="number"
                        min={1}
                        max={200}
                        value={r.max_marks}
                        onChange={(e) => setFormRubric(formRubric.map((x, i) => (i === idx ? { ...x, max_marks: Number(e.target.value) } : x)))}
                      />
                      {formRubric.length > 1 ? (
                        <button
                          type="button"
                          className="fp-btn fp-btn-sm"
                          style={{ padding: 0, width: 38, height: 38, justifyContent: 'center' }}
                          title="Remove criterion"
                          onClick={() => setFormRubric(formRubric.filter((_, i) => i !== idx))}
                        >
                          <Trash2 size={14} />
                        </button>
                      ) : <span />}
                    </div>
                  ))}
                </div>
              </>
            )}

            {createStep === 'viva' && (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                  <Field label="Viva Window Opens">
                    <input className="fp-input" type="datetime-local" value={formVivaOpens} onChange={(e) => setFormVivaOpens(e.target.value)} />
                  </Field>
                  <Field label="Viva Window Closes">
                    <input className="fp-input" type="datetime-local" value={formVivaCloses} onChange={(e) => setFormVivaCloses(e.target.value)} />
                  </Field>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, alignItems: 'end' }}>
                  <Field label="Late Submission Penalty (%)">
                    <input
                      className="fp-input"
                      type="number"
                      min={0}
                      max={100}
                      value={formLatePenalty}
                      onChange={(e) => setFormLatePenalty(Number(e.target.value))}
                    />
                  </Field>
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      height: 40,
                      padding: '0 14px',
                      borderRadius: 8,
                      border: '1px solid #e2e8f0',
                      background: '#f8fafc',
                      fontSize: 13.5,
                      fontWeight: 500,
                      cursor: 'pointer'
                    }}
                  >
                    <input
                      type="checkbox"
                      style={{ width: 16, height: 16, margin: 0 }}
                      checked={formAllowLate}
                      onChange={(e) => setFormAllowLate(e.target.checked)}
                    />
                    Allow late viva submissions
                  </label>
                </div>

                <Alert kind="success">
                  Each student automatically receives <b>3 viva questions</b> inside the exam window.
                  {formAllowLate
                    ? <> Late submissions deduct <b>{formLatePenalty}%</b>, and you can reopen any student with <b>3 brand-new Hard questions</b>.</>
                    : <> Late submissions are disabled, and you can reopen any student with <b>3 brand-new Hard questions</b>.</>}
                </Alert>
              </>
            )}

            <div className="fp-modal-foot" style={{ justifyContent: 'space-between', alignItems: 'center', paddingTop: 14, marginTop: 4, borderTop: '1px solid #f1f5f9' }}>
              <span className="fp-muted-text" style={{ fontSize: 12.5 }}>
                {createStep === 'basics' && 'Step 1 of 3 · Template & Basics'}
                {createStep === 'rubric' && 'Step 2 of 3 · Rubric Criteria'}
                {createStep === 'viva' && 'Step 3 of 3 · Viva Schedule'}
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setShowCreate(false)}>
                  Cancel
                </button>
                {createStep !== 'basics' && (
                  <button
                    type="button"
                    className="fp-btn fp-btn-secondary"
                    onClick={() => setCreateStep(createStep === 'viva' ? 'rubric' : 'basics')}
                  >
                    Back
                  </button>
                )}
                {createStep !== 'viva' && (
                  <button
                    type="button"
                    className="fp-btn fp-btn-secondary"
                    onClick={() => setCreateStep(createStep === 'basics' ? 'rubric' : 'viva')}
                  >
                    Next
                  </button>
                )}
                <button type="submit" className="fp-btn fp-btn-primary" disabled={creating || !formTitle.trim()}>
                  <Plus size={14} /> {creating ? 'Creating…' : 'Create Project'}
                </button>
              </div>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
