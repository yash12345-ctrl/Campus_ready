import React, { useState, useEffect, useMemo } from 'react';
import { apiRequest } from '../../api/client';
import { Modal, SearchInput, SegmentedControl, Field, Alert } from '../shared/FacultyUI';
import { Plus, Link2, ClipboardList, ListChecks, ShieldCheck, Check } from 'lucide-react';

interface BankQuestion {
  id: string;
  title: string;
  type: 'mcq' | 'code';
  topic: string;
  level: number;
}

export interface EditableCourseTest {
  id: number;
  title: string;
  instructions: string;
  opens_at: string;
  closes_at: string;
  duration_min: number;
  config?: any;
}

const toLocalDT = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const LVL: Record<number, string> = { 1: 'Easy', 2: 'Medium', 3: 'Hard' };

export const TestBuilderModal: React.FC<{
  courseId: number;
  courseCode: string;
  classId: number | null;
  availableExams: { id: number; title: string; duration_min: number; status: string }[];
  editingTest?: EditableCourseTest | null;
  onClose: () => void;
  onSaved: (msg: string) => void;
}> = ({ courseId, courseCode, classId, availableExams, editingTest, onClose, onSaved }) => {
  const isEdit = Boolean(editingTest);
  const initCfg = editingTest?.config || {};
  const initExact = Array.isArray(initCfg.questionIds) && initCfg.questionIds.length > 0;

  const [mode, setMode] = useState<'new' | 'link'>('new');
  const [step, setStep] = useState<'details' | 'questions' | 'proctoring'>('details');
  const [linkExamId, setLinkExamId] = useState(availableExams[0]?.id ? String(availableExams[0].id) : '');

  // Schedule & metadata
  const [title, setTitle] = useState(editingTest?.title || '');
  const [duration, setDuration] = useState(editingTest?.duration_min || 45);
  const [opensAt, setOpensAt] = useState(
    editingTest?.opens_at ? toLocalDT(new Date(editingTest.opens_at)) : toLocalDT(new Date(Date.now() + 300000))
  );
  const [closesAt, setClosesAt] = useState(
    editingTest?.closes_at ? toLocalDT(new Date(editingTest.closes_at)) : toLocalDT(new Date(Date.now() + 7 * 86400000))
  );
  const [instructions, setInstructions] = useState(editingTest?.instructions || '');

  // Question preparation state
  const [pickMode, setPickMode] = useState<'exact' | 'auto'>(initExact ? 'exact' : isEdit ? 'auto' : 'exact');
  const [selectedIds, setSelectedIds] = useState<string[]>(initExact ? initCfg.questionIds : []);
  const [mcqCount, setMcqCount] = useState<number>(initCfg.mcqCount ?? 5);
  const [codeCount, setCodeCount] = useState<number>(initCfg.codeCount ?? 2);
  const [mcqMark, setMcqMark] = useState<number>(initCfg.mcqMark ?? 1);
  const [codeMark, setCodeMark] = useState<number>(initCfg.codeMark ?? 5);
  const [selectedTopics, setSelectedTopics] = useState<string[]>(Array.isArray(initCfg.topics) ? initCfg.topics : []);
  const [selectedLevels, setSelectedLevels] = useState<number[]>(Array.isArray(initCfg.levels) && initCfg.levels.length ? initCfg.levels : [1, 2, 3]);

  // Proctoring & access state
  const [accessCode, setAccessCode] = useState<string>(initCfg.accessCode || '');
  const [maxViolations, setMaxViolations] = useState<number>(initCfg.maxViolations ?? 3);
  const [showScore, setShowScore] = useState<string>(initCfg.showScore || 'immediately');
  const [requireFullscreen, setRequireFullscreen] = useState<boolean>(initCfg.requireFullscreen !== false);
  const [blockClipboard, setBlockClipboard] = useState<boolean>(initCfg.blockClipboard !== false);
  const [shuffleQuestions, setShuffleQuestions] = useState<boolean>(Boolean(initCfg.shuffleQuestions));

  // Question bank & inline custom question author
  const [bank, setBank] = useState<{ topics: { id: string; name: string }[]; items: BankQuestion[] }>({ topics: [], items: [] });
  const [bankLoading, setBankLoading] = useState(true);
  const [qSearch, setQSearch] = useState('');
  const [qTypeFilter, setQTypeFilter] = useState<'all' | 'mcq' | 'code'>('all');
  const [qTopicFilter, setQTopicFilter] = useState('all');

  const [showAuthor, setShowAuthor] = useState(false);
  const [aType, setAType] = useState<'mcq' | 'code'>('mcq');
  const [aTitle, setATitle] = useState('');
  const [aPrompt, setAPrompt] = useState('');
  const [aTopic, setATopic] = useState('custom');
  const [aLevel, setALevel] = useState(1);
  const [aOptions, setAOptions] = useState(['', '', '', '']);
  const [aAnswer, setAAnswer] = useState(0);
  const [aSampleIn, setASampleIn] = useState('');
  const [aSampleOut, setASampleOut] = useState('');
  const [creatingQ, setCreatingQ] = useState(false);

  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    const qs = classId ? `?class_id=${classId}` : '';
    apiRequest<{ topics: { id: string; name: string }[]; items: BankQuestion[] }>(`/faculty/question-bank${qs}`)
      .then((res) => setBank({ topics: res.topics || [], items: res.items || [] }))
      .catch(() => {})
      .finally(() => setBankLoading(false));
  }, [classId]);

  const filteredBank = useMemo(() => {
    const q = qSearch.trim().toLowerCase();
    return bank.items.filter((it) =>
      (qTypeFilter === 'all' || it.type === qTypeFilter) &&
      (qTopicFilter === 'all' || it.topic === qTopicFilter) &&
      (!q || `${it.title} ${it.topic}`.toLowerCase().includes(q))
    );
  }, [bank.items, qSearch, qTypeFilter, qTopicFilter]);

  const stats = useMemo(() => {
    if (pickMode === 'exact') {
      const byId = new Map(bank.items.map((i) => [i.id, i]));
      let mcqs = 0;
      let codes = 0;
      for (const id of selectedIds) {
        const it = byId.get(id);
        if (it?.type === 'code') codes++;
        else mcqs++;
      }
      return { count: selectedIds.length, marks: mcqs * mcqMark + codes * codeMark, mcqs, codes };
    }
    return { count: mcqCount + codeCount, marks: mcqCount * mcqMark + codeCount * codeMark, mcqs: mcqCount, codes: codeCount };
  }, [pickMode, selectedIds, bank.items, mcqCount, codeCount, mcqMark, codeMark]);

  const toggleId = (id: string) =>
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const handleAuthorQuestion = async () => {
    if (!aTitle.trim() || !aPrompt.trim()) {
      setErr('Question title and statement are required.');
      return;
    }
    if (aType === 'mcq' && aOptions.filter((o) => o.trim()).length < 2) {
      setErr('Provide at least 2 MCQ options.');
      return;
    }
    setErr('');
    setCreatingQ(true);
    try {
      const payload: any = {
        title: aTitle.trim(),
        type: aType,
        question: aPrompt.trim(),
        topic: aTopic || 'custom',
        level: aLevel,
        ...(classId ? { class_id: classId } : {})
      };
      if (aType === 'mcq') {
        payload.options = aOptions.map((o) => o.trim()).filter(Boolean);
        payload.answer = Math.min(aAnswer, payload.options.length - 1);
      } else {
        payload.samples = [{ in: aSampleIn, out: aSampleOut }];
        payload.tests = [{ in: aSampleIn, out: aSampleOut }];
        payload.lang = 'c';
      }
      const created = await apiRequest<{ slug: string; title: string; type: 'mcq' | 'code'; topic: string; level: number }>('/faculty/questions', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      const item: BankQuestion = { id: created.slug, title: created.title, type: created.type, topic: created.topic, level: created.level };
      setBank((b) => ({ ...b, items: [item, ...b.items] }));
      setSelectedIds((prev) => [item.id, ...prev]);
      setATitle('');
      setAPrompt('');
      setAOptions(['', '', '', '']);
      setASampleIn('');
      setASampleOut('');
      setShowAuthor(false);
    } catch (e: any) {
      setErr(e.message || 'Failed to add question');
    } finally {
      setCreatingQ(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (mode === 'new' && pickMode === 'exact' && selectedIds.length === 0) {
      setStep('questions');
      setErr('Select or author at least one question for this test (or switch to Auto-Pick).');
      return;
    }
    if (mode === 'new' && pickMode === 'auto' && mcqCount + codeCount === 0) {
      setStep('questions');
      setErr('Set at least 1 MCQ or Coding question.');
      return;
    }
    setSaving(true);
    try {
      if (!isEdit && mode === 'link') {
        await apiRequest(`/faculty/courses/${courseId}/tests`, {
          method: 'POST',
          body: JSON.stringify({ exam_id: Number(linkExamId) })
        });
        onSaved('Linked existing test to course.');
        return;
      }

      const config: any = {
        mcqMark,
        codeMark,
        requireFullscreen,
        blockClipboard,
        blurProtection: requireFullscreen,
        maxViolations,
        showScore,
        shuffleQuestions,
        ...(accessCode.trim() ? { accessCode: accessCode.trim() } : {})
      };
      if (pickMode === 'exact') {
        config.questionIds = selectedIds;
        config.mcqCount = stats.mcqs;
        config.codeCount = stats.codes;
      } else {
        config.mcqCount = mcqCount;
        config.codeCount = codeCount;
        if (selectedTopics.length) config.topics = selectedTopics;
        if (selectedLevels.length) config.levels = selectedLevels;
      }

      const body = {
        title: title.trim(),
        duration_min: Number(duration),
        opens_at: new Date(opensAt).toISOString(),
        closes_at: new Date(closesAt).toISOString(),
        instructions: instructions.trim(),
        config
      };

      if (isEdit && editingTest) {
        await apiRequest(`/faculty/courses/${courseId}/tests/${editingTest.id}`, {
          method: 'PATCH',
          body: JSON.stringify(body)
        });
        onSaved(`Updated test "${body.title}".`);
      } else {
        await apiRequest(`/faculty/courses/${courseId}/tests`, {
          method: 'POST',
          body: JSON.stringify(body)
        });
        onSaved(`Prepared & scheduled test "${body.title}".`);
      }
    } catch (e: any) {
      setErr(e.message || 'Failed to save test');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={isEdit ? `Prepare / Edit Test — ${editingTest?.title}` : `Prepare & Assign Test — ${courseCode}`}
      subtitle="Configure schedule, select or write test questions, set marks, and configure proctoring rules."
      wide
      onClose={onClose}
    >
      {err && <Alert kind="error">{err}</Alert>}

      <form className="fp-form" onSubmit={handleSubmit}>
        {!isEdit && (
          <SegmentedControl<'new' | 'link'>
            value={mode}
            onChange={setMode}
            options={[
              { value: 'new', label: <><Plus size={13} /> Prepare New Test</> },
              { value: 'link', label: <><Link2 size={13} /> Link Existing</>, count: availableExams.length, disabled: !availableExams.length }
            ]}
          />
        )}

        {!isEdit && mode === 'link' ? (
          <Field label="Select Unlinked Exam *">
            <select required value={linkExamId} onChange={(e) => setLinkExamId(e.target.value)}>
              {availableExams.map((ex) => (
                <option key={ex.id} value={ex.id}>{ex.title} ({ex.duration_min} min · {ex.status})</option>
              ))}
            </select>
          </Field>
        ) : (
          <>
            <SegmentedControl<'details' | 'questions' | 'proctoring'>
              value={step}
              onChange={setStep}
              options={[
                { value: 'details', label: <><ClipboardList size={13} /> 1. Details</> },
                { value: 'questions', label: <><ListChecks size={13} /> 2. Questions</>, count: stats.count },
                { value: 'proctoring', label: <><ShieldCheck size={13} /> 3. Proctoring</> }
              ]}
            />

            {step === 'details' && (
              <>
                <Field label="Test Title *">
                  <input required placeholder="e.g. Unit 1 Quiz — Arrays & Logic" value={title} onChange={(e) => setTitle(e.target.value)} />
                </Field>
                <div className="fp-form-grid">
                  <Field label="Opens At *"><input type="datetime-local" required value={opensAt} onChange={(e) => setOpensAt(e.target.value)} /></Field>
                  <Field label="Closes At *"><input type="datetime-local" required value={closesAt} onChange={(e) => setClosesAt(e.target.value)} /></Field>
                </div>
                <Field label="Duration (Minutes) *">
                  <input type="number" min={5} max={300} required value={duration} onChange={(e) => setDuration(Number(e.target.value))} />
                </Field>
                <Field label="Instructions for Students">
                  <textarea rows={3} placeholder="Exam rules, allowed languages, grading notes..." value={instructions} onChange={(e) => setInstructions(e.target.value)} />
                </Field>
              </>
            )}

            {step === 'questions' && (
              <>
                <div className="fp-row-between">
                  <SegmentedControl<'exact' | 'auto'>
                    value={pickMode}
                    onChange={setPickMode}
                    options={[
                      { value: 'exact', label: 'Pick / Author Questions', count: selectedIds.length },
                      { value: 'auto', label: 'Auto-Pick by Topic' }
                    ]}
                  />
                  <span className="fp-pill blue">{stats.count} Qs · {stats.marks} Total Marks</span>
                </div>

                <div className="fp-form-grid">
                  <Field label="Marks per MCQ"><input type="number" min={1} max={50} value={mcqMark} onChange={(e) => setMcqMark(Math.max(1, Number(e.target.value)))} /></Field>
                  <Field label="Marks per Coding Q"><input type="number" min={1} max={100} value={codeMark} onChange={(e) => setCodeMark(Math.max(1, Number(e.target.value)))} /></Field>
                </div>

                {pickMode === 'exact' ? (
                  <>
                    <div className="fp-row-between">
                      <SearchInput value={qSearch} onChange={setQSearch} placeholder="Search question bank..." />
                      <div className="fp-actions">
                        <select className="fp-select" value={qTypeFilter} onChange={(e) => setQTypeFilter(e.target.value as any)}>
                          <option value="all">All Types</option>
                          <option value="mcq">MCQ</option>
                          <option value="code">Coding</option>
                        </select>
                        <select className="fp-select" value={qTopicFilter} onChange={(e) => setQTopicFilter(e.target.value)}>
                          <option value="all">All Topics</option>
                          {bank.topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                        </select>
                        <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => setShowAuthor((v) => !v)}>
                          <Plus size={13} /> {showAuthor ? 'Hide Author' : 'Write Question'}
                        </button>
                      </div>
                    </div>

                    {showAuthor && (
                      <div className="fp-item" style={{ padding: 14, background: 'var(--fp-subtle)' }}>
                        <div className="fp-form" style={{ gap: 10 }}>
                          <div className="fp-form-grid">
                            <Field label="Type">
                              <select value={aType} onChange={(e) => setAType(e.target.value as any)}>
                                <option value="mcq">Multiple Choice (MCQ)</option>
                                <option value="code">Coding Problem</option>
                              </select>
                            </Field>
                            <Field label="Difficulty">
                              <select value={aLevel} onChange={(e) => setALevel(Number(e.target.value))}>
                                <option value={1}>Easy</option><option value={2}>Medium</option><option value={3}>Hard</option>
                              </select>
                            </Field>
                          </div>
                          <div className="fp-form-grid">
                            <Field label="Question Title *"><input placeholder="e.g. Time Complexity of Binary Search" value={aTitle} onChange={(e) => setATitle(e.target.value)} /></Field>
                            <Field label="Topic">
                              <select value={aTopic} onChange={(e) => setATopic(e.target.value)}>
                                <option value="custom">Custom / Course</option>
                                {bank.topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                              </select>
                            </Field>
                          </div>
                          <Field label="Question Statement *"><textarea rows={2} placeholder="Write the full question..." value={aPrompt} onChange={(e) => setAPrompt(e.target.value)} /></Field>
                          {aType === 'mcq' ? (
                            <div className="fp-form" style={{ gap: 6 }}>
                              <span className="fp-muted-text">Options (select correct answer):</span>
                              {aOptions.map((opt, idx) => (
                                <div key={idx} className="fp-actions" style={{ flexWrap: 'nowrap' }}>
                                  <input type="radio" name="correctOpt" style={{ width: 'auto' }} checked={aAnswer === idx} onChange={() => setAAnswer(idx)} />
                                  <input placeholder={`Option ${String.fromCharCode(65 + idx)}`} value={opt} onChange={(e) => setAOptions((p) => p.map((v, i) => (i === idx ? e.target.value : v)))} />
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="fp-form-grid">
                              <Field label="Test Input"><input placeholder="e.g. 5" value={aSampleIn} onChange={(e) => setASampleIn(e.target.value)} /></Field>
                              <Field label="Expected Output"><input placeholder="e.g. 120" value={aSampleOut} onChange={(e) => setASampleOut(e.target.value)} /></Field>
                            </div>
                          )}
                          <div className="fp-actions" style={{ justifyContent: 'flex-end' }}>
                            <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" disabled={creatingQ} onClick={handleAuthorQuestion}>
                              <Check size={13} /> {creatingQ ? 'Adding...' : 'Save & Add to Test'}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="fp-picker">
                      {bankLoading ? (
                        <span className="fp-muted-text" style={{ padding: 8 }}>Loading question bank...</span>
                      ) : !filteredBank.length ? (
                        <span className="fp-muted-text" style={{ padding: 8 }}>No matching questions. Click &quot;Write Question&quot; above to add one.</span>
                      ) : (
                        filteredBank.slice(0, 80).map((it) => (
                          <label key={it.id}>
                            <input type="checkbox" checked={selectedIds.includes(it.id)} onChange={() => toggleId(it.id)} />
                            <span className={`fp-pill ${it.type === 'code' ? 'blue' : 'green'}`}>{it.type.toUpperCase()}</span>
                            <span style={{ flex: 1 }}>{it.title}</span>
                            <span className="fp-muted-text">{it.topic} · {LVL[it.level] || 'Easy'}</span>
                          </label>
                        ))
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="fp-form-grid">
                      <Field label="MCQs per Student"><input type="number" min={0} max={100} value={mcqCount} onChange={(e) => setMcqCount(Math.max(0, Number(e.target.value)))} /></Field>
                      <Field label="Coding Questions per Student"><input type="number" min={0} max={20} value={codeCount} onChange={(e) => setCodeCount(Math.max(0, Number(e.target.value)))} /></Field>
                    </div>
                    <Field label="Difficulty Levels">
                      <div className="fp-actions">
                        {[1, 2, 3].map((lvl) => (
                          <label key={lvl} className="fp-checkbox">
                            <input type="checkbox" checked={selectedLevels.includes(lvl)} onChange={() => setSelectedLevels((p) => (p.includes(lvl) ? p.filter((x) => x !== lvl) : [...p, lvl]))} />
                            <span>{LVL[lvl]}</span>
                          </label>
                        ))}
                      </div>
                    </Field>
                    <Field label={`Topics (${selectedTopics.length || 'All'} selected)`}>
                      <div className="fp-picker">
                        {bank.topics.map((t) => (
                          <label key={t.id}>
                            <input type="checkbox" checked={selectedTopics.includes(t.id)} onChange={() => setSelectedTopics((p) => (p.includes(t.id) ? p.filter((x) => x !== t.id) : [...p, t.id]))} />
                            <span>{t.name}</span>
                          </label>
                        ))}
                      </div>
                    </Field>
                  </>
                )}
              </>
            )}

            {step === 'proctoring' && (
              <>
                <div className="fp-form-grid">
                  <Field label="Access Code (optional)">
                    <input placeholder="e.g. MATH2026" value={accessCode} onChange={(e) => setAccessCode(e.target.value)} />
                  </Field>
                  <Field label="Max Violations Before Auto-Submit">
                    <select value={maxViolations} onChange={(e) => setMaxViolations(Number(e.target.value))}>
                      <option value={1}>1 Strike (Instant Auto-Submit)</option>
                      <option value={2}>2 Strikes (Strict)</option>
                      <option value={3}>3 Strikes (Recommended)</option>
                      <option value={5}>5 Strikes (Lenient)</option>
                    </select>
                  </Field>
                </div>
                <Field label="Marks / Score Release">
                  <select value={showScore} onChange={(e) => setShowScore(e.target.value)}>
                    <option value="immediately">Immediately after submission</option>
                    <option value="after_close">Only after test closes</option>
                  </select>
                </Field>
                <label className="fp-checkbox"><input type="checkbox" checked={requireFullscreen} onChange={(e) => setRequireFullscreen(e.target.checked)} /><span>Require Fullscreen &amp; Keyboard Lockdown</span></label>
                <label className="fp-checkbox"><input type="checkbox" checked={blockClipboard} onChange={(e) => setBlockClipboard(e.target.checked)} /><span>Block Copy/Paste, Right-Click &amp; DevTools</span></label>
                <label className="fp-checkbox"><input type="checkbox" checked={shuffleQuestions} onChange={(e) => setShuffleQuestions(e.target.checked)} /><span>Shuffle question order per student</span></label>
              </>
            )}
          </>
        )}

        <div className="fp-modal-foot" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="fp-muted-text">
            {mode === 'new' ? `Prepared: ${stats.mcqs} MCQ + ${stats.codes} Coding (${stats.marks} marks)` : 'Links existing exam'}
          </span>
          <div className="fp-actions">
            <button type="button" className="fp-btn fp-btn-secondary" onClick={onClose}>Cancel</button>
            {mode === 'new' && step === 'details' && (
              <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setStep('questions')}>Next: Questions →</button>
            )}
            <button type="submit" className="fp-btn fp-btn-primary" disabled={saving}>
              {saving ? 'Saving...' : isEdit ? 'Save Test Changes' : mode === 'link' ? 'Link Test' : 'Publish Test'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
};
