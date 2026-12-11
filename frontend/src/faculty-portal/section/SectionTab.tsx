import React, { useState, useEffect } from 'react';
import './SectionTab.css';
import { apiRequest } from '../../api/client';
import { Users, Upload, Plus } from 'lucide-react';

export const SectionTab: React.FC = () => {
  const [classes, setClasses] = useState<any[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<number | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [csvText, setCsvText] = useState('');
  const [msg, setMsg] = useState('');

  const loadClasses = async () => {
    try {
      const data = await apiRequest('/faculty/classes');
      setClasses(data);
      if (data.length && !selectedClassId) setSelectedClassId(data[0].id);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadClasses();
  }, []);

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/faculty/classes', {
        method: 'POST',
        body: JSON.stringify({ code, name })
      });
      setCode('');
      setName('');
      setMsg('Section created!');
      loadClasses();
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleImportCsv = async () => {
    if (!selectedClassId || !csvText.trim()) return;
    try {
      const res = await apiRequest(`/faculty/classes/${selectedClassId}/import`, {
        method: 'POST',
        body: JSON.stringify({ csv: csvText })
      });
      setMsg(`Imported ${res.created} new students, moved ${res.moved} existing.`);
      setCsvText('');
      loadClasses();
    } catch (err: any) {
      alert(err.message);
    }
  };

  return (
    <div className="section-layout">
      {/* Create Section */}
      <div className="card">
        <h3>Create New Academic Section</h3>
        <p style={{ color: 'var(--muted)', fontSize: '13px' }}>
          Define class sections (e.g. AI-2026-A) to assign tests and roster students.
        </p>

        <form onSubmit={handleCreateClass} style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '14px' }}>
          <div>
            <label>Section Code</label>
            <input required placeholder="e.g. CSE-3B-2026" value={code} onChange={(e) => setCode(e.target.value)} />
          </div>
          <div>
            <label>Section Name</label>
            <input required placeholder="e.g. Computer Science - III Year Section B" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <button type="submit" className="btn btn-brand" style={{ alignSelf: 'flex-start' }}>
            <Plus size={16} /> Create Section
          </button>
        </form>

        <div style={{ marginTop: '24px' }}>
          <h4>Active Sections:</h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {classes.map((c) => (
              <div key={c.id} className="row spread" style={{ padding: '8px 12px', background: '#f8fafc', borderRadius: '6px' }}>
                <span style={{ fontWeight: 600 }}>{c.code}</span>
                <span className="tag">{c._count?.users || 0} Students</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* CSV Bulk Student Import */}
      <div className="card">
        <h3>Import Students into Section</h3>
        <p style={{ color: 'var(--muted)', fontSize: '13px' }}>
          Paste CSV lines (<code>reg_no, name, password</code>) to batch create student accounts.
        </p>

        <div style={{ margin: '14px 0' }}>
          <label>Target Section</label>
          <select value={selectedClassId || ''} onChange={(e) => setSelectedClassId(Number(e.target.value))}>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.code} — {c.name}</option>
            ))}
          </select>
        </div>

        <textarea
          rows={6}
          placeholder="RA2411001,John Doe,Password@123&#10;RA2411002,Jane Smith,Password@123"
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          style={{ fontFamily: 'var(--mono)', fontSize: '13px', marginBottom: '12px' }}
        />

        <button className="btn btn-brand" onClick={handleImportCsv} disabled={!csvText.trim()}>
          <Upload size={16} /> Batch Import Students
        </button>

        {msg && <p style={{ color: 'var(--brand)', fontWeight: 600, fontSize: '14px', marginTop: '10px' }}>{msg}</p>}
      </div>
    </div>
  );
};
