import React, { useCallback, useEffect, useMemo, useState } from 'react';
import './Discuss.css';
import { apiRequest } from '../../api/client';
import {
  fetchTabSWR,
  getTabCacheAsync,
  getTabCacheSync,
  setTabCache
} from '../../api/cache';
import { Topic } from '../../types';
import {
  ArrowLeft,
  ArrowUp,
  MessageSquare,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  X
} from 'lucide-react';

interface DiscussProps {
  topics: Topic[];
  onSelectTopic: (topicId: string) => void;
}

interface AuthorInfo {
  id: string;
  name: string;
  reg_no: string;
  role: 'student' | 'faculty';
}

interface DiscussionSummary {
  id: number;
  title: string;
  body: string;
  category: string;
  topic_id: string | null;
  pinned: boolean;
  created_at: string;
  updated_at: string;
  author: AuthorInfo;
  replyCount: number;
  voteCount: number;
  upvoted: boolean;
  canDelete: boolean;
}

interface ReplyItem {
  id: number;
  body: string;
  created_at: string;
  author: AuthorInfo;
  canDelete: boolean;
}

interface DiscussionDetail extends DiscussionSummary {
  replies: ReplyItem[];
}

type CategoryKey = 'all' | 'dsa' | 'placements' | 'core-cs' | 'doubt' | 'general';
type SortMode = 'latest' | 'top' | 'discussed';

const CATEGORIES: { id: CategoryKey; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'dsa', label: 'DSA & Coding' },
  { id: 'placements', label: 'Placements' },
  { id: 'core-cs', label: 'Core CS' },
  { id: 'doubt', label: 'Doubts' },
  { id: 'general', label: 'General' }
];

const CAT_LABEL: Record<string, string> = {
  dsa: 'DSA & Coding',
  placements: 'Placements',
  'core-cs': 'Core CS',
  doubt: 'Doubt',
  general: 'General'
};

const formatRelative = (iso: string) => {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  const days = Math.floor(diffSec / 86400);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

const initials = (name: string) => {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
};

export const Discuss: React.FC<DiscussProps> = ({ topics, onSelectTopic }) => {
  const cachedList = getTabCacheSync<{ items: DiscussionSummary[] }>('discussions');
  const initialThreads = cachedList?.items || [];
  const initialSelectedId = initialThreads[0]?.id ?? null;
  const cachedDetail = initialSelectedId
    ? getTabCacheSync<DiscussionDetail>(`discussion:${initialSelectedId}`)
    : null;

  const [threads, setThreads] = useState<DiscussionSummary[]>(() => initialThreads);
  const [selectedId, setSelectedId] = useState<number | null>(() => initialSelectedId);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [detail, setDetail] = useState<DiscussionDetail | null>(() => cachedDetail);

  const [loadingList, setLoadingList] = useState(() => !cachedList);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [category, setCategory] = useState<CategoryKey>('all');
  const [sortMode, setSortMode] = useState<SortMode>('latest');
  const [search, setSearch] = useState('');

  // New discussion composer
  const [showComposer, setShowComposer] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<Exclude<CategoryKey, 'all'>>('dsa');
  const [newTopicId, setNewTopicId] = useState('');
  const [newBody, setNewBody] = useState('');
  const [postingThread, setPostingThread] = useState(false);
  const [composerErr, setComposerErr] = useState<string | null>(null);

  // Reply composer
  const [replyText, setReplyText] = useState('');
  const [postingReply, setPostingReply] = useState(false);
  const [replyErr, setReplyErr] = useState<string | null>(null);

  const topicLabel = useCallback(
    (id: string | null) => {
      if (!id) return null;
      return topics.find((t) => t.id === id)?.name || id;
    },
    [topics]
  );

  const loadList = useCallback(async (isManual = false) => {
    const hasCached = Boolean(getTabCacheSync<{ items: DiscussionSummary[] }>('discussions'));
    if (isManual) setRefreshing(true);
    else if (!hasCached) setLoadingList(true);
    setError(null);
    try {
      if (!isManual && !hasCached) {
        const l2 = await getTabCacheAsync<{ items: DiscussionSummary[] }>('discussions');
        if (l2?.items) {
          setThreads(l2.items);
          setSelectedId((prev) =>
            prev && l2.items.some((x) => x.id === prev) ? prev : l2.items[0]?.id ?? null
          );
          setLoadingList(false);
        }
      }

      const res = await fetchTabSWR<{ items: DiscussionSummary[] }>(
        'discussions',
        () => apiRequest<{ items: DiscussionSummary[] }>('/discussions'),
        { force: isManual, freshMs: 20_000 }
      );
      const items = res?.items || [];
      setThreads(items);
      setSelectedId((prev) =>
        prev && items.some((x) => x.id === prev) ? prev : items[0]?.id ?? null
      );
    } catch (err: any) {
      setError(err?.message || 'Unable to load discussions. Restart the backend server if it was not running in watch mode.');
    } finally {
      setLoadingList(false);
      setRefreshing(false);
    }
  }, []);

  const loadDetail = useCallback(async (id: number) => {
    const cacheKey = `discussion:${id}`;
    const l1 = getTabCacheSync<DiscussionDetail>(cacheKey);
    if (l1) {
      setDetail(l1);
      setLoadingDetail(false);
    } else {
      const l2 = await getTabCacheAsync<DiscussionDetail>(cacheKey);
      if (l2) {
        setDetail(l2);
        setLoadingDetail(false);
      } else {
        setLoadingDetail(true);
      }
    }
    setReplyErr(null);
    try {
      const res = await fetchTabSWR<DiscussionDetail>(
        cacheKey,
        () => apiRequest<DiscussionDetail>(`/discussions/${id}`),
        { force: false, freshMs: 15_000 }
      );
      setDetail(res);
    } catch {
      if (!l1) setDetail(null);
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    void loadList(false);
  }, [loadList]);

  useEffect(() => {
    if (selectedId) {
      void loadDetail(selectedId);
    } else {
      setDetail(null);
    }
  }, [selectedId, loadDetail]);

  useEffect(() => {
    if (!mobileDetailOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMobileDetailOpen(false);
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [mobileDetailOpen]);

  const visibleThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = threads.filter((t) => {
      if (category !== 'all' && t.category !== category) return false;
      if (q) {
        const inTitle = t.title.toLowerCase().includes(q);
        const inBody = t.body.toLowerCase().includes(q);
        const inAuthor = t.author.name.toLowerCase().includes(q);
        const inTopic = (topicLabel(t.topic_id) || '').toLowerCase().includes(q);
        if (!inTitle && !inBody && !inAuthor && !inTopic) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (sortMode === 'top') return b.voteCount - a.voteCount || new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      if (sortMode === 'discussed') return b.replyCount - a.replyCount || new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
    return sorted;
  }, [threads, category, search, sortMode, topicLabel]);

  const handleToggleVote = async (id: number, e?: React.MouseEvent) => {
    e?.stopPropagation();
    try {
      const res = await apiRequest<{ upvoted: boolean; voteCount: number }>(`/discussions/${id}/vote`, {
        method: 'POST'
      });
      setThreads((prev) => {
        const next = prev.map((t) =>
          t.id === id ? { ...t, upvoted: res.upvoted, voteCount: res.voteCount } : t
        );
        setTabCache('discussions', { items: next });
        return next;
      });
      setDetail((prev) => {
        if (!prev || prev.id !== id) return prev;
        const next = { ...prev, upvoted: res.upvoted, voteCount: res.voteCount };
        setTabCache(`discussion:${id}`, next);
        return next;
      });
    } catch {
      // ignore
    }
  };

  const handleCreateThread = async (e: React.FormEvent) => {
    e.preventDefault();
    setComposerErr(null);
    if (newTitle.trim().length < 4) {
      setComposerErr('Title must be at least 4 characters.');
      return;
    }
    if (newBody.trim().length < 8) {
      setComposerErr('Please add more detail (at least 8 characters).');
      return;
    }

    setPostingThread(true);
    try {
      const created = await apiRequest<DiscussionDetail>('/discussions', {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle.trim(),
          body: newBody.trim(),
          category: newCategory,
          topic_id: newTopicId || null
        })
      });
      setThreads((prev) => {
        const next = [created, ...prev];
        setTabCache('discussions', { items: next });
        return next;
      });
      setTabCache(`discussion:${created.id}`, created);
      setSelectedId(created.id);
      setDetail(created);
      setMobileDetailOpen(true);
      setNewTitle('');
      setNewBody('');
      setNewTopicId('');
      setShowComposer(false);
    } catch (err: any) {
      setComposerErr(err?.message || 'Could not post discussion.');
    } finally {
      setPostingThread(false);
    }
  };

  const handlePostReply = async () => {
    if (!detail) return;
    const text = replyText.trim();
    if (text.length < 2) {
      setReplyErr('Write a reply before posting.');
      return;
    }
    setPostingReply(true);
    setReplyErr(null);
    try {
      const reply = await apiRequest<ReplyItem>(`/discussions/${detail.id}/replies`, {
        method: 'POST',
        body: JSON.stringify({ body: text })
      });
      setDetail((prev) => {
        if (!prev) return prev;
        const next = { ...prev, replyCount: prev.replyCount + 1, replies: [...prev.replies, reply] };
        setTabCache(`discussion:${prev.id}`, next);
        return next;
      });
      setThreads((prev) => {
        const next = prev.map((t) =>
          t.id === detail.id ? { ...t, replyCount: t.replyCount + 1 } : t
        );
        setTabCache('discussions', { items: next });
        return next;
      });
      setReplyText('');
    } catch (err: any) {
      setReplyErr(err?.message || 'Failed to post reply.');
    } finally {
      setPostingReply(false);
    }
  };

  const handleDeleteThread = async (id: number) => {
    try {
      await apiRequest(`/discussions/${id}`, { method: 'DELETE' });
      setThreads((prev) => {
        const next = prev.filter((t) => t.id !== id);
        setTabCache('discussions', { items: next });
        setSelectedId((curr) => (curr === id ? next[0]?.id ?? null : curr));
        return next;
      });
      setMobileDetailOpen(false);
    } catch (err: any) {
      setError(err?.message || 'Failed to delete discussion.');
    }
  };

  const handleDeleteReply = async (discussionId: number, replyId: number) => {
    try {
      await apiRequest(`/discussions/${discussionId}/replies/${replyId}`, { method: 'DELETE' });
      setDetail((prev) =>
        prev && prev.id === discussionId
          ? {
              ...prev,
              replyCount: Math.max(0, prev.replyCount - 1),
              replies: prev.replies.filter((r) => r.id !== replyId)
            }
          : prev
      );
      setThreads((prev) =>
        prev.map((t) => (t.id === discussionId ? { ...t, replyCount: Math.max(0, t.replyCount - 1) } : t))
      );
    } catch {
      // ignore
    }
  };

  return (
    <div className="ds">
      {/* Header */}
      <header className="ds-header-card">
        <div className="ds-header-top">
          <div>
            <span className="ds-eyebrow">Campus Community</span>
            <h1 className="ds-title">Student Discussions</h1>
            <p className="ds-subtitle">
              Ask coding doubts, compare optimal solutions, and share placement interview experiences with classmates and faculty.
            </p>
          </div>

          <div className="ds-header-actions">
            <button
              type="button"
              className="ds-btn ds-btn-secondary ds-refresh-btn"
              onClick={() => void loadList(true)}
              disabled={refreshing}
              aria-label="Refresh discussions"
              title="Refresh discussions"
            >
              <RefreshCw size={14} className={refreshing ? 'ds-spin' : ''} />
              <span className="ds-btn-label">Refresh</span>
            </button>
            <button
              type="button"
              className="ds-btn ds-btn-primary"
              onClick={() => {
                setComposerErr(null);
                setShowComposer((v) => !v);
              }}
            >
              <Plus size={15} />
              <span className="ds-new-full">New discussion</span>
              <span className="ds-new-short">New post</span>
            </button>
          </div>
        </div>

        {/* Category Tabs + Search + Sort */}
        <div className="ds-toolbar">
          <div className="ds-cats" role="tablist" aria-label="Discussion categories">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={category === c.id}
                className={`ds-cat-btn ${category === c.id ? 'active' : ''}`}
                onClick={() => setCategory(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="ds-controls">
            <div className="ds-search-wrap">
              <Search size={14} className="ds-search-ico" />
              <input
                type="text"
                className="ds-search"
                placeholder="Search threads..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <button
                  type="button"
                  className="ds-search-clear"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <select
              className="ds-select"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              aria-label="Sort discussions"
            >
              <option value="latest">Latest</option>
              <option value="top">Most upvoted</option>
              <option value="discussed">Most discussed</option>
            </select>
          </div>
        </div>
      </header>

      {/* Inline New Thread Composer */}
      {showComposer && (
        <form className="ds-composer" onSubmit={handleCreateThread}>
          <div className="ds-composer-head">
            <h2>Start a new discussion</h2>
            <button
              type="button"
              className="ds-icon-close"
              onClick={() => setShowComposer(false)}
              aria-label="Close composer"
            >
              <X size={15} />
            </button>
          </div>

          <div className="ds-composer-row">
            <input
              type="text"
              className="ds-input"
              placeholder="Clear, specific title (e.g. How to handle negative numbers in Subarray Sum Equals K?)"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              maxLength={160}
              required
            />
          </div>

          <div className="ds-composer-meta">
            <select
              className="ds-select"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as Exclude<CategoryKey, 'all'>)}
              aria-label="Category"
            >
              <option value="dsa">DSA &amp; Coding</option>
              <option value="placements">Placements</option>
              <option value="core-cs">Core CS</option>
              <option value="doubt">Doubt</option>
              <option value="general">General</option>
            </select>

            <select
              className="ds-select"
              value={newTopicId}
              onChange={(e) => setNewTopicId(e.target.value)}
              aria-label="Related topic"
            >
              <option value="">Related topic (optional)</option>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <textarea
            className="ds-textarea"
            rows={4}
            placeholder="Describe your question, share your approach, or paste a short code snippet..."
            value={newBody}
            onChange={(e) => setNewBody(e.target.value)}
            maxLength={5000}
            required
          />

          {composerErr && <p className="ds-error-inline">{composerErr}</p>}

          <div className="ds-composer-foot">
            <button
              type="button"
              className="ds-btn ds-btn-secondary"
              onClick={() => setShowComposer(false)}
            >
              Cancel
            </button>
            <button type="submit" className="ds-btn ds-btn-primary" disabled={postingThread}>
              <Send size={13} />
              <span>{postingThread ? 'Posting...' : 'Post discussion'}</span>
            </button>
          </div>
        </form>
      )}

      {error && <div className="ds-alert">{error}</div>}

      {/* Master-Detail Forum Split */}
      <div className="ds-workspace">
        {/* Left: Thread Feed */}
        <section className="ds-feed-panel">
          {loadingList ? (
            <div className="cr-skel-list">
              {[0, 1, 2, 3, 4].map((k) => (
                <div key={k} className="cr-skel-row">
                  <span className="cr-skel cr-skel-pill" style={{ width: '36px', height: '42px', borderRadius: '8px' }} />
                  <div className="cr-skel-stack">
                    <span className="cr-skel cr-skel-line" style={{ width: `${65 + (k % 3) * 10}%` }} />
                    <span className="cr-skel cr-skel-line-sm" />
                  </div>
                </div>
              ))}
            </div>
          ) : visibleThreads.length === 0 ? (
            <div className="ds-empty">
              <p>No discussions found in this view.</p>
              <button
                type="button"
                className="ds-btn ds-btn-primary"
                onClick={() => setShowComposer(true)}
              >
                Start the first discussion
              </button>
            </div>
          ) : (
            <ul className="ds-thread-list">
              {visibleThreads.map((t) => {
                const isSelected = selectedId === t.id;
                return (
                  <li
                    key={t.id}
                    className={`ds-thread-item ${isSelected ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedId(t.id);
                      setMobileDetailOpen(true);
                    }}
                  >
                    <button
                      type="button"
                      className={`ds-vote-btn ${t.upvoted ? 'upvoted' : ''}`}
                      onClick={(e) => void handleToggleVote(t.id, e)}
                      title={t.upvoted ? 'Remove upvote' : 'Upvote discussion'}
                    >
                      <ArrowUp size={13} strokeWidth={2.3} />
                      <span>{t.voteCount}</span>
                    </button>

                    <div className="ds-thread-body">
                      <div className="ds-thread-badges">
                        {t.pinned && (
                          <span className="ds-pin-tag">
                            <Pin size={10} /> Pinned
                          </span>
                        )}
                        <span className="ds-cat-tag">{CAT_LABEL[t.category] || t.category}</span>
                        {t.topic_id && (
                          <span className="ds-topic-tag">{topicLabel(t.topic_id)}</span>
                        )}
                      </div>

                      <h3 className="ds-thread-title">{t.title}</h3>

                      <div className="ds-thread-foot">
                        <span className="ds-author-meta">
                          <strong>{t.author.name}</strong>
                          {t.author.role === 'faculty' && <span className="ds-fac-tag">Faculty</span>}
                          {' · '}
                          {formatRelative(t.created_at)}
                        </span>
                        <span className="ds-reply-count">
                          <MessageSquare size={12} /> {t.replyCount}
                        </span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Right: Active Thread & Replies (full-screen sheet on mobile/tablet) */}
        <div
          className={`ds-detail-backdrop ${mobileDetailOpen ? 'open' : ''}`}
          onClick={() => setMobileDetailOpen(false)}
        >
          <section
            className="ds-detail-panel"
            aria-label="Selected discussion"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ds-mobile-bar">
              <button
                type="button"
                className="ds-mobile-back"
                onClick={() => setMobileDetailOpen(false)}
              >
                <ArrowLeft size={16} />
                <span>Discussions</span>
              </button>
              {detail && (
                <div className="ds-detail-actions">
                  <button
                    type="button"
                    className={`ds-vote-pill ${detail.upvoted ? 'upvoted' : ''}`}
                    onClick={() => void handleToggleVote(detail.id)}
                  >
                    <ArrowUp size={13} strokeWidth={2.3} />
                    <span>{detail.voteCount}</span>
                  </button>
                  {detail.canDelete && (
                    <button
                      type="button"
                      className="ds-del-btn"
                      onClick={() => void handleDeleteThread(detail.id)}
                      title="Delete discussion"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              )}
            </div>

            {loadingDetail ? (
              <div className="cr-skel-list" style={{ padding: '24px' }}>
                <span className="cr-skel cr-skel-line-lg" />
                <span className="cr-skel cr-skel-line" style={{ width: '92%' }} />
                <span className="cr-skel cr-skel-line" style={{ width: '80%' }} />
                <span className="cr-skel cr-skel-line" style={{ width: '64%' }} />
              </div>
            ) : !detail ? (
              <div className="ds-empty">
                <MessageSquare size={24} />
                <p>Select a discussion thread to read replies and join the conversation.</p>
              </div>
            ) : (
              <>
                <div className="ds-detail-scroll">
                  <div className="ds-detail-head">
                    <div className="ds-detail-tags">
                      {detail.pinned && (
                        <span className="ds-pin-tag">
                          <Pin size={10} /> Pinned
                        </span>
                      )}
                      <span className="ds-cat-tag">{CAT_LABEL[detail.category] || detail.category}</span>
                      {detail.topic_id && (
                        <button
                          type="button"
                          className="ds-topic-link"
                          onClick={() => {
                            setMobileDetailOpen(false);
                            if (detail.topic_id) onSelectTopic(detail.topic_id);
                          }}
                        >
                          Practice {topicLabel(detail.topic_id)} →
                        </button>
                      )}
                    </div>

                    <h2 className="ds-detail-title">{detail.title}</h2>

                    <div className="ds-detail-author-row">
                      <div className="ds-author-chip">
                        <span className={`ds-avatar ${detail.author.role === 'faculty' ? 'fac' : ''}`}>
                          {initials(detail.author.name)}
                        </span>
                        <div>
                          <span className="ds-author-name">
                            {detail.author.name}
                            {detail.author.role === 'faculty' && (
                              <span className="ds-fac-tag">Faculty</span>
                            )}
                          </span>
                          <span className="ds-author-time">
                            {detail.author.reg_no} · {formatRelative(detail.created_at)}
                          </span>
                        </div>
                      </div>

                      <div className="ds-detail-actions ds-desktop-actions">
                        <button
                          type="button"
                          className={`ds-vote-pill ${detail.upvoted ? 'upvoted' : ''}`}
                          onClick={() => void handleToggleVote(detail.id)}
                        >
                          <ArrowUp size={13} strokeWidth={2.3} />
                          <span>{detail.voteCount}</span>
                        </button>
                        {detail.canDelete && (
                          <button
                            type="button"
                            className="ds-del-btn"
                            onClick={() => void handleDeleteThread(detail.id)}
                            title="Delete discussion"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="ds-detail-content">{detail.body}</div>
                  </div>

                  {/* Replies List */}
                  <div className="ds-replies-section">
                    <div className="ds-replies-head">
                      {detail.replies.length}{' '}
                      {detail.replies.length === 1 ? 'Reply' : 'Replies'}
                    </div>

                    {detail.replies.length === 0 ? (
                      <p className="ds-no-replies">No replies yet. Be the first to respond below.</p>
                    ) : (
                      <ul className="ds-replies-list">
                        {detail.replies.map((r) => (
                          <li key={r.id} className="ds-reply-card">
                            <div className="ds-reply-top">
                              <div className="ds-author-chip sm">
                                <span className={`ds-avatar sm ${r.author.role === 'faculty' ? 'fac' : ''}`}>
                                  {initials(r.author.name)}
                                </span>
                                <span className="ds-author-name">
                                  {r.author.name}
                                  {r.author.role === 'faculty' && (
                                    <span className="ds-fac-tag">Faculty</span>
                                  )}
                                </span>
                                <span className="ds-reply-time">· {formatRelative(r.created_at)}</span>
                              </div>

                              {r.canDelete && (
                                <button
                                  type="button"
                                  className="ds-del-btn sm"
                                  onClick={() => void handleDeleteReply(detail.id, r.id)}
                                  title="Delete reply"
                                >
                                  <Trash2 size={12} />
                                </button>
                              )}
                            </div>
                            <p className="ds-reply-body">{r.body}</p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                {/* Live Reply Composer */}
                <div className="ds-reply-composer">
                  <textarea
                    className="ds-reply-input"
                    rows={3}
                    placeholder="Write a helpful reply... (Ctrl+Enter to post)"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                        e.preventDefault();
                        void handlePostReply();
                      }
                    }}
                  />
                  {replyErr && <p className="ds-error-inline">{replyErr}</p>}
                  <div className="ds-reply-foot">
                    <span className="ds-reply-hint">Press Ctrl+Enter to submit</span>
                    <button
                      type="button"
                      className="ds-btn ds-btn-primary sm"
                      onClick={() => void handlePostReply()}
                      disabled={postingReply || !replyText.trim()}
                    >
                      <Send size={13} />
                      <span>{postingReply ? 'Posting...' : 'Post reply'}</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
