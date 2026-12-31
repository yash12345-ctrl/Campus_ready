import React, { useState, useEffect, useMemo } from 'react';
import { apiRequest } from '../../api/client';
import { PageHeader, Modal, SearchInput, SegmentedControl, EmptyState, Field, Toast, Alert } from '../shared/FacultyUI';
import { GitPullRequest, CheckCircle2, XCircle, Clock, Eye, Sparkles } from 'lucide-react';

interface ContributionRow {
  id: number;
  kind: 'coding' | 'mcq' | 'interview';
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
  author: { name: string; reg_no: string; role: string };
}

const STATUS_TONE: Record<string, string> = { pending: 'amber', approved: 'green', rejected: 'red' };
const LEVEL_TEXT: Record<number, string> = { 1: 'Easy', 2: 'Medium', 3: 'Hard' };

export const ContributionsTab: React.FC = () => {
  const [items, setItems] = useState<ContributionRow[]>([]);
  const [summary, setSummary] = useState({ total: 0, pending: 0, approved: 0, rejected: 0 });
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending');
  const [search, setSearch] = useState('');
  const [reviewing, setReviewing] = useState<ContributionRow | null>(null);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((c) => (c === msg ? '' : c)), 3800);
  };

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: ContributionRow[]; summary: typeof summary }>('/contributions');
      setItems(res.items || []);
      setSummary(res.summary || { total: 0, pending: 0, approved: 0, rejected: 0 });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (statusFilter !== 'all' && it.status !== statusFilter) return false;
      if (q && !`${it.title} ${it.topic} ${it.statement} ${it.author?.name || ''} ${it.author?.reg_no || ''}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [items, statusFilter, search]);

  const handleDecision = async (item: ContributionRow, status: 'approved' | 'rejected', reviewNote?: string) => {
    setSubmitting(true);
    setErr('');
    try {
      await apiRequest(`/contributions/${item.id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ status, review_note: reviewNote ?? note })
      });
      setReviewing(null);
      setNote('');
      await load();
      notify(
        status === 'approved'
          ? `Approved "${item.title}" — published to Question Bank and rewarded contributor +25 XP.`
          : `Rejected "${item.title}".`
      );
    } catch (e: any) {
      setErr(e.message || 'Review action failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fp-page">
      <Toast message={toast} />

      <PageHeader
        eyebrow="Content · Student Submissions"
        title="Student Contributions"
        subtitle="Review MCQs and coding questions submitted by students. Approving a question automatically publishes it to the Question Bank and awards +25 XP."
        kpis={[
          { label: <><Clock size={13} /> Pending Review</>, value: summary.pending, meta: 'Awaiting faculty decision', tone: 'accent' },
          { label: <><CheckCircle2 size={13} /> Approved</>, value: summary.approved, meta: 'Published to Question Bank', tone: 'green' },
          { label: <><XCircle size={13} /> Rejected</>, value: summary.rejected, meta: 'Returned with feedback' },
          { label: <><GitPullRequest size={13} /> Total Submitted</>, value: summary.total, meta: 'From your sections', tone: 'accent' }
        ]}
      />

      <section className="fp-card">
        <div className="fp-toolbar">
          <SearchInput value={search} onChange={setSearch} placeholder="Search title, topic, or student name..." />
          <SegmentedControl<'pending' | 'approved' | 'rejected' | 'all'>
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'pending', label: 'Pending', count: summary.pending },
              { value: 'approved', label: 'Approved', count: summary.approved },
              { value: 'rejected', label: 'Rejected', count: summary.rejected },
              { value: 'all', label: 'All', count: summary.total }
            ]}
          />
        </div>

        {loading ? (
          <EmptyState icon={<GitPullRequest size={19} />} title="Loading contributions..." message="Fetching student-submitted questions." />
        ) : !filtered.length ? (
          <EmptyState
            icon={<GitPullRequest size={19} />}
            title={statusFilter === 'pending' ? 'No pending contributions' : 'No matching contributions'}
            message="When students submit questions from their Contribute tab, they appear here for review."
          />
        ) : (
          <div className="fp-table-wrap" style={{ maxHeight: 620 }}>
            <table className="fp-table">
              <thead>
                <tr>
                  <th>Question</th>
                  <th>Submitted By</th>
                  <th>Type &amp; Topic</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => (
                  <tr key={c.id} onClick={() => { setReviewing(c); setNote(c.review_note || ''); setErr(''); }} style={{ cursor: 'pointer' }}>
                    <td>
                      <strong>{c.title}</strong>
                      <div className="fp-muted-text" style={{ maxWidth: 380, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {c.statement}
                      </div>
                    </td>
                    <td>
                      <strong>{c.author?.name || 'Student'}</strong>
                      <div className="fp-muted-text"><code>{c.author?.reg_no}</code> · {new Date(c.created_at).toLocaleDateString()}</div>
                    </td>
                    <td>
                      <span className="fp-pill accent">{c.kind.toUpperCase()}</span>{' '}
                      <span className="fp-pill">{c.topic}</span>{' '}
                      <span className="fp-pill">{LEVEL_TEXT[c.level] || 'Medium'}</span>
                    </td>
                    <td>
                      <span className={`fp-pill ${STATUS_TONE[c.status] || ''}`} style={{ textTransform: 'capitalize' }}>{c.status}</span>
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <div className="fp-actions" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                        <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" onClick={() => { setReviewing(c); setNote(c.review_note || ''); setErr(''); }}>
                          <Eye size={12} /> Review
                        </button>
                        {c.status !== 'approved' && (
                          <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" disabled={submitting} onClick={() => void handleDecision(c, 'approved', '')}>
                            <CheckCircle2 size={12} /> Approve
                          </button>
                        )}
                        {c.status !== 'rejected' && (
                          <button type="button" className="fp-btn fp-btn-secondary fp-btn-sm" disabled={submitting} onClick={() => void handleDecision(c, 'rejected', '')}>
                            <XCircle size={12} /> Reject
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {reviewing && (
        <Modal
          title={reviewing.title}
          subtitle={`Submitted by ${reviewing.author?.name || 'Student'} (${reviewing.author?.reg_no}) · ${reviewing.kind.toUpperCase()} · Topic: ${reviewing.topic}`}
          wide
          onClose={() => setReviewing(null)}
        >
          {err && <Alert kind="error">{err}</Alert>}
          <div className="fp-form" style={{ gap: 14 }}>
            <div className="fp-card" style={{ padding: 14 }}>
              <div className="fp-muted-text" style={{ fontWeight: 600, marginBottom: 6 }}>Statement</div>
              <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6, fontSize: 14 }}>{reviewing.statement}</div>
            </div>

            {reviewing.kind === 'mcq' && reviewing.options?.length ? (
              <div className="fp-card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div className="fp-muted-text" style={{ fontWeight: 600 }}>MCQ Options</div>
                {reviewing.options.map((o, idx) => (
                  <div
                    key={idx}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: reviewing.answer_index === idx ? '#f0fdf4' : '#fafafa',
                      border: `1px solid ${reviewing.answer_index === idx ? '#86efac' : '#e4e4e7'}`,
                      display: 'flex',
                      justifyContent: 'space-between'
                    }}
                  >
                    <span><strong>{String.fromCharCode(65 + idx)}.</strong> {o}</span>
                    {reviewing.answer_index === idx && <span className="fp-pill green">Correct</span>}
                  </div>
                ))}
              </div>
            ) : (reviewing.sample_input || reviewing.sample_out) ? (
              <div className="fp-form-grid">
                <div className="fp-card" style={{ padding: 12 }}>
                  <div className="fp-muted-text" style={{ fontWeight: 600 }}>Sample Input</div>
                  <pre className="fp-mono" style={{ margin: '6px 0 0', fontSize: 12 }}>{reviewing.sample_input || '(empty)'}</pre>
                </div>
                <div className="fp-card" style={{ padding: 12 }}>
                  <div className="fp-muted-text" style={{ fontWeight: 600 }}>Sample Output</div>
                  <pre className="fp-mono" style={{ margin: '6px 0 0', fontSize: 12 }}>{reviewing.sample_out || '(empty)'}</pre>
                </div>
              </div>
            ) : null}

            {reviewing.solution && (
              <div className="fp-card" style={{ padding: 12 }}>
                <div className="fp-muted-text" style={{ fontWeight: 600, marginBottom: 6 }}>Submitted Solution</div>
                <pre className="fp-mono" style={{ margin: 0, padding: 10, borderRadius: 8, background: '#18181b', color: '#f4f4f5', overflowX: 'auto', fontSize: 12 }}>
                  {reviewing.solution}
                </pre>
              </div>
            )}

            <Field label="Faculty Review Note (optional)">
              <textarea rows={2} placeholder="Feedback shown to the student..." value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>

            <div className="fp-modal-foot">
              <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setReviewing(null)}>Close</button>
              <button type="button" className="fp-btn fp-btn-secondary" disabled={submitting} onClick={() => void handleDecision(reviewing, 'rejected')}>
                <XCircle size={13} /> Reject
              </button>
              <button type="button" className="fp-btn fp-btn-primary" disabled={submitting} onClick={() => void handleDecision(reviewing, 'approved')}>
                <Sparkles size={13} /> Approve &amp; Publish (+25 XP)
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
