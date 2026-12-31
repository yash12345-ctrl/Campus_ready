import React, { useEffect, useState, useCallback } from 'react';
import './ExamTab.css';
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
import { QuestionPaperBuilder, CustomPaperQuestion } from './QuestionPaperBuilder';
import {
  Plus,
  Eye,
  Edit3,
  Trash2,
  Clock,
  ShieldCheck,
  Lock,
  Play,
  Square,
  RotateCcw,
  FileDown,
  FileArchive,
  FileSpreadsheet,
  Activity,
  Camera,
  Video,
  Download,
  Mic,
  Monitor,
  Laptop,
  Network,
  LogOut,
  Bug,
  Layers,
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
  Save,
  Sliders,
  Upload
} from 'lucide-react';

interface ExamTabProps {
  user: User;
  classes: any[];
  selectedClassId: string;
  onMonitorExam: (examId: number) => void;
}

const API_BASE = '/api';

const SAMPLE_DEBUG_TEMPLATE = `=== TITLE: Fix Off-by-One Sum ===
LANG: c
STATEMENT: Fix the loop so it computes the sum of numbers from 1 to N inclusive.
HINT: Loop condition uses < instead of <=
VIVA: Why did the original loop miss the last element N?
BUGGY_CODE:
#include <stdio.h>
int main() {
  int n, sum = 0;
  scanf("%d", &n);
  for (int i = 1; i < n; i++) sum += i;
  printf("%d\\n", sum);
  return 0;
}
TEST_IN: 5
TEST_OUT: 15
TEST_IN: 1
TEST_OUT: 1`;

async function downloadBinary(path: string, fallbackName: string) {
  const token = getToken();
  const res = await fetch(`${API_BASE}${path}`, {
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

function toDatetimeLocal(iso?: string) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function defaultWindow() {
  const now = new Date();
  const later = new Date(now.getTime() + 3 * 3600_000);
  return { opens: toDatetimeLocal(now.toISOString()), closes: toDatetimeLocal(later.toISOString()) };
}

function formatShortDate(iso?: string) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

const MODE_LABEL: Record<string, string> = {
  standard: 'Standard Exam',
  company_pattern: 'Company Pattern',
  debug_viva: 'Debug + Viva'
};

export const ExamTab: React.FC<ExamTabProps> = ({
  user,
  classes,
  selectedClassId,
  onMonitorExam
}) => {
  const [topView, setTopView] = useState<'exams' | 'login'>('exams');
  const [exams, setExams] = useState<any[]>([]);
  const [summary, setSummary] = useState({ total: 0, live: 0, draft: 0, writing_now: 0 });
  const [modeFilter, setModeFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ msg: string; tone?: 'ok' | 'err' } | null>(null);

  // Selected exam workspace
  const [activeExamId, setActiveExamId] = useState<number | null>(null);
  const [examDetail, setExamDetail] = useState<any | null>(null);
  const [detailTab, setDetailTab] = useState<'results' | 'attention' | 'debug_viva'>('results');
  const [resultsData, setResultsData] = useState<any | null>(null);
  const [attentionData, setAttentionData] = useState<any | null>(null);
  const [overrideTarget, setOverrideTarget] = useState<any | null>(null);
  const [overrideVal, setOverrideVal] = useState('');
  const [overrideNote, setOverrideNote] = useState('');
  const [recordingModal, setRecordingModal] = useState<any | null>(null);

  // Debug + Viva drafts & import modal
  const [vivaDrafts, setVivaDrafts] = useState<Record<number, { viva_score: string; grace_status: string; viva_notes: string }>>({});
  const [showDebugImport, setShowDebugImport] = useState(false);
  const [debugImportText, setDebugImportText] = useState(SAMPLE_DEBUG_TEMPLATE);
  const [importingDebug, setImportingDebug] = useState(false);

  // Retest modal
  const [retestTarget, setRetestTarget] = useState<any | null>(null);
  const [retestTitle, setRetestTitle] = useState('');
  const [retestOpens, setRetestOpens] = useState('');
  const [retestCloses, setRetestCloses] = useState('');
  const [retestMins, setRetestMins] = useState(30);
  const [retestCode, setRetestCode] = useState('');

  // Create / Edit exam modal
  const [showEditor, setShowEditor] = useState(false);
  const [editingExamId, setEditingExamId] = useState<number | null>(null);
  const [editorTab, setEditorTab] = useState<'basics' | 'pattern' | 'proctoring'>('basics');
  const [saving, setSaving] = useState(false);

  const [formTitle, setFormTitle] = useState('');
  const [formInstructions, setFormInstructions] = useState('');
  const [formMode, setFormMode] = useState<'standard' | 'company_pattern' | 'debug_viva'>('standard');
  const [formClassId, setFormClassId] = useState('');
  const [formOpensAt, setFormOpensAt] = useState('');
  const [formClosesAt, setFormClosesAt] = useState('');
  const [formDuration, setFormDuration] = useState(45);
  const [formAccessCode, setFormAccessCode] = useState('');
  const [formPublished, setFormPublished] = useState(true);
  const [formLanguages, setFormLanguages] = useState<string[]>(['c', 'cpp', 'java', 'python']);
  const [formHideTestCounts, setFormHideTestCounts] = useState(false);

  // Standard / Question Paper / Blueprint / Debug fields
  const [formPaperMode, setFormPaperMode] = useState<'custom' | 'random'>('custom');
  const [formPaperOrder, setFormPaperOrder] = useState<string[]>([]);
  const [formCustomQuestions, setFormCustomQuestions] = useState<CustomPaperQuestion[]>([]);
  const [formShuffleQuestions, setFormShuffleQuestions] = useState(false);
  const [formMcqCount, setFormMcqCount] = useState(5);
  const [formCodeCount, setFormCodeCount] = useState(2);
  const [formMcqMark, setFormMcqMark] = useState(1);
  const [formCodeMark, setFormCodeMark] = useState(5);
  const [formBlueprint, setFormBlueprint] = useState<Array<{ topic: string; count: number; level: string }>>([
    { topic: 'arrays', count: 3, level: '' },
    { topic: 'pointers', count: 2, level: '' }
  ]);
  const [formPartBCount, setFormPartBCount] = useState(2);
  const [formDebugText, setFormDebugText] = useState(SAMPLE_DEBUG_TEMPLATE);
  const [formDebugPerStudent, setFormDebugPerStudent] = useState(2);
  const [formMaxViva, setFormMaxViva] = useState(10);

  // Proctoring rules (Camera video is enabled by default for protected exams)
  const [procCamera, setProcCamera] = useState(true);
  const [procMic, setProcMic] = useState(false);
  const [procFullscreen, setProcFullscreen] = useState(true);
  const [procSecondScreen, setProcSecondScreen] = useState(true);
  const [procChromeEdge, setProcChromeEdge] = useState(false);
  const [procMouseLimit, setProcMouseLimit] = useState(0);
  const [procPhoneLimit, setProcPhoneLimit] = useState(0);
  const [procNoCopyPaste, setProcNoCopyPaste] = useState(true);
  const [procMaxViolations, setProcMaxViolations] = useState(3);
  const [procAllowedIps, setProcAllowedIps] = useState('');

  // Login control state
  const [sessions, setSessions] = useState<any[]>([]);
  const [sessionSummary, setSessionSummary] = useState({ total: 0, active: 0, revoked: 0 });
  const [sessionSearch, setSessionSearch] = useState('');
  const [netPolicy, setNetPolicy] = useState<{ restrict_to_lab: boolean; allowed_ips: string; note: string }>({
    restrict_to_lab: false,
    allowed_ips: '',
    note: ''
  });
  const [savingPolicy, setSavingPolicy] = useState(false);

  const notify = (msg: string, tone: 'ok' | 'err' = 'ok') => {
    setToast({ msg, tone });
    window.setTimeout(() => setToast(null), 3200);
  };

  const loadExams = useCallback(async () => {
    try {
      setLoading(true);
      const q = selectedClassId !== 'all' ? `?class_id=${selectedClassId}` : '';
      const data = await apiRequest<any>(`/faculty/exams${q}`);
      setExams(data.exams || []);
      if (data.summary) setSummary(data.summary);
    } catch (err: any) {
      notify(err.message || 'Failed to load exams', 'err');
    } finally {
      setLoading(false);
    }
  }, [selectedClassId]);

  const loadLoginControl = useCallback(async () => {
    try {
      const q = selectedClassId !== 'all' ? `?class_id=${selectedClassId}` : '';
      const [sessRes, netRes] = await Promise.all([
        apiRequest<any>(`/faculty/login-control/sessions${q}`),
        apiRequest<any>(`/faculty/login-control/network${q}`)
      ]);
      setSessions(sessRes.sessions || []);
      if (sessRes.summary) setSessionSummary(sessRes.summary);
      setNetPolicy({
        restrict_to_lab: Boolean(netRes.restrict_to_lab),
        allowed_ips: Array.isArray(netRes.allowed_ips) ? netRes.allowed_ips.join(', ') : '',
        note: netRes.note || ''
      });
    } catch (err: any) {
      notify(err.message || 'Failed to load login control', 'err');
    }
  }, [selectedClassId]);

  const loadWorkspace = useCallback(async (id: number) => {
    try {
      const [det, res, att] = await Promise.all([
        apiRequest<any>(`/faculty/exams/${id}`),
        apiRequest<any>(`/faculty/exams/${id}/results`),
        apiRequest<any>(`/faculty/exams/${id}/attention`)
      ]);
      setExamDetail(det.exam);
      setResultsData(res);
      setAttentionData(att);
      const drafts: Record<number, { viva_score: string; grace_status: string; viva_notes: string }> = {};
      for (const r of res.results || []) {
        drafts[r.attempt_id] = {
          viva_score: r.viva_score !== null && r.viva_score !== undefined ? String(r.viva_score) : '',
          grace_status: r.grace_status || '0',
          viva_notes: r.viva_notes || ''
        };
      }
      setVivaDrafts(drafts);
    } catch (err: any) {
      notify(err.message || 'Failed to load exam details', 'err');
    }
  }, []);

  useEffect(() => {
    void loadExams();
  }, [loadExams]);

  useEffect(() => {
    if (topView === 'login') void loadLoginControl();
  }, [topView, loadLoginControl]);

  useEffect(() => {
    if (activeExamId) void loadWorkspace(activeExamId);
  }, [activeExamId, loadWorkspace]);

  const openCreateModal = () => {
    const win = defaultWindow();
    setEditingExamId(null);
    setEditorTab('basics');
    setFormTitle('');
    setFormInstructions('');
    setFormMode('standard');
    setFormClassId(selectedClassId !== 'all' ? selectedClassId : classes[0]?.id ? String(classes[0].id) : '');
    setFormOpensAt(win.opens);
    setFormClosesAt(win.closes);
    setFormDuration(45);
    setFormAccessCode('');
    setFormPublished(true);
    setFormLanguages(['c', 'cpp', 'java', 'python']);
    setFormHideTestCounts(false);
    setFormPaperMode('custom');
    setFormPaperOrder([]);
    setFormCustomQuestions([]);
    setFormShuffleQuestions(false);
    setFormMcqCount(5);
    setFormCodeCount(2);
    setFormMcqMark(1);
    setFormCodeMark(5);
    setFormBlueprint([
      { topic: 'arrays', count: 3, level: '' },
      { topic: 'pointers', count: 2, level: '' }
    ]);
    setFormPartBCount(2);
    setFormDebugText(SAMPLE_DEBUG_TEMPLATE);
    setFormDebugPerStudent(2);
    setFormMaxViva(10);
    setProcCamera(true);
    setProcMic(false);
    setProcFullscreen(true);
    setProcSecondScreen(true);
    setProcChromeEdge(false);
    setProcMouseLimit(0);
    setProcPhoneLimit(0);
    setProcNoCopyPaste(true);
    setProcMaxViolations(3);
    setProcAllowedIps('');
    setShowEditor(true);
  };

  const openEditModal = (ex: any) => {
    const cfg = ex.config || {};
    const p = ex.proctoring || cfg.proctoring || {};
    setEditingExamId(ex.id);
    setEditorTab('basics');
    setFormTitle(ex.title || '');
    setFormInstructions(ex.instructions || '');
    setFormMode(ex.mode || cfg.mode || 'standard');
    setFormClassId(ex.class_id ? String(ex.class_id) : '');
    setFormOpensAt(toDatetimeLocal(ex.opens_at));
    setFormClosesAt(toDatetimeLocal(ex.closes_at));
    setFormDuration(ex.duration_min || 30);
    setFormAccessCode(ex.accessCode || cfg.accessCode || '');
    setFormPublished(ex.published !== false);
    setFormLanguages(ex.languages || cfg.languages || ['c', 'cpp', 'java', 'python']);
    setFormHideTestCounts(Boolean(ex.hideTestCounts ?? cfg.hideTestCounts));
    const existingCustom: CustomPaperQuestion[] = Array.isArray(cfg.customQuestions) ? cfg.customQuestions : [];
    const existingOrder: string[] = Array.isArray(cfg.paperOrder) && cfg.paperOrder.length
      ? cfg.paperOrder.map(String)
      : [...(Array.isArray(cfg.questionIds) ? cfg.questionIds.map(String) : []), ...existingCustom.map((q) => q.id)];
    setFormCustomQuestions(existingCustom);
    setFormPaperOrder(existingOrder);
    setFormPaperMode(cfg.paperMode === 'custom' || existingOrder.length > 0 ? 'custom' : 'random');
    setFormShuffleQuestions(Boolean(cfg.shuffleQuestions));
    setFormMcqCount(Number(cfg.mcqCount ?? 5));
    setFormCodeCount(Number(cfg.codeCount ?? 2));
    setFormMcqMark(Number(cfg.mcqMark ?? 1));
    setFormCodeMark(Number(cfg.codeMark ?? 5));
    const bp = cfg.companyPattern?.partABlueprint || [];
    setFormBlueprint(
      bp.length
        ? bp.map((r: any) => ({ topic: r.topic || '', count: Number(r.count || 1), level: r.level ? String(r.level) : '' }))
        : [{ topic: 'arrays', count: 3, level: '' }]
    );
    setFormPartBCount(Number(cfg.companyPattern?.partBCount ?? 2));
    setFormDebugPerStudent(Number(cfg.debugViva?.questionsPerStudent ?? 2));
    setFormMaxViva(Number(cfg.debugViva?.maxVivaMarks ?? 10));
    setProcCamera(Boolean(p.camera));
    setProcMic(Boolean(p.microphone));
    setProcFullscreen(p.requireFullscreen !== false);
    setProcSecondScreen(p.blockSecondScreen !== false);
    setProcChromeEdge(Boolean(p.chromeEdgeOnly));
    setProcMouseLimit(Number(p.mouseLeaveLimit || 0));
    setProcPhoneLimit(Number(p.phoneLimit || 0));
    setProcNoCopyPaste(p.blockClipboard !== false);
    setProcMaxViolations(Number(p.maxViolations || 3));
    setProcAllowedIps(cfg.allowedIps || '');
    setShowEditor(true);
  };

  const toggleLanguage = (lang: string) => {
    setFormLanguages((prev) => {
      if (prev.includes(lang)) {
        return prev.length > 1 ? prev.filter((l) => l !== lang) : prev;
      }
      return [...prev, lang];
    });
  };

  const fillMyIp = async (setter: (ip: string) => void) => {
    try {
      const res = await apiRequest<{ ip: string }>('/faculty/my-ip');
      if (res?.ip) setter(res.ip);
    } catch {
      notify('Could not detect current IP', 'err');
    }
  };

  const handleSaveExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) return notify('Exam title is required', 'err');
    setSaving(true);
    try {
      const payload: any = {
        title: formTitle.trim(),
        instructions: formInstructions.trim(),
        class_id: formClassId ? Number(formClassId) : null,
        opens_at: new Date(formOpensAt).toISOString(),
        closes_at: new Date(formClosesAt).toISOString(),
        duration_min: Number(formDuration) || 30,
        published: formPublished,
        config: {
          mode: formMode,
          accessCode: formAccessCode.trim(),
          languages: formLanguages,
          hideTestCounts: formHideTestCounts,
          paperMode: formMode === 'standard' ? formPaperMode : 'random',
          paperOrder: formMode === 'standard' && formPaperMode === 'custom' ? formPaperOrder : [],
          customQuestions: formMode === 'standard' && formPaperMode === 'custom' ? formCustomQuestions : [],
          shuffleQuestions: formShuffleQuestions,
          mcqCount: Number(formMcqCount) || 0,
          codeCount: Number(formCodeCount) || 0,
          mcqMark: Number(formMcqMark) || 1,
          codeMark: Number(formCodeMark) || 5,
          allowedIps: procAllowedIps.trim(),
          proctoring: {
            camera: procCamera,
            microphone: procMic,
            requireFullscreen: procFullscreen,
            blockSecondScreen: procSecondScreen,
            chromeEdgeOnly: procChromeEdge,
            mouseLeaveLimit: Number(procMouseLimit) || 0,
            phoneLimit: Number(procPhoneLimit) || 0,
            blockClipboard: procNoCopyPaste,
            maxViolations: Number(procMaxViolations) || 3
          },
          ...(formMode === 'company_pattern'
            ? {
                companyPattern: {
                  partATitle: 'Part A · MCQ Blueprint',
                  partBTitle: 'Part B · Coding Round',
                  partABlueprint: formBlueprint
                    .filter((b) => b.count > 0)
                    .map((b) => ({
                      topic: b.topic.trim() || 'any',
                      count: Number(b.count),
                      ...(b.level ? { level: Number(b.level) } : {})
                    })),
                  partBCount: Number(formPartBCount) || 1,
                  strictPartOrder: true
                }
              }
            : {}),
          ...(formMode === 'debug_viva'
            ? {
                debugViva: {
                  questionsPerStudent: Number(formDebugPerStudent) || 2,
                  maxVivaMarks: Number(formMaxViva) || 10
                }
              }
            : {})
        }
      };

      let savedId = editingExamId;
      if (editingExamId) {
        await apiRequest(`/faculty/exams/${editingExamId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload)
        });
        notify('Exam updated successfully');
      } else {
        const res = await apiRequest<any>('/faculty/exams', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        savedId = res.exam?.id;
        // If Debug + Viva mode was selected on create, immediately import the private buggy set
        if (savedId && formMode === 'debug_viva' && formDebugText.trim()) {
          await apiRequest(`/faculty/exams/${savedId}/debug-set/import`, {
            method: 'POST',
            body: JSON.stringify({ raw: formDebugText })
          });
        }
        notify('Exam created successfully');
      }

      setShowEditor(false);
      await loadExams();
      if (activeExamId && savedId === activeExamId) {
        await loadWorkspace(activeExamId);
      }
    } catch (err: any) {
      notify(err.message || 'Failed to save exam', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async (id: number) => {
    try {
      await apiRequest(`/faculty/exams/${id}/publish`, { method: 'POST', body: JSON.stringify({}) });
      notify('Exam published');
      await loadExams();
      if (activeExamId === id) await loadWorkspace(id);
    } catch (err: any) {
      notify(err.message || 'Publish failed', 'err');
    }
  };

  const handleCloseExam = async (id: number) => {
    if (!confirm('Close this exam now and submit all in-progress attempts?')) return;
    try {
      await apiRequest(`/faculty/exams/${id}/close`, { method: 'POST' });
      notify('Exam closed');
      await loadExams();
      if (activeExamId === id) await loadWorkspace(id);
    } catch (err: any) {
      notify(err.message || 'Close failed', 'err');
    }
  };

  const handleDeleteExam = async (id: number) => {
    if (!confirm('Permanently delete this exam and its attempt records?')) return;
    try {
      await apiRequest(`/faculty/exams/${id}`, { method: 'DELETE' });
      notify('Exam deleted');
      if (activeExamId === id) {
        setActiveExamId(null);
        setExamDetail(null);
      }
      await loadExams();
    } catch (err: any) {
      notify(err.message || 'Delete failed', 'err');
    }
  };

  const openRetestModal = (ex: any) => {
    const win = defaultWindow();
    setRetestTarget(ex);
    setRetestTitle(`${ex.title} (Retest)`);
    setRetestOpens(win.opens);
    setRetestCloses(win.closes);
    setRetestMins(ex.duration_min || 30);
    setRetestCode(ex.accessCode || '');
  };

  const handleCreateRetest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!retestTarget) return;
    try {
      await apiRequest(`/faculty/exams/${retestTarget.id}/retest`, {
        method: 'POST',
        body: JSON.stringify({
          title: retestTitle.trim(),
          opens_at: new Date(retestOpens).toISOString(),
          closes_at: new Date(retestCloses).toISOString(),
          duration_min: Number(retestMins) || 30,
          accessCode: retestCode.trim()
        })
      });
      setRetestTarget(null);
      notify('Retest created and scheduled');
      await loadExams();
    } catch (err: any) {
      notify(err.message || 'Retest failed', 'err');
    }
  };

  const handleSaveOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideTarget || !activeExamId) return;
    try {
      await apiRequest(`/faculty/attempts/${overrideTarget.attempt_id}/override`, {
        method: 'PATCH',
        body: JSON.stringify({
          override_score: overrideVal.trim() === '' ? null : Number(overrideVal),
          override_note: overrideNote.trim()
        })
      });
      setOverrideTarget(null);
      notify('Mark override saved');
      await loadWorkspace(activeExamId);
    } catch (err: any) {
      notify(err.message || 'Failed to save override', 'err');
    }
  };

  const handleImportDebugSet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeExamId) return;
    setImportingDebug(true);
    try {
      const res = await apiRequest<any>(`/faculty/exams/${activeExamId}/debug-set/import`, {
        method: 'POST',
        body: JSON.stringify({ raw: debugImportText })
      });
      setShowDebugImport(false);
      notify(`Imported ${res.imported} private buggy program(s)`);
      await loadWorkspace(activeExamId);
    } catch (err: any) {
      notify(err.message || 'Import failed', 'err');
    } finally {
      setImportingDebug(false);
    }
  };

  const handleSaveViva = async (attemptId: number) => {
    const draft = vivaDrafts[attemptId];
    if (!draft || !activeExamId) return;
    try {
      await apiRequest(`/faculty/attempts/${attemptId}/viva`, {
        method: 'PATCH',
        body: JSON.stringify({
          viva_score: draft.viva_score === '' ? null : Number(draft.viva_score),
          grace_status: draft.grace_status || '0',
          viva_notes: draft.viva_notes
        })
      });
      notify('Viva & grace status saved');
      await loadWorkspace(activeExamId);
    } catch (err: any) {
      notify(err.message || 'Failed to save viva', 'err');
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    try {
      await apiRequest(`/faculty/login-control/sessions/${sessionId}/revoke`, { method: 'POST' });
      notify('Session ended immediately');
      await loadLoginControl();
    } catch (err: any) {
      notify(err.message || 'Failed to end session', 'err');
    }
  };

  const handleRevokeAll = async (userId: string) => {
    if (!confirm('Sign out all active sessions for this user?')) return;
    try {
      await apiRequest(`/faculty/login-control/users/${userId}/revoke-all`, { method: 'POST' });
      notify('All sessions ended for user');
      await loadLoginControl();
    } catch (err: any) {
      notify(err.message || 'Failed to end sessions', 'err');
    }
  };

  const handleSaveNetworkPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPolicy(true);
    try {
      await apiRequest('/faculty/login-control/network', {
        method: 'PUT',
        body: JSON.stringify({
          class_id: selectedClassId !== 'all' ? Number(selectedClassId) : null,
          restrict_to_lab: netPolicy.restrict_to_lab,
          allowed_ips: netPolicy.allowed_ips,
          note: netPolicy.note
        })
      });
      notify('Lab network restriction policy saved');
      await loadLoginControl();
    } catch (err: any) {
      notify(err.message || 'Failed to save policy', 'err');
    } finally {
      setSavingPolicy(false);
    }
  };

  const filteredExams = exams.filter((e) => {
    if (modeFilter !== 'all' && e.mode !== modeFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        String(e.title || '').toLowerCase().includes(q) ||
        String(e.class?.code || '').toLowerCase().includes(q) ||
        String(MODE_LABEL[e.mode] || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredSessions = sessions.filter((s) => {
    if (!sessionSearch.trim()) return true;
    const q = sessionSearch.toLowerCase();
    return (
      String(s.reg_no || '').toLowerCase().includes(q) ||
      String(s.name || '').toLowerCase().includes(q) ||
      String(s.ip || '').toLowerCase().includes(q) ||
      String(s.browser || '').toLowerCase().includes(q)
    );
  });

  // =========================================================================
  // SHARED MODALS (always mounted so Edit / Retest work from directory & detail!)
  // =========================================================================
  const sharedModals = (
    <>
      {showEditor && (
        <Modal
          wide
          title={editingExamId ? 'Edit Exam & Proctoring Rules' : 'Create Proctored Exam'}
          subtitle="Configure exam schedule, mode, allowed languages, and per-exam proctoring rules."
          onClose={() => setShowEditor(false)}
        >
          <div style={{ marginBottom: '16px' }}>
            <SegmentedControl
              value={editorTab}
              onChange={(v) => setEditorTab(v as any)}
              options={[
                { value: 'basics', label: '1. Basics & Languages' },
                { value: 'pattern', label: '2. Questions / Pattern' },
                { value: 'proctoring', label: '3. Proctoring Rules' }
              ]}
            />
          </div>

          <form id="exam-editor-form" onSubmit={handleSaveExam} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {editorTab === 'basics' && (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: '12px' }}>
                  <Field label="Exam Title *">
                    <input
                      className="fp-input"
                      required
                      placeholder="e.g. Midterm Assessment · Data Structures"
                      value={formTitle}
                      onChange={(e) => setFormTitle(e.target.value)}
                    />
                  </Field>
                  <Field label="Exam Type / Mode">
                    <select
                      className="fp-select"
                      value={formMode}
                      onChange={(e) => setFormMode(e.target.value as any)}
                    >
                      <option value="standard">Standard Exam (MCQ + Coding)</option>
                      <option value="company_pattern">Company Pattern (Part A Blueprint → Part B Coding)</option>
                      <option value="debug_viva">Debug + Viva (Private Buggy Set + Grace List)</option>
                    </select>
                  </Field>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <Field label="Section">
                    <select
                      className="fp-select"
                      value={formClassId}
                      onChange={(e) => setFormClassId(e.target.value)}
                    >
                      {user.is_admin && <option value="">All Sections</option>}
                      {classes.map((c) => (
                        <option key={c.id} value={String(c.id)}>
                          {c.code} · {c.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Duration (Minutes)">
                    <input
                      className="fp-input"
                      type="number"
                      min={5}
                      max={360}
                      value={formDuration}
                      onChange={(e) => setFormDuration(Number(e.target.value))}
                    />
                  </Field>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <Field label="Opens At *">
                    <input
                      className="fp-input"
                      type="datetime-local"
                      required
                      value={formOpensAt}
                      onChange={(e) => setFormOpensAt(e.target.value)}
                    />
                  </Field>
                  <Field label="Closes At *">
                    <input
                      className="fp-input"
                      type="datetime-local"
                      required
                      value={formClosesAt}
                      onChange={(e) => setFormClosesAt(e.target.value)}
                    />
                  </Field>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', alignItems: 'end' }}>
                  <Field label="Access Code (Optional)">
                    <input
                      className="fp-input"
                      placeholder="e.g. CS2026"
                      value={formAccessCode}
                      onChange={(e) => setFormAccessCode(e.target.value)}
                    />
                  </Field>
                  <div style={{ display: 'flex', gap: '16px', paddingBottom: '8px', flexWrap: 'wrap' }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '13.5px', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        style={{ width: '16px', height: '16px', margin: 0 }}
                        checked={formPublished}
                        onChange={(e) => setFormPublished(e.target.checked)}
                      />
                      Publish immediately
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '13.5px', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        style={{ width: '16px', height: '16px', margin: 0 }}
                        checked={formHideTestCounts}
                        onChange={(e) => setFormHideTestCounts(e.target.checked)}
                      />
                      Hide test-case counts
                    </label>
                  </div>
                </div>

                <Field label="Allowed Coding Languages">
                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                    {[
                      { id: 'c', label: 'C' },
                      { id: 'cpp', label: 'C++' },
                      { id: 'java', label: 'Java' },
                      { id: 'python', label: 'Python' }
                    ].map((l) => {
                      const active = formLanguages.includes(l.id);
                      return (
                        <button
                          key={l.id}
                          type="button"
                          className={`fp-btn fp-btn-sm ${active ? 'fp-btn-primary' : ''}`}
                          onClick={() => toggleLanguage(l.id)}
                        >
                          {l.label}
                        </button>
                      );
                    })}
                  </div>
                </Field>

                <Field label="Instructions (Optional)">
                  <textarea
                    className="fp-input"
                    rows={2}
                    placeholder="Instructions displayed on the exam verification screen..."
                    value={formInstructions}
                    onChange={(e) => setFormInstructions(e.target.value)}
                  />
                </Field>
              </>
            )}

            {editorTab === 'pattern' && formMode === 'standard' && (
              <QuestionPaperBuilder
                paperMode={formPaperMode}
                onChangePaperMode={setFormPaperMode}
                paperOrder={formPaperOrder}
                onChangePaperOrder={setFormPaperOrder}
                customQuestions={formCustomQuestions}
                onChangeCustomQuestions={setFormCustomQuestions}
                shuffleQuestions={formShuffleQuestions}
                onChangeShuffleQuestions={setFormShuffleQuestions}
                mcqCount={formMcqCount}
                onChangeMcqCount={setFormMcqCount}
                codeCount={formCodeCount}
                onChangeCodeCount={setFormCodeCount}
                mcqMark={formMcqMark}
                onChangeMcqMark={setFormMcqMark}
                codeMark={formCodeMark}
                onChangeCodeMark={setFormCodeMark}
                classId={formClassId}
              />
            )}

            {editorTab === 'pattern' && formMode === 'company_pattern' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <Alert kind="success">
                  <b>Company Pattern Test:</b> Students complete <b>Part A (MCQs by Blueprint)</b> first, lock Part A, and then unlock <b>Part B (Coding)</b> inside one strict exam window.
                </Alert>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: '13.5px' }}>Part A · MCQ Topic Blueprint</strong>
                  <button
                    type="button"
                    className="fp-btn fp-btn-sm"
                    onClick={() => setFormBlueprint((prev) => [...prev, { topic: '', count: 2, level: '' }])}
                  >
                    <Plus size={14} /> Add Blueprint Row
                  </button>
                </div>
                {formBlueprint.map((row, idx) => (
                  <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr 1fr auto', gap: '8px', alignItems: 'center' }}>
                    <input
                      className="fp-input"
                      placeholder="Topic slug (e.g. arrays, pointers, any)"
                      value={row.topic}
                      onChange={(e) =>
                        setFormBlueprint((prev) => prev.map((r, i) => (i === idx ? { ...r, topic: e.target.value } : r)))
                      }
                    />
                    <input
                      className="fp-input"
                      type="number"
                      min={1}
                      max={50}
                      placeholder="Count"
                      value={row.count}
                      onChange={(e) =>
                        setFormBlueprint((prev) => prev.map((r, i) => (i === idx ? { ...r, count: Number(e.target.value) } : r)))
                      }
                    />
                    <select
                      className="fp-select"
                      value={row.level}
                      onChange={(e) =>
                        setFormBlueprint((prev) => prev.map((r, i) => (i === idx ? { ...r, level: e.target.value } : r)))
                      }
                    >
                      <option value="">Any Level</option>
                      <option value="1">Easy (L1)</option>
                      <option value="2">Medium (L2)</option>
                      <option value="3">Hard (L3)</option>
                    </select>
                    <button
                      type="button"
                      className="fp-btn fp-btn-sm"
                      onClick={() => setFormBlueprint((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px', marginTop: '6px' }}>
                  <Field label="Part B · Coding Questions">
                    <input className="fp-input" type="number" min={1} max={10} value={formPartBCount} onChange={(e) => setFormPartBCount(Number(e.target.value))} />
                  </Field>
                  <Field label="Marks / MCQ">
                    <input className="fp-input" type="number" min={1} max={20} value={formMcqMark} onChange={(e) => setFormMcqMark(Number(e.target.value))} />
                  </Field>
                  <Field label="Marks / Coding">
                    <input className="fp-input" type="number" min={1} max={50} value={formCodeMark} onChange={(e) => setFormCodeMark(Number(e.target.value))} />
                  </Field>
                </div>
              </div>
            )}

            {editorTab === 'pattern' && formMode === 'debug_viva' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <Alert kind="success">
                  <b>Private Debug + Viva Set:</b> Programs imported here stay private to this exam (never shown in the student practice bank). After submission, grade each student&apos;s viva and export the <b>Grace List (1 / 0.5 / 0)</b> to Excel.
                </Alert>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
                  <Field label="Buggy Programs / Student">
                    <input className="fp-input" type="number" min={1} max={10} value={formDebugPerStudent} onChange={(e) => setFormDebugPerStudent(Number(e.target.value))} />
                  </Field>
                  <Field label="Marks per Debug Fix">
                    <input className="fp-input" type="number" min={1} max={50} value={formCodeMark} onChange={(e) => setFormCodeMark(Number(e.target.value))} />
                  </Field>
                  <Field label="Max Viva Marks">
                    <input className="fp-input" type="number" min={1} max={50} value={formMaxViva} onChange={(e) => setFormMaxViva(Number(e.target.value))} />
                  </Field>
                </div>
                {!editingExamId && (
                  <Field label="Private Buggy-Program Set (JSON or Template)">
                    <textarea
                      className="fp-input"
                      rows={8}
                      style={{ fontFamily: 'monospace', fontSize: '12px' }}
                      value={formDebugText}
                      onChange={(e) => setFormDebugText(e.target.value)}
                    />
                  </Field>
                )}
              </div>
            )}

            {editorTab === 'proctoring' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  {[
                    { checked: procCamera, set: setProcCamera, icon: <Camera size={15} />, label: 'Camera required (live snapshots)' },
                    { checked: procMic, set: setProcMic, icon: <Mic size={15} />, label: 'Microphone required' },
                    { checked: procFullscreen, set: setProcFullscreen, icon: <Monitor size={15} />, label: 'Full-screen lockdown' },
                    { checked: procSecondScreen, set: setProcSecondScreen, icon: <Layers size={15} />, label: 'Second-screen block' },
                    { checked: procChromeEdge, set: setProcChromeEdge, icon: <Laptop size={15} />, label: 'Chrome / Edge only' },
                    { checked: procNoCopyPaste, set: setProcNoCopyPaste, icon: <Lock size={15} />, label: 'No copy / paste / right-click' }
                  ].map((item, idx) => (
                    <label
                      key={idx}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        padding: '10px 12px',
                        border: '1px solid var(--fp-border)',
                        borderRadius: '10px',
                        cursor: 'pointer',
                        background: item.checked ? 'var(--fp-accent-soft, #eef2ff)' : 'var(--fp-surface)'
                      }}
                    >
                      <input
                        type="checkbox"
                        style={{ width: '16px', height: '16px', margin: 0 }}
                        checked={item.checked}
                        onChange={(e) => item.set(e.target.checked)}
                      />
                      {item.icon}
                      <span style={{ fontSize: '13.5px', fontWeight: 500 }}>{item.label}</span>
                    </label>
                  ))}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
                  <Field label="Mouse-Leave Limit (0 = off)">
                    <input className="fp-input" type="number" min={0} max={50} value={procMouseLimit} onChange={(e) => setProcMouseLimit(Number(e.target.value))} />
                  </Field>
                  <Field label="Phone Limit (0 = off)">
                    <input className="fp-input" type="number" min={0} max={20} value={procPhoneLimit} onChange={(e) => setProcPhoneLimit(Number(e.target.value))} />
                  </Field>
                  <Field label="Total Violation Limit">
                    <input className="fp-input" type="number" min={1} max={20} value={procMaxViolations} onChange={(e) => setProcMaxViolations(Number(e.target.value))} />
                  </Field>
                </div>

                <Field label="Restrict Exam to Lab Network IPs / Subnets (Optional)">
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <input
                      className="fp-input"
                      placeholder="e.g. 10.12.4.0/24, 192.168.1.*"
                      value={procAllowedIps}
                      onChange={(e) => setProcAllowedIps(e.target.value)}
                    />
                    <button type="button" className="fp-btn" onClick={() => void fillMyIp(setProcAllowedIps)}>
                      Use My IP
                    </button>
                  </div>
                </Field>
              </div>
            )}

            <div className="fp-modal-foot" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px', paddingTop: '12px', borderTop: '1px solid var(--fp-border)' }}>
              <span style={{ fontSize: '12.5px', color: 'var(--fp-muted)' }}>
                {editorTab === 'basics'
                  ? 'Step 1 of 3 · Basics & Languages'
                  : editorTab === 'pattern'
                    ? 'Step 2 of 3 · Questions & Test Pattern'
                    : 'Step 3 of 3 · Proctoring & Network'}
              </span>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button type="button" className="fp-btn" onClick={() => setShowEditor(false)}>
                  Cancel
                </button>
                <button type="submit" className="fp-btn fp-btn-primary" disabled={saving}>
                  <Save size={15} /> {saving ? 'Saving…' : editingExamId ? 'Save Changes' : 'Create Exam'}
                </button>
              </div>
            </div>
          </form>
        </Modal>
      )}

      {retestTarget && (
        <Modal
          title="Schedule Retest"
          subtitle={`Creates a clean retest copy of "${retestTarget.title}" with the same proctoring rules and pattern.`}
          onClose={() => setRetestTarget(null)}
        >
          <form id="retest-form" onSubmit={handleCreateRetest} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <Field label="Retest Title">
              <input className="fp-input" required value={retestTitle} onChange={(e) => setRetestTitle(e.target.value)} />
            </Field>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <Field label="Opens At">
                <input className="fp-input" type="datetime-local" required value={retestOpens} onChange={(e) => setRetestOpens(e.target.value)} />
              </Field>
              <Field label="Closes At">
                <input className="fp-input" type="datetime-local" required value={retestCloses} onChange={(e) => setRetestCloses(e.target.value)} />
              </Field>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <Field label="Duration (Minutes)">
                <input className="fp-input" type="number" min={5} max={360} value={retestMins} onChange={(e) => setRetestMins(Number(e.target.value))} />
              </Field>
              <Field label="Access Code (Optional)">
                <input className="fp-input" value={retestCode} onChange={(e) => setRetestCode(e.target.value)} />
              </Field>
            </div>
            <div className="fp-modal-foot" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
              <button type="button" className="fp-btn" onClick={() => setRetestTarget(null)}>Cancel</button>
              <button type="submit" className="fp-btn fp-btn-primary">
                <RotateCcw size={14} /> Create Retest
              </button>
            </div>
          </form>
        </Modal>
      )}

      {overrideTarget && (
        <Modal
          title="Override Student Mark"
          subtitle={`${overrideTarget.name} (${overrideTarget.reg_no}) · Auto Score: ${overrideTarget.auto_score}/${overrideTarget.max_score}`}
          onClose={() => setOverrideTarget(null)}
        >
          <form id="override-form" onSubmit={handleSaveOverride} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <Field label="Override Score (leave blank to revert to auto score)">
              <input
                className="fp-input"
                type="number"
                step="0.5"
                min={0}
                value={overrideVal}
                onChange={(e) => setOverrideVal(e.target.value)}
              />
            </Field>
            <Field label="Reason / Note">
              <input
                className="fp-input"
                placeholder="e.g. Partial credit for algorithm logic"
                value={overrideNote}
                onChange={(e) => setOverrideNote(e.target.value)}
              />
            </Field>
            <div className="fp-modal-foot" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
              <button type="button" className="fp-btn" onClick={() => setOverrideTarget(null)}>Cancel</button>
              <button type="submit" className="fp-btn fp-btn-primary">
                <Save size={14} /> Save Override
              </button>
            </div>
          </form>
        </Modal>
      )}

      {showDebugImport && (
        <Modal
          wide
          title="Import Private Buggy-Program Set"
          subtitle="Paste a JSON array or use the === TITLE: ... === text template. Programs remain private to this exam."
          onClose={() => setShowDebugImport(false)}
        >
          <form id="debug-import-form" onSubmit={handleImportDebugSet} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <textarea
              className="fp-input"
              rows={13}
              style={{ fontFamily: 'monospace', fontSize: '12.5px' }}
              value={debugImportText}
              onChange={(e) => setDebugImportText(e.target.value)}
            />
            <div className="fp-modal-foot" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" className="fp-btn" onClick={() => setShowDebugImport(false)}>Cancel</button>
              <button type="submit" className="fp-btn fp-btn-primary" disabled={importingDebug}>
                <Upload size={14} /> {importingDebug ? 'Importing…' : 'Import Buggy Set'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {recordingModal && (
        <Modal
          wide
          title={`Recorded Exam Video · ${recordingModal.name}`}
          subtitle={`${recordingModal.reg_no} · Size: ${Math.max(1, Math.round((recordingModal.recording_bytes || 0) / 1024))} KB`}
          onClose={() => setRecordingModal(null)}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <video
              controls
              autoPlay
              playsInline
              style={{ width: '100%', maxHeight: '420px', borderRadius: '10px', background: '#000' }}
              src={`/api/faculty/attempts/${recordingModal.attempt_id}/recording?token=${encodeURIComponent(getToken() || '')}`}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <a
                className="fp-btn"
                href={`/api/faculty/attempts/${recordingModal.attempt_id}/recording?token=${encodeURIComponent(getToken() || '')}&download=1`}
                download
              >
                <Download size={14} /> Download Video
              </a>
              <button type="button" className="fp-btn fp-btn-primary" onClick={() => setRecordingModal(null)}>
                Close
              </button>
            </div>
          </div>
        </Modal>
      )}

      {toast && <Toast message={toast.msg} />}
    </>
  );

  // =========================================================================
  // EXAM DETAIL WORKSPACE (Results + PDF/ZIP, Attention, Debug + Viva + Grace Excel)
  // =========================================================================
  if (activeExamId && examDetail) {
    const isDebugViva = examDetail.mode === 'debug_viva';
    const p = examDetail.proctoring || {};
    return (
      <div className="fp-page">
        <div className="fp-card" style={{ padding: '18px 20px', marginBottom: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '14px', flexWrap: 'wrap' }}>
            <div>
              <button
                className="fp-btn fp-btn-sm"
                style={{ marginBottom: '10px' }}
                onClick={() => {
                  setActiveExamId(null);
                  setExamDetail(null);
                }}
              >
                <ArrowLeft size={14} /> Back to Exams
              </button>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <h2 style={{ margin: 0, fontSize: '20px' }}>{examDetail.title}</h2>
                <span className="fp-pill">{MODE_LABEL[examDetail.mode] || 'Standard'}</span>
                <span className={`fp-pill ${examDetail.status === 'live' ? 'fp-pill-green' : ''}`}>
                  {examDetail.status.toUpperCase()}
                </span>
              </div>
              <div style={{ display: 'flex', gap: '14px', marginTop: '6px', fontSize: '13px', color: 'var(--fp-muted)', flexWrap: 'wrap' }}>
                <span><Clock size={13} style={{ verticalAlign: '-2px' }} /> {examDetail.duration_min} min</span>
                <span>Languages: {(examDetail.languages || []).map((l: string) => l.toUpperCase()).join(', ')}</span>
                {examDetail.hideTestCounts && <span>Hidden test counts</span>}
                {p.camera && <span>Camera ON</span>}
                {p.microphone && <span>Mic ON</span>}
                {p.chromeEdgeOnly && <span>Chrome/Edge Only</span>}
                {p.mouseLeaveLimit > 0 && <span>Mouse limit: {p.mouseLeaveLimit}</span>}
                {p.phoneLimit > 0 && <span>Phone limit: {p.phoneLimit}</span>}
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => onMonitorExam(examDetail.id)}>
                <Eye size={14} /> Live Monitor
              </button>
              <button className="fp-btn fp-btn-sm" onClick={() => openEditModal(examDetail)}>
                <Edit3 size={14} /> Edit
              </button>
              {examDetail.status === 'live' ? (
                <button className="fp-btn fp-btn-sm" onClick={() => void handleCloseExam(examDetail.id)}>
                  <Square size={14} /> Close
                </button>
              ) : (
                <button className="fp-btn fp-btn-sm" onClick={() => void handlePublish(examDetail.id)}>
                  <Play size={14} /> Publish
                </button>
              )}
              <button className="fp-btn fp-btn-sm" onClick={() => openRetestModal(examDetail)}>
                <RotateCcw size={14} /> Retest
              </button>
            </div>
          </div>
        </div>

        <div style={{ marginBottom: '16px' }}>
          <SegmentedControl
            value={detailTab}
            onChange={(v) => setDetailTab(v as any)}
            options={[
              { value: 'results', label: `Results & Scripts (${resultsData?.results?.length || 0})` },
              { value: 'attention', label: 'Attention Timeline (Faculty Only)' },
              ...(isDebugViva ? [{ value: 'debug_viva', label: 'Debug + Viva & Grace List' }] : [])
            ]}
          />
        </div>

        {/* RESULTS TAB */}
        {detailTab === 'results' && (
          <div className="fp-card" style={{ padding: '18px 20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <h3 style={{ margin: 0 }}>Marks &amp; Answer Scripts</h3>
                <p style={{ margin: '2px 0 0', fontSize: '13px', color: 'var(--fp-muted)' }}>
                  Avg {resultsData?.summary?.avg_pct ?? 0}% · {resultsData?.summary?.submitted ?? 0} submitted · {resultsData?.summary?.overridden ?? 0} overridden
                </p>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  className="fp-btn fp-btn-primary fp-btn-sm"
                  disabled={!resultsData?.results?.length}
                  onClick={() =>
                    void downloadBinary(`/faculty/exams/${examDetail.id}/scripts.zip`, `exam-${examDetail.id}-scripts.zip`).catch((err) =>
                      notify(err.message, 'err')
                    )
                  }
                >
                  <FileArchive size={14} /> All Scripts (ZIP)
                </button>
              </div>
            </div>

            {!resultsData?.results?.length ? (
              <EmptyState icon={<FileDown size={28} />} title="No submissions yet" message="Student marks and PDF answer scripts will appear here as attempts begin." />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="fp-table">
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>Status</th>
                      <th>Auto Mark</th>
                      <th>Final Mark</th>
                      <th>Flags</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resultsData.results.map((r: any) => (
                      <tr key={r.attempt_id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{r.name}</div>
                          <div style={{ fontSize: '12px', color: 'var(--fp-muted)' }}>{r.reg_no}</div>
                        </td>
                        <td>
                          <span className={`fp-pill ${r.status === 'submitted' ? 'fp-pill-green' : ''}`}>{r.status}</span>
                        </td>
                        <td>{r.auto_score} / {r.max_score}</td>
                        <td>
                          <strong>{r.effective_score} / {r.max_score}</strong> ({r.pct}%)
                          {r.override_score !== null && (
                            <div style={{ fontSize: '11.5px', color: 'var(--fp-accent)' }}>
                              Overridden{r.override_note ? `: ${r.override_note}` : ''}
                            </div>
                          )}
                        </td>
                        <td>
                          <span style={{ color: r.risk >= 5 ? '#dc2626' : 'inherit', fontWeight: r.risk >= 5 ? 700 : 400 }}>
                            {r.flags_count} ({r.risk}w)
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            {r.has_recording && (
                              <button
                                className="fp-btn fp-btn-primary fp-btn-sm"
                                onClick={() => setRecordingModal(r)}
                              >
                                <Video size={13} /> Watch Video
                              </button>
                            )}
                            <button
                              className="fp-btn fp-btn-sm"
                              onClick={() => {
                                setOverrideTarget(r);
                                setOverrideVal(r.override_score !== null ? String(r.override_score) : String(r.auto_score));
                                setOverrideNote(r.override_note || '');
                              }}
                            >
                              <Sliders size={13} /> Override
                            </button>
                            <button
                              className="fp-btn fp-btn-sm"
                              onClick={() =>
                                void downloadBinary(
                                  `/faculty/exams/${examDetail.id}/scripts/${r.attempt_id}.pdf`,
                                  `exam-${examDetail.id}-${r.reg_no}.pdf`
                                ).catch((err) => notify(err.message, 'err'))
                              }
                            >
                              <FileDown size={13} /> PDF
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
        )}

        {/* ATTENTION TIMELINE TAB (FACULTY ONLY) */}
        {detailTab === 'attention' && (
          <div className="fp-card" style={{ padding: '18px 20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Activity size={18} /> Active-Time &amp; Attention Timeline
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '13px', color: 'var(--fp-muted)' }}>
                  Faculty-only visibility · Avg Focus {attentionData?.summary?.avg_focus_pct ?? 0}% · Avg Active {attentionData?.summary?.avg_active_min ?? 0} min · {attentionData?.summary?.low_focus_count ?? 0} low-focus alert(s)
                </p>
              </div>
              <div style={{ display: 'flex', gap: '12px', fontSize: '12px', color: 'var(--fp-muted)' }}>
                <span><span style={{ display: 'inline-block', width: 10, height: 10, background: '#16a34a', borderRadius: 2, marginRight: 4 }} />Focused</span>
                <span><span style={{ display: 'inline-block', width: 10, height: 10, background: '#f59e0b', borderRadius: 2, marginRight: 4 }} />Away / Idle</span>
                <span><span style={{ display: 'inline-block', width: 10, height: 10, background: '#dc2626', borderRadius: 2, marginRight: 4 }} />Flagged</span>
              </div>
            </div>

            {!attentionData?.students?.length ? (
              <EmptyState icon={<Activity size={28} />} title="No attention telemetry yet" message="Active-time and focus segments are captured automatically during student attempts." />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {attentionData.students.map((st: any) => (
                  <div
                    key={st.attempt_id}
                    style={{ border: '1px solid var(--fp-border)', borderRadius: '10px', padding: '12px 14px' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
                      <div>
                        <strong>{st.name}</strong> <span style={{ color: 'var(--fp-muted)', fontSize: '12.5px' }}>({st.reg_no})</span>
                      </div>
                      <div style={{ display: 'flex', gap: '12px', fontSize: '12.5px', alignItems: 'center' }}>
                        <span>Active: <b>{Math.round(st.active_seconds / 60)}m {st.active_seconds % 60}s</b></span>
                        <span>Away: <b>{Math.round(st.away_seconds / 60)}m</b></span>
                        <span className={`fp-pill ${st.focus_pct >= 80 ? 'fp-pill-green' : ''}`}>
                          Focus {st.focus_pct}%
                        </span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '2px', height: '14px', borderRadius: '4px', overflow: 'hidden', background: '#f1f5f9' }}>
                      {(st.timeline || []).length === 0 ? (
                        <div style={{ width: '100%', background: '#cbd5e1' }} title="No heartbeat points recorded yet" />
                      ) : (
                        st.timeline.map((pt: any, i: number) => (
                          <div
                            key={i}
                            style={{
                              flex: 1,
                              background: pt.flags > 0 ? '#dc2626' : pt.focused ? '#16a34a' : '#f59e0b'
                            }}
                            title={`${new Date(pt.at).toLocaleTimeString()} · ${pt.focused ? 'Focused' : 'Away'}${pt.qid ? ` · Q: ${pt.qid}` : ''}${pt.flags ? ` · ${pt.flags} flag(s)` : ''}`}
                          />
                        ))
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* DEBUG + VIVA & GRACE LIST TAB */}
        {detailTab === 'debug_viva' && isDebugViva && (
          <div className="fp-card" style={{ padding: '18px 20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Bug size={18} /> Private Buggy-Program Set, Viva &amp; Grace List
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '13px', color: 'var(--fp-muted)' }}>
                  {(examDetail.config?.debugSet || []).length} private buggy program(s) loaded · Assign Viva marks &amp; Grace (1 / 0.5 / 0)
                </p>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button className="fp-btn fp-btn-sm" onClick={() => setShowDebugImport(true)}>
                  <Upload size={14} /> Import / Replace Buggy Set
                </button>
                <button
                  className="fp-btn fp-btn-primary fp-btn-sm"
                  onClick={() =>
                    void downloadBinary(`/faculty/exams/${examDetail.id}/grace-list.xls`, `exam-${examDetail.id}-grace-list.xls`).catch((err) =>
                      notify(err.message, 'err')
                    )
                  }
                >
                  <FileSpreadsheet size={14} /> Export Grace List (Excel)
                </button>
              </div>
            </div>

            {!resultsData?.results?.length ? (
              <EmptyState icon={<Bug size={28} />} title="No student debug submissions yet" message="Once students submit their bug fixes, tailored viva prompts and the grace list (1 / 0.5 / 0) appear here." />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {resultsData.results.map((r: any) => {
                  const d = vivaDrafts[r.attempt_id] || { viva_score: '', grace_status: '0', viva_notes: '' };
                  return (
                    <div key={r.attempt_id} style={{ border: '1px solid var(--fp-border)', borderRadius: '10px', padding: '14px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
                        <div>
                          <strong>{r.name}</strong> <span style={{ color: 'var(--fp-muted)', fontSize: '12.5px' }}>({r.reg_no})</span>
                          <span className="fp-pill" style={{ marginLeft: '8px' }}>Debug Auto: {r.auto_score}/{r.max_score}</span>
                        </div>
                        <button className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => void handleSaveViva(r.attempt_id)}>
                          <Save size={13} /> Save Viva &amp; Grace
                        </button>
                      </div>

                      {Array.isArray(r.tailored_viva) && r.tailored_viva.length > 0 && (
                        <div style={{ background: '#f8fafc', borderRadius: '8px', padding: '10px 12px', marginBottom: '10px', fontSize: '12.5px' }}>
                          <strong>Tailored Viva Prompts (from student&apos;s fix):</strong>
                          <ul style={{ margin: '6px 0 0 18px', padding: 0 }}>
                            {r.tailored_viva.map((q: string, idx: number) => (
                              <li key={idx} style={{ marginBottom: '3px' }}>{q}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div style={{ display: 'grid', gridTemplateColumns: '140px 160px 1fr', gap: '10px' }}>
                        <Field label={`Viva Score (/${resultsData?.exam?.max_viva ?? 10})`}>
                          <input
                            className="fp-input"
                            type="number"
                            step="0.5"
                            min={0}
                            value={d.viva_score}
                            onChange={(e) =>
                              setVivaDrafts((prev) => ({
                                ...prev,
                                [r.attempt_id]: { ...d, viva_score: e.target.value }
                              }))
                            }
                          />
                        </Field>
                        <Field label="Grace List">
                          <select
                            className="fp-select"
                            value={d.grace_status}
                            onChange={(e) =>
                              setVivaDrafts((prev) => ({
                                ...prev,
                                [r.attempt_id]: { ...d, grace_status: e.target.value }
                              }))
                            }
                          >
                            <option value="1">1 (Full Grace)</option>
                            <option value="0.5">0.5 (Half Grace)</option>
                            <option value="0">0 (No Grace)</option>
                          </select>
                        </Field>
                        <Field label="Viva Remarks">
                          <input
                            className="fp-input"
                            placeholder="Observations from student viva..."
                            value={d.viva_notes}
                            onChange={(e) =>
                              setVivaDrafts((prev) => ({
                                ...prev,
                                [r.attempt_id]: { ...d, viva_notes: e.target.value }
                              }))
                            }
                          />
                        </Field>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {sharedModals}
      </div>
    );
  }

  // =========================================================================
  // MAIN DIRECTORY VIEW (EXAMS + LOGIN CONTROL)
  // =========================================================================
  return (
    <div className="fp-page">
      <PageHeader
        title="Exams & Proctoring"
        subtitle="Manage standard, company-pattern, and debug+viva exams, monitor students live, review scripts & attention, and enforce lab login controls."
        kpis={[
          { label: 'Total Exams', value: summary.total, meta: 'all modes' },
          { label: 'Live Now', value: summary.live, meta: 'open window', tone: 'green' },
          { label: 'Writing Now', value: summary.writing_now, meta: 'active attempts', tone: 'accent' },
          { label: 'Drafts', value: summary.draft, meta: 'unpublished' }
        ]}
        actions={
          <button className="fp-btn fp-btn-primary" onClick={openCreateModal}>
            <Plus size={16} /> New Exam
          </button>
        }
      />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
        <SegmentedControl
          value={topView}
          onChange={(v) => setTopView(v as any)}
          options={[
            { value: 'exams', label: `Exams (${exams.length})` },
            { value: 'login', label: 'Login Control & Lab Network' }
          ]}
        />

        {topView === 'exams' && (
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <SegmentedControl
              value={modeFilter}
              onChange={setModeFilter}
              options={[
                { value: 'all', label: 'All' },
                { value: 'standard', label: 'Standard' },
                { value: 'company_pattern', label: 'Company Pattern' },
                { value: 'debug_viva', label: 'Debug + Viva' }
              ]}
            />
            <SearchInput value={search} onChange={setSearch} placeholder="Search exams..." />
          </div>
        )}
      </div>

      {/* EXAMS LIST */}
      {topView === 'exams' && (
        <>
          {loading ? (
            <div className="fp-card" style={{ padding: '32px', textAlign: 'center', color: 'var(--fp-muted)' }}>
              Loading exams…
            </div>
          ) : filteredExams.length === 0 ? (
            <EmptyState
              icon={<ShieldCheck size={32} />}
              title="No exams found"
              message="Create a Standard, Company Pattern, or Debug + Viva proctored exam to get started."
              action={
                <button className="fp-btn fp-btn-primary" onClick={openCreateModal}>
                  <Plus size={15} /> Create First Exam
                </button>
              }
            />
          ) : (
            <div className="exam-grid">
              {filteredExams.map((ex) => {
                const p = ex.proctoring || {};
                const ruleSummary: string[] = [];
                if (p.camera) ruleSummary.push('Camera');
                if (p.microphone) ruleSummary.push('Mic');
                if (p.requireFullscreen) ruleSummary.push('Fullscreen');
                if (p.blockSecondScreen) ruleSummary.push('Single screen');
                if (p.chromeEdgeOnly) ruleSummary.push('Chrome/Edge');
                if (p.blockClipboard) ruleSummary.push('No copy/paste');
                if (p.mouseLeaveLimit > 0) ruleSummary.push(`Mouse ≤ ${p.mouseLeaveLimit}`);
                if (p.phoneLimit > 0) ruleSummary.push(`Phone ≤ ${p.phoneLimit}`);
                const langsText = (ex.languages || []).map((l: string) => l.toUpperCase()).join(', ');

                return (
                  <article key={ex.id} className="fp-card exam-card">
                    <div className="exam-card-head">
                      <span className={`exam-card-status ${ex.status}`}>
                        {ex.status === 'live' ? '● Live' : ex.status}
                      </span>
                      <span className="exam-card-scope">
                        {[ex.class?.code || 'All Sections', MODE_LABEL[ex.mode] || 'Standard Exam'].join(' · ')}
                      </span>
                    </div>

                    <h3
                      className="exam-card-title"
                      onClick={() => {
                        setDetailTab('results');
                        setActiveExamId(ex.id);
                      }}
                    >
                      {ex.title}
                    </h3>

                    <div className="exam-card-metrics">
                      <div>
                        <span className="exam-card-metric-label">Duration</span>
                        <span className="exam-card-metric-val">{ex.duration_min} min</span>
                      </div>
                      <div>
                        <span className="exam-card-metric-label">Schedule Window</span>
                        <span className="exam-card-metric-val">
                          {formatShortDate(ex.opens_at)} – {formatShortDate(ex.closes_at)}
                        </span>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <span className="exam-card-metric-label">Attempts</span>
                        <span className="exam-card-metric-val">
                          {ex.counts?.in_progress > 0 ? `${ex.counts.in_progress} live · ` : ''}
                          {ex.counts?.submitted || 0} done
                          {ex.avg_pct !== null ? ` (${ex.avg_pct}%)` : ''}
                        </span>
                      </div>
                    </div>

                    <div className="exam-card-rules">
                      <span>
                        {ruleSummary.slice(0, 4).join(' · ')}
                        {ruleSummary.length > 4 ? ` +${ruleSummary.length - 4} more` : ''}
                        {langsText ? ` · ${langsText}` : ''}
                      </span>
                      {ex.hasAccessCode && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 600, color: '#334155' }}>
                          <Lock size={12} /> {ex.accessCode}
                        </span>
                      )}
                    </div>

                    <div className="exam-card-foot">
                      <div className="exam-card-actions-left">
                        <button
                          className="fp-btn fp-btn-primary fp-btn-sm"
                          onClick={() => {
                            setDetailTab('results');
                            setActiveExamId(ex.id);
                          }}
                        >
                          Results &amp; Details
                        </button>
                        <button className="fp-btn fp-btn-sm" onClick={() => onMonitorExam(ex.id)}>
                          <Eye size={14} /> Monitor
                        </button>
                      </div>

                      <div className="exam-card-actions-right">
                        <button className="fp-btn fp-btn-sm" onClick={() => openEditModal(ex)} title="Edit exam">
                          <Edit3 size={14} />
                        </button>
                        {ex.status === 'live' ? (
                          <button className="fp-btn fp-btn-sm" onClick={() => void handleCloseExam(ex.id)} title="Close exam">
                            <Square size={14} />
                          </button>
                        ) : (
                          <button className="fp-btn fp-btn-sm" onClick={() => void handlePublish(ex.id)} title="Publish exam">
                            <Play size={14} />
                          </button>
                        )}
                        <button className="fp-btn fp-btn-sm" onClick={() => openRetestModal(ex)} title="Create retest">
                          <RotateCcw size={14} />
                        </button>
                        <button className="fp-btn fp-btn-sm" onClick={() => void handleDeleteExam(ex.id)} title="Delete exam">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* LOGIN CONTROL & LAB NETWORK VIEW */}
      {topView === 'login' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <form className="fp-card" style={{ padding: '18px 20px' }} onSubmit={handleSaveNetworkPolicy}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Network size={18} /> Lab Network Test Restriction
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '13px', color: 'var(--fp-muted)' }}>
                  Restrict all exams for {selectedClassId === 'all' ? 'all sections (global)' : 'the selected section'} to approved campus lab IPs or CIDR subnets.
                </p>
              </div>
              <button type="submit" className="fp-btn fp-btn-primary fp-btn-sm" disabled={savingPolicy}>
                <Save size={14} /> {savingPolicy ? 'Saving…' : 'Save Policy'}
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', alignItems: 'end' }}>
              <Field label="Allowed Lab IPs / Subnets (comma-separated)">
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input
                    className="fp-input"
                    placeholder="e.g. 10.12.4.0/24, 172.16.8.*"
                    value={netPolicy.allowed_ips}
                    onChange={(e) => setNetPolicy((p) => ({ ...p, allowed_ips: e.target.value }))}
                  />
                  <button
                    type="button"
                    className="fp-btn"
                    onClick={() => void fillMyIp((ip) => setNetPolicy((p) => ({ ...p, allowed_ips: p.allowed_ips ? `${p.allowed_ips}, ${ip}` : ip })))}
                  >
                    Use My IP
                  </button>
                </div>
              </Field>
              <Field label="Policy Note (Optional)">
                <input
                  className="fp-input"
                  placeholder="e.g. CSE Lab Block B LAN only"
                  value={netPolicy.note}
                  onChange={(e) => setNetPolicy((p) => ({ ...p, note: e.target.value }))}
                />
              </Field>
            </div>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '12px', cursor: 'pointer', fontSize: '13.5px', fontWeight: 500 }}>
              <input
                type="checkbox"
                style={{ width: '16px', height: '16px', margin: 0 }}
                checked={netPolicy.restrict_to_lab}
                onChange={(e) => setNetPolicy((p) => ({ ...p, restrict_to_lab: e.target.checked }))}
              />
              Enforce lab network restriction on all exams
            </label>
          </form>

          <div className="fp-card" style={{ padding: '18px 20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <h3 style={{ margin: 0 }}>Login History &amp; Active Sessions</h3>
                <p style={{ margin: '2px 0 0', fontSize: '13px', color: 'var(--fp-muted)' }}>
                  {sessionSummary.active} active · {sessionSummary.revoked} ended · {sessionSummary.total} recent login(s)
                </p>
              </div>
              <SearchInput value={sessionSearch} onChange={setSessionSearch} placeholder="Search reg no, name, IP..." />
            </div>

            {filteredSessions.length === 0 ? (
              <EmptyState icon={<CheckCircle2 size={28} />} title="No login sessions recorded yet" message="Student and faculty sign-ins will appear here with IP, browser, and instant session-end controls." />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="fp-table">
                  <thead>
                    <tr>
                      <th>User</th>
                      <th>IP Address</th>
                      <th>Browser</th>
                      <th>Signed In</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSessions.map((s) => (
                      <tr key={s.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{s.name}</div>
                          <div style={{ fontSize: '12px', color: 'var(--fp-muted)' }}>
                            {s.reg_no} · {s.class_code || s.role}
                          </div>
                        </td>
                        <td style={{ fontFamily: 'monospace', fontSize: '12.5px' }}>{s.ip || '—'}</td>
                        <td>{s.browser}</td>
                        <td style={{ fontSize: '12.5px' }}>{new Date(s.created_at).toLocaleString()}</td>
                        <td>
                          <span className={`fp-pill ${s.active ? 'fp-pill-green' : ''}`}>
                            {s.active ? 'Active' : 'Ended'}
                          </span>
                        </td>
                        <td>
                          {s.active ? (
                            <div style={{ display: 'flex', gap: '6px' }}>
                              <button className="fp-btn fp-btn-sm" onClick={() => void handleRevokeSession(s.id)}>
                                <LogOut size={13} /> End Session
                              </button>
                              <button className="fp-btn fp-btn-sm" onClick={() => void handleRevokeAll(s.user_id)} title="End all sessions for user">
                                <AlertTriangle size={13} /> All
                              </button>
                            </div>
                          ) : (
                            <span style={{ fontSize: '12px', color: 'var(--fp-muted)' }}>
                              {s.revoked_at ? new Date(s.revoked_at).toLocaleTimeString() : 'Ended'}
                            </span>
                          )}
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

      {sharedModals}
    </div>
  );
};
