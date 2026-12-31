import React, { useState, useEffect, useMemo } from 'react';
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
import { LabCoverBanner } from '../../shared/LabCoverBanner';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Cpu,
  Download,
  FileSpreadsheet,
  FlaskConical,
  ListChecks,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Shuffle,
  Trash2,
  Upload,
  XCircle
} from 'lucide-react';

interface LabSummary {
  id: number;
  title: string;
  description: string;
  kind: 'lab_set' | 'guided' | 'colab';
  course_id: number | null;
  course: { id: number; code: string; name: string } | null;
  class_id: number | null;
  class: { id: number; code: string; name: string } | null;
  scheduled_date: string | null;
  start_time: string | null;
  end_time: string | null;
  lab_room_only: boolean;
  allowed_ips: string[];
  max_marks: number;
  step_count: number;
  counts: {
    assignments: number;
    sets_assigned: number;
    graded: number;
    submitted: number;
    pending_makeups: number;
    avg_marks: number | null;
  };
}

interface LabDetail {
  lab: LabSummary & { config: any };
  students: Array<{
    student_id: string;
    reg_no: string;
    name: string;
    class_code: string;
    assigned_questions: Array<{ id: string; title: string; topic: string; type: string }>;
    completed_steps: number[];
    guided_pct: number;
    marks: number | null;
    auto_marks: number | null;
    viva_marks: number | null;
    remarks: string;
    notebook_report: any;
    submitted_at: string | null;
  }>;
  makeup_requests: Array<{
    id: number;
    lab_id: number;
    student_id: string;
    reg_no: string;
    student_name: string;
    reason: string;
    requested_date: string | null;
    status: string;
    review_note: string;
    created_at: string;
  }>;
}

const KIND_META: Record<string, { label: string; tone: string }> = {
  lab_set: { label: 'Lab Sets', tone: 'accent' },
  guided: { label: 'Guided Lab', tone: 'green' },
  colab: { label: 'Colab GPU Notebook', tone: 'amber' }
};

export const LabTab: React.FC<{ user: User; classes: any[]; selectedClassId: string }> = ({
  user,
  classes,
  selectedClassId
}) => {
  const [topTab, setTopTab] = useState<'labs' | 'makeups'>('labs');
  const [labs, setLabs] = useState<LabSummary[]>([]);
  const [summary, setSummary] = useState({ total: 0, lab_sets: 0, guided: 0, colab: 0, pending_makeups: 0 });
  const [courses, setCourses] = useState<any[]>([]);
  const [bankQuestions, setBankQuestions] = useState<Array<{ id: string; title: string; topic: string; type: string }>>([]);
  const [makeups, setMakeups] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'lab_set' | 'guided' | 'colab'>('all');
  const [toast, setToast] = useState('');

  // Selected Lab detail workspace
  const [pickedId, setPickedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<LabDetail | null>(null);
  const [detailTab, setDetailTab] = useState<'main' | 'marks' | 'schedule' | 'makeups'>('main');
  const [marksDraft, setMarksDraft] = useState<Record<string, { marks: string; viva_marks: string; remarks: string }>>({});
  const [savingMarks, setSavingMarks] = useState(false);
  const [showImportMarks, setShowImportMarks] = useState(false);
  const [marksCsv, setMarksCsv] = useState('');
  const [vivaStudent, setVivaStudent] = useState<LabDetail['students'][number] | null>(null);

  // Schedule editor draft
  const [schedForm, setSchedForm] = useState({ scheduled_date: '', lab_room_only: false, allowed_ips: '' });
  const [savingSched, setSavingSched] = useState(false);

  // Create Lab Modal
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createErr, setCreateErr] = useState('');
  const [poolSearch, setPoolSearch] = useState('');
  const [showCustomQ, setShowCustomQ] = useState(false);
  const [savingCustomQ, setSavingCustomQ] = useState(false);
  const [customQErr, setCustomQErr] = useState('');
  const [customQ, setCustomQ] = useState({
    title: '',
    question: '',
    lang: 'c',
    sampleIn: '',
    sampleOut: '',
    starterCode: ''
  });
  const [createForm, setCreateForm] = useState({
    title: '',
    kind: 'lab_set' as 'lab_set' | 'guided' | 'colab',
    course_id: '',
    class_id: selectedClassId && selectedClassId !== 'all' ? selectedClassId : user.is_admin ? '' : String(classes[0]?.id || ''),
    scheduled_date: '',
    lab_room_only: false,
    allowed_ips: '',
    max_marks: 20,
    description: '',
    pool_question_ids: [] as string[],
    questions_per_student: 2,
    stepsText: 'Step 1: Understand problem statement & constraints\nStep 2: Write core logic and compile cleanly\nStep 3: Test edge cases and verify output',
    gpu_type: 'T4',
    checksText: 'Final output printed|RESULT:|output\nGPU runtime checked|Python:|output'
  });

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((c) => (c === msg ? '' : c)), 3800);
  };

  const handleAddCustomLabQuestion = async () => {
    setCustomQErr('');
    if (!customQ.title.trim() || !customQ.question.trim()) {
      setCustomQErr('Please enter both a question title and problem statement.');
      return;
    }
    setSavingCustomQ(true);
    try {
      const hasSample = customQ.sampleOut.trim() !== '' || customQ.sampleIn.trim() !== '';
      const samples = hasSample ? [{ in: customQ.sampleIn, out: customQ.sampleOut.trim() }] : [];
      const payload: Record<string, unknown> = {
        type: 'code',
        title: customQ.title.trim(),
        question: customQ.question.trim(),
        topic: 'custom',
        level: 2,
        lang: customQ.lang,
        code: customQ.starterCode.trim() || undefined,
        samples,
        tests: samples,
        ...(createForm.class_id ? { class_id: Number(createForm.class_id) } : {})
      };
      const created = await apiRequest<{ slug: string; title: string; topic: string }>('/faculty/questions', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      const newItem = { id: created.slug, title: created.title, topic: created.topic || 'custom', type: 'code' };
      setBankQuestions((prev) => [newItem, ...prev.filter((q) => q.id !== newItem.id)]);
      setCreateForm((prev) => ({
        ...prev,
        pool_question_ids: prev.pool_question_ids.includes(newItem.id)
          ? prev.pool_question_ids
          : [newItem.id, ...prev.pool_question_ids]
      }));
      setCustomQ({ title: '', question: '', lang: 'c', sampleIn: '', sampleOut: '', starterCode: '' });
      setShowCustomQ(false);
      notify(`Added "${newItem.title}" to Exercise Pool.`);
    } catch (err: any) {
      setCustomQErr(err.message || 'Could not create custom question.');
    } finally {
      setSavingCustomQ(false);
    }
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const qs = selectedClassId && selectedClassId !== 'all' ? `?class_id=${selectedClassId}` : '';
      const [labRes, mRes, cRes, bRes] = await Promise.all([
        apiRequest<{ labs: LabSummary[]; summary: typeof summary }>(`/faculty/labs${qs}`),
        apiRequest<{ requests: any[] }>('/faculty/makeup-requests'),
        apiRequest<{ courses: any[] }>(`/faculty/courses${qs}`).catch(() => ({ courses: [] })),
        apiRequest<{ items: any[] }>('/faculty/question-bank').catch(() => ({ items: [] }))
      ]);
      setLabs(labRes.labs || []);
      setSummary(labRes.summary || { total: 0, lab_sets: 0, guided: 0, colab: 0, pending_makeups: 0 });
      setMakeups(mRes.requests || []);
      setCourses(cRes.courses || []);
      setBankQuestions((bRes.items || []).filter((q) => q.type === 'code'));
    } finally {
      setLoading(false);
    }
  };

  const loadDetail = async (id: number) => {
    const res = await apiRequest<LabDetail>(`/faculty/labs/${id}`);
    setDetail(res);
    const draft: Record<string, { marks: string; viva_marks: string; remarks: string }> = {};
    for (const s of res.students) {
      draft[s.student_id] = {
        marks: s.marks !== null && s.marks !== undefined ? String(s.marks) : '',
        viva_marks: s.viva_marks !== null && s.viva_marks !== undefined ? String(s.viva_marks) : '',
        remarks: s.remarks || ''
      };
    }
    setMarksDraft(draft);
    setSchedForm({
      scheduled_date: res.lab.scheduled_date ? new Date(res.lab.scheduled_date).toISOString().slice(0, 10) : '',
      lab_room_only: Boolean(res.lab.lab_room_only),
      allowed_ips: (res.lab.allowed_ips || []).join(', ')
    });
  };

  useEffect(() => {
    void loadAll();
  }, [selectedClassId]);

  useEffect(() => {
    if (pickedId) void loadDetail(pickedId);
    else setDetail(null);
  }, [pickedId]);

  const fillMyIp = async (target: 'create' | 'schedule') => {
    try {
      const res = await apiRequest<{ ip: string }>('/faculty/my-ip');
      if (!res?.ip) return;
      if (target === 'create') {
        const cur = createForm.allowed_ips.trim();
        setCreateForm({ ...createForm, allowed_ips: cur ? `${cur}, ${res.ip}` : res.ip });
      } else {
        const cur = schedForm.allowed_ips.trim();
        setSchedForm({ ...schedForm, allowed_ips: cur ? `${cur}, ${res.ip}` : res.ip });
      }
    } catch {
      notify('Could not detect IP.');
    }
  };

  const downloadAuthFile = async (urlPath: string, filename: string) => {
    try {
      const token = getToken();
      const res = await fetch(urlPath, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      notify(`Downloaded ${filename}.`);
    } catch (e: any) {
      notify(e.message || 'Download failed.');
    }
  };

  const handleCreateLab = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setCreateErr('');
    try {
      const config: any = {};
      if (createForm.kind === 'lab_set') {
        config.pool_question_ids = createForm.pool_question_ids;
        config.questions_per_student = createForm.questions_per_student;
      } else if (createForm.kind === 'guided') {
        config.steps = createForm.stepsText
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean)
          .map((line, i) => {
            const [t, ...rest] = line.split(':');
            return {
              title: rest.length ? t.trim() : `Step ${i + 1}`,
              instruction: rest.length ? rest.join(':').trim() : line
            };
          });
      } else if (createForm.kind === 'colab') {
        config.gpu_type = createForm.gpu_type;
        config.cell_checks = createForm.checksText
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean)
          .map((line) => {
            const [label, pattern, target] = line.split('|').map((s) => s.trim());
            return { label: label || pattern, pattern: pattern || label, target: target || 'output' };
          })
          .filter((c) => c.pattern);
      }

      const created = await apiRequest<LabDetail>('/faculty/labs', {
        method: 'POST',
        body: JSON.stringify({
          title: createForm.title.trim(),
          kind: createForm.kind,
          course_id: createForm.course_id ? Number(createForm.course_id) : null,
          class_id: createForm.class_id ? Number(createForm.class_id) : null,
          scheduled_date: createForm.scheduled_date || null,
          lab_room_only: createForm.lab_room_only,
          allowed_ips: createForm.allowed_ips,
          max_marks: createForm.max_marks,
          description: createForm.description.trim() || null,
          config
        })
      });
      setShowCreate(false);
      await loadAll();
      setPickedId(created.lab.id);
      setDetailTab('main');
      notify(`Created lab "${created.lab.title}".`);
    } catch (err: any) {
      setCreateErr(err.message || 'Failed to create lab');
    } finally {
      setCreating(false);
    }
  };

  const handleSaveAllMarks = async () => {
    if (!detail) return;
    setSavingMarks(true);
    try {
      const entries = Object.entries(marksDraft).map(([student_id, d]) => ({
        student_id,
        marks: d.marks === '' ? undefined : Number(d.marks),
        viva_marks: d.viva_marks === '' ? undefined : Number(d.viva_marks),
        remarks: d.remarks
      }));
      const res = await apiRequest<LabDetail>(`/faculty/labs/${detail.lab.id}/marks`, {
        method: 'PUT',
        body: JSON.stringify({ entries })
      });
      setDetail(res);
      await loadAll();
      notify('Saved lab marks.');
    } catch (e: any) {
      notify(e.message || 'Failed to save marks.');
    } finally {
      setSavingMarks(false);
    }
  };

  const handleImportMarks = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    try {
      const res = await apiRequest<{ updated: number; skipped: number }>(`/faculty/labs/${detail.lab.id}/marks/import`, {
        method: 'POST',
        body: JSON.stringify({ csv: marksCsv })
      });
      setShowImportMarks(false);
      setMarksCsv('');
      await loadDetail(detail.lab.id);
      await loadAll();
      notify(`Imported marks for ${res.updated} student(s)${res.skipped ? ` (${res.skipped} skipped)` : ''}.`);
    } catch (err: any) {
      notify(err.message || 'Import failed.');
    }
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSavingSched(true);
    try {
      await apiRequest(`/faculty/labs/${detail.lab.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          scheduled_date: schedForm.scheduled_date || null,
          lab_room_only: schedForm.lab_room_only,
          allowed_ips: schedForm.allowed_ips
        })
      });
      await loadDetail(detail.lab.id);
      await loadAll();
      notify('Updated lab schedule & room access settings.');
    } catch (err: any) {
      notify(err.message || 'Failed to update schedule.');
    } finally {
      setSavingSched(false);
    }
  };

  const handleReviewMakeup = async (reqId: number, status: 'approved' | 'rejected') => {
    const review_note = prompt(`Optional note for ${status === 'approved' ? 'approving' : 'rejecting'} make-up lab:`, '') ?? '';
    try {
      await apiRequest(`/faculty/makeup-requests/${reqId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, review_note })
      });
      await loadAll();
      if (pickedId) await loadDetail(pickedId);
      notify(`Make-up lab request ${status}.`);
    } catch (e: any) {
      notify(e.message || 'Failed to review request.');
    }
  };

  const handleDeleteLab = async (lab: LabSummary) => {
    if (!confirm(`Delete lab "${lab.title}"?`)) return;
    try {
      await apiRequest(`/faculty/labs/${lab.id}`, { method: 'DELETE' });
      if (pickedId === lab.id) setPickedId(null);
      await loadAll();
      notify(`Deleted "${lab.title}".`);
    } catch (e: any) {
      notify(e.message || 'Failed to delete lab.');
    }
  };

  const filteredLabs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return labs.filter((l) => {
      if (kindFilter !== 'all' && l.kind !== kindFilter) return false;
      if (q && !`${l.title} ${l.description} ${l.class?.code || ''} ${l.course?.code || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [labs, search, kindFilter]);

  // =========================================================================
  // LAB DETAIL WORKSPACE
  // =========================================================================
  if (pickedId && detail) {
    const { lab, students } = detail;
    const km = KIND_META[lab.kind] || KIND_META.lab_set;
    const steps: any[] = Array.isArray(lab.config?.steps) ? lab.config.steps : [];

    return (
      <div className="fp-page">
        <Toast message={toast} />
        <div>
          <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => setPickedId(null)}>
            <ArrowLeft size={14} /> Back to All Labs
          </button>
        </div>

        <PageHeader
          eyebrow={`Lab Workspace · ${km.label}`}
          title={lab.title}
          subtitle={`${lab.class?.code || 'All Sections'}${lab.course ? ` · ${lab.course.code}` : ''}${lab.scheduled_date ? ` · ${new Date(lab.scheduled_date).toLocaleDateString()}` : ''}${lab.lab_room_only ? ' · Lab Room Only' : ''} · Max ${lab.max_marks} marks`}
          actions={
            <>
              {lab.kind === 'lab_set' && (
                <>
                  <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => void downloadAuthFile(`/api/faculty/labs/${lab.id}/sets/export?format=pdf`, `lab-sets-${lab.id}.pdf`)}>
                    <Download size={13} /> Sets PDF
                  </button>
                  <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => void downloadAuthFile(`/api/faculty/labs/${lab.id}/sets/export?format=csv`, `lab-sets-${lab.id}.csv`)}>
                    <Download size={13} /> Sets CSV
                  </button>
                </>
              )}
              {lab.kind === 'colab' && (
                <>
                  <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => void downloadAuthFile(`/api/faculty/labs/${lab.id}/notebook/starter.ipynb`, `lab-${lab.id}-starter.ipynb`)}>
                    <Download size={13} /> Starter .ipynb
                  </button>
                  <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => void downloadAuthFile(`/api/faculty/labs/${lab.id}/marks/export?format=excel`, `colab-marks-${lab.id}.xls`)}>
                    <FileSpreadsheet size={13} /> Marks Excel
                  </button>
                </>
              )}
            </>
          }
        />

        <SegmentedControl<'main' | 'marks' | 'schedule' | 'makeups'>
          value={detailTab}
          onChange={setDetailTab}
          options={[
            { value: 'main', label: lab.kind === 'lab_set' ? 'Per-Student Lab Sets' : lab.kind === 'guided' ? 'Guided Lab Progress' : 'Colab Checks & Viva', count: students.length },
            { value: 'marks', label: 'Lab Marks & Export' },
            { value: 'schedule', label: 'Schedule & Lab Room' },
            { value: 'makeups', label: 'Make-up Requests', count: detail.makeup_requests.filter((m) => m.status === 'pending').length }
          ]}
        />

        {detailTab === 'main' && lab.kind === 'lab_set' && (
          <section className="fp-card">
            <div className="fp-toolbar">
              <div>
                <strong>Assigned Exercise Sets</strong>
                <div className="fp-muted-text">Each student gets a randomized set of exercises from your chosen pool.</div>
              </div>
              <div className="fp-actions">
                <button
                  type="button"
                  className="fp-btn fp-btn-primary fp-btn-sm"
                  onClick={async () => {
                    try {
                      const pool = lab.config?.pool_question_ids?.length
                        ? lab.config.pool_question_ids
                        : bankQuestions.slice(0, 6).map((q) => q.id);
                      const res = await apiRequest<LabDetail>(`/faculty/labs/${lab.id}/generate-sets`, {
                        method: 'POST',
                        body: JSON.stringify({ pool_question_ids: pool, questions_per_student: lab.config?.questions_per_student || 2, reshuffle: true })
                      });
                      setDetail(res);
                      notify('Generated randomized exercise sets for all students.');
                    } catch (e: any) {
                      notify(e.message || 'Failed to generate sets.');
                    }
                  }}
                >
                  <Shuffle size={13} /> Generate / Shuffle Sets
                </button>
              </div>
            </div>
            <div className="fp-table-wrap" style={{ maxHeight: 540 }}>
              <table className="fp-table">
                <thead>
                  <tr>
                    <th>Set #</th>
                    <th>Student</th>
                    <th>Assigned Exercises</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((s, idx) => (
                    <tr key={s.student_id}>
                      <td><span className="fp-pill">#{idx + 1}</span></td>
                      <td><strong>{s.name}</strong> <code className="fp-muted-text">{s.reg_no}</code></td>
                      <td>
                        {!s.assigned_questions.length ? (
                          <span className="fp-muted-text">Not generated yet — click "Generate / Shuffle Sets".</span>
                        ) : (
                          <div className="fp-actions" style={{ gap: 6 }}>
                            {s.assigned_questions.map((q, qi) => (
                              <span key={q.id} className="fp-pill accent">{qi + 1}. {q.title}</span>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {detailTab === 'main' && lab.kind === 'guided' && (
          <section className="fp-card">
            <div className="fp-toolbar">
              <div>
                <strong>Guided Step-by-Step Progress ({steps.length} steps)</strong>
                <div className="fp-muted-text">Live progress as students complete each step of the guided lab.</div>
              </div>
              <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => void loadDetail(lab.id)}>
                <RefreshCw size={12} /> Refresh
              </button>
            </div>
            <div className="fp-table-wrap" style={{ maxHeight: 540 }}>
              <table className="fp-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Steps Completed</th>
                    <th>Progress</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((s) => (
                    <tr key={s.student_id}>
                      <td><strong>{s.name}</strong> <code className="fp-muted-text">{s.reg_no}</code></td>
                      <td>
                        <div className="fp-actions" style={{ gap: 5 }}>
                          {steps.map((st, idx) => {
                            const done = s.completed_steps.includes(idx);
                            return (
                              <span key={idx} className={`fp-pill ${done ? 'green' : ''}`} title={st.instruction}>
                                {done ? '✓' : '○'} S{idx + 1}
                              </span>
                            );
                          })}
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div style={{ width: 90, height: 7, borderRadius: 999, background: '#f4f4f5', overflow: 'hidden' }}>
                            <div style={{ width: `${s.guided_pct}%`, height: '100%', background: s.guided_pct === 100 ? '#16a34a' : '#2563eb' }} />
                          </div>
                          <strong style={{ fontSize: 12.5 }}>{s.guided_pct}%</strong>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {detailTab === 'main' && lab.kind === 'colab' && (
          <section className="fp-card">
            <div className="fp-toolbar">
              <div>
                <strong>Colab GPU Submissions — Automatic Cell Checks &amp; Viva</strong>
                <div className="fp-muted-text">GPU: {lab.config?.gpu_type || 'T4'} · Inspect auto-check results and conduct viva based on each student's own notebook run.</div>
              </div>
              <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => void downloadAuthFile(`/api/faculty/labs/${lab.id}/marks/export?format=excel`, `colab-marks-${lab.id}.xls`)}>
                <FileSpreadsheet size={13} /> Download Marks in Excel
              </button>
            </div>
            <div className="fp-table-wrap" style={{ maxHeight: 540 }}>
              <table className="fp-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Notebook Checks</th>
                    <th>Auto Marks</th>
                    <th>Viva Marks</th>
                    <th>Total</th>
                    <th style={{ textAlign: 'right' }}>Viva</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((s) => (
                    <tr key={s.student_id}>
                      <td><strong>{s.name}</strong> <code className="fp-muted-text">{s.reg_no}</code></td>
                      <td>
                        {s.notebook_report ? (
                          <span className={`fp-pill ${s.notebook_report.passed_checks === s.notebook_report.total_checks ? 'green' : 'amber'}`}>
                            {s.notebook_report.passed_checks}/{s.notebook_report.total_checks} checks passed · {s.notebook_report.executed_cells} cells run
                          </span>
                        ) : (
                          <span className="fp-muted-text">Not submitted</span>
                        )}
                      </td>
                      <td><strong>{s.auto_marks ?? '—'}</strong></td>
                      <td><strong>{s.viva_marks ?? '—'}</strong></td>
                      <td><strong>{s.marks ?? '—'}</strong> / {lab.max_marks}</td>
                      <td style={{ textAlign: 'right' }}>
                        <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" disabled={!s.notebook_report} onClick={() => setVivaStudent(s)}>
                          <Cpu size={12} /> Inspect &amp; Viva
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {detailTab === 'marks' && (
          <section className="fp-card">
            <div className="fp-toolbar">
              <strong>Enter or Import Lab Marks (Max {lab.max_marks})</strong>
              <div className="fp-actions" style={{ gap: 6 }}>
                <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => setShowImportMarks(true)}>
                  <Upload size={12} /> Import CSV
                </button>
                <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => void downloadAuthFile(`/api/faculty/labs/${lab.id}/marks/export?format=csv`, `lab-marks-${lab.id}.csv`)}>
                  <Download size={12} /> CSV
                </button>
                <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => void downloadAuthFile(`/api/faculty/labs/${lab.id}/marks/export?format=pdf`, `lab-marks-${lab.id}.pdf`)}>
                  <Download size={12} /> PDF
                </button>
                <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => void downloadAuthFile(`/api/faculty/labs/${lab.id}/marks/export?format=excel`, `lab-marks-${lab.id}.xls`)}>
                  <FileSpreadsheet size={12} /> Excel
                </button>
                <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" disabled={savingMarks} onClick={() => void handleSaveAllMarks()}>
                  {savingMarks ? 'Saving...' : 'Save Marks'}
                </button>
              </div>
            </div>
            <div className="fp-table-wrap" style={{ maxHeight: 540 }}>
              <table className="fp-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    {lab.kind === 'colab' && <th>Auto</th>}
                    {lab.kind === 'colab' && <th>Viva</th>}
                    <th>Total Marks (/{lab.max_marks})</th>
                    <th>Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((s) => {
                    const d = marksDraft[s.student_id] || { marks: '', viva_marks: '', remarks: '' };
                    return (
                      <tr key={s.student_id}>
                        <td><strong>{s.name}</strong> <code className="fp-muted-text">{s.reg_no}</code></td>
                        {lab.kind === 'colab' && <td><strong>{s.auto_marks ?? '—'}</strong></td>}
                        {lab.kind === 'colab' && (
                          <td>
                            <input
                              type="number"
                              step="0.5"
                              min={0}
                              max={lab.max_marks}
                              style={{ width: 78, height: 32, padding: '0 8px', borderRadius: 6, border: '1px solid #d4d4d8' }}
                              value={d.viva_marks}
                              onChange={(e) => setMarksDraft({ ...marksDraft, [s.student_id]: { ...d, viva_marks: e.target.value } })}
                            />
                          </td>
                        )}
                        <td>
                          <input
                            type="number"
                            step="0.5"
                            min={0}
                            max={lab.max_marks}
                            style={{ width: 88, height: 32, padding: '0 8px', borderRadius: 6, border: '1px solid #d4d4d8' }}
                            value={d.marks}
                            onChange={(e) => setMarksDraft({ ...marksDraft, [s.student_id]: { ...d, marks: e.target.value } })}
                          />
                        </td>
                        <td>
                          <input
                            placeholder="Optional remark..."
                            style={{ width: '100%', minWidth: 160, height: 32, padding: '0 8px', borderRadius: 6, border: '1px solid #d4d4d8' }}
                            value={d.remarks}
                            onChange={(e) => setMarksDraft({ ...marksDraft, [s.student_id]: { ...d, remarks: e.target.value } })}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {detailTab === 'schedule' && (
          <section className="fp-card" style={{ padding: 20 }}>
            <form className="fp-form" onSubmit={handleSaveSchedule}>
              <div className="fp-form-grid">
                <Field label="Scheduled Lab Date">
                  <input type="date" value={schedForm.scheduled_date} onChange={(e) => setSchedForm({ ...schedForm, scheduled_date: e.target.value })} />
                </Field>
                <Field label="Lab Room Restriction">
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, height: 38, fontSize: 13, cursor: 'pointer' }}>
                    <input type="checkbox" style={{ width: 16, height: 16, margin: 0 }} checked={schedForm.lab_room_only} onChange={(e) => setSchedForm({ ...schedForm, lab_room_only: e.target.checked })} />
                    Allow lab work in the lab room only (IP check)
                  </label>
                </Field>
              </div>
              {schedForm.lab_room_only && (
                <Field
                  label="Allowed Lab Room IPs / Subnets (comma-separated, e.g. 10.12.4.0/24, 127.0.0.1)"
                  right={<button type="button" className="fp-link-btn" onClick={() => void fillMyIp('schedule')}>Use my current IP</button>}
                >
                  <input className="fp-mono" value={schedForm.allowed_ips} onChange={(e) => setSchedForm({ ...schedForm, allowed_ips: e.target.value })} placeholder="10.10.*.*, 192.168.1.0/24" />
                </Field>
              )}
              <div className="fp-actions" style={{ justifyContent: 'flex-end' }}>
                <button type="submit" className="fp-btn fp-btn-primary" disabled={savingSched}>
                  <Calendar size={14} /> {savingSched ? 'Saving...' : 'Save Schedule & Room Settings'}
                </button>
              </div>
            </form>
          </section>
        )}

        {detailTab === 'makeups' && (
          <section className="fp-card">
            {!detail.makeup_requests.length ? (
              <EmptyState icon={<Calendar size={19} />} title="No make-up requests" message="Student make-up requests for this lab will appear here." />
            ) : (
              <div className="fp-table-wrap">
                <table className="fp-table">
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>Reason</th>
                      <th>Status</th>
                      <th style={{ textAlign: 'right' }}>Decision</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.makeup_requests.map((m) => (
                      <tr key={m.id}>
                        <td><strong>{m.student_name}</strong> <code className="fp-muted-text">{m.reg_no}</code></td>
                        <td>
                          {m.reason}
                          {m.requested_date && <div className="fp-muted-text">Preferred date: {new Date(m.requested_date).toLocaleDateString()}</div>}
                        </td>
                        <td><span className={`fp-pill ${m.status === 'approved' ? 'green' : m.status === 'rejected' ? 'red' : 'amber'}`}>{m.status}</span></td>
                        <td style={{ textAlign: 'right' }}>
                          {m.status === 'pending' && (
                            <div className="fp-actions" style={{ justifyContent: 'flex-end' }}>
                              <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => void handleReviewMakeup(m.id, 'approved')}><CheckCircle2 size={12} /> Approve</button>
                              <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => void handleReviewMakeup(m.id, 'rejected')}><XCircle size={12} /> Reject</button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* Colab Viva Modal (based on student's own notebook run) */}
        {vivaStudent && vivaStudent.notebook_report && (
          <Modal
            title={`Colab Run & Viva — ${vivaStudent.name}`}
            subtitle={`${vivaStudent.reg_no} · Auto Checks: ${vivaStudent.notebook_report.passed_checks}/${vivaStudent.notebook_report.total_checks} · Auto Marks: ${vivaStudent.auto_marks ?? 0}`}
            wide
            onClose={() => setVivaStudent(null)}
          >
            <div className="fp-form" style={{ gap: 16 }}>
              <div className="fp-card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <strong style={{ fontSize: 13.5 }}>Automatic Cell Check Results</strong>
                {(vivaStudent.notebook_report.checks || []).map((c: any, i: number) => (
                  <div key={i} className="fp-actions" style={{ justifyContent: 'space-between', fontSize: 12.5 }}>
                    <span>{c.pass ? '✓' : '✗'} <strong>{c.label}</strong> — <span className="fp-muted-text">{c.detail}</span></span>
                    <span className={`fp-pill ${c.pass ? 'green' : 'red'}`}>{c.pass ? 'Pass' : 'Fail'}</span>
                  </div>
                ))}
              </div>

              <div className="fp-card" style={{ padding: 14, background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <strong style={{ fontSize: 13.5 }}>Tailored Viva Questions (From Student's Own Run)</strong>
                {(vivaStudent.notebook_report.viva_questions || []).map((q: string, i: number) => (
                  <div key={i} style={{ fontSize: 13, lineHeight: 1.5, padding: '8px 10px', borderRadius: 8, background: '#fff', border: '1px solid #e4e4e7' }}>
                    <strong>Q{i + 1}.</strong> {q}
                  </div>
                ))}
              </div>

              <div className="fp-form-grid">
                <Field label={`Viva Marks (Max ${lab.config?.viva_max_marks ?? lab.max_marks})`}>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={lab.max_marks}
                    value={marksDraft[vivaStudent.student_id]?.viva_marks ?? ''}
                    onChange={(e) => {
                      const d = marksDraft[vivaStudent.student_id] || { marks: '', viva_marks: '', remarks: '' };
                      const nextViva = e.target.value;
                      const autoVal = Number(vivaStudent.auto_marks || 0);
                      const sum = nextViva !== '' ? String(Math.min(lab.max_marks, Number((autoVal + Number(nextViva)).toFixed(1)))) : d.marks;
                      setMarksDraft({ ...marksDraft, [vivaStudent.student_id]: { ...d, viva_marks: nextViva, marks: sum } });
                    }}
                  />
                </Field>
                <Field label="Viva Remarks">
                  <input
                    value={marksDraft[vivaStudent.student_id]?.remarks ?? ''}
                    onChange={(e) => {
                      const d = marksDraft[vivaStudent.student_id] || { marks: '', viva_marks: '', remarks: '' };
                      setMarksDraft({ ...marksDraft, [vivaStudent.student_id]: { ...d, remarks: e.target.value } });
                    }}
                    placeholder="e.g. Explained complexity clearly"
                  />
                </Field>
              </div>

              <div className="fp-modal-foot">
                <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setVivaStudent(null)}>Close</button>
                <button
                  type="button"
                  className="fp-btn fp-btn-primary"
                  onClick={async () => {
                    await handleSaveAllMarks();
                    setVivaStudent(null);
                  }}
                >
                  Save Viva Marks
                </button>
              </div>
            </div>
          </Modal>
        )}

        {/* Import Marks CSV Modal */}
        {showImportMarks && (
          <Modal title="Import Lab Marks CSV" subtitle="Format: reg_no, marks, remarks (one student per line)" onClose={() => setShowImportMarks(false)}>
            <form className="fp-form" onSubmit={handleImportMarks}>
              <Field label="CSV Data">
                <textarea rows={6} className="fp-mono" required placeholder={`reg_no,marks,remarks\n${students[0]?.reg_no || 'STU001'},18,Well done`} value={marksCsv} onChange={(e) => setMarksCsv(e.target.value)} />
              </Field>
              <div className="fp-modal-foot">
                <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setShowImportMarks(false)}>Cancel</button>
                <button type="submit" className="fp-btn fp-btn-primary">Import Marks</button>
              </div>
            </form>
          </Modal>
        )}
      </div>
    );
  }

  // =========================================================================
  // MAIN LABS DIRECTORY + MAKE-UP QUEUE
  // =========================================================================
  return (
    <div className="fp-page">
      <Toast message={toast} />

      <PageHeader
        eyebrow="Lab Management"
        title="Labs, Guided Sessions & Colab Notebooks"
        subtitle="Create randomized per-student lab sets (PDF/CSV), schedule lab-room-only sessions, manage lab marks, review make-up requests, track guided labs, and grade Colab GPU notebooks with automatic checks and viva."
        actions={
          <button type="button" className="fp-btn fp-btn-primary" onClick={() => { setCreateErr(''); setShowCreate(true); }}>
            <Plus size={14} /> New Lab
          </button>
        }
        kpis={[
          { label: <><FlaskConical size={13} /> Lab Sets</>, value: summary.lab_sets, meta: 'Printable PDF & CSV sets' },
          { label: <><ListChecks size={13} /> Guided Labs</>, value: summary.guided, meta: 'Step-by-step progress', tone: 'green' },
          { label: <><Cpu size={13} /> Colab GPU</>, value: summary.colab, meta: 'Auto checks, viva & Excel', tone: 'accent' },
          { label: <><Calendar size={13} /> Make-up Queue</>, value: summary.pending_makeups, meta: 'Pending student requests' }
        ]}
      />

      <SegmentedControl<'labs' | 'makeups'>
        value={topTab}
        onChange={setTopTab}
        options={[
          { value: 'labs', label: <><FlaskConical size={13} /> All Labs</>, count: labs.length },
          { value: 'makeups', label: <><Calendar size={13} /> Make-up Lab Requests</>, count: summary.pending_makeups }
        ]}
      />

      {topTab === 'labs' ? (
        <section className="fp-card">
          <div className="fp-toolbar">
            <SearchInput value={search} onChange={setSearch} placeholder="Search lab title, course, or section..." />
            <div className="fp-actions">
              <select className="fp-select" value={kindFilter} onChange={(e) => setKindFilter(e.target.value as any)}>
                <option value="all">All Lab Types</option>
                <option value="lab_set">Lab Sets</option>
                <option value="guided">Guided Labs</option>
                <option value="colab">Colab GPU Notebooks</option>
              </select>
              <span className="fp-pill">{filteredLabs.length} labs</span>
            </div>
          </div>

          {loading ? (
            <EmptyState icon={<FlaskConical size={19} />} title="Loading labs..." message="Fetching scheduled labs, guided sessions, and notebooks." />
          ) : !filteredLabs.length ? (
            <EmptyState
              icon={<FlaskConical size={19} />}
              title="No labs created yet"
              message="Create a Lab Set, Guided Lab, or Colab GPU Notebook to get started."
              action={<button type="button" className="fp-btn fp-btn-primary" onClick={() => setShowCreate(true)}><Plus size={14} /> Create First Lab</button>}
            />
          ) : (
            <div className="fp-grid">
              {filteredLabs.map((l) => {
                return (
                  <article key={l.id} className="fp-item clickable" style={{ overflow: 'hidden', padding: 0 }} onClick={() => { setPickedId(l.id); setDetailTab('main'); }}>
                    <LabCoverBanner
                      kind={l.kind}
                      courseCode={l.course?.code || l.class?.code}
                      scheduledDate={l.scheduled_date}
                      gpuType="T4"
                      exerciseCount={l.counts.sets_assigned}
                      stepCount={l.step_count || 0}
                      labRoomOnly={l.lab_room_only}
                      marksLabel={`Max ${l.max_marks}m`}
                    />
                    <div className="fp-item-body">
                      <h3 className="fp-item-title">{l.title}</h3>
                      {l.description && <p className="fp-muted-text" style={{ margin: 0 }}>{l.description}</p>}
                      <div className="fp-meta-tags">
                        {l.class && <span>{l.class.code}</span>}
                        {l.course && <span>{l.course.code}</span>}
                        {l.scheduled_date && <span><Calendar size={11} /> {new Date(l.scheduled_date).toLocaleDateString()}</span>}
                      </div>
                      <div className="fp-muted-text" style={{ paddingTop: 8, borderTop: '1px solid var(--fp-line-soft)', fontSize: 12 }}>
                        {l.counts.graded} graded{l.counts.avg_marks !== null ? ` (avg ${l.counts.avg_marks})` : ''}
                        {l.kind === 'lab_set' ? ` · ${l.counts.sets_assigned} sets` : ''}
                        {l.kind === 'colab' ? ` · ${l.counts.submitted} notebooks` : ''}
                        {l.counts.pending_makeups > 0 ? ` · ${l.counts.pending_makeups} make-up req` : ''}
                      </div>
                    </div>
                    <div className="fp-item-foot" onClick={(e) => e.stopPropagation()}>
                      <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" style={{ flex: 1 }} onClick={() => { setPickedId(l.id); setDetailTab('main'); }}>
                        Open Lab
                      </button>
                      <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => void handleDeleteLab(l)}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <section className="fp-card">
          {!makeups.length ? (
            <EmptyState icon={<Calendar size={19} />} title="No make-up lab requests" message="When students request a make-up lab, approve or reject them here." />
          ) : (
            <div className="fp-table-wrap">
              <table className="fp-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Lab</th>
                    <th>Reason &amp; Date</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {makeups.map((m) => (
                    <tr key={m.id}>
                      <td><strong>{m.student_name}</strong><div className="fp-muted-text"><code>{m.reg_no}</code></div></td>
                      <td><strong>{m.lab_title}</strong><div className="fp-muted-text">{m.class_code}</div></td>
                      <td>
                        {m.reason}
                        {m.requested_date && <div className="fp-muted-text">Requested: {new Date(m.requested_date).toLocaleDateString()}</div>}
                      </td>
                      <td><span className={`fp-pill ${m.status === 'approved' ? 'green' : m.status === 'rejected' ? 'red' : 'amber'}`}>{m.status}</span></td>
                      <td style={{ textAlign: 'right' }}>
                        {m.status === 'pending' && (
                          <div className="fp-actions" style={{ justifyContent: 'flex-end' }}>
                            <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => void handleReviewMakeup(m.id, 'approved')}><CheckCircle2 size={12} /> Approve</button>
                            <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => void handleReviewMakeup(m.id, 'rejected')}><XCircle size={12} /> Reject</button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Create New Lab Modal */}
      {showCreate && (
        <Modal title="Create Lab Session" subtitle="Choose Lab Sets, Guided Step-by-Step Lab, or Colab GPU Notebook." wide onClose={() => setShowCreate(false)}>
          {createErr && <Alert kind="error">{createErr}</Alert>}
          <form className="fp-form" onSubmit={handleCreateLab}>
            <div className="fp-form-grid">
              <Field label="Lab Type">
                <select value={createForm.kind} onChange={(e) => setCreateForm({ ...createForm, kind: e.target.value as any })}>
                  <option value="lab_set">Lab Sets (Per-student exercises + PDF/CSV)</option>
                  <option value="guided">Guided Lab (Step-by-step progress)</option>
                  <option value="colab">Colab Notebook (Free GPU + Auto checks + Viva + Excel)</option>
                </select>
              </Field>
              <Field label="Max Marks">
                <input type="number" min={1} max={200} value={createForm.max_marks} onChange={(e) => setCreateForm({ ...createForm, max_marks: Number(e.target.value) })} />
              </Field>
            </div>

            <Field label="Lab Title *">
              <input required placeholder="e.g. Week 4 — Pointers & Dynamic Arrays Lab" value={createForm.title} onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })} />
            </Field>

            <div className="fp-form-grid">
              <Field label="Section">
                <select value={createForm.class_id} onChange={(e) => setCreateForm({ ...createForm, class_id: e.target.value })} required={!user.is_admin}>
                  {user.is_admin && <option value="">All Sections</option>}
                  {classes.map((c) => <option key={c.id} value={String(c.id)}>{c.code} — {c.name}</option>)}
                </select>
              </Field>
              <Field label="Course (optional)">
                <select value={createForm.course_id} onChange={(e) => setCreateForm({ ...createForm, course_id: e.target.value })}>
                  <option value="">None</option>
                  {courses.map((c) => <option key={c.id} value={String(c.id)}>{c.code} — {c.name}</option>)}
                </select>
              </Field>
            </div>

            <div className="fp-form-grid">
              <Field label="Scheduled Lab Date">
                <input type="date" value={createForm.scheduled_date} onChange={(e) => setCreateForm({ ...createForm, scheduled_date: e.target.value })} />
              </Field>
              <Field label="Room Restriction">
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, height: 38, fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" style={{ width: 16, height: 16, margin: 0 }} checked={createForm.lab_room_only} onChange={(e) => setCreateForm({ ...createForm, lab_room_only: e.target.checked })} />
                  Lab room only (restrict by IP)
                </label>
              </Field>
            </div>

            {createForm.lab_room_only && (
              <Field
                label="Allowed Lab Room IPs / Subnets"
                right={<button type="button" className="fp-link-btn" onClick={() => void fillMyIp('create')}>Use my current IP</button>}
              >
                <input className="fp-mono" placeholder="10.12.4.0/24, 127.0.0.1" value={createForm.allowed_ips} onChange={(e) => setCreateForm({ ...createForm, allowed_ips: e.target.value })} />
              </Field>
            )}

            {createForm.kind === 'lab_set' && (
              <div className="fp-card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="fp-actions" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <strong style={{ fontSize: 13 }}>Exercise Pool ({createForm.pool_question_ids.length} selected)</strong>
                  <div className="fp-actions" style={{ gap: 8 }}>
                    <button
                      type="button"
                      className={`fp-btn fp-btn-sm ${showCustomQ ? 'fp-btn-primary' : 'fp-btn-secondary'}`}
                      onClick={() => {
                        setCustomQErr('');
                        setShowCustomQ((v) => !v);
                      }}
                    >
                      <Plus size={13} /> {showCustomQ ? 'Close Custom Question' : 'Add Own Question'}
                    </button>
                    <label style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      Exercises per student:
                      <input type="number" min={1} max={10} style={{ width: 56, height: 28, padding: '0 6px' }} value={createForm.questions_per_student} onChange={(e) => setCreateForm({ ...createForm, questions_per_student: Number(e.target.value) })} />
                    </label>
                  </div>
                </div>

                {showCustomQ && (
                  <div style={{ padding: 12, borderRadius: 10, border: '1.5px solid #2563eb', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <strong style={{ fontSize: 13 }}>Create Custom Lab Question</strong>
                    {customQErr && <Alert kind="error">{customQErr}</Alert>}
                    <div className="fp-form-grid">
                      <Field label="Question Title *">
                        <input
                          placeholder="e.g. Reverse a Linked List"
                          value={customQ.title}
                          onChange={(e) => setCustomQ({ ...customQ, title: e.target.value })}
                        />
                      </Field>
                      <Field label="Language">
                        <select value={customQ.lang} onChange={(e) => setCustomQ({ ...customQ, lang: e.target.value })}>
                          <option value="c">C</option>
                          <option value="cpp">C++</option>
                          <option value="java">Java</option>
                          <option value="python">Python</option>
                        </select>
                      </Field>
                    </div>
                    <Field label="Problem Statement *">
                      <textarea
                        rows={2}
                        placeholder="Describe input format, output format, and constraints..."
                        value={customQ.question}
                        onChange={(e) => setCustomQ({ ...customQ, question: e.target.value })}
                      />
                    </Field>
                    <div className="fp-form-grid">
                      <Field label="Sample Input (optional)">
                        <input
                          className="fp-mono"
                          placeholder="e.g. 5"
                          value={customQ.sampleIn}
                          onChange={(e) => setCustomQ({ ...customQ, sampleIn: e.target.value })}
                        />
                      </Field>
                      <Field label="Expected Output (optional)">
                        <input
                          className="fp-mono"
                          placeholder="e.g. 120"
                          value={customQ.sampleOut}
                          onChange={(e) => setCustomQ({ ...customQ, sampleOut: e.target.value })}
                        />
                      </Field>
                    </div>
                    <Field label="Starter Code (optional)">
                      <textarea
                        rows={2}
                        className="fp-mono"
                        placeholder="#include <stdio.h>..."
                        value={customQ.starterCode}
                        onChange={(e) => setCustomQ({ ...customQ, starterCode: e.target.value })}
                      />
                    </Field>
                    <div className="fp-actions" style={{ justifyContent: 'flex-end' }}>
                      <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => setShowCustomQ(false)}>
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="fp-btn fp-btn-primary fp-btn-sm"
                        disabled={savingCustomQ}
                        onClick={() => void handleAddCustomLabQuestion()}
                      >
                        <Plus size={13} /> {savingCustomQ ? 'Saving...' : 'Save & Add to Pool'}
                      </button>
                    </div>
                  </div>
                )}

                <input
                  placeholder="Search bank or custom questions..."
                  style={{ height: 32, padding: '0 10px', borderRadius: 8, border: '1px solid #d4d4d8', fontSize: 13 }}
                  value={poolSearch}
                  onChange={(e) => setPoolSearch(e.target.value)}
                />

                <div className="fp-picker" style={{ maxHeight: 165 }}>
                  {bankQuestions
                    .filter((q) => {
                      const s = poolSearch.trim().toLowerCase();
                      if (!s) return true;
                      return q.title.toLowerCase().includes(s) || String(q.topic || '').toLowerCase().includes(s);
                    })
                    .slice(0, 60)
                    .map((q) => {
                      const checked = createForm.pool_question_ids.includes(q.id);
                      return (
                        <label key={q.id}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              const next = checked
                                ? createForm.pool_question_ids.filter((id) => id !== q.id)
                                : [...createForm.pool_question_ids, q.id];
                              setCreateForm({ ...createForm, pool_question_ids: next });
                            }}
                          />
                          <span>{q.title} <small className="fp-muted-text">({q.topic})</small></span>
                        </label>
                      );
                    })}
                </div>
              </div>
            )}

            {createForm.kind === 'guided' && (
              <Field label="Guided Lab Steps (one per line: Title: Instruction)">
                <textarea rows={4} value={createForm.stepsText} onChange={(e) => setCreateForm({ ...createForm, stepsText: e.target.value })} />
              </Field>
            )}

            {createForm.kind === 'colab' && (
              <div className="fp-form" style={{ gap: 10 }}>
                <Field label="Free GPU Runtime">
                  <select value={createForm.gpu_type} onChange={(e) => setCreateForm({ ...createForm, gpu_type: e.target.value })}>
                    <option value="T4">NVIDIA T4 GPU (Colab Free Tier)</option>
                    <option value="L4">NVIDIA L4 GPU</option>
                    <option value="CPU">Standard CPU</option>
                  </select>
                </Field>
                <Field label="Automatic Cell Checks (one per line: Label|Expected Text|output)">
                  <textarea rows={3} className="fp-mono" value={createForm.checksText} onChange={(e) => setCreateForm({ ...createForm, checksText: e.target.value })} />
                </Field>
              </div>
            )}

            <Field label="Description (optional)">
              <textarea rows={2} value={createForm.description} onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })} />
            </Field>

            <div className="fp-modal-foot">
              <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setShowCreate(false)}>Cancel</button>
              <button type="submit" className="fp-btn fp-btn-primary" disabled={creating}>
                <ShieldCheck size={14} /> {creating ? 'Creating...' : 'Create Lab'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
