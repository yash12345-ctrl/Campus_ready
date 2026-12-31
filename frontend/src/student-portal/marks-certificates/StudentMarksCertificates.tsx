import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest, getToken } from '../../api/client';
import { PageHeader, Modal, SegmentedControl, EmptyState, Toast } from '../../faculty-portal/shared/FacultyUI';
import { Award, FileSpreadsheet, Eye, FileDown, ExternalLink, CheckCircle2 } from 'lucide-react';

async function fetchAuthBlob(path: string): Promise<{ blob: Blob; filename: string }> {
  const token = getToken();
  const res = await fetch(`/api${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {}
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Download failed' }));
    throw new Error(err.error || 'Download failed');
  }
  const blob = await res.blob();
  const cd = res.headers.get('content-disposition') || '';
  const m = cd.match(/filename="?([^"]+)"?/i);
  return { blob, filename: m ? m[1] : 'certificate.pdf' };
}

export const StudentMarksCertificates: React.FC = () => {
  const [tab, setTab] = useState<'marks' | 'certificates'>('marks');
  const [marks, setMarks] = useState<any[]>([]);
  const [certs, setCerts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((c) => (c === msg ? '' : c)), 3500);
  };

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [mRes, cRes] = await Promise.all([
        apiRequest<any>('/student/marks'),
        apiRequest<any>('/student/certificates')
      ]);
      setMarks(mRes.marks || []);
      setCerts(cRes.certificates || []);
    } catch (err: any) {
      notify(err.message || 'Failed to load marks & certificates');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleOpenCert = async (cert: any, download: boolean) => {
    try {
      const { blob, filename } = await fetchAuthBlob(`/student/certificates/${cert.id}/download.pdf${download ? '' : '?inline=1'}`);
      const url = URL.createObjectURL(blob);
      if (download) {
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } else {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setPreviewTitle(`${cert.certificate_title} · ${cert.semester_label}`);
        setPreviewUrl(url);
      }
    } catch (err: any) {
      notify(err.message || 'Unable to load certificate PDF');
    }
  };

  const avgInternal = marks.filter((m) => m.total !== null).length
    ? Math.round(
        (marks.filter((m) => m.total !== null).reduce((s, m) => s + Number(m.total), 0) /
          marks.filter((m) => m.total !== null).length) *
          10
      ) / 10
    : 0;

  return (
    <div className="fp-page" style={{ maxWidth: 1180, margin: '0 auto', padding: '20px 24px 48px' }}>
      <Toast message={toast} />

      <PageHeader
        eyebrow="Academic Records"
        title="Marks & Certificates"
        subtitle="View your own published internal marks (CA1, CA2, Lab Tests, CA3 & Total /50) and download your released semester certificates."
        kpis={[
          { label: 'Published Sheets', value: marks.length, meta: 'your personal records' },
          { label: 'Avg Internal', value: marks.length ? `${avgInternal} / 50` : '—', meta: 'across published subjects', tone: 'accent' },
          { label: 'Certificates', value: certs.length, meta: 'released & verified', tone: 'green' }
        ]}
      />

      <div style={{ marginBottom: 18 }}>
        <SegmentedControl
          value={tab}
          onChange={(v) => setTab(v as 'marks' | 'certificates')}
          options={[
            { value: 'marks', label: `My Internal Marks (${marks.length})` },
            { value: 'certificates', label: `My Semester Certificates (${certs.length})` }
          ]}
        />
      </div>

      {loading ? (
        <div className="fp-card" style={{ padding: 32, textAlign: 'center', color: 'var(--fp-muted)' }}>Loading your academic records…</div>
      ) : tab === 'marks' ? (
        !marks.length ? (
          <EmptyState
            icon={<FileSpreadsheet size={30} />}
            title="No internal marks published yet"
            message="Once your faculty publishes internal marks for your section, your personal CA1, CA2, Lab Tests, CA3, and Total /50 breakdown will appear here."
          />
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(420px, 1fr))', gap: 16 }}>
            {marks.map((m) => (
              <article key={m.sheet_id} className="fp-card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <span className="fp-pill">{m.subject}</span>
                    <span className="fp-pill">{m.semester}</span>
                  </div>
                  <span className="fp-pill fp-pill-green">Published</span>
                </div>

                <div>
                  <h3 style={{ margin: 0, fontSize: 17 }}>{m.title}</h3>
                  {m.section && <div className="fp-muted-text" style={{ fontSize: 12.5, marginTop: 2 }}>Section: {m.section}</div>}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8, padding: '12px', borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0', textAlign: 'center' }}>
                  <div>
                    <span style={{ display: 'block', fontSize: 11, color: '#64748b' }}>CA1</span>
                    <strong style={{ fontSize: 14 }}>{m.ca1 ?? '—'}</strong>
                    <span style={{ display: 'block', fontSize: 10.5, color: '#94a3b8' }}>/{m.ca1_max}</span>
                  </div>
                  <div>
                    <span style={{ display: 'block', fontSize: 11, color: '#64748b' }}>CA2</span>
                    <strong style={{ fontSize: 14 }}>{m.ca2 ?? '—'}</strong>
                    <span style={{ display: 'block', fontSize: 10.5, color: '#94a3b8' }}>/{m.ca2_max}</span>
                  </div>
                  <div>
                    <span style={{ display: 'block', fontSize: 11, color: '#64748b' }}>Lab Tests</span>
                    <strong style={{ fontSize: 14 }}>{m.lab_tests ?? '—'}</strong>
                    <span style={{ display: 'block', fontSize: 10.5, color: '#94a3b8' }}>/{m.lab_max}</span>
                  </div>
                  <div>
                    <span style={{ display: 'block', fontSize: 11, color: '#64748b' }}>CA3</span>
                    <strong style={{ fontSize: 14 }}>{m.ca3 ?? '—'}</strong>
                    <span style={{ display: 'block', fontSize: 10.5, color: '#94a3b8' }}>/{m.ca3_max}</span>
                  </div>
                  <div style={{ borderLeft: '1px solid #e2e8f0', paddingLeft: 6 }}>
                    <span style={{ display: 'block', fontSize: 11, color: '#0f172a', fontWeight: 600 }}>Total</span>
                    <strong style={{ fontSize: 16, color: '#0f172a' }}>{m.total ?? '—'}</strong>
                    <span style={{ display: 'block', fontSize: 10.5, color: '#64748b' }}>/{m.total_max}</span>
                  </div>
                </div>

                {m.remarks && (
                  <div style={{ fontSize: 12.5, color: '#475569', background: '#f8fafc', padding: '8px 12px', borderRadius: 8 }}>
                    <b>Remarks:</b> {m.remarks}
                  </div>
                )}
              </article>
            ))}
          </div>
        )
      ) : !certs.length ? (
        <EmptyState
          icon={<Award size={30} />}
          title="No semester certificates released yet"
          message="When your faculty releases your semester certificate, you will be able to preview and download the official PDF here."
        />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(420px, 1fr))', gap: 16 }}>
          {certs.map((c) => (
            <article key={c.id} className="fp-card" style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 12, borderTop: '3px solid #0f172a' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span className="fp-pill fp-pill-green" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <CheckCircle2 size={12} /> Verified Certificate
                </span>
                <span className="fp-mono" style={{ fontSize: 11.5, color: '#64748b' }}>{c.certificate_no}</span>
              </div>

              <div>
                <h3 style={{ margin: 0, fontSize: 18 }}>{c.certificate_title}</h3>
                <div style={{ fontSize: 13.5, color: '#334155', marginTop: 4, fontWeight: 500 }}>
                  {c.course_title} · {c.semester_label}
                </div>
                <div className="fp-muted-text" style={{ fontSize: 12.5, marginTop: 2 }}>
                  {c.institution_name} · {c.department}
                </div>
              </div>

              {c.grade_note && (
                <div>
                  <span className="fp-pill">{c.grade_note}</span>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 12, borderTop: '1px solid #f1f5f9', marginTop: 'auto', gap: 8 }}>
                <span className="fp-muted-text" style={{ fontSize: 12 }}>
                  Issued: {c.issue_date || new Date(c.released_at).toLocaleDateString()}
                </span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="fp-btn fp-btn-sm" onClick={() => void handleOpenCert(c, false)}>
                    <Eye size={14} /> Preview PDF
                  </button>
                  <button type="button" className="fp-btn fp-btn-primary fp-btn-sm" onClick={() => void handleOpenCert(c, true)}>
                    <FileDown size={14} /> Download PDF
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {previewUrl && (
        <Modal wide title={previewTitle} subtitle="Official semester certificate PDF." onClose={() => setPreviewUrl(null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <iframe
              src={previewUrl}
              title="Semester Certificate Preview"
              style={{ width: '100%', height: 500, border: '1px solid #e2e8f0', borderRadius: 10 }}
            />
            <div className="fp-modal-foot">
              <a className="fp-btn fp-btn-secondary" href={previewUrl} target="_blank" rel="noreferrer">
                <ExternalLink size={14} /> Open in New Tab
              </a>
              <a className="fp-btn fp-btn-primary" href={previewUrl} download="semester-certificate.pdf">
                <FileDown size={14} /> Download PDF
              </a>
              <button type="button" className="fp-btn fp-btn-secondary" onClick={() => setPreviewUrl(null)}>Close</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
