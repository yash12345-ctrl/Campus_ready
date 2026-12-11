import React, { useState } from 'react';
import './PracticeTab.css';
import { Topic, Track } from '../../types';
import { apiRequest } from '../../api/client';
import { Plus, Trash2, X, FolderPlus } from 'lucide-react';

interface PracticeTabProps {
  overview: any;
  onRefresh: () => void;
}

export const PracticeTab: React.FC<PracticeTabProps> = ({ overview, onRefresh }) => {
  const topics: Topic[] = overview?.topics || [];
  const tracks: Track[] = overview?.tracks || [
    { id: 'programming', name: 'Programming', icon: '💻' },
    { id: 'aptitude', name: 'Aptitude', icon: '🧮' },
    { id: 'technical', name: 'Technical / IT', icon: '🖥️' }
  ];
  const items: any[] = overview?.items || [];
  const solveCount: Record<string, number> = overview?.solveCount || {};
  const totalStudents = overview?.students?.length || 1;

  // Add Field (Topic) Modal State
  const [showAddField, setShowAddField] = useState(false);
  const [fieldName, setFieldName] = useState('');
  const [fieldTrack, setFieldTrack] = useState('programming');
  const [fieldNotes, setFieldNotes] = useState('');
  const [savingField, setSavingField] = useState(false);

  // Add Question in Topic Modal State
  const [targetTopic, setTargetTopic] = useState<Topic | null>(null);
  const [qType, setQType] = useState<'mcq' | 'code'>('mcq');
  const [qTitle, setQTitle] = useState('');
  const [qLevel, setQLevel] = useState(1);
  const [qText, setQText] = useState('');
  const [qOptions, setQOptions] = useState(['', '', '', '']);
  const [qAnswer, setQAnswer] = useState(0);
  const [sampleIn, setSampleIn] = useState('');
  const [sampleOut, setSampleOut] = useState('');
  const [testIn, setTestIn] = useState('');
  const [testOut, setTestOut] = useState('');
  const [savingQ, setSavingQ] = useState(false);

  const handleCreateField = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingField(true);
    try {
      await apiRequest('/faculty/topics', {
        method: 'POST',
        body: JSON.stringify({
          name: fieldName,
          track_id: fieldTrack,
          notes: fieldNotes
        })
      });
      setFieldName('');
      setFieldNotes('');
      setShowAddField(false);
      onRefresh();
    } catch (err: any) {
      alert(err.message || 'Failed to add field');
    } finally {
      setSavingField(false);
    }
  };

  const handleDeleteField = async (topic: Topic) => {
    if (!confirm(`Remove "${topic.name}" field? This will also remove it from the Student Practice view.`)) {
      return;
    }
    try {
      await apiRequest(`/faculty/topics/${encodeURIComponent(topic.id)}`, {
        method: 'DELETE'
      });
      onRefresh();
    } catch (err: any) {
      alert(err.message || 'Failed to remove field');
    }
  };

  const openAddQuestion = (topic: Topic) => {
    setTargetTopic(topic);
    setQType('mcq');
    setQTitle('');
    setQLevel(1);
    setQText('');
    setQOptions(['', '', '', '']);
    setQAnswer(0);
    setSampleIn('');
    setSampleOut('');
    setTestIn('');
    setTestOut('');
  };

  const handleCreateQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetTopic) return;
    setSavingQ(true);
    try {
      const payload: any = {
        title: qTitle,
        type: qType,
        topic: targetTopic.id,
        level: qLevel,
        question: qText
      };

      if (qType === 'mcq') {
        payload.options = qOptions.filter(Boolean);
        payload.answer = qAnswer;
      } else {
        payload.samples = [{ in: sampleIn, out: sampleOut }];
        payload.tests = [{ in: testIn || sampleIn, out: testOut || sampleOut }];
        payload.lang = 'c';
      }

      await apiRequest('/faculty/questions', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      setTargetTopic(null);
      onRefresh();
    } catch (err: any) {
      alert(err.message || 'Failed to add question');
    } finally {
      setSavingQ(false);
    }
  };

  return (
    <div className="analytics-apple-wrap">
      <div className="analytics-apple-card">
        <div className="analytics-apple-header">
          <div>
            <h2>Section Topic Heatmap &amp; Fields</h2>
            <p>
              Manage curriculum fields visible to students and add questions directly into any field.
            </p>
          </div>

          <button
            className="analytics-add-field-btn"
            onClick={() => setShowAddField(true)}
          >
            <FolderPlus size={15} />
            <span>Add Field</span>
          </button>
        </div>

        <div className="analytics-heatmap">
          {topics.map((t) => {
            const topicItems = items.filter((i) => i.topic === t.id);
            const totalSolves = topicItems.reduce((acc, i) => acc + (solveCount[i.id] || 0), 0);
            const maxPossible = topicItems.length * totalStudents;
            const pct = maxPossible > 0 ? Math.round((totalSolves / maxPossible) * 100) : 0;

            return (
              <div key={t.id} className="heatmap-card">
                <div>
                  <div className="heatmap-card-top">
                    <div className="heatmap-icon-badge">{t.icon}</div>
                    <span className="heatmap-pct-pill">{pct}%</span>
                  </div>
                  <div className="heatmap-title">{t.name}</div>
                  <div className="heatmap-sub">
                    {totalSolves} solves / {topicItems.length} problems
                  </div>
                  <div className="bar">
                    <span style={{ width: `${pct}%` }} />
                  </div>
                </div>

                <div className="heatmap-actions">
                  <button
                    className="heatmap-add-q-btn"
                    onClick={() => openAddQuestion(t)}
                  >
                    <Plus size={13} />
                    <span>Add Question</span>
                  </button>
                  <button
                    className="heatmap-del-btn"
                    onClick={() => handleDeleteField(t)}
                    title={`Remove ${t.name}`}
                    aria-label={`Remove ${t.name}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Add Field Modal */}
      {showAddField && (
        <div className="analytics-modal-backdrop" onClick={() => setShowAddField(false)}>
          <div className="analytics-modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="analytics-modal-header">
              <h3>Add New Practice Field</h3>
              <button
                className="analytics-modal-close"
                onClick={() => setShowAddField(false)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <form className="analytics-form-stack" onSubmit={handleCreateField}>
              <div className="analytics-field">
                <label>Field Name</label>
                <input
                  required
                  placeholder="e.g. Graph Algorithms, System Design"
                  value={fieldName}
                  onChange={(e) => setFieldName(e.target.value)}
                />
              </div>

              <div className="analytics-field">
                <label>Track</label>
                <select value={fieldTrack} onChange={(e) => setFieldTrack(e.target.value)}>
                  {tracks.map((tr) => (
                    <option key={tr.id} value={tr.id}>
                      {tr.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="analytics-field">
                <label>Key Concepts (optional, one per line)</label>
                <textarea
                  rows={3}
                  placeholder="BFS & DFS traversal&#10;Shortest path basics"
                  value={fieldNotes}
                  onChange={(e) => setFieldNotes(e.target.value)}
                />
              </div>

              <div className="analytics-modal-footer">
                <button
                  type="button"
                  className="analytics-cancel-btn"
                  onClick={() => setShowAddField(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="analytics-add-field-btn"
                  disabled={savingField}
                >
                  {savingField ? 'Creating...' : 'Create Field'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Question to Field Modal */}
      {targetTopic && (
        <div className="analytics-modal-backdrop" onClick={() => setTargetTopic(null)}>
          <div className="analytics-modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="analytics-modal-header">
              <h3>Add Question to {targetTopic.name}</h3>
              <button
                className="analytics-modal-close"
                onClick={() => setTargetTopic(null)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <form className="analytics-form-stack" onSubmit={handleCreateQuestion}>
              <div className="grid g2">
                <div className="analytics-field">
                  <label>Question Type</label>
                  <select value={qType} onChange={(e) => setQType(e.target.value as 'mcq' | 'code')}>
                    <option value="mcq">Multiple Choice (MCQ)</option>
                    <option value="code">Coding (Auto-graded)</option>
                  </select>
                </div>

                <div className="analytics-field">
                  <label>Difficulty</label>
                  <select value={qLevel} onChange={(e) => setQLevel(Number(e.target.value))}>
                    <option value={1}>Easy</option>
                    <option value={2}>Medium</option>
                    <option value={3}>Hard</option>
                  </select>
                </div>
              </div>

              <div className="analytics-field">
                <label>Question Title</label>
                <input
                  required
                  placeholder="e.g. Find Maximum Subarray Sum"
                  value={qTitle}
                  onChange={(e) => setQTitle(e.target.value)}
                />
              </div>

              <div className="analytics-field">
                <label>Problem Statement</label>
                <textarea
                  rows={3}
                  required
                  placeholder="Describe the problem clearly..."
                  value={qText}
                  onChange={(e) => setQText(e.target.value)}
                />
              </div>

              {qType === 'mcq' ? (
                <div className="analytics-field">
                  <label>Options (select the correct radio)</label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {qOptions.map((opt, idx) => (
                      <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <input
                          type="radio"
                          name="correctOpt"
                          checked={qAnswer === idx}
                          onChange={() => setQAnswer(idx)}
                          style={{ width: 'auto' }}
                        />
                        <input
                          placeholder={`Option ${String.fromCharCode(65 + idx)}`}
                          value={opt}
                          onChange={(e) => {
                            const next = [...qOptions];
                            next[idx] = e.target.value;
                            setQOptions(next);
                          }}
                          required={idx < 2}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="grid g2">
                  <div className="analytics-field">
                    <label>Sample Input</label>
                    <input
                      placeholder="e.g. 5"
                      value={sampleIn}
                      onChange={(e) => setSampleIn(e.target.value)}
                    />
                  </div>
                  <div className="analytics-field">
                    <label>Sample Output</label>
                    <input
                      placeholder="e.g. 120"
                      value={sampleOut}
                      onChange={(e) => setSampleOut(e.target.value)}
                    />
                  </div>
                  <div className="analytics-field">
                    <label>Test Case Input</label>
                    <input
                      placeholder="Defaults to Sample Input"
                      value={testIn}
                      onChange={(e) => setTestIn(e.target.value)}
                    />
                  </div>
                  <div className="analytics-field">
                    <label>Test Case Output</label>
                    <input
                      placeholder="Defaults to Sample Output"
                      value={testOut}
                      onChange={(e) => setTestOut(e.target.value)}
                    />
                  </div>
                </div>
              )}

              <div className="analytics-modal-footer">
                <button
                  type="button"
                  className="analytics-cancel-btn"
                  onClick={() => setTargetTopic(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="analytics-add-field-btn"
                  disabled={savingQ}
                >
                  {savingQ ? 'Saving...' : 'Add Question'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
