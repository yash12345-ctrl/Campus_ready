import React, { useState, useEffect, useRef } from 'react';
import { apiRequest, getToken } from '../../api/client';
import { PageHeader, Modal, EmptyState, Field, Toast, Alert, SegmentedControl } from '../../faculty-portal/shared/FacultyUI';
import { LabCoverBanner } from '../../shared/LabCoverBanner';
import {
  Calendar,
  CheckCircle2,
  CheckSquare,
  Cpu,
  Download,
  ExternalLink,
  FlaskConical,
  ListChecks,
  Play,
  RefreshCw,
  Square,
  Upload
} from 'lucide-react';

interface StudentLab {
  id: number;
  title: string;
  description: string;
  kind: 'lab_set' | 'guided' | 'colab';
  course: { id: number; code: string; name: string } | null;
  scheduled_date: string | null;
  lab_room_only: boolean;
  room_access: { allowed: boolean; reason: string | null; via_makeup: boolean };
  max_marks: number;
  assigned_questions: Array<{ id: string; title: string; topic: string; type: string; level: number }>;
  steps: Array<{ title: string; instruction: string }>;
  completed_steps: number[];
  guided_pct: number;
  colab: {
    gpu_type: string;
    auto_max_marks: number;
    viva_max_marks: number;
    cell_checks: Array<{ label: string; pattern: string }>;
    report: any;
    submitted_at: string | null;
  } | null;
  marks: number | null;
  auto_marks: number | null;
  viva_marks: number | null;
  remarks: string;
  makeup_request: { id: number; status: string; reason: string; requested_date: string | null; review_note: string } | null;
}

const KIND_LABEL: Record<string, string> = {
  lab_set: 'Lab Exercise Set',
  guided: 'Guided Lab',
  colab: 'Colab GPU Notebook'
};

export const StudentLabs: React.FC<{ onSelectQuestion: (slug: string) => void }> = ({ onSelectQuestion }) => {
  const [labs, setLabs] = useState<StudentLab[]>([]);
  const [loading, setLoading] = useState(true);
  const [kindFilter, setKindFilter] = useState<'all' | 'lab_set' | 'guided' | 'colab'>('all');
  const [toast, setToast] = useState('');

  // Make-up request modal
  const [makeupLab, setMakeupLab] = useState<StudentLab | null>(null);
  const [makeupReason, setMakeupReason] = useState('');
  const [makeupDate, setMakeupDate] = useState('');
  const [submittingMakeup, setSubmittingMakeup] = useState(false);
  const [makeupErr, setMakeupErr] = useState('');

  // Colab upload state
  const [uploadingLabId, setUploadingLabId] = useState<number | null>(null);
  const nbFileRef = useRef<HTMLInputElement>(null);
  const pendingUploadLabId = useRef<number | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((c) => (c === msg ? '' : c)), 3800);
  };

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ labs: StudentLab[] }>('/student/labs');
      setLabs(res.labs || []);
    } catch {
      setLabs([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleToggleStep = async (lab: StudentLab, idx: number, nextDone: boolean) => {
    try {
      const res = await apiRequest<{ completed_steps: number[]; guided_pct: number }>(`/student/labs/${lab.id}/guided-step`, {
        method: 'POST',
        body: JSON.stringify({ step_index: idx, completed: nextDone })
      });
      setLabs((prev) =>
        prev.map((l) => (l.id === lab.id ? { ...l, completed_steps: res.completed_steps, guided_pct: res.guided_pct } : l))
      );
    } catch (e: any) {
      notify(e.message || 'Could not update step.');
    }
  };

  const handleDownloadStarter = async (lab: StudentLab) => {
    try {
      const token = getToken();
      const res = await fetch(`/api/student/labs/${lab.id}/notebook/starter.ipynb`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `lab-${lab.id}-starter.ipynb`;
      a.click();
      URL.revokeObjectURL(url);
      notify('Downloaded Colab starter notebook (.ipynb with T4 GPU config).');
    } catch (e: any) {
      notify(e.message || 'Download failed.');
    }
  };

  const handleNotebookFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const labId = pendingUploadLabId.current;
    e.target.value = '';
    if (!file || !labId) return;
    setUploadingLabId(labId);
    try {
      const text = await file.text();
      const res = await apiRequest<{ auto_marks: number; report: any }>(`/student/labs/${labId}/colab/submit`, {
        method: 'POST',
        body: JSON.stringify({ notebook_json: text })
      });
      await load();
      notify(`Notebook checked: ${res.report.passed_checks}/${res.report.total_checks} checks passed (Auto marks: ${res.auto_marks}).`);
    } catch (err: any) {
      notify(err.message || 'Notebook upload failed.');
    } finally {
      setUploadingLabId(null);
    }
  };

  const handleSubmitMakeup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!makeupLab) return;
    setSubmittingMakeup(true);
    setMakeupErr('');
    try {
      await apiRequest(`/student/labs/${makeupLab.id}/makeup-request`, {
        method: 'POST',
        body: JSON.stringify({ reason: makeupReason.trim(), requested_date: makeupDate || null })
      });
      setMakeupLab(null);
      setMakeupReason('');
      setMakeupDate('');
      await load();
      notify('Make-up lab request sent to faculty.');
    } catch (err: any) {
      setMakeupErr(err.message || 'Request failed');
    } finally {
      setSubmittingMakeup(false);
    }
  };

  const visible = kindFilter === 'all' ? labs : labs.filter((l) => l.kind === kindFilter);

  return (
    <div className="fp-page" style={{ padding: '24px 28px 56px' }}>
      <Toast message={toast} />
      <input ref={nbFileRef} type="file" accept=".ipynb,application/json" style={{ display: 'none' }} onChange={handleNotebookFile} />

      <PageHeader
        eyebrow="Academic Workspace · Practical Labs"
        title="My Labs"
        subtitle="Work on your assigned lab exercise sets, complete guided step-by-step labs, run Colab GPU notebooks for automatic checks, view lab marks, or request a make-up lab."
        actions={
          <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => void load()}>
            <RefreshCw size={13} /> Refresh
          </button>
        }
        kpis={[
          { label: <><FlaskConical size={13} /> Assigned Labs</>, value: labs.length, meta: 'Active semester labs' },
          { label: <><ListChecks size={13} /> Guided Labs</>, value: labs.filter((l) => l.kind === 'guided').length, meta: 'Step-by-step progress', tone: 'green' },
          { label: <><Cpu size={13} /> Colab Notebooks</>, value: labs.filter((l) => l.kind === 'colab').length, meta: 'Free GPU + auto checks', tone: 'accent' }
        ]}
      />

      <SegmentedControl<'all' | 'lab_set' | 'guided' | 'colab'>
        value={kindFilter}
        onChange={setKindFilter}
        options={[
          { value: 'all', label: 'All Labs', count: labs.length },
          { value: 'lab_set', label: 'Lab Sets', count: labs.filter((l) => l.kind === 'lab_set').length },
          { value: 'guided', label: 'Guided', count: labs.filter((l) => l.kind === 'guided').length },
          { value: 'colab', label: 'Colab GPU', count: labs.filter((l) => l.kind === 'colab').length }
        ]}
      />

      {loading ? (
        <section className="fp-card">
          <EmptyState icon={<FlaskConical size={19} />} title="Loading labs..." message="Fetching your assigned labs and schedules." />
        </section>
      ) : !visible.length ? (
        <section className="fp-card">
          <EmptyState icon={<FlaskConical size={19} />} title="No labs assigned yet" message="Scheduled lab sets, guided labs, and Colab notebooks from your faculty will appear here." />
        </section>
      ) : (
        <div className="student-labs-grid">
          {visible.map((lab) => {
            const locked = !lab.room_access.allowed;
            const marksLabel =
              lab.marks !== null
                ? `${lab.marks} / ${lab.max_marks} marks`
                : `Max ${lab.max_marks} marks`;

            return (
              <article key={lab.id} className="fp-card student-lab-card">
                <LabCoverBanner
                  kind={lab.kind}
                  courseCode={lab.course?.code}
                  scheduledDate={lab.scheduled_date}
                  gpuType={lab.colab?.gpu_type || 'T4'}
                  exerciseCount={lab.assigned_questions.length}
                  stepCount={lab.steps.length}
                  completedSteps={lab.completed_steps.length}
                  labRoomOnly={lab.lab_room_only}
                  locked={locked}
                  viaMakeup={lab.room_access.via_makeup}
                  marksLabel={marksLabel}
                />

                <div className="student-lab-body">
                  <div>
                    <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, lineHeight: 1.3 }}>{lab.title}</h3>
                    {lab.description ? (
                      <p className="fp-muted-text" style={{ margin: '5px 0 0', lineHeight: 1.5 }}>{lab.description}</p>
                    ) : (
                      <p className="fp-muted-text" style={{ margin: '5px 0 0' }}>
                        {lab.kind === 'colab'
                          ? 'Download the starter notebook, run all cells on Google Colab Free GPU, then upload your executed .ipynb for instant auto-checks.'
                          : lab.kind === 'guided'
                            ? 'Follow each lab step in sequence and check off completed milestones.'
                            : 'Complete your personalized exercise set assigned by your faculty.'}
                      </p>
                    )}
                  </div>

                  {locked && lab.room_access.reason && (
                    <Alert kind="error">{lab.room_access.reason}</Alert>
                  )}

                  {/* LAB SET EXERCISES */}
                  {lab.kind === 'lab_set' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <strong style={{ fontSize: 13 }}>Your Assigned Exercise Set ({lab.assigned_questions.length})</strong>
                      {!lab.assigned_questions.length ? (
                        <div className="fp-muted-text">Your faculty has not generated exercise sets for this lab yet.</div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {lab.assigned_questions.map((q, idx) => (
                            <div key={q.id} style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                              <div>
                                <strong style={{ fontSize: 13.5 }}>{idx + 1}. {q.title}</strong>
                                <div className="fp-muted-text" style={{ fontSize: 12 }}>{q.topic}</div>
                              </div>
                              <button
                                type="button"
                                className="fp-btn fp-btn-primary fp-btn-sm"
                                disabled={locked}
                                onClick={() => onSelectQuestion(q.id)}
                              >
                                <Play size={12} /> Solve
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* GUIDED STEP-BY-STEP LAB */}
                  {lab.kind === 'guided' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div className="fp-row-between" style={{ fontSize: 12.5 }}>
                        <strong>Guided Steps ({lab.completed_steps.length}/{lab.steps.length} completed)</strong>
                        <span className="fp-pill green">{lab.guided_pct}%</span>
                      </div>
                      <div style={{ height: 7, borderRadius: 999, background: '#e2e8f0', overflow: 'hidden' }}>
                        <div style={{ width: `${lab.guided_pct}%`, height: '100%', background: '#16a34a', transition: 'width 0.2s ease' }} />
                      </div>
                      <div className="fp-checklist">
                        {lab.steps.map((st, idx) => {
                          const done = lab.completed_steps.includes(idx);
                          return (
                            <button
                              key={idx}
                              type="button"
                              disabled={locked}
                              className={`fp-check-btn ${done ? 'done' : ''}`}
                              style={locked ? { opacity: 0.6, cursor: 'not-allowed' } : undefined}
                              onClick={() => void handleToggleStep(lab, idx, !done)}
                            >
                              {done ? <CheckSquare size={15} color="#15803d" /> : <Square size={15} />}
                              <span><strong>{st.title}:</strong> {st.instruction}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* COLAB GPU NOTEBOOK — Clean 3-Step Visual Workflow */}
                  {lab.kind === 'colab' && lab.colab && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <div className="colab-steps-row">
                        <div className="colab-step-box">
                          <span className="colab-step-num">Step 1 · Starter</span>
                          <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" style={{ width: '100%' }} onClick={() => void handleDownloadStarter(lab)}>
                            <Download size={13} /> Download .ipynb
                          </button>
                        </div>

                        <div className="colab-step-box">
                          <span className="colab-step-num">Step 2 · Run ({lab.colab.gpu_type})</span>
                          <a href="https://colab.research.google.com/" target="_blank" rel="noreferrer" className="fp-btn fp-btn-secondary fp-btn-sm" style={{ width: '100%', textAlign: 'center', justifyContent: 'center' }}>
                            <ExternalLink size={13} /> Open Colab GPU
                          </a>
                        </div>

                        <div className="colab-step-box">
                          <span className="colab-step-num">Step 3 · Auto-Check</span>
                          <button
                            type="button"
                            className="fp-btn fp-btn-primary fp-btn-sm"
                            style={{ width: '100%' }}
                            disabled={locked || uploadingLabId === lab.id}
                            onClick={() => {
                              pendingUploadLabId.current = lab.id;
                              nbFileRef.current?.click();
                            }}
                          >
                            <Upload size={13} /> {uploadingLabId === lab.id ? 'Checking...' : 'Upload .ipynb'}
                          </button>
                        </div>
                      </div>

                      {lab.colab.report && (
                        <div style={{ padding: 14, borderRadius: 10, border: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <div className="fp-actions" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: 13 }}>
                              <CheckCircle2 size={14} color="#15803d" style={{ verticalAlign: -2 }} /> Automatic Checks: {lab.colab.report.passed_checks}/{lab.colab.report.total_checks} Passed
                            </strong>
                            <span className="fp-pill green">
                              Auto: {lab.auto_marks ?? 0}/{lab.colab.auto_max_marks}
                              {lab.viva_marks !== null ? ` · Viva: ${lab.viva_marks}/${lab.colab.viva_max_marks}` : ' · Viva pending'}
                            </span>
                          </div>
                          {(lab.colab.report.checks || []).map((c: any, idx: number) => (
                            <div key={idx} style={{ fontSize: 12.5, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                              <span>{c.pass ? '✓' : '✗'} {c.label} — <span className="fp-muted-text">{c.detail}</span></span>
                              <span className={`fp-pill ${c.pass ? 'green' : 'red'}`}>{c.pass ? 'Pass' : 'Fail'}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {lab.remarks && (
                    <div className="fp-muted-text" style={{ fontSize: 12.5, padding: '8px 10px', borderRadius: 8, background: '#f8fafc' }}>
                      <strong>Faculty Remarks:</strong> {lab.remarks}
                    </div>
                  )}
                </div>

                <div className="student-lab-foot">
                  <span style={{ fontSize: 12.5, color: '#64748b' }}>
                    {lab.course ? `${lab.course.code} · ${lab.course.name}` : KIND_LABEL[lab.kind] || 'Lab Session'}
                  </span>
                  <div>
                    {lab.makeup_request ? (
                      <span className={`fp-pill ${lab.makeup_request.status === 'approved' ? 'green' : lab.makeup_request.status === 'rejected' ? 'red' : 'amber'}`}>
                        Make-up: {lab.makeup_request.status}
                        {lab.makeup_request.review_note ? ` (${lab.makeup_request.review_note})` : ''}
                      </span>
                    ) : (
                      <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => { setMakeupLab(lab); setMakeupErr(''); }}>
                        <Calendar size={12} /> Request Make-up Lab
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {makeupLab && (
        <Modal title={`Request Make-up Lab — ${makeupLab.title}`} subtitle="Explain why you missed or need to reschedule this lab." onClose={() => setMakeupLab(null)}>
          {makeupErr && <Alert kind="error">{makeupErr}</Alert>}
          <form className="fp-form" onSubmit={handleSubmitMakeup}>
            <Field label="Reason *">
              <textarea rows={3} required placeholder="e.g. Medical leave with certificate, requesting alternate lab slot..." value={makeupReason} onChange={(e) => setMakeupReason(e.target.value)} />
            </Field>
            <Field label="Preferred Date (optional)">
              <input type="date" value={makeupDate} onChange={(e) => setMakeupDate(e.target.value)} />
            </Field>
            <div className="fp-modal-foot">
              <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setMakeupLab(null)}>Cancel</button>
              <button type="submit" className="fp-btn fp-btn-primary" disabled={submittingMakeup}>
                {submittingMakeup ? 'Submitting...' : 'Submit Request'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
