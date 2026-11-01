'use strict';
// Faculty console. Tabs show one part at a time; long lists are paged.
// The super admin sees every section and the Faculty tab; co-faculty see only their assigned sections.
let ME = null, CLASSES = [], D = null, last = 0, sortKey = 'rank', sortDir = 1, QUESTIONS = [], FACULTY = [];
const CLS = () => $('#cls').value;
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const isToday = (d) => d === new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const daysSince = (iso) => (iso ? (Date.now() - Date.parse(iso)) / 86400000 : Infinity);
const LANG = { c: 'C', cpp: 'C++', java: 'Java', python: 'Python' };
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const fmtTime = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

// ---------------------------------------------------------------- pagination
const PAGE = {};
function paged(key, rows, size, render, pagerSel) {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  PAGE[key] = Math.min(PAGE[key] || 1, pages);
  const p = PAGE[key];
  render(rows.slice((p - 1) * size, p * size));
  const el = $(pagerSel); if (!el) return;
  el.innerHTML = rows.length > size ? `<div class="pager"><span class="muted">${(p - 1) * size + 1}–${Math.min(p * size, rows.length)} of ${rows.length}</span><button class="btn-ghost" data-p="${p - 1}" ${p === 1 ? 'disabled' : ''}>‹ Prev</button><span>Page ${p} / ${pages}</span><button class="btn-ghost" data-p="${p + 1}" ${p === pages ? 'disabled' : ''}>Next ›</button></div>` : '';
  el.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => { PAGE[key] = Number(b.dataset.p); paged(key, rows, size, render, pagerSel); }));
}

// ---------------------------------------------------------------- tabs
const TABS = ['students', 'exams', 'analytics', 'questions', 'sections', 'faculty'];
function showTab() {
  let t = location.hash.replace('#', '') || 'students';
  if (!TABS.includes(t) || (t === 'faculty' && !ME?.is_admin)) t = 'students';
  document.querySelectorAll('.fac-section').forEach((s) => s.classList.toggle('on', s.id === 'tab-' + t));
  document.querySelectorAll('#tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === t));
  if (t === 'exams') loadExams();
  if (t === 'questions') loadQuestions();
  if (t === 'faculty') loadFaculty();
  if (t === 'sections') paintClasses();
}

// ---------------------------------------------------------------- sections (classes)
async function loadClasses() {
  const x = await api('/api/faculty/classes');
  CLASSES = x.classes;
  const saved = store.get('cq_fac_cls', null);
  const opts = x.classes.map((c) => `<option value="${c.id}">${esc(c.code)} — ${esc(c.name)} (${c.students})</option>`);
  if (x.admin && (x.unassigned || !x.classes.length)) opts.push(`<option value="none">Students without a section (${x.unassigned})</option>`);
  $('#cls').innerHTML = opts.join('') || '<option value="">No sections assigned to you yet — ask the admin</option>';
  if (saved && [...$('#cls').options].some((o) => o.value === String(saved))) $('#cls').value = String(saved);
  const c = CLASSES.find((k) => String(k.id) === CLS());
  $('#clsInfo').textContent = c ? [c.department, c.year && `Year ${c.year}`, c.section && `Section ${c.section}`, c.academic_year, c.institution].filter(Boolean).join(' · ') : '';
  // section pickers elsewhere
  $('#qsection').innerHTML = (ME.is_admin ? '<option value="">All sections</option>' : '') + CLASSES.map((k) => `<option value="${k.id}">${esc(k.code)}</option>`).join('');
  if (CLS() && CLS() !== 'none') $('#qsection').value = CLS();
  $('#fSections').innerHTML = CLASSES.map((k) => `<label style="font-weight:500;margin:0"><input type="checkbox" value="${k.id}" style="width:auto"> ${esc(k.code)}</label>`).join('') || '<span class="muted small">Create a section first.</span>';
  paintClasses();
}
function paintClasses() {
  paged('classes', CLASSES, 12, (rows) => {
    $('#classList').innerHTML = rows.map((k) => `<div class="item"><span class="t">${esc(k.code)} <span class="muted small">${esc(k.name)}</span></span><span class="tag">${k.students} students</span><span class="tag">${esc(k.academic_year || '')}</span><button class="btn-ghost btn-sm" data-pick="${k.id}">Open</button></div>`).join('') || '<p class="muted">No sections yet.</p>';
    $('#classList').querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => { $('#cls').value = b.dataset.pick; $('#cls').dispatchEvent(new Event('change')); location.hash = '#students'; }));
  }, '#classPager');
}
$('#classForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const c = await post('/api/faculty/classes', { code: $('#cCode').value.trim(), name: $('#cName').value.trim(), department: $('#cDept').value, year: $('#cYear').value, section: $('#cSec').value, academic_year: $('#cAy').value, institution: $('#cInst').value });
    $('#cMsg').textContent = '✓ Section created'; e.target.reset(); store.set('cq_fac_cls', String(c.id));
    await loadClasses(); refresh();
  } catch (err) { $('#cMsg').textContent = err.message; }
});
function parseCsv(text) {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const out = []; let cur = '', q = false;
    for (const ch of l) { if (ch === '"') q = !q; else if ((ch === ',' || ch === '\t') && !q) { out.push(cur.trim()); cur = ''; } else cur += ch; }
    out.push(cur.trim()); return out;
  }).filter((r) => !/^reg/i.test(r[0])).map(([reg_no, name, password, email]) => ({ reg_no, name, password: password || reg_no, email }));
}
$('#csvFile').addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) $('#csvIn').value = await f.text(); });
$('#importBtn').addEventListener('click', async () => {
  const cls = CLS();
  if (!/^\d+$/.test(cls)) { $('#impMsg').textContent = 'Select a section first.'; return; }
  const rows = parseCsv($('#csvIn').value);
  if (!rows.length) { $('#impMsg').textContent = 'Nothing to import.'; return; }
  $('#impMsg').textContent = `Importing ${rows.length}…`; $('#importBtn').disabled = true;
  try {
    const x = await post(`/api/faculty/classes/${cls}/import`, { rows });
    $('#impMsg').textContent = `✓ ${x.created} created, ${x.moved} moved into this section${x.errors.length ? ` · ${x.errors.length} skipped: ${x.errors.slice(0, 3).join('; ')}` : ''}`;
    $('#csvIn').value = ''; await loadClasses(); refresh();
  } catch (err) { $('#impMsg').textContent = err.message; } finally { $('#importBtn').disabled = false; }
});

// ---------------------------------------------------------------- students
async function refresh() {
  if (document.visibilityState !== 'visible' || !CLS()) return;
  try { D = await api('/api/faculty/overview?class=' + encodeURIComponent(CLS())); last = Date.now(); paint(); } catch (e) { $('#upd').textContent = e.message; }
}
function paint() {
  const st = D.students, n = st.length;
  const online = st.filter((s) => s.online).length, today = st.filter((s) => isToday(s.lastActive)).length;
  const avg = n ? Math.round(st.reduce((a, s) => a + s.xp, 0) / n) : 0;
  $('#metrics').innerHTML = [[n, 'Students'], [`<span class="dot on"></span> ${online}`, 'Online now'], [today, 'Active today'], [avg, 'Average XP']].map(([v, l]) => `<div class="card stat"><b>${v}</b><small>${l}</small></div>`).join('');
  const q = $('#search').value.trim().toLowerCase(), show = $('#show').value;
  const rows = st.filter((s) => (!q || s.reg_no.toLowerCase().includes(q) || (s.name || '').toLowerCase().includes(q))
    && (show === 'all' || (show === 'online' && s.online) || (show === 'today' && isToday(s.lastActive)) || (show === 'inactive' && daysSince(s.lastActive) >= 3)))
    .sort((a, b) => { const x = a[sortKey] ?? '', y = b[sortKey] ?? ''; return (x > y ? 1 : x < y ? -1 : 0) * sortDir; });
  paged('students', rows, 25, (page) => {
    $('#rows').innerHTML = page.map((s) => `<tr data-id="${s.id}" style="cursor:pointer"><td>${s.rank}</td><td>${s.online ? '<span class="dot on"></span> ' : '<span class="dot"></span> '}${esc(s.reg_no)}</td><td>${esc(s.name)}</td><td><b>${s.xp}</b></td><td>${s.solved}</td><td>${s.streak ? '🔥 ' + s.streak : '–'}</td><td>${s.attempts}</td><td>${esc(ago(s.lastSeen))}</td><td><button class="btn-ghost btn-sm" data-id="${s.id}">Details</button></td></tr>`).join('') || '<tr><td colspan="9" class="muted">No students match.</td></tr>';
  }, '#rowsPager');
  paintAnalytics();
}
function exportCsv() {
  const byTopic = {}; for (const it of D.items) (byTopic[it.topic] ||= []).push(it.id);
  const head = ['rank', 'reg_no', 'name', 'xp', 'solved', 'streak', 'best_streak', 'attempts', 'last_active', ...D.topics.map((t) => t.name + ' %')];
  const lines = D.students.map((s) => { const c = new Set(s.completed); return [s.rank, s.reg_no, s.name, s.xp, s.solved, s.streak, s.best_streak, s.attempts, s.lastActive || '', ...D.topics.map((t) => pct((byTopic[t.id] || []).filter((id) => c.has(id)).length, (byTopic[t.id] || []).length))]; });
  download(`section-${(CLASSES.find((k) => String(k.id) === CLS()) || { code: 'students' }).code}-${new Date().toISOString().slice(0, 10)}.csv`, [head, ...lines]);
}
function download(name, rows) {
  const csv = rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })); a.download = name; a.click();
}

// ---------------------------------------------------------------- student pop-up
const KIND = { quiz: 'MCQ', code: 'Coding', maze: 'Maze' };
const EVENT_NAMES = { paste: 'Paste attempt', 'copy-blocked': 'Copy blocked', 'fullscreen-exit': 'Left fullscreen', 'tab-hidden': 'Tab switch', 'tab-visible': 'Back to tab', 'window-blur': 'Window switch', 'window-focus': 'Window focus', 'lesson-open': 'Opened a question', 'mock-start': 'Mock interview started', 'mock-finish': 'Mock interview finished' };
async function openStudent(id) {
  const s = D.students.find((x) => x.id === id); if (!s) return;
  const box = $('#modalBox');
  $('#modal').classList.remove('hidden'); document.body.style.overflow = 'hidden';
  box.innerHTML = '<p>Loading…</p>';
  let x;
  try { x = await api('/api/faculty/student/' + id); } catch (e) { box.textContent = e.message; return; }
  const section = CLASSES.find((k) => Number(k.id) === Number(s.class_id));
  box.innerHTML = `<button class="btn-ghost btn-sm modal-close" id="mClose">✕ Close</button>
    <div class="row" style="gap:14px"><div style="width:52px;height:52px;border-radius:14px;background:var(--brand);color:#fff;display:grid;place-items:center;font:700 20px var(--display)">${esc((s.name || s.reg_no).trim()[0] || '?')}</div>
      <div><h2 style="margin:0">${esc(s.name)} ${s.online ? '<span class="dot on" title="online"></span>' : ''}</h2><p class="muted small" style="margin:2px 0 0">${esc(s.reg_no)} · ${esc(section ? section.code : 'No section')} · last seen ${esc(ago(s.lastSeen))}</p></div></div>
    <div class="grid g4" style="margin:14px 0">${[[s.xp, 'XP'], [s.solved, 'Solved'], [`🔥 ${s.streak}`, `Streak (best ${s.best_streak})`], [`#${s.rank}`, 'Rank in section']].map(([v, l]) => `<div class="stat card" style="padding:12px"><b style="font-size:22px">${v}</b><small>${l}</small></div>`).join('')}</div>
    <div class="tabs" id="mTabs"><button class="tab on" data-mt="overview">Overview</button><button class="tab" data-mt="subs">Submissions (${x.attempts.length})</button><button class="tab" data-mt="events">Activity &amp; flags (${x.events.length})</button><button class="tab" data-mt="actions">Actions</button></div>
    <div id="mBody" style="margin-top:14px"></div>`;
  const tabs = { overview: () => mOverview(s), subs: () => mSubs(x.attempts), events: () => mEvents(x.events), actions: () => mActions(s) };
  box.querySelectorAll('[data-mt]').forEach((b) => b.addEventListener('click', () => { box.querySelectorAll('[data-mt]').forEach((t) => t.classList.toggle('on', t === b)); tabs[b.dataset.mt](); }));
  $('#mClose').addEventListener('click', closeModal);
  tabs.overview();
}
function closeModal() { $('#modal').classList.add('hidden'); document.body.style.overflow = ''; }
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

function mOverview(s) {
  const done = new Set(s.completed);
  $('#mBody').innerHTML = (D.tracks || [{ id: 'programming', name: 'Programming', icon: '💻' }]).map((tr) => {
    const tps = D.topics.filter((t) => (t.track || 'programming') === tr.id);
    const bars = tps.map((t) => { const ids = D.items.filter((i) => i.topic === t.id); if (!ids.length) return ''; const d = ids.filter((i) => done.has(i.id)).length; return `<div><div class="row spread small"><span>${t.icon} ${esc(t.name)}</span><span>${d}/${ids.length}</span></div><div class="bar"><span style="width:${pct(d, ids.length)}%"></span></div></div>`; }).join('');
    return bars ? `<h3 style="margin-top:6px">${tr.icon} ${esc(tr.name)}</h3><div class="grid g3" style="margin-bottom:12px">${bars}</div>` : '';
  }).join('');
}
function inRange(iso, from, to) { const t = Date.parse(iso); return (!from || t >= Date.parse(from)) && (!to || t <= Date.parse(to) + 86399999); }
function mSubs(list) {
  const langs = [...new Set(list.map((a) => a.lang).filter(Boolean))];
  $('#mBody').innerHTML = `<div class="filters"><select id="fKind"><option value="">All kinds</option><option value="quiz">MCQ</option><option value="code">Coding</option><option value="maze">Maze</option></select>
    <select id="fRes"><option value="">Any result</option><option value="ok">Passed / correct</option><option value="bad">Failed / wrong</option></select>
    ${langs.length ? `<select id="fLang"><option value="">Any language</option>${langs.map((l) => `<option value="${l}">${LANG[l] || l}</option>`).join('')}</select>` : ''}
    <label class="small" style="margin:0">From</label><input type="date" id="fFrom"><label class="small" style="margin:0">To</label><input type="date" id="fTo">
    <input id="fText" placeholder="Question id contains…" style="width:180px"><label class="small" style="margin:0;font-weight:500"><input type="checkbox" id="fPaste" style="width:auto"> with paste attempts</label></div>
    <div id="subList"></div><div id="subPager"></div>`;
  const draw = () => {
    const k = $('#fKind').value, r = $('#fRes').value, l = $('#fLang')?.value || '', from = $('#fFrom').value, to = $('#fTo').value, tx = $('#fText').value.trim().toLowerCase(), pasteOnly = $('#fPaste').checked;
    const rows = list.filter((a) => (!k || a.kind === k) && (!r || (r === 'ok') === ['passed', 'correct'].includes(a.result)) && (!l || a.lang === l) && inRange(a.created_at, from, to) && (!tx || a.activity_id.toLowerCase().includes(tx)) && (!pasteOnly || a.paste_count > 0));
    paged('subs', rows, 10, (page) => {
      $('#subList').innerHTML = page.map((a) => `<details><summary>${['passed', 'correct'].includes(a.result) ? '✅' : '❌'} ${esc(a.activity_id)} · ${KIND[a.kind] || a.kind}${a.lang ? ' · ' + (LANG[a.lang] || a.lang) : ''} · ${esc(a.result)} · ${esc(fmtTime(a.created_at))}${a.paste_count ? ` · <span style="color:var(--bad)">${a.paste_count} paste attempt(s)</span>` : ''}</summary>${a.answer ? `<p class="small">Option chosen: ${esc(a.answer)}</p>` : ''}${a.source_code ? `<pre class="code">${esc(a.source_code)}</pre>` : ''}${a.stdout || a.stderr ? `<pre class="io">${esc(a.stderr || a.stdout)}</pre>` : ''}</details>`).join('') || '<p class="muted">No submissions match these filters.</p>';
    }, '#subPager');
  };
  $('#mBody').querySelectorAll('select,input').forEach((el) => el.addEventListener('input', () => { PAGE.subs = 1; draw(); }));
  draw();
}
function mEvents(list) {
  const counts = {}; for (const e of list) counts[e.type] = (counts[e.type] || 0) + 1;
  const flagTypes = ['paste', 'copy-blocked', 'fullscreen-exit', 'tab-hidden', 'window-blur'];
  $('#mBody').innerHTML = `<p class="small muted">Practice-mode activity. Flags are signals to look into, not proof. For exams, use the exam's live monitor.</p>
    <div class="row">${Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([t, n]) => `<span class="tag" style="${flagTypes.includes(t) ? 'background:#fee2e2;color:#b91c1c' : ''}">${esc(EVENT_NAMES[t] || t)} × ${n}</span>`).join('') || '<span class="muted small">No activity recorded.</span>'}</div>
    <div class="filters"><select id="eType"><option value="">All activity</option><option value="__flags">Only flags (paste, copy, fullscreen, tab/window switch)</option>${Object.keys(counts).map((t) => `<option value="${esc(t)}">${esc(EVENT_NAMES[t] || t)}</option>`).join('')}</select>
    <label class="small" style="margin:0">From</label><input type="date" id="eFrom"><label class="small" style="margin:0">To</label><input type="date" id="eTo"></div>
    <div id="evList" class="feed"></div><div id="evPager"></div>`;
  const draw = () => {
    const t = $('#eType').value, from = $('#eFrom').value, to = $('#eTo').value;
    const rows = list.filter((e) => (!t || (t === '__flags' ? flagTypes.includes(e.type) : e.type === t)) && inRange(e.created_at, from, to));
    paged('events', rows, 20, (page) => {
      $('#evList').innerHTML = page.map((e) => `<div>${flagTypes.includes(e.type) ? '⚠️' : '•'} <b>${esc(EVENT_NAMES[e.type] || e.type)}</b>${e.activity_id ? ` <span class="muted">on ${esc(e.activity_id)}</span>` : ''} <span class="muted" style="float:right">${esc(fmtTime(e.created_at))}</span></div>`).join('') || '<p class="muted">Nothing matches.</p>';
    }, '#evPager');
  };
  $('#mBody').querySelectorAll('select,input').forEach((el) => el.addEventListener('input', () => { PAGE.events = 1; draw(); }));
  draw();
}
function mActions(s) {
  $('#mBody').innerHTML = `<div class="grid g2">
    <div class="card"><h3>Reset password</h3><p class="small muted">They must choose a new one at next login.</p><div class="row"><input id="aPw" placeholder="Temporary password (8+)" value="${esc(s.reg_no)}" style="flex:1"><button id="aPwBtn" class="btn-ghost">Reset</button></div></div>
    <div class="card"><h3>Move to another section</h3><div class="row"><select id="aCls" style="flex:1">${CLASSES.map((c) => `<option value="${c.id}" ${Number(c.id) === Number(s.class_id) ? 'selected' : ''}>${esc(c.code)}</option>`).join('')}</select><button id="aMove" class="btn-ghost">Move</button></div></div>
    <div class="card"><h3>Remove from this section</h3><p class="small muted">The account and progress stay; they just leave the section${ME.is_admin ? ' (they appear under "Students without a section")' : ''}.</p><button id="aRemove" class="btn-ghost">Remove from section</button></div>
    <div class="card"><h3>Block login</h3><p class="small muted">Temporarily stops this student from signing in.</p><button id="aBlock" class="btn-ghost">Block login</button> <button id="aUnblock" class="btn-ghost">Allow login</button></div>
    ${ME.is_admin ? `<div class="card" style="border-color:#fecaca"><h3 style="color:var(--bad)">Delete permanently</h3><p class="small muted">Removes the student and all their progress, submissions and exam attempts. This cannot be undone.</p><button id="aDelete" style="background:var(--bad)">Delete student</button></div>` : ''}
  </div><p id="aMsg" class="small"></p>`;
  const act = async (fn, okMsg, close) => { try { await fn(); $('#aMsg').textContent = '✓ ' + okMsg; await loadClasses(); await refresh(); if (close) setTimeout(closeModal, 700); } catch (e) { $('#aMsg').textContent = e.message; } };
  const patch = (body) => api('/api/faculty/students/' + s.id, { method: 'PATCH', body: JSON.stringify(body) });
  const confirm2 = (btn, fn) => { if (!btn.dataset.armed) { btn.dataset.armed = 1; btn.textContent = 'Click again to confirm'; return; } fn(); };
  $('#aPwBtn').addEventListener('click', () => act(() => patch({ password: $('#aPw').value }), 'Password reset'));
  $('#aMove').addEventListener('click', () => act(() => patch({ class_id: Number($('#aCls').value) }), 'Moved', true));
  $('#aRemove').addEventListener('click', (e) => confirm2(e.target, () => act(() => patch({ class_id: null }), 'Removed from section', true)));
  $('#aBlock').addEventListener('click', () => act(() => patch({ active: false }), 'Login blocked'));
  $('#aUnblock').addEventListener('click', () => act(() => patch({ active: true }), 'Login allowed'));
  $('#aDelete')?.addEventListener('click', (e) => confirm2(e.target, () => act(() => api('/api/faculty/students/' + s.id, { method: 'DELETE' }), 'Deleted', true)));
}

// ---------------------------------------------------------------- analytics
function paintAnalytics() {
  if (!D) return;
  const n = D.students.length;
  const byTopic = {}; for (const it of D.items) (byTopic[it.topic] ||= []).push(it.id);
  $('#heat').innerHTML = (D.tracks || []).map((tr) => {
    const cells = D.topics.filter((t) => (t.track || 'programming') === tr.id && (byTopic[t.id] || []).length).map((t) => {
      const ids = byTopic[t.id], got = ids.reduce((a, id) => a + (D.solveCount[id] || 0), 0), p = pct(got, ids.length * n);
      return `<div style="background:hsl(${Math.round(p * 1.2)},70%,${92 - p / 5}%)">${t.icon} ${esc(t.name)}<br><span style="font-size:20px">${p}%</span></div>`;
    }).join('');
    return cells ? `<h3 style="margin:10px 0 8px">${tr.icon} ${esc(tr.name)}</h3><div class="heat">${cells}</div>` : '';
  }).join('');
  if (!$('#trackFilter').options.length) {
    $('#trackFilter').innerHTML = '<option value="">All sections of the syllabus</option>' + (D.tracks || []).map((t) => `<option value="${t.id}">${t.icon} ${esc(t.name)}</option>`).join('');
    $('#topicFilter').innerHTML = '<option value="">All topics</option>' + D.topics.map((t) => `<option value="${esc(t.id)}">${t.icon} ${esc(t.name)}</option>`).join('');
  }
  const tr = $('#trackFilter').value, tf = $('#topicFilter').value, ty = $('#typeFilter').value;
  const tmeta = Object.fromEntries(D.topics.map((t) => [t.id, t]));
  const list = D.items.filter((i) => (!tr || (tmeta[i.topic]?.track || 'programming') === tr) && (!tf || i.topic === tf) && (!ty || i.type === ty)).map((i) => ({ ...i, c: D.solveCount[i.id] || 0 })).sort((a, b) => a.c - b.c);
  paged('hard', list, 20, (page) => {
    $('#hard').innerHTML = page.map((i) => `<tr><td>${esc(i.title)}${i.interview ? ' <span class="tag int">Placement</span>' : ''}${i.custom ? ' <span class="tag">Yours</span>' : ''}</td><td>${esc(tmeta[i.topic]?.name || 'Custom')}</td><td>${i.type === 'mcq' ? 'MCQ' : 'Code'}</td><td>${'●'.repeat(i.level)}</td><td>${i.c} / ${n}</td><td><div class="bar"><span style="width:${pct(i.c, n)}%"></span></div></td></tr>`).join('');
  }, '#hardPager');
  if (!$('#qtopic').options.length) $('#qtopic').innerHTML = (D.tracks || []).map((tr2) => `<optgroup label="${esc(tr2.name)}">${D.topics.filter((t) => (t.track || 'programming') === tr2.id).map((t) => `<option value="${esc(t.id)}">${t.icon} ${esc(t.name)}</option>`).join('')}</optgroup>`).join('');
  if (!$('#exTopics').children.length) $('#exTopics').innerHTML = (D.tracks || []).map((tr2) => `<div class="row" style="margin:4px 0"><b class="small" style="width:120px">${tr2.icon} ${esc(tr2.name)}</b>${D.topics.filter((t) => (t.track || 'programming') === tr2.id).map((t) => `<label style="font-weight:500;margin:0"><input type="checkbox" value="${esc(t.id)}" style="width:auto"> ${esc(t.name)}</label>`).join('')}</div>`).join('');
}

// ---------------------------------------------------------------- questions
function optRow(i) { return `<div class="row" style="margin:4px 0"><input type="radio" name="correct" value="${i}" style="width:auto" ${i === 0 ? 'checked' : ''}><input class="opt" placeholder="Option ${String.fromCharCode(65 + i)}"></div>`; }
function testRow(inp = '', out = '') { const d = document.createElement('div'); d.className = 'grid g2 trow'; d.style.cssText = 'gap:8px;margin:6px 0'; d.innerHTML = `<textarea class="tin" rows="2" placeholder="Input" style="font-family:var(--mono)">${esc(inp)}</textarea><textarea class="tout" rows="2" placeholder="Expected output" style="font-family:var(--mono)">${esc(out)}</textarea>`; $('#tests').appendChild(d); }
function setType() {
  const code = $('#qtype').value === 'code';
  $('#mcqPart').classList.toggle('hidden', code); $('#codePart').classList.toggle('hidden', !code);
  $('#qqLabel').textContent = code ? 'Problem statement (include input and output format)' : 'Question';
  $('#qcodeLabel').textContent = code ? 'Starter code for C (optional; other languages get a standard template)' : 'Code snippet shown to students (optional)';
}
const collectTests = () => [...document.querySelectorAll('.trow')].map((r) => ({ in: $('.tin', r).value, out: $('.tout', r).value })).filter((t) => t.in.trim() || t.out.trim());
async function fillOutputs() {
  const tests = collectTests(); if (!tests.length) { $('#fillMsg').textContent = 'Add test inputs first.'; return; }
  $('#fillMsg').textContent = 'Running your solution…';
  try {
    const x = await post('/api/faculty/questions/check', { solution: $('#qsol').value, lang: $('#qsolLang').value, tests: tests.map((t) => ({ in: t.in, out: t.out || '' })) });
    if (x.compile_output) { $('#fillMsg').textContent = 'Solution does not compile: ' + x.compile_output.split('\n')[0]; return; }
    const rows = [...document.querySelectorAll('.trow')].filter((r) => $('.tin', r).value.trim() || $('.tout', r).value.trim());
    rows.forEach((r, i) => { if (x.results[i]) $('.tout', r).value = x.results[i].got; });
    $('#fillMsg').textContent = '✓ Expected outputs filled from your solution.';
  } catch (e) { $('#fillMsg').textContent = e.message; }
}
function initQuestionForm() { $('#opts').innerHTML = [0, 1, 2, 3].map(optRow).join(''); $('#tests').innerHTML = ''; testRow(); testRow(); testRow(); setType(); }
$('#qtype').addEventListener('change', setType);
$('#addTest').addEventListener('click', () => testRow());
$('#fill').addEventListener('click', fillOutputs);
$('#qform').addEventListener('submit', async (e) => {
  e.preventDefault();
  const type = $('#qtype').value;
  const body = { type, title: $('#qtitle').value, question: $('#qq').value, code: $('#qcode').value, topic: $('#qtopic').value, level: Number($('#qlevel').value), interview: $('#qint').checked, hint: $('#qhint').value, class_id: $('#qsection').value || null };
  if (type === 'mcq') Object.assign(body, { options: [...document.querySelectorAll('.opt')].map((o) => o.value.trim()).filter(Boolean), answer: Number(document.querySelector('input[name=correct]:checked').value), explain: $('#qexplain').value });
  else Object.assign(body, { tests: collectTests(), sampleCount: 1, solution: $('#qsol').value, lang: $('#qsolLang').value });
  try { await post('/api/questions', body); $('#qmsg').textContent = '✓ Saved. Students will see it within a minute.'; const keep = $('#qsection').value; e.target.reset(); $('#qsection').value = keep; initQuestionForm(); loadQuestions(); refresh(); }
  catch (err) { $('#qmsg').textContent = err.message; }
});
async function loadQuestions() {
  try { QUESTIONS = (await api('/api/faculty/questions')); paintQuestions(); } catch (e) { $('#qlist').textContent = e.message; }
}
function paintQuestions() {
  const q = $('#qsearch').value.trim().toLowerCase();
  const rows = QUESTIONS.filter((x) => !q || x.title.toLowerCase().includes(q) || (x.section || '').toLowerCase().includes(q));
  paged('questions', rows, 15, (page) => {
    $('#qlist').innerHTML = page.map((x) => `<div class="item"><span class="t">${esc(x.title)}<br><span class="small muted">${esc(x.section)} · ${esc(x.topic)}${x.by ? ' · by ' + esc(x.by) : ''}</span></span><span class="tag ${x.type === 'code' ? 'code' : 'mcq'}">${x.type === 'code' ? 'Code' : 'MCQ'}</span><button class="btn-ghost btn-sm" data-del="${x.id}">Remove</button></div>`).join('') || '<p class="muted">No questions yet.</p>';
  }, '#qPager');
}
$('#qsearch').addEventListener('input', () => { PAGE.questions = 1; paintQuestions(); });
$('#qlist').addEventListener('click', async (e) => {
  const id = e.target.dataset.del; if (!id) return;
  if (!e.target.dataset.armed) { e.target.dataset.armed = 1; e.target.textContent = 'Click to confirm'; return; }
  try { await api('/api/questions/' + id, { method: 'DELETE' }); loadQuestions(); refresh(); } catch (err) { toast(err.message, 4000); }
});

// ---------------------------------------------------------------- exams
const localInput = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
async function loadExams() {
  if (!CLS()) return;
  try {
    const list = await api('/api/faculty/exams?class=' + encodeURIComponent(CLS()));
    paged('exams', list, 10, (page) => {
      $('#examList').innerHTML = page.map((e) => `<div class="item"><span class="t">${esc(e.title)}<br><span class="small muted">${esc(fmtTime(e.opens_at))} → ${esc(fmtTime(e.closes_at))} · ${e.duration_min} min · camera ${esc(e.config.camera || 'off')}${e.config.accessCode ? ` · code <b>${esc(e.config.accessCode)}</b>` : ''}${e.config.allowedIps ? ' · lab only' : ''}</span></span>
        <span class="tag ${e.state === 'open' ? 'done' : ''}">${e.state}</span><span class="tag">${e.started} started · ${e.finished} done</span>
        <a class="btn btn-brand btn-sm" href="/monitor.html?id=${e.id}">${e.state === 'open' ? '🔴 Live monitor' : 'Results'}</a>
        ${e.state !== 'closed' ? `<button class="btn-ghost btn-sm" data-close="${e.id}">Close now</button>` : ''}<button class="btn-ghost btn-sm" data-delx="${e.id}">Delete</button></div>`).join('') || '<p class="muted">No exams for this section yet.</p>';
    }, '#examPager');
  } catch (err) { $('#examList').textContent = err.message; }
}
$('#examList').addEventListener('click', async (e) => {
  const b = e.target; const id = b.dataset.close || b.dataset.delx; if (!id) return;
  if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = 'Click to confirm'; return; }
  try { if (b.dataset.close) await post(`/api/faculty/exams/${id}/close`); else await api('/api/faculty/exams/' + id, { method: 'DELETE' }); } catch (err) { toast(err.message, 4000); }
  loadExams();
});
function poolCount() {
  if (!D) return;
  const topics = [...document.querySelectorAll('#exTopics input:checked')].map((i) => i.value);
  const lv = [1, 2, 3].filter((l) => $('#exL' + l).checked), iv = $('#exInt').checked;
  const pool = D.items.filter((i) => (!topics.length || topics.includes(i.topic)) && lv.includes(i.level) && (!iv || i.interview));
  const m = pool.filter((i) => i.type === 'mcq').length, c = pool.filter((i) => i.type === 'code').length;
  $('#poolInfo').textContent = `Pool: ${m} MCQs, ${c} coding. ${Number($('#exMcq').value) > m || Number($('#exCode').value) > c ? '⚠️ Pool is smaller than requested — students get fewer questions and less variety.' : ''}`;
}
$('#newExamBtn').addEventListener('click', () => {
  $('#examForm').classList.toggle('hidden');
  const c = CLASSES.find((k) => String(k.id) === CLS()); $('#exClassName').textContent = c ? c.code : 'students without a section';
  if (!$('#exOpen').value) { const t = new Date(); t.setSeconds(0, 0); $('#exOpen').value = localInput(t); $('#exClose').value = localInput(new Date(t.getTime() + 2 * 3600000)); }
  poolCount();
});
$('#examForm').addEventListener('change', poolCount);
$('#exCancel').addEventListener('click', () => $('#examForm').classList.add('hidden'));
$('#genCode').addEventListener('click', () => { const w = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; $('#exCodeWord').value = Array.from({ length: 6 }, () => w[Math.floor(Math.random() * w.length)]).join(''); });
$('#myIp').addEventListener('click', async () => { try { const x = await api('/api/faculty/my-ip'); $('#exIps').value = [$('#exIps').value, x.ip].filter(Boolean).join(', '); toast(`Added ${x.ip}. Every lab computer must share this public address.`, 5000); } catch (e) { toast(e.message); } });
$('#examForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const cls = CLS();
  const body = {
    class_id: cls === 'none' ? null : Number(cls), title: $('#exTitle').value, instructions: $('#exInstr').value,
    opens_at: new Date($('#exOpen').value).toISOString(), closes_at: new Date($('#exClose').value).toISOString(), duration_min: Number($('#exDur').value),
    config: { topics: [...document.querySelectorAll('#exTopics input:checked')].map((i) => i.value), mcq: Number($('#exMcq').value), code: Number($('#exCode').value),
      levels: [1, 2, 3].filter((l) => $('#exL' + l).checked), interviewOnly: $('#exInt').checked, mcqMarks: Number($('#exMm').value), codeMarks: Number($('#exCm').value),
      languages: [...document.querySelectorAll('#exLangs input:checked')].map((i) => i.value),
      fullscreen: $('#exFs').checked, blockCopyPaste: $('#exCp').checked, hideOnBlur: $('#exBlur').checked, desktopOnly: $('#exDesk').checked, allowRun: $('#exRun').checked,
      accessCode: $('#exCodeWord').value.trim(), allowedIps: $('#exIps').value.trim(),
      idleSeconds: Number($('#exIdle').value), camera: $('#exCam').value, snapshotEvery: Number($('#exSnap').value), maxViolations: Number($('#exMax').value), showResult: $('#exShow').value, shuffle: true },
  };
  try { await post('/api/faculty/exams', body); $('#exMsg').textContent = '✓ Exam created'; $('#examForm').classList.add('hidden'); loadExams(); }
  catch (err) { $('#exMsg').textContent = err.message; }
});

// ---------------------------------------------------------------- faculty management (admin)
async function loadFaculty() {
  if (!ME.is_admin) return;
  try { FACULTY = await api('/api/admin/faculty'); paintFaculty(); } catch (e) { $('#facRows').innerHTML = `<tr><td colspan="9">${esc(e.message)}</td></tr>`; }
}
function paintFaculty() {
  paged('faculty', FACULTY, 15, (page) => {
    $('#facRows').innerHTML = page.map((f) => `<tr><td>${esc(f.reg_no)}</td><td>${esc(f.display_name)}${f.me ? ' <span class="tag">you</span>' : ''}</td><td>${f.is_admin ? '<span class="tag daily">Admin</span>' : 'Co-faculty'}</td>
      <td>${f.is_admin ? '<span class="muted">All</span>' : f.sections.map((c) => `<span class="tag">${esc(c.code)}</span>`).join(' ') || '<span class="muted">none</span>'}</td>
      <td>${f.exams}</td><td>${f.questions}</td><td>${esc(f.last_login_at ? ago(f.last_login_at) : 'never')}</td><td>${f.active === false ? '<span class="tag" style="background:#fee2e2;color:#b91c1c">Disabled</span>' : '<span class="tag done">Active</span>'}</td>
      <td>${f.me ? '' : `<button class="btn-ghost btn-sm" data-edit="${f.id}">Manage</button>`}</td></tr>`).join('');
  }, '#facPager');
}
$('#facRows').addEventListener('click', (e) => {
  const id = e.target.dataset.edit; if (!id) return;
  const f = FACULTY.find((x) => x.id === id), mine = new Set(f.sections.map((c) => c.id));
  $('#facEdit').innerHTML = `<div class="card" style="margin-top:14px"><div class="row spread"><h3 style="margin:0">Manage ${esc(f.reg_no)} · ${esc(f.display_name)}</h3><button class="btn-ghost btn-sm" id="feClose">Close</button></div>
    <label>Sections</label><div class="row" id="feSecs">${CLASSES.map((c) => `<label style="font-weight:500;margin:0"><input type="checkbox" value="${c.id}" ${mine.has(c.id) ? 'checked' : ''} style="width:auto"> ${esc(c.code)}</label>`).join('')}</div>
    <div class="row" style="margin-top:10px"><button class="btn-brand btn-sm" id="feSave">Save sections</button><input id="fePw" placeholder="New temporary password" style="width:220px"><button class="btn-ghost btn-sm" id="fePwBtn">Reset password</button>
    <button class="btn-ghost btn-sm" id="feToggle">${f.active === false ? 'Enable account' : 'Disable account'}</button><button class="btn-ghost btn-sm" id="feAdmin">${f.is_admin ? 'Remove admin role' : 'Make admin'}</button><span id="feMsg" class="small"></span></div></div>`;
  const patchF = async (body, msg) => { try { await api('/api/admin/faculty/' + id, { method: 'PATCH', body: JSON.stringify(body) }); $('#feMsg').textContent = '✓ ' + msg; await loadFaculty(); } catch (err) { $('#feMsg').textContent = err.message; } };
  $('#feClose').addEventListener('click', () => { $('#facEdit').innerHTML = ''; });
  $('#feSave').addEventListener('click', () => patchF({ class_ids: [...document.querySelectorAll('#feSecs input:checked')].map((i) => Number(i.value)) }, 'Sections saved'));
  $('#fePwBtn').addEventListener('click', () => patchF({ password: $('#fePw').value }, 'Password reset'));
  $('#feToggle').addEventListener('click', () => patchF({ active: f.active === false }, f.active === false ? 'Enabled' : 'Disabled'));
  $('#feAdmin').addEventListener('click', (ev) => { if (!ev.target.dataset.armed) { ev.target.dataset.armed = 1; ev.target.textContent = 'Click to confirm'; return; } patchF({ is_admin: !f.is_admin }, 'Role changed'); });
});
$('#facForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await post('/api/admin/faculty', { reg_no: $('#fId').value.trim(), name: $('#fName').value.trim(), email: $('#fEmail').value, password: $('#fPw').value, class_ids: [...document.querySelectorAll('#fSections input:checked')].map((i) => Number(i.value)) });
    $('#fMsg').textContent = '✓ Faculty added. Share their ID and temporary password privately.'; e.target.reset(); loadFaculty();
  } catch (err) { $('#fMsg').textContent = err.message; }
});

// ---------------------------------------------------------------- boot
(async () => {
  $('#logoutBtn').addEventListener('click', logout);
  if (!(await requireLogin('faculty'))) return;
  ME = await api('/api/me');
  $('#roleChip').textContent = ME.is_admin ? '👑 Admin' : '👤 Co-faculty';
  $('#facultyTab').classList.toggle('hidden', !ME.is_admin);
  document.querySelectorAll('.admin-only').forEach((el) => el.classList.toggle('hidden', !ME.is_admin));
  initQuestionForm();
  $('#rows').addEventListener('click', (e) => { const tr = e.target.closest('[data-id]'); if (tr) openStudent(tr.dataset.id); });
  document.querySelectorAll('th[data-k]').forEach((th) => th.addEventListener('click', () => { const k = th.dataset.k; sortDir = sortKey === k ? -sortDir : ['xp', 'solved', 'streak', 'attempts', 'lastSeen'].includes(k) ? -1 : 1; sortKey = k; paint(); }));
  ['#search', '#show'].forEach((s) => $(s).addEventListener('input', () => { PAGE.students = 1; paint(); }));
  ['#trackFilter', '#topicFilter', '#typeFilter'].forEach((s) => $(s).addEventListener('change', () => { PAGE.hard = 1; paintAnalytics(); }));
  $('#csv').addEventListener('click', exportCsv);
  await loadClasses();
  $('#cls').addEventListener('change', () => {
    store.set('cq_fac_cls', CLS());
    const c = CLASSES.find((k) => String(k.id) === CLS());
    $('#clsInfo').textContent = c ? [c.department, c.year && `Year ${c.year}`, c.section && `Section ${c.section}`, c.academic_year, c.institution].filter(Boolean).join(' · ') : '';
    if (c) $('#qsection').value = c.id;
    PAGE.students = PAGE.hard = PAGE.exams = 1; refresh(); loadExams();
  });
  window.addEventListener('hashchange', showTab);
  showTab();
  await refresh();
  setInterval(refresh, 20000);
  setInterval(() => { if (last) $('#upd').textContent = `live · ${Math.round((Date.now() - last) / 1000)}s ago`; }, 1000);
  document.addEventListener('visibilitychange', refresh);
})();
