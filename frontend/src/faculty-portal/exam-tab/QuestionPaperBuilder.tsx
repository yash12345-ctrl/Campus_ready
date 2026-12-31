import React, { useEffect, useState } from 'react';
import { apiRequest } from '../../api/client';
import { Field, SegmentedControl, SearchInput } from '../shared/FacultyUI';
import {
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Edit3,
  BookOpen,
  CheckCircle2,
  Code2,
  FileText,
  ListChecks,
  Type,
  X
} from 'lucide-react';

export type PaperQuestionType = 'mcq' | 'true_false' | 'code' | 'short_answer' | 'descriptive';

export interface CustomPaperQuestion {
  id: string;
  type: PaperQuestionType;
  title: string;
  statement: string;
  code?: string;
  marks: number;
  options?: string[];
  answer?: number;
  acceptedAnswers?: string[];
  rubric?: string;
  lang?: string;
  samples?: Array<{ in: string; out: string }>;
  tests?: Array<{ in: string; out: string }>;
}

interface BankItem {
  id: string;
  title: string;
  type: 'mcq' | 'code';
  topic: string;
  level: number;
  test_only?: boolean;
}

interface QuestionPaperBuilderProps {
  paperMode: 'custom' | 'random';
  onChangePaperMode: (mode: 'custom' | 'random') => void;
  paperOrder: string[];
  onChangePaperOrder: (order: string[]) => void;
  customQuestions: CustomPaperQuestion[];
  onChangeCustomQuestions: (list: CustomPaperQuestion[]) => void;
  shuffleQuestions: boolean;
  onChangeShuffleQuestions: (v: boolean) => void;
  mcqCount: number;
  onChangeMcqCount: (n: number) => void;
  codeCount: number;
  onChangeCodeCount: (n: number) => void;
  mcqMark: number;
  onChangeMcqMark: (n: number) => void;
  codeMark: number;
  onChangeCodeMark: (n: number) => void;
  classId?: string;
}

const TYPE_META: Record<PaperQuestionType, { label: string; icon: React.ReactNode; defaultMarks: number }> = {
  mcq: { label: 'MCQ', icon: <ListChecks size={13} />, defaultMarks: 1 },
  true_false: { label: 'True / False', icon: <CheckCircle2 size={13} />, defaultMarks: 1 },
  code: { label: 'Coding', icon: <Code2 size={13} />, defaultMarks: 5 },
  short_answer: { label: 'Short Answer', icon: <Type size={13} />, defaultMarks: 2 },
  descriptive: { label: 'Descriptive', icon: <FileText size={13} />, defaultMarks: 5 }
};

export const QuestionPaperBuilder: React.FC<QuestionPaperBuilderProps> = ({
  paperMode,
  onChangePaperMode,
  paperOrder,
  onChangePaperOrder,
  customQuestions,
  onChangeCustomQuestions,
  shuffleQuestions,
  onChangeShuffleQuestions,
  mcqCount,
  onChangeMcqCount,
  codeCount,
  onChangeCodeCount,
  mcqMark,
  onChangeMcqMark,
  codeMark,
  onChangeCodeMark,
  classId
}) => {
  const [bankItems, setBankItems] = useState<BankItem[]>([]);
  const [bankLoading, setBankLoading] = useState(false);
  const [showBankPicker, setShowBankPicker] = useState(false);
  const [bankSearch, setBankSearch] = useState('');
  const [bankTypeFilter, setBankTypeFilter] = useState<'all' | 'mcq' | 'code'>('all');

  // Inline custom question composer
  const [showComposer, setShowComposer] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [qType, setQType] = useState<PaperQuestionType>('mcq');
  const [qTitle, setQTitle] = useState('');
  const [qStatement, setQStatement] = useState('');
  const [qCode, setQCode] = useState('');
  const [qMarks, setQMarks] = useState(1);
  const [qOptions, setQOptions] = useState<string[]>(['', '', '', '']);
  const [qAnswer, setQAnswer] = useState(0);
  const [qAccepted, setQAccepted] = useState('');
  const [qRubric, setQRubric] = useState('');
  const [qLang, setQLang] = useState('c');
  const [qTests, setQTests] = useState<Array<{ in: string; out: string }>>([{ in: '', out: '' }]);

  useEffect(() => {
    let active = true;
    async function loadBank() {
      try {
        setBankLoading(true);
        const query = classId ? `?class_id=${classId}` : '';
        const res = await apiRequest<{ items: BankItem[] }>(`/faculty/question-bank${query}`);
        if (active) setBankItems(res.items || []);
      } catch {
        // ignore if bank fetch fails
      } finally {
        if (active) setBankLoading(false);
      }
    }
    void loadBank();
    return () => {
      active = false;
    };
  }, [classId]);

  const customMap = new Map(customQuestions.map((q) => [q.id, q]));
  const bankMap = new Map(bankItems.map((q) => [q.id, q]));

  const openNewComposer = (presetType: PaperQuestionType = 'mcq') => {
    setEditingId(null);
    setQType(presetType);
    setQTitle('');
    setQStatement('');
    setQCode('');
    setQMarks(TYPE_META[presetType].defaultMarks);
    setQOptions(['', '', '', '']);
    setQAnswer(0);
    setQAccepted('');
    setQRubric('');
    setQLang('c');
    setQTests([{ in: '', out: '' }]);
    setShowBankPicker(false);
    setShowComposer(true);
  };

  const openEditComposer = (q: CustomPaperQuestion) => {
    setEditingId(q.id);
    setQType(q.type);
    setQTitle(q.title || '');
    setQStatement(q.statement || '');
    setQCode(q.code || '');
    setQMarks(q.marks || TYPE_META[q.type].defaultMarks);
    setQOptions(q.options && q.options.length >= 2 ? [...q.options] : ['', '', '', '']);
    setQAnswer(Number(q.answer || 0));
    setQAccepted(Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers.join(', ') : '');
    setQRubric(q.rubric || '');
    setQLang(q.lang || 'c');
    const mergedTests = [...(q.samples || []), ...(q.tests || [])];
    setQTests(mergedTests.length ? mergedTests : [{ in: '', out: '' }]);
    setShowBankPicker(false);
    setShowComposer(true);
  };

  const handleSaveCustomQuestion = () => {
    const cleanTitle = qTitle.trim() || qStatement.trim().slice(0, 70);
    const cleanStmt = qStatement.trim() || cleanTitle;
    if (!cleanTitle) return;

    const id = editingId || `pq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const nextItem: CustomPaperQuestion = {
      id,
      type: qType,
      title: cleanTitle,
      statement: cleanStmt,
      code: qCode.trim() ? qCode : '',
      marks: Math.max(1, Number(qMarks) || 1)
    };

    if (qType === 'mcq') {
      const opts = qOptions.map((o) => o.trim()).filter(Boolean);
      if (opts.length < 2) return;
      nextItem.options = opts;
      nextItem.answer = Math.min(qAnswer, opts.length - 1);
    } else if (qType === 'true_false') {
      nextItem.options = ['True', 'False'];
      nextItem.answer = qAnswer === 1 ? 1 : 0;
    } else if (qType === 'short_answer') {
      nextItem.acceptedAnswers = qAccepted
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (qType === 'descriptive') {
      nextItem.rubric = qRubric.trim();
    } else if (qType === 'code') {
      nextItem.lang = qLang;
      const validTests = qTests
        .map((t) => ({ in: t.in, out: t.out.trim() }))
        .filter((t) => t.out !== '' || t.in !== '');
      nextItem.samples = validTests.slice(0, 1);
      nextItem.tests = validTests.slice(1);
    }

    if (editingId) {
      onChangeCustomQuestions(customQuestions.map((q) => (q.id === editingId ? nextItem : q)));
    } else {
      onChangeCustomQuestions([...customQuestions, nextItem]);
      onChangePaperOrder([...paperOrder, id]);
    }
    setShowComposer(false);
    setEditingId(null);
  };

  const toggleBankQuestion = (id: string) => {
    if (paperOrder.includes(id)) {
      onChangePaperOrder(paperOrder.filter((x) => x !== id));
    } else {
      onChangePaperOrder([...paperOrder, id]);
    }
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= paperOrder.length) return;
    const copy = [...paperOrder];
    const [removed] = copy.splice(idx, 1);
    copy.splice(target, 0, removed);
    onChangePaperOrder(copy);
  };

  const removeItem = (id: string) => {
    onChangePaperOrder(paperOrder.filter((x) => x !== id));
    if (customMap.has(id)) {
      onChangeCustomQuestions(customQuestions.filter((q) => q.id !== id));
    }
  };

  const totalPaperMarks = paperOrder.reduce((sum, id) => {
    const cq = customMap.get(id);
    if (cq) return sum + (Number(cq.marks) || 1);
    const bq = bankMap.get(id);
    if (bq) return sum + (bq.type === 'code' ? codeMark : mcqMark);
    return sum + mcqMark;
  }, 0);

  const filteredBank = bankItems.filter((b) => {
    if (bankTypeFilter !== 'all' && b.type !== bankTypeFilter) return false;
    if (bankSearch.trim()) {
      const s = bankSearch.toLowerCase();
      return b.title.toLowerCase().includes(s) || b.topic.toLowerCase().includes(s);
    }
    return true;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
        <SegmentedControl
          value={paperMode}
          onChange={(v) => onChangePaperMode(v as 'custom' | 'random')}
          options={[
            { value: 'custom', label: `Prepare Question Paper (${paperOrder.length})` },
            { value: 'random', label: 'Auto-Pick Random from Bank' }
          ]}
        />
        {paperMode === 'custom' && (
          <span className="fp-pill fp-pill-green">
            {paperOrder.length} Qs · {totalPaperMarks} Total Marks
          </span>
        )}
      </div>

      {paperMode === 'random' ? (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
          <Field label="MCQs per student">
            <input className="fp-input" type="number" min={0} max={100} value={mcqCount} onChange={(e) => onChangeMcqCount(Number(e.target.value))} />
          </Field>
          <Field label="Marks per MCQ">
            <input className="fp-input" type="number" min={1} max={20} value={mcqMark} onChange={(e) => onChangeMcqMark(Number(e.target.value))} />
          </Field>
          <Field label="Coding Questions per student">
            <input className="fp-input" type="number" min={0} max={20} value={codeCount} onChange={(e) => onChangeCodeCount(Number(e.target.value))} />
          </Field>
          <Field label="Marks per Coding Question">
            <input className="fp-input" type="number" min={1} max={50} value={codeMark} onChange={(e) => onChangeCodeMark(Number(e.target.value))} />
          </Field>
        </div>
      ) : (
        <>
          {/* Quick Action Buttons */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {(Object.keys(TYPE_META) as PaperQuestionType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  className="fp-btn fp-btn-sm"
                  onClick={() => openNewComposer(t)}
                >
                  <Plus size={13} /> {TYPE_META[t].label}
                </button>
              ))}
              <button
                type="button"
                className={`fp-btn fp-btn-sm ${showBankPicker ? 'fp-btn-primary' : ''}`}
                onClick={() => {
                  setShowComposer(false);
                  setShowBankPicker((v) => !v);
                }}
              >
                <BookOpen size={13} /> Pick from Bank
              </button>
            </div>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                style={{ width: '15px', height: '15px', margin: 0 }}
                checked={shuffleQuestions}
                onChange={(e) => onChangeShuffleQuestions(e.target.checked)}
              />
              Shuffle order per student
            </label>
          </div>

          {/* Inline Custom Question Composer */}
          {showComposer && (
            <div style={{ border: '1.5px solid var(--fp-accent, #2563eb)', borderRadius: '12px', padding: '14px', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: '14px' }}>
                  {editingId ? 'Edit Question' : 'Add Question to Paper'}
                </strong>
                <button type="button" className="fp-btn fp-btn-sm" onClick={() => setShowComposer(false)}>
                  <X size={13} /> Close
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr 110px', gap: '10px' }}>
                <Field label="Question Title *">
                  <input
                    className="fp-input"
                    placeholder="e.g. Time Complexity of Binary Search"
                    value={qTitle}
                    onChange={(e) => setQTitle(e.target.value)}
                  />
                </Field>
                <Field label="Question Type">
                  <select
                    className="fp-select"
                    value={qType}
                    onChange={(e) => {
                      const next = e.target.value as PaperQuestionType;
                      setQType(next);
                      setQMarks(TYPE_META[next].defaultMarks);
                    }}
                  >
                    <option value="mcq">MCQ (Single Choice)</option>
                    <option value="true_false">True / False</option>
                    <option value="code">Coding Problem</option>
                    <option value="short_answer">Short Answer (Auto-Graded)</option>
                    <option value="descriptive">Descriptive / Essay</option>
                  </select>
                </Field>
                <Field label="Marks">
                  <input className="fp-input" type="number" min={1} max={100} value={qMarks} onChange={(e) => setQMarks(Number(e.target.value))} />
                </Field>
              </div>

              <Field label="Question Prompt / Statement *">
                <textarea
                  className="fp-input"
                  rows={2}
                  placeholder="Write the full question prompt shown to students..."
                  value={qStatement}
                  onChange={(e) => setQStatement(e.target.value)}
                />
              </Field>

              {qType === 'mcq' && (
                <>
                  <Field label="Optional Code Snippet (if output-based MCQ)">
                    <textarea
                      className="fp-input"
                      rows={2}
                      style={{ fontFamily: 'monospace', fontSize: '12px' }}
                      placeholder="Optional code snippet..."
                      value={qCode}
                      onChange={(e) => setQCode(e.target.value)}
                    />
                  </Field>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '12.5px', fontWeight: 600 }}>Options (click radio for correct answer)</span>
                      {qOptions.length < 6 && (
                        <button type="button" className="fp-btn fp-btn-sm" onClick={() => setQOptions((prev) => [...prev, ''])}>
                          <Plus size={12} /> Option
                        </button>
                      )}
                    </div>
                    {qOptions.map((opt, idx) => (
                      <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <input
                          type="radio"
                          name="pq-correct-opt"
                          style={{ width: '16px', height: '16px', margin: 0, flexShrink: 0 }}
                          checked={qAnswer === idx}
                          onChange={() => setQAnswer(idx)}
                          title="Mark as correct option"
                        />
                        <span style={{ fontWeight: 600, fontSize: '12.5px', width: '18px' }}>{String.fromCharCode(65 + idx)}.</span>
                        <input
                          className="fp-input"
                          placeholder={`Option ${String.fromCharCode(65 + idx)}`}
                          value={opt}
                          onChange={(e) => setQOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))}
                        />
                        {qOptions.length > 2 && (
                          <button type="button" className="fp-btn fp-btn-sm" onClick={() => setQOptions((prev) => prev.filter((_, i) => i !== idx))}>
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}

              {qType === 'true_false' && (
                <Field label="Correct Answer">
                  <div style={{ display: 'flex', gap: '10px' }}>
                    {['True', 'False'].map((lbl, idx) => (
                      <button
                        key={lbl}
                        type="button"
                        className={`fp-btn fp-btn-sm ${qAnswer === idx ? 'fp-btn-primary' : ''}`}
                        onClick={() => setQAnswer(idx)}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </Field>
              )}

              {qType === 'short_answer' && (
                <Field label="Accepted Answer(s) (comma-separated, case-insensitive auto-graded)">
                  <input
                    className="fp-input"
                    placeholder="e.g. O(log n), log n, binary search"
                    value={qAccepted}
                    onChange={(e) => setQAccepted(e.target.value)}
                  />
                </Field>
              )}

              {qType === 'descriptive' && (
                <Field label="Model Answer / Grading Rubric (visible to faculty on PDF script)">
                  <textarea
                    className="fp-input"
                    rows={2}
                    placeholder="Key points faculty should check when grading..."
                    value={qRubric}
                    onChange={(e) => setQRubric(e.target.value)}
                  />
                </Field>
              )}

              {qType === 'code' && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '160px 1fr', gap: '10px' }}>
                    <Field label="Default Language">
                      <select className="fp-select" value={qLang} onChange={(e) => setQLang(e.target.value)}>
                        <option value="c">C</option>
                        <option value="cpp">C++</option>
                        <option value="java">Java</option>
                        <option value="python">Python</option>
                      </select>
                    </Field>
                    <Field label="Starter Code (Optional)">
                      <textarea
                        className="fp-input"
                        rows={2}
                        style={{ fontFamily: 'monospace', fontSize: '12px' }}
                        placeholder="#include <stdio.h>..."
                        value={qCode}
                        onChange={(e) => setQCode(e.target.value)}
                      />
                    </Field>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '12.5px', fontWeight: 600 }}>Test Cases (Test #1 is sample, rest are hidden)</span>
                      <button type="button" className="fp-btn fp-btn-sm" onClick={() => setQTests((prev) => [...prev, { in: '', out: '' }])}>
                        <Plus size={12} /> Test Case
                      </button>
                    </div>
                    {qTests.map((tc, idx) => (
                      <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: '8px', alignItems: 'center' }}>
                        <input
                          className="fp-input"
                          placeholder={`Test #${idx + 1} Input`}
                          value={tc.in}
                          onChange={(e) => setQTests((prev) => prev.map((r, i) => (i === idx ? { ...r, in: e.target.value } : r)))}
                        />
                        <input
                          className="fp-input"
                          placeholder={`Test #${idx + 1} Expected Output`}
                          value={tc.out}
                          onChange={(e) => setQTests((prev) => prev.map((r, i) => (i === idx ? { ...r, out: e.target.value } : r)))}
                        />
                        {qTests.length > 1 && (
                          <button type="button" className="fp-btn fp-btn-sm" onClick={() => setQTests((prev) => prev.filter((_, i) => i !== idx))}>
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" className="fp-btn fp-btn-sm" onClick={() => setShowComposer(false)}>Cancel</button>
                <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" onClick={handleSaveCustomQuestion}>
                  <Plus size={13} /> {editingId ? 'Update Question' : 'Add to Question Paper'}
                </button>
              </div>
            </div>
          )}

          {/* Question Bank Picker Drawer */}
          {showBankPicker && (
            <div style={{ border: '1px solid var(--fp-border)', borderRadius: '12px', padding: '12px', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <SearchInput value={bankSearch} onChange={setBankSearch} placeholder="Search question bank..." />
                  <SegmentedControl
                    value={bankTypeFilter}
                    onChange={(v) => setBankTypeFilter(v as any)}
                    options={[
                      { value: 'all', label: 'All' },
                      { value: 'mcq', label: 'MCQs' },
                      { value: 'code', label: 'Coding' }
                    ]}
                  />
                </div>
                <button type="button" className="fp-btn fp-btn-sm" onClick={() => setShowBankPicker(false)}>
                  Done
                </button>
              </div>

              <div style={{ maxHeight: '210px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {bankLoading ? (
                  <div style={{ padding: '12px', fontSize: '13px', color: 'var(--fp-muted)' }}>Loading question bank…</div>
                ) : filteredBank.length === 0 ? (
                  <div style={{ padding: '12px', fontSize: '13px', color: 'var(--fp-muted)' }}>No matching questions in bank.</div>
                ) : (
                  filteredBank.slice(0, 60).map((b) => {
                    const added = paperOrder.includes(b.id);
                    return (
                      <div
                        key={b.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '8px 10px',
                          background: '#fff',
                          border: `1px solid ${added ? '#2563eb' : 'var(--fp-border)'}`,
                          borderRadius: '8px',
                          gap: '10px'
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, fontSize: '13px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {b.title}
                          </div>
                          <div style={{ fontSize: '11.5px', color: 'var(--fp-muted)' }}>
                            {b.type.toUpperCase()} · {b.topic} · L{b.level}{b.test_only ? ' · Test-only' : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          className={`fp-btn fp-btn-sm ${added ? 'fp-btn-primary' : ''}`}
                          onClick={() => toggleBankQuestion(b.id)}
                        >
                          {added ? 'Added ✓' : '+ Add'}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* Prepared Paper Question List */}
          {paperOrder.length === 0 ? (
            <div style={{ border: '1.5px dashed var(--fp-border)', borderRadius: '12px', padding: '22px', textAlign: 'center', color: 'var(--fp-muted)', fontSize: '13.5px' }}>
              Your question paper is empty. Click <b>+ MCQ</b>, <b>+ True / False</b>, <b>+ Coding</b>, <b>+ Short Answer</b>, <b>+ Descriptive</b>, or <b>Pick from Bank</b> above to prepare your paper.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '260px', overflowY: 'auto' }}>
              {paperOrder.map((id, idx) => {
                const cq = customMap.get(id);
                const bq = bankMap.get(id);
                const typeKey: PaperQuestionType = cq ? cq.type : bq?.type === 'code' ? 'code' : 'mcq';
                const title = cq?.title || bq?.title || id;
                const marks = cq?.marks || (typeKey === 'code' ? codeMark : mcqMark);
                return (
                  <div
                    key={id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '9px 12px',
                      border: '1px solid var(--fp-border)',
                      borderRadius: '10px',
                      background: '#fff',
                      gap: '10px'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                      <span style={{ fontWeight: 700, fontSize: '12.5px', color: 'var(--fp-muted)', width: '26px' }}>Q{idx + 1}</span>
                      <span className="fp-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        {TYPE_META[typeKey].icon} {TYPE_META[typeKey].label}
                      </span>
                      <span className="fp-pill">{marks}m</span>
                      <span style={{ fontWeight: 600, fontSize: '13px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {title}
                      </span>
                      <span style={{ fontSize: '11px', color: 'var(--fp-muted)' }}>({cq ? 'Custom' : 'Bank'})</span>
                    </div>
                    <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                      <button type="button" className="fp-btn fp-btn-sm" disabled={idx === 0} onClick={() => moveItem(idx, -1)} title="Move up">
                        <ArrowUp size={12} />
                      </button>
                      <button type="button" className="fp-btn fp-btn-sm" disabled={idx === paperOrder.length - 1} onClick={() => moveItem(idx, 1)} title="Move down">
                        <ArrowDown size={12} />
                      </button>
                      {cq && (
                        <button type="button" className="fp-btn fp-btn-sm" onClick={() => openEditComposer(cq)} title="Edit question">
                          <Edit3 size={12} />
                        </button>
                      )}
                      <button type="button" className="fp-btn fp-btn-sm" onClick={() => removeItem(id)} title="Remove from paper">
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};
