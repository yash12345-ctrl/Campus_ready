'use strict';
const EID = new URLSearchParams(location.search).get('id');
let M = null, viewMode = 'table', openAid = null, last = 0, snaps = {}, snapSince = '1970-01-01T00:00:00Z', offset = 0;
const LABEL = { 'tab-hidden': 'tab switch', 'window-blur': 'window switch', 'fullscreen-exit': 'left fullscreen', 'paste-blocked': 'paste', 'copy-blocked': 'copy', 'large-insert': 'text appeared', 'idle': 'idle', 'burst-after-idle': 'burst after idle', 'devtools-key': 'devtools', 'printscreen': 'screenshot', 'multi-screen': '2nd screen', 'resize': 'resized', 'reload': 'reload', 'device-change': 'new device', 'offline': 'offline', 'heartbeat-gap': 'no contact', 'camera-denied': 'no camera', 'camera-stopped': 'camera off', 'phone-detected': 'PHONE', 'no-person': 'not on camera', 'multiple-people': 'extra person', 'shortcut-blocked': 'shortcut', 'pointer-left': 'mouse left window' };
const riskCls = (r) => (r >= 15 ? 'r2' : r >= 5 ? 'r1' : 'r0');
const STATUS = { not_started: '⚪ not started', in_progress: '🟢 writing', submitted: '✅ submitted', terminated: '⛔ ended' };

async function load(withSnaps) {
  if (document.visibilityState !== 'visible') return;
  try {
    M = await api(`/api/faculty/exams/${EID}/monitor${withSnaps ? '?snaps=' + encodeURIComponent(snapSince) : ''}`);
    offset = Date.parse(M.serverNow) - Date.now(); last = Date.now();
    for (const r of M.snapshots || []) { snaps[r.user_id] = r.last_snapshot; if (r.last_snapshot_at > snapSince) snapSince = r.last_snapshot_at; }
    paint();
  } catch (e) { $('#upd').textContent = e.message; }
}
function rows() {
  const f = $('#mFilter').value, s = $('#mSort').value;
  return M.rows.filter((r) => f === 'all' || (f === 'risk' && (r.risk || 0) >= 5) || (f === 'in_progress' && r.status === 'in_progress') || (f === 'offline' && r.status === 'in_progress' && !r.online) || (f === 'not_started' && r.status === 'not_started') || (f === 'done' && ['submitted', 'terminated'].includes(r.status)))
    .sort((a, b) => s === 'reg_no' ? a.reg_no.localeCompare(b.reg_no) : s === 'score' ? (Number(b.score) || 0) - (Number(a.score) || 0) : (b.risk || 0) - (a.risk || 0) || a.reg_no.localeCompare(b.reg_no));
}
function chips(v) { return Object.entries(v || {}).filter(([k]) => k !== 'context-menu' && LABEL[k]).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<span class="tag" style="margin:1px">${esc(LABEL[k])}×${n}</span>`).join(''); }
function paint() {
  const e = M.exam, R = M.rows;
  $('#mTitle').textContent = e.title + (e.config.accessCode ? `  ·  access code: ${e.config.accessCode}` : ''); document.title = '🔴 ' + e.title;
  const by = (st) => R.filter((r) => r.status === st).length;
  const writing = R.filter((r) => r.status === 'in_progress'), silent = writing.filter((r) => !r.online).length, high = R.filter((r) => (r.risk || 0) >= 15).length;
  $('#mMetrics').innerHTML = [[`${writing.length}`, `Writing now${silent ? ` · <span style="color:var(--bad);font-weight:700">${silent} not reporting</span>` : ''}`], [by('not_started'), 'Not started'], [by('submitted') + by('terminated'), `Finished${by('terminated') ? ` (${by('terminated')} ended)` : ''}`], [`<span class="risk ${high ? 'r2' : 'r0'}">${high}</span>`, 'High-risk students (≥15)']]
    .map(([v, l]) => `<div class="card stat"><b>${v}</b><small>${l}</small></div>`).join('');
  $('#mRows').innerHTML = rows().map((r) => `<tr><td>${r.status === 'in_progress' ? `<span class="dot ${r.online ? 'on' : ''}" title="${r.online ? 'reporting' : 'not reporting'}"></span> ` : ''}${esc(r.reg_no)}</td><td>${esc(r.name)}</td><td>${STATUS[r.status] || r.status}</td>
    <td>${r.status === 'in_progress' ? `Q${r.qIndex || '–'}${r.focus === 'blur' ? ' <span class="tag" style="background:#fee2e2">away</span>' : ''}` : ''}</td><td>${r.total ? `${r.answered}/${r.total}` : ''}</td><td>${r.attempt_id ? `${Number(r.score)}/${Number(r.max_score)}` : ''}</td>
    <td>${r.attempt_id ? `<span class="risk ${riskCls(r.risk)}">${r.risk}</span>` : ''}</td><td style="max-width:320px">${chips(r.violations)}</td><td>${r.last_seen ? esc(ago(r.last_seen)) : ''}</td>
    <td>${r.attempt_id ? `<button class="btn-ghost btn-sm" data-aid="${r.attempt_id}">Review</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="10" class="muted">Nobody matches this filter.</td></tr>';
  $('#vWall').innerHTML = rows().filter((r) => r.attempt_id).map((r) => `<div class="snap" data-aid="${r.attempt_id}" style="${(r.risk || 0) >= 15 ? 'outline:3px solid var(--bad)' : (r.risk || 0) >= 5 ? 'outline:3px solid var(--accent)' : ''}">${snaps[r.user_id] ? `<img alt="${esc(r.reg_no)}" src="${snaps[r.user_id]}">` : '<div class="noimg">no snapshot</div>'}<div class="meta"><b>${esc(r.reg_no)}</b> ${esc(r.name)}<br>${STATUS[r.status]} · risk <span class="risk ${riskCls(r.risk)}">${r.risk}</span>${r.last_snapshot_at ? ` · ${esc(ago(r.last_snapshot_at))}` : ''}</div></div>`).join('') || '<p class="muted">No camera snapshots yet.</p>';
  $('#mFeed').innerHTML = M.feed.map((f) => `<div><b>${esc(f.reg_no)}</b> · ${esc(LABEL[f.type] || f.type)} <span class="muted">${esc(f.detail)}</span><span class="risk ${f.weight >= 3 ? 'r2' : 'r1'}" style="float:right">+${f.weight}</span><br><span class="muted">${esc(new Date(f.created_at).toLocaleTimeString())}</span></div>`).join('') || '<p class="muted">No flags yet.</p>';
  $('#wallBtn').classList.toggle('hidden', (e.config.camera || 'off') === 'off');
}
function clock() {
  if (!M) return;
  const left = Date.parse(M.exam.closes_at) - (Date.now() + offset);
  $('#mClock').textContent = M.exam.state === 'closed' || left <= 0 ? 'closed' : `closes in ${Math.floor(left / 60000)}m ${Math.floor((left % 60000) / 1000)}s`;
  if (last) $('#upd').textContent = `live · ${Math.round((Date.now() - last) / 1000)}s ago`;
}

async function review(aid) {
  openAid = aid;
  const box = $('#mDetail'); box.innerHTML = '<p>Loading…</p>'; box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  try {
    const x = await api('/api/faculty/attempts/' + aid);
    const a = x.attempt;
    box.innerHTML = `<div class="row spread"><h3 style="margin:0">${esc(x.student.reg_no)} · ${esc(x.student.display_name)}</h3><span class="risk ${riskCls(a.risk)}">risk ${a.risk}</span></div>
      <p class="small muted">${STATUS[a.status]} · score ${Number(a.score)}/${Number(a.max_score)} · started ${esc(new Date(a.started_at).toLocaleTimeString())} · deadline ${esc(new Date(a.deadline).toLocaleTimeString())}</p>
      <div class="row"><input id="wMsg" placeholder="Message to student (optional)" style="flex:1;min-width:180px"><button class="btn-sm btn-accent" data-act="warn">⚠️ Warn</button></div>
      <div class="row" style="margin-top:8px"><input id="xMin" type="number" value="5" min="1" max="240" style="width:80px"><button class="btn-sm btn-ghost" data-act="extend">+ Extend</button><button class="btn-sm btn-ghost" data-act="reopen">Reopen</button><button class="btn-sm btn-ghost" data-act="clear-risk">Clear risk</button><button class="btn-sm" style="background:var(--bad)" data-act="terminate">End exam</button><span id="actMsg" class="small"></span></div>
      <h3 style="margin-top:16px">Timeline</h3>
      <div class="feed" style="max-height:420px;overflow:auto">${x.flags.map((f) => `<div>${esc(new Date(f.created_at).toLocaleTimeString())} · <b>${esc(LABEL[f.type] || f.type)}</b> ${esc(f.detail)} ${f.weight ? `<span class="risk ${f.weight >= 3 ? 'r2' : 'r1'}">+${f.weight}</span>` : ''}${f.snapshot ? `<br><img src="${f.snapshot}" alt="snapshot" style="width:160px;border-radius:8px;margin-top:4px">` : ''}</div>`).join('') || '<p class="muted">Nothing flagged. 👍</p>'}</div>
      <h3 style="margin-top:16px">Answers</h3>
      ${x.questions.map((q, i) => q.type === 'mcq' ? `<p class="small">${i + 1}. ${esc(q.title)} — ${q.chosen === null || q.chosen === undefined ? '<span class="muted">not answered</span>' : Number(q.chosen) === q.correct ? '✅' : '❌'} ${q.chosen !== null && q.chosen !== undefined ? esc(q.options[q.chosen]) : ''}</p>`
        : `<details><summary>${i + 1}. ${esc(q.title)} — ${q.passed || 0}/${q.total} tests${q.runs ? ` · ${q.runs} submission(s)` : ''}</summary>${q.source ? `<pre class="code">${esc(q.source)}</pre>` : '<p class="muted small">No code submitted.</p>'}</details>`).join('')}`;
    box.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => act(aid, b)));
  } catch (e) { box.textContent = e.message; }
}
async function act(aid, b) {
  const action = b.dataset.act;
  if (['terminate', 'reopen', 'clear-risk'].includes(action) && !b.dataset.armed) { b.dataset.armed = 1; b.textContent = 'Click to confirm'; return; }
  try { await post(`/api/faculty/attempts/${aid}/action`, { action, message: $('#wMsg')?.value || '', minutes: Number($('#xMin')?.value || 5) }); $('#actMsg').textContent = '✓ Done'; await load(); review(aid); }
  catch (e) { $('#actMsg').textContent = e.message; }
}
function csv() {
  const head = ['reg_no', 'name', 'status', 'score', 'max_score', 'risk', 'answered', 'questions', 'started_at', 'submitted_at', ...Object.keys(LABEL)];
  const lines = M.rows.map((r) => [r.reg_no, r.name, r.status, r.score ?? '', r.max_score ?? '', r.risk ?? '', r.answered ?? '', r.total ?? '', r.started_at || '', r.submitted_at || '', ...Object.keys(LABEL).map((k) => r.violations?.[k] || 0)]);
  const text = [head, ...lines].map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv' })); a.download = `exam-${EID}-results.csv`; a.click();
}

(async () => {
  if (!(await requireLogin('faculty'))) return;
  document.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => {
    viewMode = b.dataset.v;
    document.querySelectorAll('[data-v]').forEach((x) => { x.classList.toggle('btn-brand', x === b); x.classList.toggle('btn-ghost', x !== b); });
    $('#vTable').classList.toggle('hidden', viewMode !== 'table'); $('#vWall').classList.toggle('hidden', viewMode !== 'wall');
    if (viewMode === 'wall') load(true);
  }));
  for (const id of ['#mRows', '#vWall']) $(id).addEventListener('click', (e) => { const t = e.target.closest('[data-aid]'); if (t) review(t.dataset.aid); });
  ['#mFilter', '#mSort'].forEach((s) => $(s).addEventListener('change', paint));
  $('#mCsv').addEventListener('click', csv);
  await load(true);
  setInterval(() => load(viewMode === 'wall' && (Date.now() / 8000 | 0) % 3 === 0), 8000); // snapshots every ~24 s while the wall is open
  setInterval(clock, 1000);
  document.addEventListener('visibilitychange', () => load(viewMode === 'wall'));
})();
