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
  Award,
  Plus,
  Upload,
  FileSpreadsheet,
  FileDown,
  FileArchive,
  Eye,
  EyeOff,
  Save,
  Trash2,
  ArrowLeft,
  ShieldAlert,
  Pencil,
  CheckCircle2,
  RotateCcw,
  Globe,
  Lock,
  ExternalLink
} from 'lucide-react';

interface MarksCertificatesTabProps {
  user: User;
  classes: any[];
  selectedClassId: string;
}

const PENALTY_CATEGORIES = [
  'Plagiarism',
  'Proctoring Violation',
  'Lab Misconduct',
  'Late Submission',
  'Attendance Shortage',
  'Code of Conduct',
  'Other'
];

const SAMPLE_MARKS_PASTE = `RegNo, CA1, CA2, Lab Tests
STU001, 13, 14, 18
STU002, 11, 12.5, 16`;

async function fetchAuthBlob(path: string): Promise<{ blob: Blob; filename: string }> {
  const token = getToken();
  const res = await fetch(`/api${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {}
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Request failed' }));
    throw new Error(err.error || 'Request failed');
  }
  const blob = await res.blob();
  const cd = res.headers.get('content-disposition') || '';
  const m = cd.match(/filename="?([^"]+)"?/i);
  return { blob, filename: m ? m[1] : 'download' };
}

async function downloadBinary(path: string, fallbackName: string) {
  const { blob, filename } = await fetchAuthBlob(path);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function previewComputeRow(ca1Str: string, ca2Str: string, labStr: string, sheet: any) {
  const ca1Max = Math.max(1, Number(sheet?.ca1_max) || 15);
  const ca2Max = Math.max(1, Number(sheet?.ca2_max) || 15);
  const labMax = Math.max(1, Number(sheet?.lab_max) || 20);
  const ca3Max = Math.max(1, Number(sheet?.ca3_max) || 20);
  const totalMax = Math.max(1, Number(sheet?.total_max) || 50);

  const ca1 = ca1Str === '' ? null : Math.max(0, Math.min(ca1Max, Number(ca1Str)));
  const ca2 = ca2Str === '' ? null : Math.max(0, Math.min(ca2Max, Number(ca2Str)));
  const lab = labStr === '' ? null : Math.max(0, Math.min(labMax, Number(labStr)));

  const ca3 = lab !== null && Number.isFinite(lab) ? Math.round((lab / labMax) * ca3Max * 10) / 10 : null;
  if (ca1 === null && ca2 === null && ca3 === null) return { ca3: null, total: null };

  const rem = Math.max(0, totalMax - ca3Max);
  const p1 = ca1 !== null && Number.isFinite(ca1) ? (ca1 / ca1Max) * (rem / 2) : 0;
  const p2 = ca2 !== null && Number.isFinite(ca2) ? (ca2 / ca2Max) * (rem / 2) : 0;
  const p3 = ca3 !== null ? ca3 : 0;
  const total = Math.max(0, Math.min(totalMax, Math.round((p1 + p2 + p3) * 10) / 10));
  return { ca3, total };
}

export const MarksCertificatesTab: React.FC<MarksCertificatesTabProps> = ({
  classes,
  selectedClassId
}) => {
  const [sectionTab, setSectionTab] = useState<'marks' | 'penalties' | 'certificates'>('marks');
  const [toast, setToast] = useState('');

  // ---- 1. INTERNAL MARKS STATE ----
  const [sheets, setSheets] = useState<any[]>([]);
  const [sheetsSummary, setSheetsSummary] = useState({ total_sheets: 0, published_sheets: 0, total_graded_rows: 0 });
  const [loadingSheets, setLoadingSheets] = useState(true);
  const [activeSheetId, setActiveSheetId] = useState<number | null>(null);
  const [sheetDetail, setSheetDetail] = useState<any | null>(null);
  const [rowDrafts, setRowDrafts] = useState<Record<string, { ca1: string; ca2: string; lab_tests: string; remarks: string }>>({});
  const [showCreateSheet, setShowCreateSheet] = useState(false);
  const [creatingSheet, setCreatingSheet] = useState(false);
  const [sheetForm, setSheetForm] = useState({
    class_id: '',
    title: '',
    subject: '',
    semester: 'Semester IV',
    ca1_max: 15,
    ca2_max: 15,
    lab_max: 20,
    ca3_max: 20,
    total_max: 50
  });
  const [showImportMarks, setShowImportMarks] = useState(false);
  const [importText, setImportText] = useState(SAMPLE_MARKS_PASTE);
  const [importingMarks, setImportingMarks] = useState(false);

  // ---- 2. PENALTIES STATE (FACULTY ONLY) ----
  const [penalties, setPenalties] = useState<any[]>([]);
  const [penaltyStudents, setPenaltyStudents] = useState<any[]>([]);
  const [penaltySummary, setPenaltySummary] = useState({ total: 0, active_count: 0, total_points: 0 });
  const [penaltySearch, setPenaltySearch] = useState('');
  const [showPenaltyModal, setShowPenaltyModal] = useState(false);
  const [editingPenaltyId, setEditingPenaltyId] = useState<number | null>(null);
  const [savingPenalty, setSavingPenalty] = useState(false);
  const [penaltyForm, setPenaltyForm] = useState({
    user_id: '',
    category: 'Plagiarism',
    points: 2,
    reason: '',
    note: '',
    active: true
  });

  // ---- 3. CERTIFICATES STATE ----
  const [certClassId, setCertClassId] = useState<string>('');
  const [certSubTab, setCertSubTab] = useState<'config' | 'release'>('config');
  const [certData, setCertData] = useState<any | null>(null);
  const [certConfig, setCertConfig] = useState<any | null>(null);
  const [savingCertConfig, setSavingCertConfig] = useState(false);
  const [selectedCertUsers, setSelectedCertUsers] = useState<string[]>([]);
  const [certGradeNote, setCertGradeNote] = useState('');
  const [certSearch, setCertSearch] = useState('');
  const [releasingCerts, setReleasingCerts] = useState(false);
  const [previewPdfUrl, setPreviewPdfUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState('Certificate PDF Preview');
  const [loadingPreview, setLoadingPreview] = useState(false);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((c) => (c === msg ? '' : c)), 3600);
  };

  // Resolve default section for Certificates tab
  useEffect(() => {
    if (selectedClassId && selectedClassId !== 'all') {
      setCertClassId(selectedClassId);
    } else if (!certClassId && classes.length) {
      setCertClassId(String(classes[0].id));
    }
  }, [selectedClassId, classes, certClassId]);

  // Revoke object URL on unmount / change
  useEffect(() => {
    return () => {
      if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl);
    };
  }, [previewPdfUrl]);

  const loadSheets = useCallback(async () => {
    setLoadingSheets(true);
    try {
      const q = selectedClassId !== 'all' ? `?class_id=${selectedClassId}` : '';
      const res = await apiRequest<any>(`/faculty/marks/sheets${q}`);
      setSheets(res.sheets || []);
      if (res.summary) setSheetsSummary(res.summary);
    } catch (err: any) {
      notify(err.message || 'Failed to load mark sheets');
    } finally {
      setLoadingSheets(false);
    }
  }, [selectedClassId]);

  const loadSheetDetail = useCallback(async (id: number) => {
    try {
      const res = await apiRequest<any>(`/faculty/marks/sheets/${id}`);
      setSheetDetail(res);
      const drafts: Record<string, { ca1: string; ca2: string; lab_tests: string; remarks: string }> = {};
      for (const e of res.entries || []) {
        drafts[e.user_id] = {
          ca1: e.ca1 !== null && e.ca1 !== undefined ? String(e.ca1) : '',
          ca2: e.ca2 !== null && e.ca2 !== undefined ? String(e.ca2) : '',
          lab_tests: e.lab_tests !== null && e.lab_tests !== undefined ? String(e.lab_tests) : '',
          remarks: e.remarks || ''
        };
      }
      setRowDrafts(drafts);
    } catch (err: any) {
      notify(err.message || 'Failed to load sheet detail');
    }
  }, []);

  const loadPenalties = useCallback(async () => {
    try {
      const q = selectedClassId !== 'all' ? `?class_id=${selectedClassId}` : '';
      const res = await apiRequest<any>(`/faculty/penalties${q}`);
      setPenalties(res.penalties || []);
      setPenaltyStudents(res.students || []);
      if (res.summary) setPenaltySummary(res.summary);
    } catch (err: any) {
      notify(err.message || 'Failed to load penalties');
    }
  }, [selectedClassId]);

  const loadCertSection = useCallback(async (cid: string) => {
    if (!cid) return;
    try {
      const res = await apiRequest<any>(`/faculty/certificates/${cid}`);
      setCertData(res);
      setCertConfig(res.config);
      setSelectedCertUsers([]);
    } catch (err: any) {
      notify(err.message || 'Failed to load certificate settings');
    }
  }, []);

  useEffect(() => {
    void loadSheets();
    void loadPenalties();
  }, [loadSheets, loadPenalties]);

  useEffect(() => {
    if (activeSheetId) void loadSheetDetail(activeSheetId);
  }, [activeSheetId, loadSheetDetail]);

  useEffect(() => {
    if (certClassId) void loadCertSection(certClassId);
  }, [certClassId, loadCertSection]);

  // =========================================================================
  // HANDLERS: INTERNAL MARKS
  // =========================================================================
  const openCreateSheetModal = () => {
    setSheetForm({
      class_id: selectedClassId !== 'all' ? selectedClassId : classes[0]?.id ? String(classes[0].id) : '',
      title: '',
      subject: '',
      semester: 'Semester IV',
      ca1_max: 15,
      ca2_max: 15,
      lab_max: 20,
      ca3_max: 20,
      total_max: 50
    });
    setShowCreateSheet(true);
  };

  const handleCreateSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingSheet(true);
    try {
      const res = await apiRequest<any>('/faculty/marks/sheets', {
        method: 'POST',
        body: JSON.stringify(sheetForm)
      });
      setShowCreateSheet(false);
      await loadSheets();
      if (res.sheet?.id) setActiveSheetId(res.sheet.id);
      notify('Internal mark sheet created');
    } catch (err: any) {
      notify(err.message || 'Failed to create sheet');
    } finally {
      setCreatingSheet(false);
    }
  };

  const handleTogglePublishSheet = async (sheet: any) => {
    try {
      await apiRequest(`/faculty/marks/sheets/${sheet.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ published: !sheet.published })
      });
      await loadSheets();
      if (activeSheetId === sheet.id) await loadSheetDetail(sheet.id);
      notify(!sheet.published ? 'Marks published — each student can now view only their own.' : 'Marks unpublished (hidden from students).');
    } catch (err: any) {
      notify(err.message || 'Failed to update publish status');
    }
  };

  const handleDeleteSheet = async (id: number) => {
    if (!confirm('Delete this internal mark sheet and all its rows?')) return;
    try {
      await apiRequest(`/faculty/marks/sheets/${id}`, { method: 'DELETE' });
      if (activeSheetId === id) {
        setActiveSheetId(null);
        setSheetDetail(null);
      }
      await loadSheets();
      notify('Mark sheet deleted');
    } catch (err: any) {
      notify(err.message || 'Delete failed');
    }
  };

  const handleSaveMarkRow = async (userId: string) => {
    if (!activeSheetId) return;
    const d = rowDrafts[userId];
    if (!d) return;
    try {
      await apiRequest(`/faculty/marks/sheets/${activeSheetId}/rows/${userId}`, {
        method: 'PUT',
        body: JSON.stringify({
          ca1: d.ca1 === '' ? null : Number(d.ca1),
          ca2: d.ca2 === '' ? null : Number(d.ca2),
          lab_tests: d.lab_tests === '' ? null : Number(d.lab_tests),
          remarks: d.remarks
        })
      });
      await loadSheetDetail(activeSheetId);
      await loadSheets();
      notify('Row saved & CA3 / Total recalculated');
    } catch (err: any) {
      notify(err.message || 'Failed to save row');
    }
  };

  const handleImportMarksFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportText(await file.text());
  };

  const handleSubmitImportMarks = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSheetId) return;
    setImportingMarks(true);
    try {
      const res = await apiRequest<any>(`/faculty/marks/sheets/${activeSheetId}/import`, {
        method: 'POST',
        body: JSON.stringify({ content: importText })
      });
      setShowImportMarks(false);
      await loadSheetDetail(activeSheetId);
      await loadSheets();
      notify(`Imported ${res.imported} student row(s)${res.warnings?.length ? ` (${res.warnings.length} skipped)` : ''}`);
    } catch (err: any) {
      notify(err.message || 'Import failed');
    } finally {
      setImportingMarks(false);
    }
  };

  // =========================================================================
  // HANDLERS: PENALTIES (FACULTY ONLY)
  // =========================================================================
  const openAddPenalty = () => {
    setEditingPenaltyId(null);
    setPenaltyForm({
      user_id: penaltyStudents[0]?.id || '',
      category: 'Plagiarism',
      points: 2,
      reason: '',
      note: '',
      active: true
    });
    setShowPenaltyModal(true);
  };

  const openEditPenalty = (p: any) => {
    setEditingPenaltyId(p.id);
    setPenaltyForm({
      user_id: p.user_id,
      category: p.category,
      points: Number(p.points) || 0,
      reason: p.reason || '',
      note: p.note || '',
      active: p.active !== false
    });
    setShowPenaltyModal(true);
  };

  const handleSavePenalty = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPenalty(true);
    try {
      if (editingPenaltyId) {
        await apiRequest(`/faculty/penalties/${editingPenaltyId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            category: penaltyForm.category,
            points: Number(penaltyForm.points),
            reason: penaltyForm.reason,
            note: penaltyForm.note,
            active: penaltyForm.active
          })
        });
        notify('Penalty updated (private to faculty)');
      } else {
        await apiRequest('/faculty/penalties', {
          method: 'POST',
          body: JSON.stringify({
            user_id: penaltyForm.user_id,
            category: penaltyForm.category,
            points: Number(penaltyForm.points),
            reason: penaltyForm.reason,
            note: penaltyForm.note,
            active: penaltyForm.active
          })
        });
        notify('Penalty recorded (private to faculty)');
      }
      setShowPenaltyModal(false);
      await loadPenalties();
      if (activeSheetId) await loadSheetDetail(activeSheetId);
    } catch (err: any) {
      notify(err.message || 'Failed to save penalty');
    } finally {
      setSavingPenalty(false);
    }
  };

  const handleDeletePenalty = async (id: number) => {
    if (!confirm('Delete this penalty record?')) return;
    try {
      await apiRequest(`/faculty/penalties/${id}`, { method: 'DELETE' });
      await loadPenalties();
      if (activeSheetId) await loadSheetDetail(activeSheetId);
      notify('Penalty deleted');
    } catch (err: any) {
      notify(err.message || 'Delete failed');
    }
  };

  // =========================================================================
  // HANDLERS: SEMESTER CERTIFICATES
  // =========================================================================
  const handleSaveCertConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!certClassId || !certConfig) return;
    setSavingCertConfig(true);
    try {
      await apiRequest(`/faculty/certificates/${certClassId}/config`, {
        method: 'PUT',
        body: JSON.stringify(certConfig)
      });
      await loadCertSection(certClassId);
      notify('Section certificate details saved');
    } catch (err: any) {
      notify(err.message || 'Failed to save section details');
    } finally {
      setSavingCertConfig(false);
    }
  };

  const handlePreviewCertPdf = async (userId?: string, label?: string) => {
    if (!certClassId) return;
    setLoadingPreview(true);
    try {
      const qs = userId ? `?user_id=${encodeURIComponent(userId)}` : '';
      const { blob } = await fetchAuthBlob(`/faculty/certificates/${certClassId}/preview.pdf${qs}`);
      if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl);
      const url = URL.createObjectURL(blob);
      setPreviewTitle(label ? `Certificate Preview · ${label}` : 'Section Certificate PDF Preview');
      setPreviewPdfUrl(url);
    } catch (err: any) {
      notify(err.message || 'Failed to generate preview PDF');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleReleaseCerts = async (userIds: string[]) => {
    if (!certClassId || !userIds.length) return;
    setReleasingCerts(true);
    try {
      const res = await apiRequest<any>(`/faculty/certificates/${certClassId}/release`, {
        method: 'POST',
        body: JSON.stringify({ user_ids: userIds, grade_note: certGradeNote.trim() || undefined })
      });
      await loadCertSection(certClassId);
      notify(`Released semester certificate to ${res.released} student(s)`);
    } catch (err: any) {
      notify(err.message || 'Release failed');
    } finally {
      setReleasingCerts(false);
    }
  };

  const handleWithdrawCerts = async (userIds: string[]) => {
    if (!certClassId || !userIds.length) return;
    if (!confirm(`Withdraw certificate access for ${userIds.length} student(s)?`)) return;
    setReleasingCerts(true);
    try {
      const res = await apiRequest<any>(`/faculty/certificates/${certClassId}/withdraw`, {
        method: 'POST',
        body: JSON.stringify({ user_ids: userIds })
      });
      await loadCertSection(certClassId);
      notify(`Withdrew ${res.withdrawn} certificate(s)`);
    } catch (err: any) {
      notify(err.message || 'Withdraw failed');
    } finally {
      setReleasingCerts(false);
    }
  };

  const filteredPenalties = penalties.filter((p) => {
    const q = penaltySearch.trim().toLowerCase();
    if (!q) return true;
    return (
      String(p.student_name).toLowerCase().includes(q) ||
      String(p.reg_no).toLowerCase().includes(q) ||
      String(p.category).toLowerCase().includes(q) ||
      String(p.reason).toLowerCase().includes(q)
    );
  });

  const certRoster = (certData?.students || []).filter((s: any) => {
    const q = certSearch.trim().toLowerCase();
    if (!q) return true;
    return String(s.name).toLowerCase().includes(q) || String(s.reg_no).toLowerCase().includes(q);
  });

  return (
    <div className="fp-page">
      <Toast message={toast} />

      <PageHeader
        eyebrow="Assessment & Credentials"
        title="Marks & Certificates"
        subtitle="Paste or upload CA1, CA2, and lab tests to compute CA3 & total /50, track private faculty-only penalties, and configure, preview, release, withdraw, or bulk-download semester certificates."
        actions={
          sectionTab === 'marks' && !activeSheetId ? (
            <button type="button" className="fp-btn fp-btn-primary" onClick={openCreateSheetModal}>
              <Plus size={15} /> New Mark Sheet
            </button>
          ) : sectionTab === 'penalties' ? (
            <button type="button" className="fp-btn fp-btn-primary" onClick={openAddPenalty}>
              <Plus size={15} /> Add Penalty
            </button>
          ) : undefined
        }
        kpis={[
          { label: 'Mark Sheets', value: sheetsSummary.total_sheets, meta: `${sheetsSummary.published_sheets} published` },
          { label: 'Graded Entries', value: sheetsSummary.total_graded_rows, meta: 'computed /50', tone: 'accent' },
          { label: 'Private Penalties', value: penaltySummary.active_count, meta: 'faculty-only ledger' },
          { label: 'Released Certs', value: certData?.summary?.released ?? 0, meta: certData?.class?.code || 'selected section', tone: 'green' }
        ]}
      />

      <div style={{ marginBottom: 18 }}>
        <SegmentedControl
          value={sectionTab}
          onChange={(v) => setSectionTab(v as 'marks' | 'penalties' | 'certificates')}
          options={[
            { value: 'marks', label: 'Internal Marks (/50)' },
            { value: 'penalties', label: `Penalties (${penaltySummary.active_count}) · Private` },
            { value: 'certificates', label: 'Semester Certificates' }
          ]}
        />
      </div>

      {/* ================================================================= */}
      {/* TAB 1: INTERNAL MARKS                                             */}
      {/* ================================================================= */}
      {sectionTab === 'marks' && !activeSheetId && (
        <>
          {loadingSheets ? (
            <div className="fp-card" style={{ padding: 32, textAlign: 'center', color: 'var(--fp-muted)' }}>Loading mark sheets…</div>
          ) : !sheets.length ? (
            <EmptyState
              icon={<FileSpreadsheet size={30} />}
              title="No internal mark sheets yet"
              message="Create a section mark sheet, paste or upload CA1, CA2, and Lab Tests to auto-compute CA3 and Total /50, then publish so each student sees only their own marks."
              action={
                <button type="button" className="fp-btn fp-btn-primary" onClick={openCreateSheetModal}>
                  <Plus size={14} /> Create First Mark Sheet
                </button>
              }
            />
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(400px, 1fr))', gap: 16 }}>
              {sheets.map((s) => (
                <article key={s.id} className="fp-card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <span className="fp-pill">{s.class?.code || 'Section'}</span>
                      <span className="fp-pill">{s.subject}</span>
                    </div>
                    <span className={`fp-pill ${s.published ? 'fp-pill-green' : ''}`}>
                      {s.published ? 'Published' : 'Draft'}
                    </span>
                  </div>

                  <div>
                    <h3 style={{ margin: 0, fontSize: 17, cursor: 'pointer' }} onClick={() => setActiveSheetId(s.id)}>
                      {s.title}
                    </h3>
                    <div className="fp-muted-text" style={{ fontSize: 12.5, marginTop: 3 }}>
                      {s.semester} · CA1 (/{s.ca1_max}) + CA2 (/{s.ca2_max}) + Lab (/{s.lab_max}) → CA3 (/{s.ca3_max}) &amp; Total /{s.total_max}
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, padding: '10px 12px', borderRadius: 10, background: '#f8fafc', border: '1px solid #eef2f6', fontSize: 12.5 }}>
                    <div><span style={{ display: 'block', fontSize: 11, color: '#94a3b8' }}>Graded</span><strong>{s.graded_count}</strong></div>
                    <div><span style={{ display: 'block', fontSize: 11, color: '#94a3b8' }}>Class Avg</span><strong>{s.avg_total} / {s.total_max}</strong></div>
                    <div><span style={{ display: 'block', fontSize: 11, color: '#94a3b8' }}>Visibility</span><strong>{s.published ? 'Own Only' : 'Hidden'}</strong></div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 10, borderTop: '1px solid #f1f5f9', marginTop: 'auto', gap: 8 }}>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => setActiveSheetId(s.id)}>
                        Open Sheet
                      </button>
                      <button type="button" className="fp-btn fp-btn-sm" onClick={() => void handleTogglePublishSheet(s)}>
                        {s.published ? <><EyeOff size={13} /> Unpublish</> : <><Globe size={13} /> Publish</>}
                      </button>
                    </div>
                    <button type="button" className="fp-btn fp-btn-sm" title="Delete sheet" onClick={() => void handleDeleteSheet(s.id)}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {/* OPEN MARK SHEET WORKSPACE */}
      {sectionTab === 'marks' && activeSheetId && sheetDetail?.sheet && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="fp-card" style={{ padding: '18px 20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 14, flexWrap: 'wrap' }}>
              <div>
                <button type="button" className="fp-btn fp-btn-sm" style={{ marginBottom: 10 }} onClick={() => { setActiveSheetId(null); setSheetDetail(null); }}>
                  <ArrowLeft size={14} /> Back to Mark Sheets
                </button>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <h2 style={{ margin: 0, fontSize: 20 }}>{sheetDetail.sheet.title}</h2>
                  <span className="fp-pill">{sheetDetail.sheet.class?.code}</span>
                  <span className="fp-pill">{sheetDetail.sheet.subject}</span>
                  <span className={`fp-pill ${sheetDetail.sheet.published ? 'fp-pill-green' : ''}`}>
                    {sheetDetail.sheet.published ? 'Published (Students see own only)' : 'Draft (Hidden)'}
                  </span>
                </div>
                <p className="fp-muted-text" style={{ margin: '6px 0 0', fontSize: 13 }}>
                  Formula: CA1 (/{sheetDetail.sheet.ca1_max}) + CA2 (/{sheetDetail.sheet.ca2_max}) + Lab Tests (/{sheetDetail.sheet.lab_max}) → CA3 (/{sheetDetail.sheet.ca3_max}) and Total /{sheetDetail.sheet.total_max}.
                </p>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="fp-btn fp-btn-sm" onClick={() => setShowImportMarks(true)}>
                  <Upload size={14} /> Paste / Upload CSV or Excel
                </button>
                <button
                  type="button"
                  className="fp-btn fp-btn-sm"
                  onClick={() => void downloadBinary(`/faculty/marks/sheets/${sheetDetail.sheet.id}/export.xls`, `internal-marks-${sheetDetail.sheet.id}.xls`).catch((e) => notify(e.message))}
                >
                  <FileSpreadsheet size={14} /> Export Excel
                </button>
                <button
                  type="button"
                  className={`fp-btn fp-btn-sm ${sheetDetail.sheet.published ? '' : 'fp-btn-primary'}`}
                  onClick={() => void handleTogglePublishSheet(sheetDetail.sheet)}
                >
                  {sheetDetail.sheet.published ? <><EyeOff size={14} /> Unpublish</> : <><Globe size={14} /> Publish Marks</>}
                </button>
              </div>
            </div>
          </div>

          <div className="fp-card" style={{ padding: '18px 20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
              <div>
                <h3 style={{ margin: 0 }}>Student Internal Marks ({sheetDetail.stats.graded_count}/{sheetDetail.stats.total_students} graded)</h3>
                <div className="fp-muted-text" style={{ fontSize: 12.5 }}>
                  Class Average: <b>{sheetDetail.stats.avg_total} / {sheetDetail.sheet.total_max}</b> · Passing (≥50%): <b>{sheetDetail.stats.pass_count}</b>
                </div>
              </div>
              <span className="fp-pill amber" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Lock size={12} /> Penalty column is private to faculty
              </span>
            </div>

            {!(sheetDetail.entries || []).length ? (
              <EmptyState icon={<FileSpreadsheet size={26} />} title="No students in this section" message="Add students to this section first to record internal marks." />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="fp-table">
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>CA1 (/{sheetDetail.sheet.ca1_max})</th>
                      <th>CA2 (/{sheetDetail.sheet.ca2_max})</th>
                      <th>Lab Tests (/{sheetDetail.sheet.lab_max})</th>
                      <th>CA3 (/{sheetDetail.sheet.ca3_max})</th>
                      <th>Total (/{sheetDetail.sheet.total_max})</th>
                      <th>Private Penalty</th>
                      <th>Remarks</th>
                      <th>Save</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sheetDetail.entries.map((e: any) => {
                      const d = rowDrafts[e.user_id] || { ca1: '', ca2: '', lab_tests: '', remarks: '' };
                      const live = previewComputeRow(d.ca1, d.ca2, d.lab_tests, sheetDetail.sheet);
                      const netTotal = live.total !== null ? Math.max(0, Math.round((live.total - Number(e.penalty_points || 0)) * 10) / 10) : null;
                      return (
                        <tr key={e.user_id}>
                          <td>
                            <strong>{e.name}</strong>
                            <div className="fp-muted-text" style={{ fontSize: 11.5 }}>{e.reg_no}</div>
                          </td>
                          <td>
                            <input
                              type="number"
                              step="0.5"
                              min={0}
                              max={sheetDetail.sheet.ca1_max}
                              style={{ width: 72, height: 32, padding: '0 8px', borderRadius: 6, border: '1px solid #d4d4d8' }}
                              value={d.ca1}
                              onChange={(ev) => setRowDrafts((p) => ({ ...p, [e.user_id]: { ...d, ca1: ev.target.value } }))}
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              step="0.5"
                              min={0}
                              max={sheetDetail.sheet.ca2_max}
                              style={{ width: 72, height: 32, padding: '0 8px', borderRadius: 6, border: '1px solid #d4d4d8' }}
                              value={d.ca2}
                              onChange={(ev) => setRowDrafts((p) => ({ ...p, [e.user_id]: { ...d, ca2: ev.target.value } }))}
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              step="0.5"
                              min={0}
                              max={sheetDetail.sheet.lab_max}
                              style={{ width: 78, height: 32, padding: '0 8px', borderRadius: 6, border: '1px solid #d4d4d8' }}
                              value={d.lab_tests}
                              onChange={(ev) => setRowDrafts((p) => ({ ...p, [e.user_id]: { ...d, lab_tests: ev.target.value } }))}
                            />
                          </td>
                          <td>
                            <span className="fp-pill">{live.ca3 !== null ? live.ca3 : '—'}</span>
                          </td>
                          <td>
                            <strong style={{ fontSize: 14 }}>{live.total !== null ? `${live.total} / ${sheetDetail.sheet.total_max}` : '—'}</strong>
                          </td>
                          <td>
                            {e.penalty_points > 0 ? (
                              <div>
                                <span className="fp-pill red">−{e.penalty_points}</span>
                                {netTotal !== null && (
                                  <div className="fp-muted-text" style={{ fontSize: 11 }}>Net: {netTotal}</div>
                                )}
                              </div>
                            ) : (
                              <span className="fp-muted-text" style={{ fontSize: 12 }}>None</span>
                            )}
                          </td>
                          <td>
                            <input
                              placeholder="Optional remarks"
                              style={{ width: 135, height: 32, padding: '0 8px', borderRadius: 6, border: '1px solid #d4d4d8' }}
                              value={d.remarks}
                              onChange={(ev) => setRowDrafts((p) => ({ ...p, [e.user_id]: { ...d, remarks: ev.target.value } }))}
                            />
                          </td>
                          <td>
                            <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => void handleSaveMarkRow(e.user_id)}>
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
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: PENALTIES (PRIVATE TO FACULTY)                             */}
      {/* ================================================================= */}
      {sectionTab === 'penalties' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Alert kind="error">
            <b>Private Faculty Ledger:</b> Penalties recorded or edited here are strictly faculty-only. Students <b>never</b> see penalties anywhere in the Student Portal or API responses.
          </Alert>

          <div className="fp-card" style={{ padding: '18px 20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, gap: 10, flexWrap: 'wrap' }}>
              <SearchInput value={penaltySearch} onChange={setPenaltySearch} placeholder="Search student, reg no, category, or reason..." />
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="fp-pill">{filteredPenalties.length} record(s)</span>
                <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" onClick={openAddPenalty}>
                  <Plus size={14} /> Add Penalty
                </button>
              </div>
            </div>

            {!filteredPenalties.length ? (
              <EmptyState
                icon={<ShieldAlert size={28} />}
                title="No penalties recorded"
                message="Add private penalties for plagiarism, misconduct, or late submissions. Students never see them."
                action={<button type="button" className="fp-btn fp-btn-primary" onClick={openAddPenalty}><Plus size={14} /> Add First Penalty</button>}
              />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="fp-table">
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>Category</th>
                      <th>Deduction</th>
                      <th>Reason &amp; Internal Note</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPenalties.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <strong>{p.student_name}</strong>
                          <div className="fp-muted-text" style={{ fontSize: 11.5 }}>{p.reg_no} {p.class_code ? `· ${p.class_code}` : ''}</div>
                        </td>
                        <td><span className="fp-pill">{p.category}</span></td>
                        <td><span className="fp-pill red">−{p.points} pts</span></td>
                        <td style={{ maxWidth: 340 }}>
                          <div style={{ fontSize: 13 }}>{p.reason}</div>
                          {p.note && <div className="fp-muted-text" style={{ fontSize: 11.5, marginTop: 2 }}>Note: {p.note}</div>}
                        </td>
                        <td>
                          <span className={`fp-pill ${p.active ? 'amber' : ''}`}>{p.active ? 'Active' : 'Archived'}</span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button type="button" className="fp-btn fp-btn-sm" onClick={() => openEditPenalty(p)}>
                              <Pencil size={13} /> Edit
                            </button>
                            <button type="button" className="fp-btn fp-btn-sm" title="Delete penalty" onClick={() => void handleDeletePenalty(p.id)}>
                              <Trash2 size={13} />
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

      {/* ================================================================= */}
      {/* TAB 3: SEMESTER CERTIFICATES                                      */}
      {/* ================================================================= */}
      {sectionTab === 'certificates' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {!classes.length ? (
            <EmptyState icon={<Award size={28} />} title="No sections found" message="Create a section first to configure and release semester certificates." />
          ) : (
            <>
              <div className="fp-card" style={{ padding: '14px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <label style={{ fontSize: 13, fontWeight: 600, color: '#334155' }}>Section:</label>
                  <select
                    className="fp-select"
                    style={{ minWidth: 240 }}
                    value={certClassId}
                    onChange={(e) => setCertClassId(e.target.value)}
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={String(c.id)}>{c.code} · {c.name}</option>
                    ))}
                  </select>
                  {certData?.summary && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <span className="fp-pill fp-pill-green">{certData.summary.released} Released</span>
                      <span className="fp-pill">{certData.summary.pending} Pending</span>
                      {certData.summary.withdrawn > 0 && <span className="fp-pill amber">{certData.summary.withdrawn} Withdrawn</span>}
                    </div>
                  )}
                </div>

                <SegmentedControl
                  value={certSubTab}
                  onChange={(v) => setCertSubTab(v as 'config' | 'release')}
                  options={[
                    { value: 'config', label: '1. Section Details & Preview' },
                    { value: 'release', label: `2. Release / Withdraw (${certData?.summary?.released ?? 0})` }
                  ]}
                />
              </div>

              {/* SUB-TAB 1: FILL SECTION DETAILS ONCE & PREVIEW PDF */}
              {certSubTab === 'config' && certConfig && (
                <form className="fp-card fp-form" style={{ padding: '20px 22px', gap: 16 }} onSubmit={handleSaveCertConfig}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <h3 style={{ margin: 0 }}>Section Certificate Setup (Fill Once)</h3>
                      <p className="fp-muted-text" style={{ margin: '2px 0 0', fontSize: 13 }}>
                        Saved for <b>{certData?.class?.code}</b> and reused for every student certificate in this section.
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="fp-btn fp-btn-secondary fp-btn-sm"
                        disabled={loadingPreview}
                        onClick={() => void handlePreviewCertPdf()}
                      >
                        <Eye size={14} /> {loadingPreview ? 'Generating…' : 'Preview PDF'}
                      </button>
                      <button type="submit" className="fp-btn fp-btn-primary fp-btn-sm" disabled={savingCertConfig}>
                        <Save size={14} /> {savingCertConfig ? 'Saving…' : 'Save Section Details'}
                      </button>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                    <Field label="Institution Name">
                      <input className="fp-input" required value={certConfig.institution_name || ''} onChange={(e) => setCertConfig({ ...certConfig, institution_name: e.target.value })} />
                    </Field>
                    <Field label="Department">
                      <input className="fp-input" required value={certConfig.department || ''} onChange={(e) => setCertConfig({ ...certConfig, department: e.target.value })} />
                    </Field>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr 0.7fr', gap: 14 }}>
                    <Field label="Certificate Title">
                      <input className="fp-input" required value={certConfig.certificate_title || ''} onChange={(e) => setCertConfig({ ...certConfig, certificate_title: e.target.value })} />
                    </Field>
                    <Field label="Course / Program Title">
                      <input className="fp-input" required value={certConfig.course_title || ''} onChange={(e) => setCertConfig({ ...certConfig, course_title: e.target.value })} />
                    </Field>
                    <Field label="Issue Date">
                      <input className="fp-input" type="date" value={certConfig.issue_date || ''} onChange={(e) => setCertConfig({ ...certConfig, issue_date: e.target.value })} />
                    </Field>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                    <Field label="Semester Label">
                      <input className="fp-input" required value={certConfig.semester_label || ''} onChange={(e) => setCertConfig({ ...certConfig, semester_label: e.target.value })} />
                    </Field>
                    <Field label="Academic Year">
                      <input className="fp-input" required value={certConfig.academic_year || ''} onChange={(e) => setCertConfig({ ...certConfig, academic_year: e.target.value })} />
                    </Field>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 12 }}>
                    <Field label="Left Signatory Name">
                      <input className="fp-input" value={certConfig.signatory_1_name || ''} onChange={(e) => setCertConfig({ ...certConfig, signatory_1_name: e.target.value })} />
                    </Field>
                    <Field label="Left Signatory Title">
                      <input className="fp-input" value={certConfig.signatory_1_title || ''} onChange={(e) => setCertConfig({ ...certConfig, signatory_1_title: e.target.value })} />
                    </Field>
                    <Field label="Right Signatory Name">
                      <input className="fp-input" value={certConfig.signatory_2_name || ''} onChange={(e) => setCertConfig({ ...certConfig, signatory_2_name: e.target.value })} />
                    </Field>
                    <Field label="Right Signatory Title">
                      <input className="fp-input" value={certConfig.signatory_2_title || ''} onChange={(e) => setCertConfig({ ...certConfig, signatory_2_title: e.target.value })} />
                    </Field>
                  </div>

                  <Field
                    label="Certificate Body Template"
                    right={<span className="fp-muted-text" style={{ fontSize: 11.5 }}>Variables: {'{student_name}'}, {'{reg_no}'}, {'{section}'}, {'{course_title}'}, {'{semester_label}'}</span>}
                  >
                    <textarea
                      rows={3}
                      value={certConfig.body_template || ''}
                      onChange={(e) => setCertConfig({ ...certConfig, body_template: e.target.value })}
                    />
                  </Field>
                </form>
              )}

              {/* SUB-TAB 2: RELEASE TO CHOSEN STUDENTS, WITHDRAW, DOWNLOAD ALL PDF / ZIP */}
              {certSubTab === 'release' && (
                <div className="fp-card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <SearchInput value={certSearch} onChange={setCertSearch} placeholder="Search students in section..." />
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="fp-btn fp-btn-sm"
                        disabled={loadingPreview}
                        onClick={() => void handlePreviewCertPdf()}
                      >
                        <Eye size={14} /> Preview PDF
                      </button>
                      <button
                        type="button"
                        className="fp-btn fp-btn-sm"
                        disabled={!certData?.summary?.released}
                        onClick={() => void downloadBinary(`/faculty/certificates/${certClassId}/download-all.pdf`, `certificates-${certData?.class?.code}-all.pdf`).catch((e) => notify(e.message))}
                      >
                        <FileDown size={14} /> Download All (PDF)
                      </button>
                      <button
                        type="button"
                        className="fp-btn fp-btn-primary fp-btn-sm"
                        disabled={!certData?.summary?.released}
                        onClick={() => void downloadBinary(`/faculty/certificates/${certClassId}/download-all.zip`, `certificates-${certData?.class?.code}-all.zip`).catch((e) => notify(e.message))}
                      >
                        <FileArchive size={14} /> Download All (ZIP)
                      </button>
                    </div>
                  </div>

                  {/* Selection & Bulk Release / Withdraw toolbar */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 14px', borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <button type="button" className="fp-btn fp-btn-sm" onClick={() => setSelectedCertUsers(certRoster.map((s: any) => s.user_id))}>
                        Select All
                      </button>
                      <button
                        type="button"
                        className="fp-btn fp-btn-sm"
                        onClick={() => setSelectedCertUsers(certRoster.filter((s: any) => s.status !== 'released').map((s: any) => s.user_id))}
                      >
                        Select Unreleased
                      </button>
                      {selectedCertUsers.length > 0 && (
                        <button type="button" className="fp-btn fp-btn-sm" onClick={() => setSelectedCertUsers([])}>
                          Clear ({selectedCertUsers.length})
                        </button>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <input
                        className="fp-input"
                        style={{ width: 200, height: 34 }}
                        placeholder="Optional note (e.g. Distinction)"
                        value={certGradeNote}
                        onChange={(e) => setCertGradeNote(e.target.value)}
                      />
                      <button
                        type="button"
                        className="fp-btn fp-btn-primary fp-btn-sm"
                        disabled={!selectedCertUsers.length || releasingCerts}
                        onClick={() => void handleReleaseCerts(selectedCertUsers)}
                      >
                        <CheckCircle2 size={14} /> Release ({selectedCertUsers.length})
                      </button>
                      <button
                        type="button"
                        className="fp-btn fp-btn-sm"
                        disabled={!selectedCertUsers.length || releasingCerts}
                        onClick={() => void handleWithdrawCerts(selectedCertUsers)}
                      >
                        <RotateCcw size={14} /> Withdraw ({selectedCertUsers.length})
                      </button>
                    </div>
                  </div>

                  {!certRoster.length ? (
                    <EmptyState icon={<Award size={26} />} title="No students in this section" message="Add students to this section to issue semester certificates." />
                  ) : (
                    <div style={{ overflowX: 'auto' }}>
                      <table className="fp-table">
                        <thead>
                          <tr>
                            <th style={{ width: 38 }}>
                              <input
                                type="checkbox"
                                checked={certRoster.length > 0 && selectedCertUsers.length === certRoster.length}
                                onChange={(e) => setSelectedCertUsers(e.target.checked ? certRoster.map((s: any) => s.user_id) : [])}
                              />
                            </th>
                            <th>Student</th>
                            <th>Status</th>
                            <th>Certificate No</th>
                            <th>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {certRoster.map((s: any) => {
                            const checked = selectedCertUsers.includes(s.user_id);
                            return (
                              <tr key={s.user_id}>
                                <td>
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      setSelectedCertUsers(checked ? selectedCertUsers.filter((id) => id !== s.user_id) : [...selectedCertUsers, s.user_id])
                                    }
                                  />
                                </td>
                                <td>
                                  <strong>{s.name}</strong>
                                  <div className="fp-muted-text" style={{ fontSize: 11.5 }}>{s.reg_no}</div>
                                </td>
                                <td>
                                  {s.status === 'released' && <span className="fp-pill fp-pill-green">Released</span>}
                                  {s.status === 'withdrawn' && <span className="fp-pill amber">Withdrawn</span>}
                                  {s.status === 'not_released' && <span className="fp-pill">Not Released</span>}
                                </td>
                                <td>
                                  <span className="fp-mono" style={{ fontSize: 12 }}>{s.certificate_no || '—'}</span>
                                </td>
                                <td>
                                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                    <button type="button" className="fp-btn fp-btn-sm" onClick={() => void handlePreviewCertPdf(s.user_id, s.name)}>
                                      <Eye size={13} /> Preview
                                    </button>
                                    {s.status === 'released' ? (
                                      <>
                                        <button
                                          type="button"
                                          className="fp-btn fp-btn-sm"
                                          onClick={() => void downloadBinary(`/faculty/certificates/${certClassId}/students/${s.user_id}.pdf`, `certificate-${s.reg_no}.pdf`).catch((e) => notify(e.message))}
                                        >
                                          <FileDown size={13} /> PDF
                                        </button>
                                        <button type="button" className="fp-btn fp-btn-sm" onClick={() => void handleWithdrawCerts([s.user_id])}>
                                          <RotateCcw size={13} /> Withdraw
                                        </button>
                                      </>
                                    ) : (
                                      <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => void handleReleaseCerts([s.user_id])}>
                                        <CheckCircle2 size={13} /> Release
                                      </button>
                                    )}
                                  </div>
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
            </>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* MODALS                                                            */}
      {/* ================================================================= */}
      {showCreateSheet && (
        <Modal wide title="Create Internal Mark Sheet" subtitle="Configure max scores for CA1, CA2, and Lab Tests to compute CA3 and Total /50." onClose={() => setShowCreateSheet(false)}>
          <form className="fp-form" style={{ gap: 15 }} onSubmit={handleCreateSheet}>
            <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: 14 }}>
              <Field label="Mark Sheet Title *">
                <input className="fp-input" required placeholder="e.g. DSA Internal Marks · Sem IV" value={sheetForm.title} onChange={(e) => setSheetForm({ ...sheetForm, title: e.target.value })} />
              </Field>
              <Field label="Subject">
                <input className="fp-input" placeholder="e.g. Data Structures" value={sheetForm.subject} onChange={(e) => setSheetForm({ ...sheetForm, subject: e.target.value })} />
              </Field>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              <Field label="Section *">
                <select className="fp-select" required value={sheetForm.class_id} onChange={(e) => setSheetForm({ ...sheetForm, class_id: e.target.value })}>
                  <option value="">Select section...</option>
                  {classes.map((c) => <option key={c.id} value={String(c.id)}>{c.code} · {c.name}</option>)}
                </select>
              </Field>
              <Field label="Semester">
                <input className="fp-input" value={sheetForm.semester} onChange={(e) => setSheetForm({ ...sheetForm, semester: e.target.value })} />
              </Field>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 10 }}>
              <Field label="CA1 Max">
                <input className="fp-input" type="number" min={1} max={100} value={sheetForm.ca1_max} onChange={(e) => setSheetForm({ ...sheetForm, ca1_max: Number(e.target.value) })} />
              </Field>
              <Field label="CA2 Max">
                <input className="fp-input" type="number" min={1} max={100} value={sheetForm.ca2_max} onChange={(e) => setSheetForm({ ...sheetForm, ca2_max: Number(e.target.value) })} />
              </Field>
              <Field label="Lab Max">
                <input className="fp-input" type="number" min={1} max={100} value={sheetForm.lab_max} onChange={(e) => setSheetForm({ ...sheetForm, lab_max: Number(e.target.value) })} />
              </Field>
              <Field label="CA3 Max">
                <input className="fp-input" type="number" min={1} max={50} value={sheetForm.ca3_max} onChange={(e) => setSheetForm({ ...sheetForm, ca3_max: Number(e.target.value) })} />
              </Field>
              <Field label="Total Max">
                <input className="fp-input" type="number" min={10} max={100} value={sheetForm.total_max} onChange={(e) => setSheetForm({ ...sheetForm, total_max: Number(e.target.value) })} />
              </Field>
            </div>

            <Alert kind="success">
              Lab Tests automatically scale into <b>CA3 (/{sheetForm.ca3_max})</b>, and CA1 + CA2 + CA3 compute <b>Total /{sheetForm.total_max}</b>. Sheets start as Draft until you click <b>Publish</b>.
            </Alert>

            <div className="fp-modal-foot">
              <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setShowCreateSheet(false)}>Cancel</button>
              <button type="submit" className="fp-btn fp-btn-primary" disabled={creatingSheet}>
                <Plus size={14} /> {creatingSheet ? 'Creating…' : 'Create Mark Sheet'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {showImportMarks && (
        <Modal wide title="Paste or Upload CA1, CA2 & Lab Tests" subtitle="Paste rows directly from Excel/Google Sheets or upload a .csv / .xls file. CA3 and Total /50 are calculated automatically." onClose={() => setShowImportMarks(false)}>
          <form className="fp-form" style={{ gap: 14 }} onSubmit={handleSubmitImportMarks}>
            <Field label="Upload CSV or Excel (.xls) File">
              <input type="file" accept=".csv,.xls,.xml,.tsv,.txt" onChange={handleImportMarksFile} />
            </Field>
            <Field label="Or Paste Table Data (RegNo, CA1, CA2, Lab Tests)">
              <textarea rows={8} className="fp-mono" required value={importText} onChange={(e) => setImportText(e.target.value)} />
            </Field>
            <div className="fp-modal-foot">
              <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setShowImportMarks(false)}>Cancel</button>
              <button type="submit" className="fp-btn fp-btn-primary" disabled={importingMarks}>
                <Upload size={14} /> {importingMarks ? 'Importing…' : 'Import & Compute CA3 / Total'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {showPenaltyModal && (
        <Modal
          title={editingPenaltyId ? 'Edit Private Penalty' : 'Add Private Penalty'}
          subtitle="Strictly faculty-only. Students never see this penalty anywhere."
          onClose={() => setShowPenaltyModal(false)}
        >
          <form className="fp-form" style={{ gap: 14 }} onSubmit={handleSavePenalty}>
            {!editingPenaltyId && (
              <Field label="Student *">
                <select className="fp-select" required value={penaltyForm.user_id} onChange={(e) => setPenaltyForm({ ...penaltyForm, user_id: e.target.value })}>
                  <option value="">Select student...</option>
                  {penaltyStudents.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.reg_no}) {s.class_code ? `· ${s.class_code}` : ''}</option>
                  ))}
                </select>
              </Field>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: 12 }}>
              <Field label="Category">
                <select className="fp-select" value={penaltyForm.category} onChange={(e) => setPenaltyForm({ ...penaltyForm, category: e.target.value })}>
                  {PENALTY_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </Field>
              <Field label="Points Deducted">
                <input className="fp-input" type="number" step="0.5" min={0} max={50} value={penaltyForm.points} onChange={(e) => setPenaltyForm({ ...penaltyForm, points: Number(e.target.value) })} />
              </Field>
            </div>

            <Field label="Reason *">
              <textarea rows={2} required placeholder="Describe why this penalty is recorded..." value={penaltyForm.reason} onChange={(e) => setPenaltyForm({ ...penaltyForm, reason: e.target.value })} />
            </Field>

            <Field label="Internal Faculty Note (optional)">
              <input className="fp-input" placeholder="Private follow-up memo..." value={penaltyForm.note} onChange={(e) => setPenaltyForm({ ...penaltyForm, note: e.target.value })} />
            </Field>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13.5, cursor: 'pointer' }}>
              <input type="checkbox" style={{ width: 16, height: 16, margin: 0 }} checked={penaltyForm.active} onChange={(e) => setPenaltyForm({ ...penaltyForm, active: e.target.checked })} />
              Active penalty (included in faculty-only net total calculation)
            </label>

            <div className="fp-modal-foot">
              <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setShowPenaltyModal(false)}>Cancel</button>
              <button type="submit" className="fp-btn fp-btn-primary" disabled={savingPenalty}>
                <Save size={14} /> {savingPenalty ? 'Saving…' : editingPenaltyId ? 'Save Changes' : 'Add Penalty'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {previewPdfUrl && (
        <Modal wide title={previewTitle} subtitle="Live A4 landscape PDF generated from your section certificate configuration." onClose={() => setPreviewPdfUrl(null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <iframe
              src={previewPdfUrl}
              title="Certificate PDF Preview"
              style={{ width: '100%', height: 500, border: '1px solid #e2e8f0', borderRadius: 10, background: '#f8fafc' }}
            />
            <div className="fp-modal-foot">
              <a className="fp-btn fp-btn-secondary" href={previewPdfUrl} target="_blank" rel="noreferrer">
                <ExternalLink size={14} /> Open in New Tab
              </a>
              <a className="fp-btn fp-btn-primary" href={previewPdfUrl} download={`certificate-preview-${certData?.class?.code || 'section'}.pdf`}>
                <FileDown size={14} /> Download Preview PDF
              </a>
              <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setPreviewPdfUrl(null)}>Close</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
