import React, { useState, useEffect } from 'react';
import './FacultyTab.css';
import { apiRequest } from '../../api/client';
import { UserPlus, Shield, Check } from 'lucide-react';

export const FacultyTab: React.FC = () => {
  const [facultyList, setFacultyList] = useState<any[]>([]);
  const [regNo, setRegNo] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const loadFaculty = async () => {
    try {
      const data = await apiRequest('/admin/faculty');
      setFacultyList(data);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadFaculty();
  }, []);

  const handleAddFaculty = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await apiRequest('/admin/faculty', {
        method: 'POST',
        body: JSON.stringify({ reg_no: regNo, name, password })
      });
      setRegNo('');
      setName('');
      setPassword('');
      loadFaculty();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div className="card">
        <h3>Create Co-Faculty Account</h3>
        <p style={{ color: 'var(--muted)', fontSize: '13px', margin: '0 0 16px' }}>
          Grant co-faculty access to view assigned student sections and author questions.
        </p>

        <form onSubmit={handleAddFaculty} style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr) auto', gap: '12px', alignItems: 'end' }}>
          <div>
            <label>Faculty ID</label>
            <input required placeholder="e.g. FAC002" value={regNo} onChange={(e) => setRegNo(e.target.value)} />
          </div>
          <div>
            <label>Full Name</label>
            <input required placeholder="e.g. Prof. Alan Turing" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label>Temporary Password</label>
            <input required type="password" placeholder="Min 8 characters" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <button type="submit" className="btn btn-brand" disabled={loading}>
            <UserPlus size={16} /> Add Faculty
          </button>
        </form>
      </div>

      <div className="card">
        <h3 style={{ margin: '0 0 14px' }}>Faculty Directory</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {facultyList.map((f) => (
            <div key={f.id} className="row spread" style={{ padding: '12px 16px', background: '#f8fafc', borderRadius: '8px' }}>
              <div>
                <span style={{ fontWeight: 600 }}>{f.name}</span>
                <span style={{ color: 'var(--muted)', fontSize: '13px', marginLeft: '8px' }}>({f.reg_no})</span>
                {f.is_admin && <span className="tag tag-accent" style={{ marginLeft: '8px' }}>Super Admin</span>}
              </div>
              <div className="row" style={{ gap: '6px' }}>
                <span className="tag">{f.classes?.length || 0} Sections Assigned</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
