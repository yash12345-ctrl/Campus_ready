import React, { useCallback, useEffect, useState } from 'react';
import './Contribute.css';
import { apiRequest } from '../../api/client';
import {
  fetchTabSWR,
  getTabCacheAsync,
  getTabCacheSync,
  setTabCache
} from '../../api/cache';
import { Topic } from '../../types';
import {
  Bug,
  CheckCircle2,
  Clock,
  Code2,
  HelpCircle,
  RefreshCw,
  Send,
  Trash2,
  XCircle
} from 'lucide-react';

interface ContributeProps {
  topics: Topic[];
}

type ContribKind = 'coding' | 'mcq' | 'bug';

interface ContributionItem {
  id: number;
  kind: ContribKind;
  title: string;
  topic: string;
  level: number;
  company_tag: string | null;
  statement: string;
  sample_input: string | null;
  sample_out: string | null;
  options: string[] | null;
  answer_index: number | null;
  hint: string | null;
  solution: string | null;
  status: 'pending' | 'approved' | 'rejected';
  review_note: string | null;
  created_at: string;
  author: { id: string; name: string; reg_no: string; role: string } | null;
  canWithdraw: boolean;
}

interface ContribSummary {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
}

const DIFF_LABELS: Record<number, string> = { 1: 'Easy', 2: 'Medium', 3: 'Hard' };

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

interface ContribResponse {
  items: ContributionItem[];
  summary: ContribSummary;
  canReview: boolean;
}

export const Contribute: React.FC<ContributeProps> = ({ topics }) => {
  const cachedContrib = getTabCacheSync<ContribResponse>('contributions');
  const [items, setItems] = useState<ContributionItem[]>(() => cachedContrib?.items || []);
  const [summary, setSummary] = useState<ContribSummary>(
    () => cachedContrib?.summary || { total: 0, pending: 0, approved: 0, rejected: 0 }
  );
  const [canReview, setCanReview] = useState(() => Boolean(cachedContrib?.canReview));
  const [loading, setLoading] = useState(() => !cachedContrib);
  const [refreshing, setRefreshing] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [mobileSection, setMobileSection] = useState<'form' | 'list'>('form');

  // Form state
  const [kind, setKind] = useState<ContribKind>('coding');
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('arrays');
  const [level, setLevel] = useState<1 | 2 | 3>(2);
  const [companyTag, setCompanyTag] = useState('');
  const [statement, setStatement] = useState('');
  const [sampleInput, setSampleInput] = useState('');
  const [sampleOut, setSampleOut] = useState('');
  const [options, setOptions] = useState<string[]>(['', '', '', '']);
  const [answerIdx, setAnswerIdx] = useState<number>(0);
  const [hint, setHint] = useState('');
  const [solution, setSolution] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const topicLabel = (id: string) => topics.find((t) => t.id === id)?.name || id;

  const recomputeSummary = (list: ContributionItem[]): ContribSummary => ({
    total: list.length,
    pending: list.filter((i) => i.status === 'pending').length,
    approved: list.filter((i) => i.status === 'approved').length,
    rejected: list.filter((i) => i.status === 'rejected').length
  });

  const loadContributions = useCallback(async (isManual = false) => {
    const hasCached = Boolean(getTabCacheSync<ContribResponse>('contributions'));
    if (isManual) setRefreshing(true);
    else if (!hasCached) setLoading(true);
    try {
      if (!isManual && !hasCached) {
        const l2 = await getTabCacheAsync<ContribResponse>('contributions');
        if (l2) {
          const list = l2.items || [];
          setItems(list);
          setSummary(l2.summary || recomputeSummary(list));
          setCanReview(Boolean(l2.canReview));
          setLoading(false);
        }
      }

      const res = await fetchTabSWR<ContribResponse>(
        'contributions',
        () => apiRequest<ContribResponse>('/contributions'),
        { force: isManual, freshMs: 30_000 }
      );
      const list = res?.items || [];
      setItems(list);
      setSummary(res?.summary || recomputeSummary(list));
      setCanReview(Boolean(res?.canReview));
    } catch {
      // Leave current list if backend hasn't reloaded yet
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadContributions(false);
  }, [loadContributions]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr(null);
    setFormSuccess(null);

    if (title.trim().length < 4) {
      setFormErr('Please enter a descriptive title (at least 4 characters).');
      return;
    }
    if (statement.trim().length < 10) {
      setFormErr('Please write a detailed statement or description (at least 10 characters).');
      return;
    }
    if (kind === 'mcq' && options.some((o) => !o.trim())) {
      setFormErr('Please fill in all 4 MCQ options.');
      return;
    }

    setSubmitting(true);
    try {
      const payload: Record<string, any> = {
        kind,
        title: title.trim(),
        topic: kind === 'bug' ? 'platform' : topic,
        level,
        company_tag: companyTag.trim() || null,
        statement: statement.trim(),
        hint: hint.trim() || null
      };

      if (kind === 'coding') {
        payload.sample_input = sampleInput || null;
        payload.sample_out = sampleOut || null;
        payload.solution = solution || null;
      } else if (kind === 'mcq') {
        payload.options = options.map((o) => o.trim());
        payload.answer_index = answerIdx;
      }

      const created = await apiRequest<ContributionItem>('/contributions', {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      setItems((prev) => {
        const next = [created, ...prev];
        const nextSum = recomputeSummary(next);
        setSummary(nextSum);
        setTabCache('contributions', { items: next, summary: nextSum, canReview });
        return next;
      });
      setExpandedId(created.id);

      // Reset fields
      setTitle('');
      setCompanyTag('');
      setStatement('');
      setSampleInput('');
      setSampleOut('');
      setOptions(['', '', '', '']);
      setAnswerIdx(0);
      setHint('');
      setSolution('');
      setFormSuccess('Submitted for faculty review! Once approved, you earn +25 XP.');
      if (window.innerWidth <= 720) {
        setMobileSection('list');
      }
    } catch (err: any) {
      setFormErr(err?.message || 'Could not submit right now. Make sure the backend server is running.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async (id: number) => {
    try {
      await apiRequest(`/contributions/${id}`, { method: 'DELETE' });
      setItems((prev) => {
        const next = prev.filter((i) => i.id !== id);
        const nextSum = recomputeSummary(next);
        setSummary(nextSum);
        setTabCache('contributions', { items: next, summary: nextSum, canReview });
        return next;
      });
    } catch {
      // ignore
    }
  };

  const handleReview = async (id: number, status: 'approved' | 'rejected') => {
    try {
      const updated = await apiRequest<ContributionItem>(`/contributions/${id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          review_note:
            status === 'approved'
              ? 'Approved and published to the question bank (+25 XP awarded).'
              : 'Needs clearer problem statement or test case details.'
        })
      });
      setItems((prev) => {
        const next = prev.map((i) => (i.id === id ? updated : i));
        const nextSum = recomputeSummary(next);
        setSummary(nextSum);
        setTabCache('contributions', { items: next, summary: nextSum, canReview });
        return next;
      });
    } catch {
      // ignore
    }
  };

  return (
    <div className="ct">
      {/* Header & Metrics */}
      <header className="ct-header-card">
        <div className="ct-header-top">
          <div>
            <span className="ct-eyebrow">Community Question Bank</span>
            <h1 className="ct-title">Contribute</h1>
            <p className="ct-subtitle">
              Submit real placement coding problems, CS core MCQs, or platform bug reports for faculty review. Approved challenges earn <strong>+25 XP</strong> and get published to the bank.
            </p>
          </div>

          <button
            type="button"
            className="ct-btn ct-btn-secondary ct-refresh-btn"
            onClick={() => void loadContributions(true)}
            disabled={refreshing}
            aria-label="Refresh contributions"
            title="Refresh contributions"
          >
            <RefreshCw size={14} className={refreshing ? 'ct-spin' : ''} />
            <span className="ct-btn-label">Refresh</span>
          </button>
        </div>

        <div className="ct-kpi-grid">
          <div className="ct-kpi">
            <span className="ct-kpi-label">Total submitted</span>
            <strong className="ct-kpi-val">{summary.total}</strong>
          </div>
          <div className="ct-kpi">
            <span className="ct-kpi-label">Pending review</span>
            <strong className="ct-kpi-val amber">{summary.pending}</strong>
          </div>
          <div className="ct-kpi">
            <span className="ct-kpi-label">Approved (+25 XP)</span>
            <strong className="ct-kpi-val green">{summary.approved}</strong>
          </div>
          <div className="ct-kpi">
            <span className="ct-kpi-label">Needs changes</span>
            <strong className="ct-kpi-val red">{summary.rejected}</strong>
          </div>
        </div>
      </header>

      {/* Mobile Switcher: New Submission vs Tracker */}
      <div className="ct-mobile-tabs" role="tablist" aria-label="Contribute sections">
        <button
          type="button"
          role="tab"
          aria-selected={mobileSection === 'form'}
          className={`ct-mtab ${mobileSection === 'form' ? 'active' : ''}`}
          onClick={() => setMobileSection('form')}
        >
          New Submission
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileSection === 'list'}
          className={`ct-mtab ${mobileSection === 'list' ? 'active' : ''}`}
          onClick={() => setMobileSection('list')}
        >
          {canReview ? 'All Submissions' : 'My Submissions'} ({items.length})
        </button>
      </div>

      {/* Main Split Workspace */}
      <div className={`ct-workspace ct-mview-${mobileSection}`}>
        {/* Left: Structured Contribution Form */}
        <form className="ct-card ct-form" onSubmit={handleSubmit}>
          <div className="ct-card-head">
            <h2>New submission</h2>
            <div className="ct-kind-tabs" role="tablist" aria-label="Contribution type">
              <button
                type="button"
                role="tab"
                aria-selected={kind === 'coding'}
                className={`ct-kind-btn ${kind === 'coding' ? 'active' : ''}`}
                onClick={() => setKind('coding')}
              >
                <Code2 size={13} /> Coding
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={kind === 'mcq'}
                className={`ct-kind-btn ${kind === 'mcq' ? 'active' : ''}`}
                onClick={() => setKind('mcq')}
              >
                <HelpCircle size={13} /> MCQ
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={kind === 'bug'}
                className={`ct-kind-btn ${kind === 'bug' ? 'active' : ''}`}
                onClick={() => setKind('bug')}
              >
                <Bug size={13} /> Bug / Feedback
              </button>
            </div>
          </div>

          <div className="ct-form-body">
            <div className="ct-field">
              <label htmlFor="ct-title">
                {kind === 'bug' ? 'Issue title' : 'Question title'}
              </label>
              <input
                id="ct-title"
                type="text"
                className="ct-input"
                placeholder={
                  kind === 'coding'
                    ? 'e.g. Next Greater Element in Circular Array'
                    : kind === 'mcq'
                      ? 'e.g. Difference between DELETE and TRUNCATE in SQL'
                      : 'e.g. Test case mismatch on Rotate Left by K'
                }
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={160}
                required
              />
            </div>

            {kind !== 'bug' && (
              <div className="ct-row-3">
                <div className="ct-field">
                  <label htmlFor="ct-topic">Topic</label>
                  <select
                    id="ct-topic"
                    className="ct-select"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                  >
                    {topics.length > 0 ? (
                      topics.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))
                    ) : (
                      <>
                        <option value="arrays">Arrays</option>
                        <option value="strings">Strings</option>
                        <option value="os">Operating Systems</option>
                        <option value="dbms">DBMS</option>
                        <option value="networks">Computer Networks</option>
                      </>
                    )}
                  </select>
                </div>

                <div className="ct-field">
                  <label htmlFor="ct-level">Difficulty</label>
                  <select
                    id="ct-level"
                    className="ct-select"
                    value={level}
                    onChange={(e) => setLevel(Number(e.target.value) as 1 | 2 | 3)}
                  >
                    <option value={1}>Easy</option>
                    <option value={2}>Medium</option>
                    <option value={3}>Hard</option>
                  </select>
                </div>

                <div className="ct-field">
                  <label htmlFor="ct-company">Company / Source (optional)</label>
                  <input
                    id="ct-company"
                    type="text"
                    className="ct-input"
                    placeholder="e.g. Amazon, TCS Digital"
                    value={companyTag}
                    onChange={(e) => setCompanyTag(e.target.value)}
                    maxLength={60}
                  />
                </div>
              </div>
            )}

            <div className="ct-field">
              <label htmlFor="ct-stmt">
                {kind === 'bug'
                  ? 'Description & steps to reproduce'
                  : 'Problem statement'}
              </label>
              <textarea
                id="ct-stmt"
                className="ct-textarea"
                rows={4}
                placeholder={
                  kind === 'coding'
                    ? 'Explain the task clearly along with expected stdin and stdout format...'
                    : kind === 'mcq'
                      ? 'Write the complete question stem (include any code snippet if relevant)...'
                      : 'Describe the page/question affected and what happened...'
                }
                value={statement}
                onChange={(e) => setStatement(e.target.value)}
                required
              />
            </div>

            {kind === 'coding' && (
              <>
                <div className="ct-row-2">
                  <div className="ct-field">
                    <label htmlFor="ct-sin">Sample input (stdin)</label>
                    <textarea
                      id="ct-sin"
                      className="ct-textarea mono"
                      rows={3}
                      placeholder={'5\n1 2 3 4 5'}
                      value={sampleInput}
                      onChange={(e) => setSampleInput(e.target.value)}
                    />
                  </div>
                  <div className="ct-field">
                    <label htmlFor="ct-sout">Expected output (stdout)</label>
                    <textarea
                      id="ct-sout"
                      className="ct-textarea mono"
                      rows={3}
                      placeholder="15"
                      value={sampleOut}
                      onChange={(e) => setSampleOut(e.target.value)}
                    />
                  </div>
                </div>

                <div className="ct-field">
                  <label htmlFor="ct-sol">Reference solution (optional)</label>
                  <textarea
                    id="ct-sol"
                    className="ct-textarea mono"
                    rows={4}
                    placeholder="Paste your C / C++ / Java / Python reference code..."
                    value={solution}
                    onChange={(e) => setSolution(e.target.value)}
                  />
                </div>
              </>
            )}

            {kind === 'mcq' && (
              <div className="ct-field">
                <label>Answer options (select the correct one)</label>
                <div className="ct-mcq-opts">
                  {options.map((opt, idx) => (
                    <div key={idx} className="ct-mcq-opt-row">
                      <input
                        type="radio"
                        name="ct-mcq-correct"
                        checked={answerIdx === idx}
                        onChange={() => setAnswerIdx(idx)}
                        aria-label={`Mark option ${idx + 1} as correct`}
                      />
                      <input
                        type="text"
                        className="ct-input"
                        placeholder={`Option ${String.fromCharCode(65 + idx)}`}
                        value={opt}
                        onChange={(e) =>
                          setOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                        }
                        required
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {kind !== 'bug' && (
              <div className="ct-field">
                <label htmlFor="ct-hint">Hint / Explanation (optional)</label>
                <input
                  id="ct-hint"
                  type="text"
                  className="ct-input"
                  placeholder="Short hint or explanation of the optimal approach"
                  value={hint}
                  onChange={(e) => setHint(e.target.value)}
                />
              </div>
            )}

            {formErr && <div className="ct-banner err">{formErr}</div>}
            {formSuccess && <div className="ct-banner ok">{formSuccess}</div>}

            <div className="ct-form-foot">
              <button type="submit" className="ct-btn ct-btn-primary" disabled={submitting}>
                <Send size={14} />
                <span>{submitting ? 'Submitting...' : 'Submit for review'}</span>
              </button>
            </div>
          </div>
        </form>

        {/* Right: Real Review Tracker */}
        <section className="ct-card ct-tracker">
          <div className="ct-card-head">
            <h2>{canReview ? 'All student submissions' : 'Your submissions'}</h2>
            <span className="ct-head-count">{items.length} total</span>
          </div>

          {loading ? (
            <div className="cr-skel-list">
              {[0, 1, 2, 3].map((k) => (
                <div key={k} className="cr-skel-row">
                  <span className="cr-skel cr-skel-pill" />
                  <div className="cr-skel-stack">
                    <span className="cr-skel cr-skel-line" style={{ width: `${60 + (k % 3) * 12}%` }} />
                    <span className="cr-skel cr-skel-line-sm" />
                  </div>
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="ct-empty">
              <p>You haven&apos;t submitted any challenges or bug reports yet.</p>
              <span>Use the form on the left to send your first contribution to faculty.</span>
            </div>
          ) : (
            <ul className="ct-list">
              {items.map((item) => {
                const isOpen = expandedId === item.id;
                return (
                  <li key={item.id} className={`ct-item ${isOpen ? 'open' : ''}`}>
                    <div
                      className="ct-item-top"
                      onClick={() => setExpandedId((prev) => (prev === item.id ? null : item.id))}
                    >
                      <div className="ct-item-badges">
                        <span className={`ct-status ${item.status}`}>
                          {item.status === 'approved' ? (
                            <CheckCircle2 size={12} />
                          ) : item.status === 'rejected' ? (
                            <XCircle size={12} />
                          ) : (
                            <Clock size={12} />
                          )}
                          <span>
                            {item.status === 'approved'
                              ? 'Approved'
                              : item.status === 'rejected'
                                ? 'Needs changes'
                                : 'Pending review'}
                          </span>
                        </span>
                        <span className="ct-pill">{item.kind.toUpperCase()}</span>
                        {item.kind !== 'bug' && (
                          <span className="ct-pill">
                            {topicLabel(item.topic)} · {DIFF_LABELS[item.level] || 'Medium'}
                          </span>
                        )}
                        {item.company_tag && <span className="ct-pill accent">{item.company_tag}</span>}
                      </div>

                      <h3 className="ct-item-title">{item.title}</h3>

                      <div className="ct-item-meta">
                        <span>
                          {canReview && item.author ? `${item.author.name} · ` : ''}
                          Submitted {formatDate(item.created_at)}
                        </span>
                        <span className="ct-toggle-hint">{isOpen ? 'Hide details' : 'View details'}</span>
                      </div>
                    </div>

                    {isOpen && (
                      <div className="ct-item-details">
                        <p className="ct-item-stmt">{item.statement}</p>

                        {item.kind === 'coding' && (item.sample_input || item.sample_out) && (
                          <div className="ct-sample-grid">
                            <div>
                              <span>Sample Input</span>
                              <pre>{item.sample_input || '(none)'}</pre>
                            </div>
                            <div>
                              <span>Expected Output</span>
                              <pre>{item.sample_out || '(none)'}</pre>
                            </div>
                          </div>
                        )}

                        {item.kind === 'mcq' && item.options && (
                          <ul className="ct-preview-opts">
                            {item.options.map((opt, idx) => (
                              <li key={idx} className={item.answer_index === idx ? 'correct' : ''}>
                                <strong>{String.fromCharCode(65 + idx)}.</strong> {opt}
                              </li>
                            ))}
                          </ul>
                        )}

                        {item.review_note && (
                          <div className="ct-review-note">
                            <strong>Faculty note:</strong> {item.review_note}
                          </div>
                        )}

                        <div className="ct-item-actions">
                          {canReview && item.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                className="ct-mini-btn approve"
                                onClick={() => void handleReview(item.id, 'approved')}
                              >
                                <CheckCircle2 size={13} /> Approve &amp; Publish
                              </button>
                              <button
                                type="button"
                                className="ct-mini-btn reject"
                                onClick={() => void handleReview(item.id, 'rejected')}
                              >
                                <XCircle size={13} /> Reject
                              </button>
                            </>
                          )}
                          {item.canWithdraw && (
                            <button
                              type="button"
                              className="ct-mini-btn danger"
                              onClick={() => void handleWithdraw(item.id)}
                            >
                              <Trash2 size={12} /> Withdraw
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};
