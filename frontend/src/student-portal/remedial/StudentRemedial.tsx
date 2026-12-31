import React, { useState, useEffect, useCallback, useRef } from 'react';
import './StudentRemedial.css';
import { apiRequest } from '../../api/client';
import { startRemedialAiProctor, captureVideoSnapshot, AiProctorStatus } from '../../security/remedialAiProctor';
import { Clock, Camera, CameraOff, ScanFace, Play, Send, AlertTriangle, CheckCircle2, XCircle, RotateCcw, ArrowLeft, ShieldAlert } from 'lucide-react';

export const StudentRemedial: React.FC = () => {
  const [tests, setTests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [gateTest, setGateTest] = useState<any | null>(null);
  const [session, setSession] = useState<any | null>(null);
  const [code, setCode] = useState('');
  const [lang, setLang] = useState('c');
  const [timeLeft, setTimeLeft] = useState(0);
  const [flagsCount, setFlagsCount] = useState(0);
  const [flagFeed, setFlagFeed] = useState<string[]>([]);
  const [runResult, setRunResult] = useState<any | null>(null);
  const [running, setRunning] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState<{ title: string; detail: string; err?: boolean } | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraErr, setCameraErr] = useState<string | null>(null);
  const [aiStatus, setAiStatus] = useState<AiProctorStatus | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const gateVidRef = useRef<HTMLVideoElement | null>(null);
  const camBoxRef = useRef<HTMLDivElement | null>(null);
  const hudVidRef = useRef<HTMLVideoElement | null>(null);
  const codeRef = useRef('');
  const langRef = useRef('c');
  const doneRef = useRef(false);

  useEffect(() => { codeRef.current = code; langRef.current = lang; }, [code, lang]);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraReady(false);
  }, []);

  const fetchTests = useCallback(async () => {
    try {
      const res = await apiRequest<{ tests: any[] }>('/student/remedial-tests');
      setTests(res.tests || []);
    } catch (e: any) {
      setError(e.message || 'Failed to load remedial tests');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiRequest<{ tests: any[] }>('/student/remedial-tests')
      .then((res) => { if (active) setTests(res.tests || []); })
      .catch((e: any) => { if (active) setError(e.message || 'Failed to load remedial tests'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; stopCamera(); };
  }, [stopCamera]);

  const enableCamera = async () => {
    setCameraErr(null);
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) return setCameraErr('Webcam not supported in this browser.');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: 'user' }, audio: false });
      const track = stream.getVideoTracks()[0];
      if (!track || track.readyState !== 'live') {
        setCameraReady(false);
        setCameraErr('Camera stream is not active. Please start your camera and try again.');
        return;
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = stream;
      track.addEventListener('ended', () => {
        setCameraReady(false);
        setCameraErr('Camera turned off. Please start your camera to continue.');
      });
      setCameraReady(true);
      if (gateVidRef.current) { gateVidRef.current.srcObject = stream; void gateVidRef.current.play().catch(() => {}); }
    } catch {
      setCameraReady(false);
      setCameraErr('Camera permission denied. Allow webcam access to start.');
    }
  };

  useEffect(() => {
    const el = gateTest ? gateVidRef.current : session ? hudVidRef.current : null;
    if (el && streamRef.current) { el.srcObject = streamRef.current; void el.play().catch(() => {}); }
  }, [gateTest, session, cameraReady]);

  const launchAttempt = async (t: any, camVerified: boolean) => {
    setError(null);
    try {
      const res = await apiRequest<any>(`/student/remedial-tests/${t.id}/start`, {
        method: 'POST',
        body: JSON.stringify({ camera_verified: camVerified })
      });
      doneRef.current = false;
      setGateTest(null);
      setSession(res);
      setCode(res.attempt.source_code || res.program.starter_code || '');
      setLang(res.attempt.lang || res.test.languages?.[0] || 'c');
      setFlagsCount(res.attempt.flags_count || 0);
      setFlagFeed([]);
      setRunResult(null);
      setBanner(null);
      setTimeLeft(Math.max(0, Math.floor((new Date(res.attempt.deadline).getTime() - Date.now()) / 1000)));
    } catch (e: any) {
      setError(e.message || 'Could not start remedial test');
    }
  };

  const reportBeat = useCallback(async (flags: Array<{ type: string; detail: string }> = [], snapshot?: string, snapshot_reason?: string) => {
    if (!session || doneRef.current) return;
    try {
      const res = await apiRequest<any>(`/student/remedial-tests/${session.test.id}/attempts/${session.attempt.id}/beat`, {
        method: 'POST',
        body: JSON.stringify({ flags, snapshot, snapshot_reason, source_code: codeRef.current, lang: langRef.current })
      });
      if (typeof res.flags_count === 'number') setFlagsCount(res.flags_count);
      if (res.auto_submitted) {
        doneRef.current = true;
        stopCamera();
        setBanner({ title: 'Auto-Submitted at Flag Limit', detail: res.reason || 'Proctoring limit reached.', err: true });
        setSession(null);
        await fetchTests();
      }
    } catch {}
  }, [session, stopCamera, fetchTests]);

  const handleSubmit = useCallback(async (auto = false, reason = 'Submitted by student') => {
    if (!session || doneRef.current) return;
    doneRef.current = true;
    setSubmitting(true);
    try {
      const res = await apiRequest<any>(`/student/remedial-tests/${session.test.id}/attempts/${session.attempt.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({ source_code: codeRef.current, lang: langRef.current, auto_submitted: auto, reason })
      });
      stopCamera();
      const countText = res.tests_total != null ? `Tests passed: ${res.tests_passed}/${res.tests_total}.` : 'Recorded for faculty rubric marking.';
      setBanner({ title: auto ? 'Auto-Submitted' : 'Remedial Test Submitted!', detail: `${countText} Flags: ${res.flags_count ?? flagsCount}.`, err: auto });
      setSession(null);
      await fetchTests();
    } catch (e: any) {
      doneRef.current = false;
      setError(e.message || 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  }, [session, stopCamera, fetchTests, flagsCount]);

  useEffect(() => {
    if (!session) return;
    const id = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) { window.clearInterval(id); void handleSubmit(true, 'Timer expired'); return 0; }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [session, handleSubmit]);

  useEffect(() => {
    if (!session) return;
    const t = session.test;
    const pushAlert = (msg: string) => setFlagFeed((p) => [msg, ...p.slice(0, 5)]);
    const onVis = () => { if (document.hidden) { pushAlert('Tab switch detected'); void reportBeat([{ type: 'tab-switch', detail: 'Switched tab' }]); } };
    const onBlur = () => { if (!document.hidden) { pushAlert('Window focus lost'); void reportBeat([{ type: 'window-blur', detail: 'Window focus lost' }]); } };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('blur', onBlur);

    const track = streamRef.current?.getVideoTracks()[0];
    const onTrackEnd = () => { pushAlert('Camera disconnected'); void reportBeat([{ type: 'camera-off', detail: 'Camera stopped mid-test' }]); };
    track?.addEventListener('ended', onTrackEnd);

    const snapId = t.camera_mode !== 'off'
      ? window.setInterval(() => {
          const snap = hudVidRef.current ? captureVideoSnapshot(hudVidRef.current) : undefined;
          if (snap) void reportBeat([], snap, 'periodic');
        }, 20000)
      : null;

    const stopAi = t.camera_mode === 'ai_browser' && hudVidRef.current
      ? startRemedialAiProctor({
          video: hudVidRef.current, checkPhone: Boolean(t.ai_check_phone),
          checkSecondPerson: Boolean(t.ai_check_second_person), checkFace: Boolean(t.ai_check_face),
          onStatus: setAiStatus,
          onFlag: ({ type, detail, snapshot }) => { pushAlert(`AI [${type}]: ${detail}`); void reportBeat([{ type, detail }], snapshot, type); }
        })
      : null;

    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('blur', onBlur);
      track?.removeEventListener('ended', onTrackEnd);
      if (snapId !== null) window.clearInterval(snapId);
      stopAi?.();
    };
  }, [session, reportBeat]);

  const handleRun = async () => {
    if (!session) return;
    setRunning(true);
    setRunResult(null);
    try {
      setRunResult(await apiRequest(`/student/remedial-tests/${session.test.id}/attempts/${session.attempt.id}/run`, {
        method: 'POST', body: JSON.stringify({ source_code: code, lang })
      }));
    } catch (e: any) {
      setRunResult({ compile_output: e.message || 'Run failed' });
    } finally {
      setRunning(false);
    }
  };

  if (gateTest) {
    const isAi = gateTest.camera_mode === 'ai_browser';
    const handleGateStart = () => {
      const track = streamRef.current?.getVideoTracks()?.[0];
      if (!cameraReady || !track || track.readyState !== 'live') {
        const msg = 'Camera is not started. Please turn on your camera first to start this test.';
        setCameraErr(msg);
        setError(msg);
        camBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      void launchAttempt(gateTest, true);
    };
    return (
      <div className="srem-page">
        <div className="srem-panel" style={{ maxWidth: 600, margin: '0 auto' }}>
          <button className="btn btn-ghost btn-sm" onClick={() => { stopCamera(); setError(null); setCameraErr(null); setGateTest(null); }}><ArrowLeft size={14} /> Back</button>
          <h2 style={{ margin: '10px 0 4px' }}>{gateTest.title}</h2>
          <p style={{ margin: '0 0 12px', color: 'var(--muted)', fontSize: 13.5 }}>
            {gateTest.plan_type_label} · {gateTest.duration_min} min · Auto-submit at {gateTest.flag_limit} flags
          </p>
          <div ref={camBoxRef} className="srem-banner" style={{ borderColor: cameraReady ? '#22c55e' : cameraErr ? '#ef4444' : '#cbd5e1', background: cameraReady ? '#f0fdf4' : cameraErr ? '#fef2f2' : isAi ? '#eef2ff' : '#f8fafc', color: '#334155' }}>
            <strong>{isAi ? 'AI-in-Browser Proctoring' : 'Snapshot Proctoring'} — Camera Required</strong>
            <div style={{ marginTop: 4 }}>
              {isAi
                ? `Checks: ${[gateTest.ai_check_phone && 'Phone', gateTest.ai_check_second_person && 'Second Person', gateTest.ai_check_face && 'Face'].filter(Boolean).join(', ')}.`
                : 'Webcam stays active for periodic snapshots.'}
            </div>
            {cameraReady ? (
              <div style={{ textAlign: 'center', marginTop: 12 }}>
                <video ref={gateVidRef} autoPlay muted playsInline className="srem-gate-vid" />
                <div style={{ color: '#15803d', fontWeight: 700, fontSize: 13, marginTop: 4 }}>✓ Camera Ready</div>
              </div>
            ) : (
              <div style={{ marginTop: 10 }}>
                <button type="button" className="btn btn-brand btn-sm" onClick={() => void enableCamera()}><Camera size={14} /> Turn On Camera</button>
                {cameraErr && <div role="alert" style={{ color: '#dc2626', fontWeight: 600, fontSize: 13, marginTop: 6 }}>{cameraErr}</div>}
              </div>
            )}
          </div>
          {error && (
            <div role="alert" className="srem-banner err srem-row">
              <span>{error}</span>
              {!cameraReady && (
                <button type="button" className="btn btn-brand btn-sm" onClick={() => void enableCamera()}>
                  <Camera size={14} /> Start Camera
                </button>
              )}
            </div>
          )}
          <div className="srem-row" style={{ justifyContent: 'flex-start' }}>
            <button type="button" className="btn btn-brand" onClick={handleGateStart}><Play size={15} /> Start Test</button>
            <button type="button" className="btn btn-ghost" onClick={() => { stopCamera(); setError(null); setCameraErr(null); setGateTest(null); }}>Cancel</button>
          </div>
        </div>
      </div>
    );
  }

  if (session) {
    const t = session.test, prog = session.program;
    const mins = Math.floor(timeLeft / 60), secs = timeLeft % 60;
    return (
      <div className="srem-page">
        <div className="srem-bar">
          <div>
            <strong>{t.title}</strong>
            <div style={{ fontSize: 12, color: '#94a3b8' }}>
              Attempt {session.attempt.attempt_no}/{session.attempt.max_allowed_attempts}{session.attempt.is_second_chance ? ' · Second Chance' : ''}
            </div>
          </div>
          <div className="srem-row">
            <span className="srem-pill" style={{ background: flagsCount > 0 ? '#991b1b' : '#1e293b', color: '#fff' }}>
              <AlertTriangle size={13} /> Flags {flagsCount}/{t.flag_limit}
            </span>
            <span className="srem-pill" style={{ background: timeLeft < 180 ? '#dc2626' : '#2563eb', color: '#fff' }}>
              <Clock size={13} /> {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
            </span>
            <button className="btn btn-brand btn-sm" disabled={submitting} onClick={() => { if (confirm('Submit solution now?')) void handleSubmit(false); }}>
              <Send size={13} /> {submitting ? 'Submitting…' : 'Submit'}
            </button>
          </div>
        </div>

        {t.camera_mode !== 'off' && !cameraReady && (
          <div role="alert" className="srem-banner err srem-row">
            <span>Camera is turned off. Please start your camera to continue this remedial test.</span>
            <button type="button" className="btn btn-brand btn-sm" onClick={() => void enableCamera()}>
              <Camera size={14} /> Turn Camera Back On
            </button>
          </div>
        )}

        <div className="srem-runner">
          <div className="srem-panel">
            <div className="srem-row" style={{ marginBottom: 8 }}>
              <span className="srem-pill ai">Assigned Random Program</span>
              {t.show_test_counts && prog.test_count != null && <span className="srem-pill">{prog.test_count} test case(s)</span>}
            </div>
            <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>{prog.title}</h2>
            <p style={{ margin: '0 0 12px', fontSize: 14, lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>{prog.statement}</p>
            {(prog.samples || []).map((sp: any, i: number) => (
              <div key={i} className="srem-sample">
                <div><b>Input:</b> {sp.in || '(empty)'}</div>
                <div><b>Output:</b> {sp.out}</div>
              </div>
            ))}
            {flagFeed.length > 0 && (
              <div className="srem-banner err" style={{ marginTop: 12, marginBottom: 0 }}>
                <b>Alerts:</b> {flagFeed.join(' · ')}
              </div>
            )}
          </div>

          <div className="srem-panel">
            <div className="srem-row" style={{ marginBottom: 10 }}>
              <strong>Solution</strong>
              <div className="srem-row">
                <select value={lang} onChange={(e) => setLang(e.target.value)} style={{ padding: '4px 8px', borderRadius: 8, border: '1px solid #cbd5e1' }}>
                  {(t.languages || ['c']).map((l: string) => <option key={l} value={l}>{l.toUpperCase()}</option>)}
                </select>
                <button className="btn btn-ghost btn-sm" disabled={running} onClick={() => void handleRun()}>
                  <Play size={13} /> {running ? 'Running…' : 'Run Sample'}
                </button>
              </div>
            </div>
            <textarea
              rows={15} className="srem-editor" value={code} onChange={(e) => setCode(e.target.value)} spellCheck={false}
              onPaste={(e) => { e.preventDefault(); setFlagFeed((p) => ['Paste blocked', ...p.slice(0, 5)]); void reportBeat([{ type: 'clipboard', detail: 'Paste blocked' }]); }}
            />
            {runResult && (
              <div className="srem-sample" style={{ marginTop: 10 }}>
                {runResult.compile_output
                  ? <pre style={{ margin: 0, color: '#dc2626', whiteSpace: 'pre-wrap' }}>{runResult.compile_output}</pre>
                  : <strong style={{ color: runResult.all_sample_passed ? '#15803d' : '#b45309' }}>{runResult.all_sample_passed ? '✓ Sample passed' : '✗ Sample mismatch'}</strong>}
              </div>
            )}
          </div>
        </div>

        {t.camera_mode !== 'off' && (
          <div className="srem-hud">
            <video ref={hudVidRef} autoPlay muted playsInline />
            <div className="srem-hud-info">
              <div className="srem-row"><span>Camera</span><strong>{t.camera_mode === 'ai_browser' ? `AI (${aiStatus?.engine || 'init'})` : 'Snapshots'}</strong></div>
              {t.camera_mode === 'ai_browser' && (
                <>
                  {t.ai_check_face && <div className="srem-row"><span>Face</span><span className={aiStatus?.facePresent !== false ? 'srem-ok' : 'srem-bad'}>{aiStatus?.facePresent !== false ? 'OK' : 'Missing'}</span></div>}
                  {t.ai_check_second_person && <div className="srem-row"><span>People</span><span className={(aiStatus?.peopleCount ?? 1) <= 1 ? 'srem-ok' : 'srem-bad'}>{aiStatus?.peopleCount ?? 1}</span></div>}
                  {t.ai_check_phone && <div className="srem-row"><span>Phone</span><span className={!aiStatus?.phoneDetected ? 'srem-ok' : 'srem-bad'}>{aiStatus?.phoneDetected ? 'Detected!' : 'Clear'}</span></div>}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="srem-page">
      <div className="srem-head">
        <div>
          <h1>Remedial Tests</h1>
          <p>Assigned Unit 5 Team Labs, Lab Test 1/2 (30-min), and CA2 remedial tests.</p>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={() => void fetchTests()}><RotateCcw size={14} /> Refresh</button>
      </div>

      {banner && (
        <div className={`srem-banner ${banner.err ? 'err' : ''}`}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: 6 }}>{banner.err ? <ShieldAlert size={16} /> : <CheckCircle2 size={16} />} {banner.title}</strong>
          <div style={{ marginTop: 3 }}>{banner.detail}</div>
        </div>
      )}
      {error && <div className="srem-banner err">{error}</div>}

      {loading ? (
        <div className="srem-panel" style={{ textAlign: 'center', color: 'var(--muted)' }}>Loading remedial tests…</div>
      ) : tests.length === 0 ? (
        <div className="srem-panel" style={{ textAlign: 'center', padding: 32 }}>
          <CheckCircle2 size={28} color="#16a34a" />
          <h3 style={{ margin: '6px 0 4px' }}>No Remedial Tests Assigned</h3>
          <p style={{ margin: 0, color: 'var(--muted)', fontSize: 13.5 }}>Assigned remedial plans appear here automatically.</p>
        </div>
      ) : (
        <div className="srem-grid">
          {tests.map((t) => (
            <article key={t.id} className="srem-card">
              <div className="srem-row">
                <span className="srem-pill ai">{t.plan_type_label}</span>
                {t.verdict === 'pass' ? <span className="srem-pill pass"><CheckCircle2 size={12} /> PASS</span>
                  : t.verdict === 'fail' ? <span className="srem-pill fail"><XCircle size={12} /> FAIL</span>
                  : t.disqualified ? <span className="srem-pill fail">DISQUALIFIED</span>
                  : <span className="srem-pill">{t.status.toUpperCase()}</span>}
              </div>
              <h3 style={{ margin: 0, fontSize: 16.5 }}>{t.title}</h3>
              <div className="srem-pills">
                <span className="srem-pill"><Clock size={12} /> {t.duration_min}m</span>
                <span className="srem-pill">Attempts {t.attempts_used}/{t.max_allowed_attempts}</span>
                <span className="srem-pill">
                  {t.camera_mode === 'off' ? <CameraOff size={12} /> : t.camera_mode === 'ai_browser' ? <ScanFace size={12} /> : <Camera size={12} />}
                  {t.camera_mode === 'off' ? 'Off' : t.camera_mode === 'ai_browser' ? 'AI Camera' : 'Snapshots'}
                </span>
                <span className="srem-pill">Rubric {t.rubric_label}</span>
                {t.team_name && <span className="srem-pill">Team: {t.team_name}</span>}
                {t.second_chance_granted && <span className="srem-pill ai">Second Chance</span>}
              </div>
              {t.final_score != null && (
                <div className="srem-sample">
                  Score: <b>{t.final_score}/{t.rubric_total}</b>{t.flag_penalty > 0 ? ` (Penalty -${t.flag_penalty})` : ''}{t.remarks ? ` · ${t.remarks}` : ''}
                </div>
              )}
              {t.disqualified && <div className="srem-banner err" style={{ margin: 0 }}>Disqualified: {t.disqualified_reason || 'Contact faculty'}</div>}
              <button
                className={`btn btn-sm ${t.can_start ? 'btn-brand' : 'btn-ghost'}`}
                style={{ width: '100%', marginTop: 'auto' }}
                disabled={!t.can_start}
                onClick={() => t.camera_mode === 'off' ? void launchAttempt(t, false) : setGateTest(t)}
              >
                <Play size={14} /> {t.can_start ? (t.has_active_attempt ? 'Resume' : t.second_chance_granted && t.attempts_used > 0 ? 'Start Second Chance' : 'Start Remedial Test') : (t.disqualified ? 'Disqualified' : 'Completed / Closed')}
              </button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
