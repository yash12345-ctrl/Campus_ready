'use strict';
const examId = new URLSearchParams(location.search).get('id');
const sidKey = 'cq_exam_sid_' + examId;
const ss = { get(k) { try { return sessionStorage.getItem(k); } catch { return null; } }, set(k, v) { try { sessionStorage.setItem(k, v); } catch {} } };
let USER = null, INFO = null, P = null, sid = null, proctor = null, offset = 0, cur = 0, ended = false, lastMsgAt = null, autoSubmitted = false;
const timers = [];
let chain = Promise.resolve();
const STARTERS = {
  cpp: '#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    // write your code here\n\n    return 0;\n}\n',
  java: 'import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        // write your code here\n\n    }\n}\n',
  python: '# Read input with input() and print the answer\n\n',
};
const LANG_LABEL = { c: 'C', cpp: 'C++', java: 'Java', python: 'Python' };
const qLang = {}; // question id -> chosen language
const starterFor = (q, l) => (l === 'c' || (l === 'cpp' && !q.langs.includes('java')) ? q.starter : STARTERS[l]);
const draftKey = (q, l) => `cq_exam_${examId}_${q.id}_${l}`;

async function ex(path, body) {
  const r = await fetch(path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (token() || '') }, body: body ? JSON.stringify(body) : undefined });
  let data = {}; try { data = await r.json(); } catch {}
  return { ok: r.ok, status: r.status, data };
}
const fmt = (ms) => { ms = Math.max(0, ms); const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000); return (h ? h + ':' : '') + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0'); };
const nowServer = () => Date.now() + offset;

// ------------------------------------------------------------------ gate
async function init() {
  USER = await requireLogin('student'); if (!USER) return;
  const r = await ex('/api/exams');
  INFO = (r.data.exams || []).find((e) => String(e.id) === String(examId));
  if (!INFO) { $('#gTitle').textContent = 'Exam not found'; return; }
  offset = Date.parse(r.data.serverNow) - Date.now();
  const c = INFO.proctor;
  $('#gTitle').textContent = INFO.title; $('#etitle').textContent = INFO.title;
  $('#gInfo').textContent = `${INFO.questions} questions · ${INFO.duration_min} minutes · open ${new Date(INFO.opens_at).toLocaleString()} – ${new Date(INFO.closes_at).toLocaleString()}`;
  $('#gInstr').innerHTML = INFO.instructions ? `<div class="notice">${esc(INFO.instructions).replace(/\n/g, '<br>')}</div>` : '';
  const rules = [
    'Every student gets a different set of questions in a different order.',
    'The timer runs on the server. When it reaches zero your answers are submitted automatically.',
    c.fullscreen && 'The exam runs in fullscreen. Leaving fullscreen pauses the exam and is recorded.',
    'Switching tabs or windows is recorded with the time you were away.',
    c.blockCopyPaste && 'Copy, paste and right-click are disabled.',
    c.idleSeconds && `Long inactivity (over ${c.idleSeconds} s) followed by sudden fast typing is flagged.`,
    'Opening the exam on a second device or tab is recorded and logs out the first one.',
    c.camera !== 'off' && `Your camera must stay on. Snapshots are taken every ${c.snapshotEvery} s and when something is flagged.`,
    c.camera === 'ai' && 'An on-device AI check looks for phones and extra people. No video leaves your computer — only small snapshots when flagged.',
    c.maxViolations > 0 && `After ${c.maxViolations} serious violations your exam is submitted automatically.`,
    'A watermark with your registration number is shown on the exam screen.',
    c.hideOnBlur && 'Questions are hidden whenever the exam window is not in focus.',
    c.needsCode && 'You need the access code announced in the exam room to start.',
    c.labOnly && 'This exam only opens from the lab network.',
    c.desktopOnly && 'Phones and tablets are not allowed — use a laptop or desktop.',
    c.languages && `Coding answers: ${c.languages.map((l) => LANG_LABEL[l] || l).join(', ')}.`,
  ].filter(Boolean);
  $('#gRules').innerHTML = rules.map((x) => `<li>${esc(x)}</li>`).join('');
  const a = INFO.attempt;
  if (a && a.status !== 'in_progress') return end(a.status, a.score !== null ? `Score: ${a.score} / ${a.max_score}` : 'Your answers were recorded.');
  if (INFO.state === 'upcoming' && !a) { $('#gMsg').textContent = 'This exam has not opened yet. This page will unlock automatically.'; timers.push(setInterval(() => { if (nowServer() >= Date.parse(INFO.opens_at)) location.reload(); }, 5000)); return; }
  if (INFO.state === 'closed' && !a) { $('#gMsg').textContent = 'This exam is closed.'; return; }
  if (a) $('#startBtn').textContent = 'Resume exam';
  proctor = new Proctor({ cfg: c, onNotice: (m) => toast(m, 3200), onCamera: camState, onAi: aiState });
  $('#agree').addEventListener('change', async () => {
    if (!$('#agree').checked) { $('#startBtn').disabled = true; return; }
    if (c.camera !== 'off') {
      $('#camBox').classList.remove('hidden');
      $('#gMsg').textContent = 'Allow camera access when your browser asks…';
      const ok = await proctor.startCamera($('#cam'));
      if (!ok) { $('#gMsg').textContent = '❌ This exam requires a camera. Allow camera access (click the camera icon in the address bar) and tick the box again.'; $('#agree').checked = false; return; }
      $('#gMsg').textContent = '';
    }
    $('#startBtn').disabled = false;
  });
  if (c.needsCode) $('#codeBox').classList.remove('hidden');
  $('#startBtn').addEventListener('click', start);
}
function camState(s) { const el = $('#camChip'); el.classList.remove('hidden'); el.textContent = s === 'on' ? '📷 on' : '📷 ' + s; el.style.background = s === 'on' ? '#16a34a55' : '#dc262688'; }
function aiState(s) { const el = $('#aiChip'); el.classList.remove('hidden'); el.textContent = '🤖 ' + (s === 'on' ? 'AI check on' : s); }

async function start() {
  $('#startBtn').disabled = true; $('#gMsg').textContent = 'Starting…';
  if (INFO.proctor.fullscreen) {
    try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); }
    catch { $('#gMsg').textContent = 'Fullscreen is required. Allow it and try again.'; $('#startBtn').disabled = false; return; }
  }
  const r = await ex(`/api/exams/${examId}/start`, { sid: ss.get(sidKey) || '', code: $('#accessCode').value.trim() });
  if (r.status === 403 && r.data.needsCode) { $('#codeBox').classList.remove('hidden'); $('#accessCode').focus(); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }
  if (!r.ok) { $('#gMsg').textContent = r.data.error || 'Could not start'; $('#startBtn').disabled = false; if (r.status === 410) end('submitted', r.data.error); return; }
  P = r.data; sid = P.sid; ss.set(sidKey, sid);
  offset = Date.parse(P.serverNow) - Date.now();
  lastMsgAt = P.attempt.message_at;
  $('#gate').classList.add('hidden'); $('#exam').classList.remove('hidden');
  watermark();
  await proctor.start();
  proctor.onFullscreenLost = () => { if (!ended) $('#lock').classList.remove('hidden'); };
  $('#refs').onclick = async () => { try { await document.documentElement.requestFullscreen(); $('#lock').classList.add('hidden'); } catch {} };
  if (INFO.proctor.camera === 'ai') proctor.startAi();
  if (INFO.proctor.hideOnBlur) { // hide questions while the window is not focused (other apps, snipping tools, split screen)
    const veil = (on) => { $('#qbox').classList.toggle('veil', on); };
    window.addEventListener('blur', () => veil(true));
    window.addEventListener('focus', () => veil(false));
    document.addEventListener('visibilitychange', () => veil(document.visibilityState !== 'visible'));
  }
  if (INFO.proctor.camera !== 'off') {
    const snap = () => { const img = proctor.snapshot(); if (img && !ended) ex(`/api/exams/${examId}/snapshot`, { sid, image: img }).catch(() => {}); };
    setTimeout(snap, 3000); timers.push(setInterval(snap, INFO.proctor.snapshotEvery * 1000));
  }
  $('#finishBtn').addEventListener('click', () => submitExam(false));
  timers.push(setInterval(tick, 500), setInterval(beat, 10000));
  setTimeout(beat, 1500);
  render();
}

// ------------------------------------------------------------------ live link to the server
async function beat() {
  if (ended || !proctor) return;
  const events = proctor.drain();
  let r;
  try { r = await ex(`/api/exams/${examId}/beat`, { sid, events, current: P.questions[cur]?.id, focus: document.hasFocus() ? 'focus' : 'blur' }); }
  catch { proctor.queue.unshift(...events); return; }
  if (r.status === 409) return end('moved');
  if (!r.ok) { if (r.status >= 500) proctor.queue.unshift(...events); return; }
  const d = r.data;
  offset = Date.parse(d.serverNow) - Date.now();
  P.attempt.deadline = d.deadline;
  if (d.message && d.message_at && d.message_at !== lastMsgAt) { lastMsgAt = d.message_at; banner('📢 ' + d.message); }
  if (d.status !== 'in_progress') return end(d.status, d.message);
}
function banner(text) { const b = $('#banner'); b.textContent = text; b.classList.remove('hidden'); }
function tick() {
  const left = Date.parse(P.attempt.deadline) - nowServer();
  const t = $('#timer'); t.textContent = '⏱ ' + fmt(left); t.style.background = left < 300000 ? '#dc2626' : '';
  const n = Object.entries(proctor.counts).filter(([k]) => !['context-menu', 'idle'].includes(k)).reduce((s, [, v]) => s + v, 0);
  $('#flagChip').textContent = '⚠️ ' + n;
  if (left <= 0 && !autoSubmitted) { autoSubmitted = true; submitExam(true); }
}

// ------------------------------------------------------------------ questions
function answered(q) { return q.type === 'mcq' ? P.attempt.answers[q.id] !== undefined : !!P.attempt.code[q.id]; }
function paintNav() {
  $('#qnav').innerHTML = P.questions.map((q, i) => `<button class="btn-sm ${i === cur ? 'btn-brand' : 'btn-ghost'}" data-i="${i}" title="${q.type === 'mcq' ? 'MCQ' : 'Coding'}" style="${answered(q) && i !== cur ? 'outline:2px solid var(--brand-2)' : ''}">${i + 1}${q.type === 'code' ? '⌨' : ''}</button>`).join('');
  $('#qnav').querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => { saveDraft(); cur = Number(b.dataset.i); render(); }));
}
function render() {
  paintNav();
  const q = P.questions[cur];
  const head = `<div class="row spread"><span class="tag">Question ${cur + 1} of ${P.questions.length} · ${q.marks} mark${q.marks === 1 ? '' : 's'}</span><span class="row">${cur > 0 ? '<button id="pv" class="btn-ghost btn-sm">‹ Prev</button>' : ''}${cur < P.questions.length - 1 ? '<button id="nx" class="btn-ghost btn-sm">Next ›</button>' : ''}</span></div><h2 style="margin-top:10px">${esc(q.title)}</h2>`;
  if (q.type === 'mcq') {
    const mine = P.attempt.answers[q.id];
    $('#qbox').innerHTML = `${head}${q.code ? `<pre class="code">${esc(q.code)}</pre>` : ''}<h3>${esc(q.q)}</h3>${q.options.map((o, j) => `<button class="option" data-j="${j}" style="${mine === j ? 'border-color:var(--brand);background:#e6fffb' : ''}">${String.fromCharCode(65 + j)}. ${esc(o)}</button>`).join('')}${mine !== undefined ? '<button id="clr" class="btn-ghost btn-sm">Clear answer</button>' : ''}`;
    $('#qbox').querySelectorAll('.option').forEach((b) => b.addEventListener('click', () => choose(q, Number(b.dataset.j))));
    $('#clr')?.addEventListener('click', () => choose(q, -1));
  } else {
    const best = P.attempt.code[q.id];
    $('#qbox').innerHTML = `${head}<p>${esc(q.statement)}</p>${q.input ? `<p class="small"><b>Input:</b> ${esc(q.input)}</p>` : ''}${q.output ? `<p class="small"><b>Output:</b> ${esc(q.output)}</p>` : ''}
      ${q.samples.map((s, i) => `<div class="grid g2" style="gap:10px"><div><span class="small muted">Sample input ${i + 1}</span><pre class="io">${esc(s.in) || '(none)'}</pre></div><div><span class="small muted">Sample output ${i + 1}</span><pre class="io">${esc(s.out)}</pre></div></div>`).join('')}
      <p class="small muted">Marks are proportional to the tests you pass (${q.samples.length + q.hidden} tests, ${q.hidden} hidden). Your best submission counts.</p>
      <div class="row spread" style="margin:6px 0"><span class="small muted">Language</span><select id="qlang" class="lang-pick">${q.langs.map((l) => `<option value="${l}" ${l === (qLang[q.id] || best?.lang || q.langs[0]) ? 'selected' : ''}>${LANG_LABEL[l] || l}</option>`).join('')}</select></div>
      <div class="selectable"><textarea id="src"></textarea></div>
      ${INFO.proctor.allowRun ? '<details><summary>Run with custom input</summary><textarea id="stdin" rows="3" style="font-family:var(--mono);margin-top:8px"></textarea></details>' : ''}
      <div class="row" style="margin-top:10px">${INFO.proctor.allowRun ? '<button id="runB" class="btn-ghost">▶ Run</button>' : ''}<button id="subB" class="btn-brand">✔ Submit code</button><span id="best" class="small muted">${best ? `Best so far: ${best.passed}/${best.total} tests` : ''}</span></div><div id="out"></div>`;
    const src = $('#src');
    let lang = qLang[q.id] = $('#qlang').value;
    src.value = ss.get(draftKey(q, lang)) ?? (best?.lang === lang ? best.source : null) ?? starterFor(q, lang);
    src._len = src.value.length;
    codeEditor(src, { onRun: () => $('#runB')?.click() });
    src.addEventListener('input', () => ss.set(draftKey(q, qLang[q.id]), src.value));
    $('#qlang').addEventListener('change', (e) => { ss.set(draftKey(q, lang), src.value); lang = qLang[q.id] = e.target.value; src.value = ss.get(draftKey(q, lang)) ?? starterFor(q, lang); src._len = src.value.length; src.dispatchEvent(new Event('input')); });
    if ($('#stdin')) $('#stdin').value = q.samples[0]?.in || '';
    $('#runB')?.addEventListener('click', () => runCode(q));
    $('#subB').addEventListener('click', () => submitCode(q));
  }
  $('#pv')?.addEventListener('click', () => { saveDraft(); cur--; render(); });
  $('#nx')?.addEventListener('click', () => { saveDraft(); cur++; render(); });
  window.scrollTo(0, 0);
}
function saveDraft() { const s = $('#src'); const q = P.questions[cur]; if (s && q && qLang[q.id]) ss.set(draftKey(q, qLang[q.id]), s.value); }
function choose(q, j) {
  if (j === -1) delete P.attempt.answers[q.id]; else P.attempt.answers[q.id] = j;
  render();
  $('#saved').textContent = 'Saving…';
  chain = chain.then(async () => {
    const r = await ex(`/api/exams/${examId}/answer`, { sid, qid: q.id, choice: j }).catch(() => ({ ok: false, data: {} }));
    if (r.status === 409) return end('moved');
    if (r.status === 410) return end('submitted', r.data.error);
    $('#saved').textContent = r.ok ? `✓ Saved (${r.data.saved} answered)` : '⚠️ Not saved — check your connection and choose again';
  });
}
async function runCode(q) {
  saveDraft(); $('#runB').disabled = true; $('#out').innerHTML = '<div class="console">Compiling…</div>';
  const r = await ex(`/api/exams/${examId}/run`, { sid, source: $('#src').value, stdin: $('#stdin')?.value || '', lang: qLang[q.id] });
  $('#runB').disabled = false;
  if (!r.ok) { $('#out').innerHTML = `<div class="notice">${esc(r.data.error || 'Run failed')}</div>`; return; }
  const x = r.data;
  $('#out').innerHTML = `<div class="console">${x.status === 'compile_error' ? '❌ Compilation error\n\n' + esc(x.compile_output) : esc(x.stdout || '(no output)') + (x.stderr ? '\n— stderr —\n' + esc(x.stderr) : '') + (x.status !== 'ok' ? `\n\n⚠️ ${esc(x.status.replace('_', ' '))}` : '')}</div>`;
}
async function submitCode(q) {
  saveDraft(); $('#subB').disabled = true; $('#out').innerHTML = '<div class="console">Running all tests…</div>';
  const r = await ex(`/api/exams/${examId}/code`, { sid, qid: q.id, source: $('#src').value, lang: qLang[q.id] });
  const b = $('#subB'); if (b) b.disabled = false;
  if (r.status === 409) return end('moved');
  if (r.status === 410) return end('submitted', r.data.error);
  if (!r.ok) { $('#out').innerHTML = `<div class="notice">${esc(r.data.error || 'Submit failed')}</div>`; return; }
  const x = r.data;
  P.attempt.code[q.id] = { source: $('#src').value, lang: qLang[q.id], passed: x.best, total: x.total };
  $('#best').textContent = `Best so far: ${x.best}/${x.total} tests`;
  if (x.compile_output) { $('#out').innerHTML = `<div class="result-banner bad">Compilation error</div><div class="console">${esc(x.compile_output)}</div>`; return; }
  $('#out').innerHTML = `<div class="result-banner ${x.passed === x.total ? 'good' : 'bad'}">${x.passed} / ${x.total} tests passed</div>` +
    x.results.filter((t) => t.sample && !t.pass).map((t) => `<p class="small"><b>Sample failed:</b></p><span class="small muted">Expected</span><pre class="io">${esc(t.expected)}</pre><span class="small muted">Your output</span><pre class="io">${esc(t.got) || '(nothing)'}</pre>`).join('');
  paintNav();
}
async function submitExam(auto) {
  const b = $('#finishBtn');
  if (!auto && !b.dataset.armed) {
    const left = P.questions.filter((q) => !answered(q)).length;
    b.dataset.armed = '1'; b.textContent = left ? `${left} unanswered — click again to submit` : 'Click again to confirm';
    setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = 'Submit exam'; } }, 4000);
    return;
  }
  saveDraft();
  await chain;
  await beat();
  const r = await ex(`/api/exams/${examId}/submit`, { sid });
  if (r.status === 409) return end('moved');
  const sc = r.data.score !== null && r.data.score !== undefined ? `Score: ${r.data.score} / ${r.data.max_score}` : 'Your answers were recorded. Results will be shared by your faculty.';
  end('submitted', (auto ? 'Time is up. ' : '') + sc);
}

// ------------------------------------------------------------------ end states + watermark
function end(kind, msg) {
  if (ended) return; ended = true;
  timers.forEach(clearInterval);
  if (proctor) { proctor.stop(); }
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  $('#lock').classList.add('hidden');
  const titles = { submitted: '✅ Exam submitted', terminated: '⛔ Exam ended', moved: '📱 Opened elsewhere' };
  const msgs = { moved: 'This exam was opened on another device or tab, so this window has been closed. This has been recorded.', terminated: 'Your exam was ended. Your answers up to this point were saved.' };
  $('#endTitle').textContent = titles[kind] || 'Exam finished';
  $('#endMsg').textContent = msg || msgs[kind] || 'Your answers were recorded.';
  $('#ended').classList.remove('hidden');
}
function watermark() {
  const text = `${USER.reg_no} · ${USER.display_name || ''} · ${new Date().toLocaleDateString()}`;
  $('#wm').innerHTML = Array.from({ length: 40 }, () => `<span>${esc(text)}</span>`).join('');
}
init();
