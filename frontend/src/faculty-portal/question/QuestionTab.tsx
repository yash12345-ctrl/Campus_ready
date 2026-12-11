import React, { useState, useEffect } from 'react';
import './QuestionTab.css';
import { apiRequest } from '../../api/client';
import { Plus, Trash2, CheckCircle, Code } from 'lucide-react';

export const QuestionTab: React.FC = () => {
  const [questions, setQuestions] = useState<any[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [type, setType] = useState('mcq');
  const [questionText, setQuestionText] = useState('');
  const [options, setOptions] = useState(['', '', '', '']);
  const [correctAnswer, setCorrectAnswer] = useState(0);
  const [sampleIn, setSampleIn] = useState('');
  const [sampleOut, setSampleOut] = useState('');
  const [loading, setLoading] = useState(false);

  const loadQuestions = async () => {
    try {
      const data = await apiRequest('/faculty/questions');
      setQuestions(data);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadQuestions();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const payload: any = {
        title,
        type,
        question: questionText
      };
      if (type === 'mcq') {
        payload.options = options.filter(Boolean);
        payload.answer = correctAnswer;
      } else {
        payload.samples = [{ in: sampleIn, out: sampleOut }];
      }

      await apiRequest('/faculty/questions', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      setShowAdd(false);
      loadQuestions();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Delete this question?')) return;
    try {
      await apiRequest(`/faculty/questions/${id}`, { method: 'DELETE' });
      loadQuestions();
    } catch (err: any) {
      alert(err.message);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div className="card">
        <div className="row spread">
          <div>
            <h2 style={{ margin: '0 0 4px' }}>Custom Question Authoring</h2>
            <p style={{ color: 'var(--muted)', margin: 0, fontSize: '14px' }}>
              Create MCQs or auto-graded coding challenges for your students.
            </p>
          </div>
          <button className="btn btn-brand btn-sm" onClick={() => setShowAdd(!showAdd)}>
            <Plus size={16} /> {showAdd ? 'Close' : 'Add Question'}
          </button>
        </div>

        {showAdd && (
          <form onSubmit={handleCreate} style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid var(--line)' }}>
            <div className="grid g2" style={{ marginBottom: '14px' }}>
              <div>
                <label>Question Type</label>
                <select value={type} onChange={(e) => setType(e.target.value)}>
                  <option value="mcq">Multiple Choice (MCQ)</option>
                  <option value="code">Coding (Auto-graded)</option>
                </select>
              </div>
              <div>
                <label>Title</label>
                <input required placeholder="e.g. Reverse a Linked List" value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>
            </div>

            <div style={{ marginBottom: '14px' }}>
              <label>Problem Statement</label>
              <textarea rows={3} required placeholder="Full question description..." value={questionText} onChange={(e) => setQuestionText(e.target.value)} />
            </div>

            {type === 'mcq' ? (
              <div style={{ marginBottom: '14px' }}>
                <label>Options (select the correct radio):</label>
                {options.map((opt, i) => (
                  <div key={i} className="row" style={{ marginBottom: '8px', gap: '8px' }}>
                    <input
                      type="radio"
                      name="correct"
                      checked={correctAnswer === i}
                      onChange={() => setCorrectAnswer(i)}
                      style={{ width: 'auto' }}
                    />
                    <input
                      placeholder={`Option ${String.fromCharCode(65 + i)}`}
                      value={opt}
                      onChange={(e) => {
                        const newOpts = [...options];
                        newOpts[i] = e.target.value;
                        setOptions(newOpts);
                      }}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid g2" style={{ marginBottom: '14px' }}>
                <div>
                  <label>Sample Input</label>
                  <textarea rows={2} value={sampleIn} onChange={(e) => setSampleIn(e.target.value)} />
                </div>
                <div>
                  <label>Sample Expected Output</label>
                  <textarea rows={2} value={sampleOut} onChange={(e) => setSampleOut(e.target.value)} />
                </div>
              </div>
            )}

            <button type="submit" className="btn btn-brand" disabled={loading}>
              {loading ? 'Saving...' : 'Save Question to Bank'}
            </button>
          </form>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {questions.map((q) => (
          <div key={q.id} className="card row spread" style={{ padding: '14px 18px' }}>
            <div>
              <span className={`tag ${q.type === 'code' ? 'tag-brand' : 'tag-accent'}`} style={{ marginRight: '8px' }}>
                {q.type.toUpperCase()}
              </span>
              <strong style={{ fontSize: '15px' }}>{q.title}</strong>
              <div style={{ fontSize: '13px', color: 'var(--muted)', marginTop: '4px' }}>
                {q.section} · Created {new Date(q.created_at).toLocaleDateString()}
              </div>
            </div>
            <button className="btn btn-ghost btn-sm" onClick={() => handleDelete(q.id)}>
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
