import React, { useEffect, useState } from 'react';
import { apiRequest } from '../../api/client';
import { PageHeader, Modal, EmptyState, Toast, Alert } from '../../faculty-portal/shared/FacultyUI';
import {
  FolderKanban,
  Users,
  Play,
  CheckCircle2,
  Clock,
  AlertTriangle,
  RefreshCw,
  Send
} from 'lucide-react';

interface StudentProject {
  id: number;
  title: string;
  subject: string;
  description: string;
  course: { id: number; code: string; name: string } | null;
  rubric: Array<{ id: string; label: string; max_marks: number }>;
  max_marks: number;
  my_team: {
    id: number;
    name: string;
    topic: string;
    repo_url: string;
    members: Array<{ id: string; reg_no: string; name: string }>;
    rubric_scores: Record<string, number>;
    total_marks: number | null;
    remarks: string;
  } | null;
  viva_window: {
    opens_at: string | null;
    closes_at: string | null;
    allow_late: boolean;
    late_penalty_pct: number;
    state: 'upcoming' | 'open' | 'late' | 'closed';
    can_start: boolean;
    is_late: boolean;
    message: string;
  };
  viva_attempt: {
    id: number;
    attempt_no: number;
    is_reopened: boolean;
    difficulty: string;
    status: string;
    is_late: boolean;
    raw_score: number;
    late_penalty: number;
    final_score: number;
    max_score: number;
    submitted_at: string | null;
  } | null;
}

export const StudentProjects: React.FC = () => {
  const [projects, setProjects] = useState<StudentProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');

  // Active 3-question viva modal
  const [vivaProject, setVivaProject] = useState<StudentProject | null>(null);
  const [vivaSession, setVivaSession] = useState<any | null>(null);
  const [vivaAnswers, setVivaAnswers] = useState<Record<string, any>>({});
  const [submittingViva, setSubmittingViva] = useState(false);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((c) => (c === msg ? '' : c)), 3600);
  };

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ projects: StudentProject[] }>('/student/projects');
      setProjects(res.projects || []);
    } catch {
      setProjects([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleStartViva = async (proj: StudentProject) => {
    try {
      const res = await apiRequest<any>(`/student/projects/${proj.id}/viva/start`, { method: 'POST' });
      setVivaProject(proj);
      setVivaSession(res);
      setVivaAnswers(res.answers || {});
    } catch (err: any) {
      notify(err.message || 'Could not start viva');
    }
  };

  const handleSubmitViva = async () => {
    if (!vivaProject) return;
    setSubmittingViva(true);
    try {
      const res = await apiRequest<any>(`/student/projects/${vivaProject.id}/viva/submit`, {
        method: 'POST',
        body: JSON.stringify({ answers: vivaAnswers })
      });
      setVivaProject(null);
      setVivaSession(null);
      await load();
      notify(
        `Viva submitted! Score: ${res.final_score}/${res.max_score}${res.late_penalty > 0 ? ` (includes −${res.late_penalty} late penalty)` : ''}`
      );
    } catch (err: any) {
      notify(err.message || 'Failed to submit viva');
    } finally {
      setSubmittingViva(false);
    }
  };

  return (
    <div className="fp-page" style={{ padding: '24px 28px 56px' }}>
      <Toast message={toast} />

      <PageHeader
        eyebrow="Academic Workspace · Projects"
        title="Projects & Viva"
        subtitle="View your project team, rubric marks breakdown, and complete your 3-question project viva inside the scheduled exam window."
        actions={
          <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => void load()}>
            <RefreshCw size={13} /> Refresh
          </button>
        }
        kpis={[
          { label: 'Active Projects', value: projects.length, meta: 'assigned to your section' },
          { label: 'Teams Joined', value: projects.filter((p) => p.my_team).length, meta: 'group assignments', tone: 'accent' },
          { label: 'Vivas Completed', value: projects.filter((p) => p.viva_attempt?.status === 'submitted').length, meta: '3 questions each', tone: 'green' }
        ]}
      />

      {loading ? (
        <div className="fp-card" style={{ padding: 32, textAlign: 'center', color: 'var(--fp-muted)' }}>Loading projects…</div>
      ) : !projects.length ? (
        <EmptyState icon={<FolderKanban size={28} />} title="No projects assigned yet" message="Projects and vivas created by your faculty will appear here." />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(460px, 1fr))', gap: 18 }}>
          {projects.map((p) => {
            const att = p.viva_attempt;
            const win = p.viva_window;
            const canTakeViva =
              (att && att.status === 'in_progress') ||
              (!att && win.can_start);

            return (
              <article key={p.id} className="fp-card" style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="fp-pill">{p.subject}</span>
                  <span className="fp-pill">Max {p.max_marks} marks</span>
                </div>

                <div>
                  <h3 style={{ margin: 0, fontSize: 18 }}>{p.title}</h3>
                  {p.description && <p className="fp-muted-text" style={{ margin: '4px 0 0', lineHeight: 1.5 }}>{p.description}</p>}
                </div>

                {/* Team & Rubric Breakdown */}
                {p.my_team ? (
                  <div style={{ padding: '12px 14px', borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                      <strong style={{ fontSize: 13.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <Users size={14} /> {p.my_team.name}
                      </strong>
                      {p.my_team.total_marks !== null && (
                        <span className="fp-pill fp-pill-green">Rubric: {p.my_team.total_marks} / {p.max_marks}</span>
                      )}
                    </div>
                    {p.my_team.topic && <div style={{ fontSize: 12.5, color: '#334155' }}>Topic: <b>{p.my_team.topic}</b></div>}
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {p.my_team.members.map((m) => (
                        <span key={m.id} className="fp-pill">{m.name}</span>
                      ))}
                    </div>
                    {Object.keys(p.my_team.rubric_scores || {}).length > 0 && (
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 12, color: '#475569', paddingTop: 6, borderTop: '1px solid #e2e8f0' }}>
                        {p.rubric.map((r) => (
                          <span key={r.id}>{r.label}: <b>{p.my_team?.rubric_scores?.[r.id] ?? '—'}/{r.max_marks}</b></span>
                        ))}
                      </div>
                    )}
                    {p.my_team.remarks && <div className="fp-muted-text" style={{ fontSize: 12 }}>Faculty Note: {p.my_team.remarks}</div>}
                  </div>
                ) : (
                  <div className="fp-muted-text" style={{ fontSize: 13 }}>Team assignment pending from faculty.</div>
                )}

                {/* Viva Section */}
                <div style={{ padding: '12px 14px', borderRadius: 10, border: '1px solid var(--fp-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 'auto' }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Clock size={14} /> Project Viva (3 Questions)
                      {att?.is_reopened && <span className="fp-pill red">Hard Reopen #{att.attempt_no}</span>}
                    </div>
                    <div className="fp-muted-text" style={{ fontSize: 12.5, marginTop: 2 }}>
                      {att?.status === 'submitted' ? (
                        <>
                          <CheckCircle2 size={12} color="#15803d" style={{ verticalAlign: -2 }} /> Score: <b>{att.final_score}/{att.max_score}</b>
                          {att.late_penalty > 0 ? ` (−${att.late_penalty} late penalty)` : ''}
                        </>
                      ) : (
                        win.message
                      )}
                    </div>
                  </div>

                  {canTakeViva ? (
                    <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => void handleStartViva(p)}>
                      <Play size={13} /> {att?.is_reopened ? 'Take Hard Viva' : att ? 'Resume Viva' : win.is_late ? 'Start Late Viva' : 'Start Viva'}
                    </button>
                  ) : att?.status === 'submitted' ? (
                    <span className="fp-pill fp-pill-green">Completed</span>
                  ) : (
                    <span className="fp-pill">{win.state.toUpperCase()}</span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* 3-QUESTION PROJECT VIVA MODAL */}
      {vivaProject && vivaSession && (
        <Modal
          wide
          title={`Project Viva · ${vivaProject.title}`}
          subtitle={`Attempt #${vivaSession.attempt_no} · ${vivaSession.difficulty === 'hard' ? 'Hard Reopen Mode' : 'Standard Mode'} · 3 Questions (Max ${vivaSession.max_score} marks)`}
          onClose={() => setVivaProject(null)}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {vivaSession.is_late && (
              <Alert kind="error">
                <AlertTriangle size={14} style={{ verticalAlign: -2 }} /> Late submission window active: a <b>{vivaSession.late_penalty_pct}% late penalty</b> will be deducted from your viva score.
              </Alert>
            )}

            {(vivaSession.questions || []).map((q: any, idx: number) => (
              <div key={q.id} style={{ border: '1px solid var(--fp-border)', borderRadius: 10, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontSize: 14 }}>Q{idx + 1}. {q.question}</strong>
                  <span className="fp-pill">{q.marks}m</span>
                </div>

                {q.type === 'mcq' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {(q.options || []).map((opt: string, oi: number) => {
                      const selected = vivaAnswers[q.id] === oi;
                      return (
                        <button
                          key={oi}
                          type="button"
                          onClick={() => setVivaAnswers((prev) => ({ ...prev, [q.id]: oi }))}
                          style={{
                            textAlign: 'left',
                            padding: '9px 12px',
                            borderRadius: 8,
                            border: `1.5px solid ${selected ? '#2563eb' : '#e2e8f0'}`,
                            background: selected ? '#eef2ff' : '#fff',
                            fontWeight: selected ? 600 : 400,
                            fontSize: 13.5,
                            cursor: 'pointer'
                          }}
                        >
                          <b>{String.fromCharCode(65 + oi)}.</b> {opt}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <textarea
                    className="fp-input"
                    rows={3}
                    placeholder="Write your clear technical explanation here..."
                    value={typeof vivaAnswers[q.id] === 'string' ? vivaAnswers[q.id] : ''}
                    onChange={(e) => setVivaAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                  />
                )}
              </div>
            ))}

            <div className="fp-modal-foot">
              <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setVivaProject(null)}>Cancel</button>
              <button type="button" className="fp-btn fp-btn-primary" disabled={submittingViva} onClick={() => void handleSubmitViva()}>
                <Send size={14} /> {submittingViva ? 'Submitting…' : 'Submit Viva'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
