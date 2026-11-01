'use strict';
// Student app — a tiny hash-routed single page app. No framework, no build step.
const S = { user: null, topics: [], items: [], byId: new Map(), progress: { xp: 0, completed: [], streak: 0, best_streak: 0 }, daily: null, date: '', live: null };
const view = $('#view');
let cleanup = [];
const onLeave = (fn) => cleanup.push(fn);

const LEVELS = [[0, 'Beginner'], [100, 'Explorer'], [300, 'Coder'], [600, 'Problem Solver'], [1000, 'Debugger'], [1600, 'Algorithmist'], [2400, 'Champion']];
const DEFAULT_PLAY = '#include <stdio.h>\n\nint main(void) {\n    int n;\n    scanf("%d", &n);\n    for (int i = 1; i <= n; i++) {\n        printf("%d squared is %d\\n", i, i * i);\n    }\n    return 0;\n}\n';
const STARTERS = {
  cpp: '#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    // write your code here\n\n    return 0;\n}\n',
  java: 'import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        // write your code here\n\n    }\n}\n',
  python: '# Read input with input() and print the answer\n\n',
};
const PLAY = {
  c: DEFAULT_PLAY,
  cpp: '#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    int n;\n    cin >> n;\n    for (int i = 1; i <= n; i++) cout << i << " squared is " << i * i << "\\n";\n}\n',
  java: 'import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        int n = sc.nextInt();\n        for (int i = 1; i <= n; i++) System.out.println(i + " squared is " + i * i);\n    }\n}\n',
  python: 'n = int(input())\nfor i in range(1, n + 1):\n    print(i, "squared is", i * i)\n',
};
const ALL_LANG_IDS = ['c', 'cpp', 'java', 'python'];
const langsFor = (it) => (S.languages || []).filter((l) => !it || (it.langs || ALL_LANG_IDS).includes(l.id));
// C keeps the problem's own starter; C++ reuses it for C-family-only problems (pointers, malloc); others get a template.
const starterFor = (it, lang) => (lang === 'c' || (lang === 'cpp' && it.langs && !it.langs.includes('java')) ? it.starter : STARTERS[lang]);
const draftKey = (id, lang) => (lang === 'c' ? 'cq_draft_' + id : `cq_draft_${id}_${lang}`);
const langSelect = (id, list, value) => `<select id="${id}" class="lang-pick" title="Programming language">${list.map((l) => `<option value="${l.id}" ${l.id === value ? 'selected' : ''}>${esc(l.label)}</option>`).join('')}</select>`;
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

const prefLang = (list) => { const p = store.get('cq_lang', 'c'); return list.some((l) => l.id === p) ? p : list[0]?.id || 'c'; };
const solved = (id) => S.progress.completed.includes(id);
const topicOf = (id) => S.topics.find((t) => t.id === id) || { id, name: id, icon: '📘', notes: [] };
const itemsIn = (tid) => S.items.filter((i) => i.topic === tid);
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const dots = (l) => '●'.repeat(l) + `<i>${'●'.repeat(3 - l)}</i>`;
function levelInfo(xp) {
  let i = 0; while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1][0]) i++;
  const [lo, name] = LEVELS[i], hi = LEVELS[i + 1]?.[0];
  return { n: i + 1, name, lo, hi, frac: hi ? (xp - lo) / (hi - lo) : 1 };
}
function tags(it) {
  return `<span class="tag ${it.type}">${it.type === 'mcq' ? 'MCQ' : 'Code'}</span>${it.interview ? '<span class="tag int">Interview</span>' : ''}${it.id === S.daily ? '<span class="tag daily">Daily</span>' : ''}<span class="dots" title="Difficulty ${it.level}/3">${dots(it.level)}</span><span class="tag">+${it.xp} XP</span>`;
}
function itemRow(it) {
  return `<a class="item" href="#/item/${esc(it.id)}"><span class="check">${solved(it.id) ? '✅' : it.type === 'mcq' ? '❓' : '⌨️'}</span><span class="t">${esc(it.title)}</span><span class="row">${tags(it)}</span></a>`;
}
function setProgress(p) {
  if (!p) return;
  S.progress = { ...S.progress, ...p, completed: p.completed || S.progress.completed };
  $('#xpChip').textContent = `⭐ ${S.progress.xp} XP`;
  $('#streakChip').textContent = `🔥 ${S.progress.streak || 0}`;
}
function celebrate(x) {
  if (x.awarded) toast(`+${x.awarded} XP${x.dailyBonus ? ' (incl. daily bonus!)' : ''} 🎉`);
}

// ------------------------------------------------------------------ router
const routes = { home, learn, item, interview, mock, playground, board, exams };
const FOCUS_ROUTES = ['item', 'mock', 'playground']; // pages that need focus mode
function render() {
  cleanup.forEach((f) => f()); cleanup = [];
  const [name = 'home', arg] = location.hash.replace(/^#\/?/, '').split('/');
  S.route = name;
  const fn = routes[name] || home;
  document.querySelectorAll('#nav a[data-r]').forEach((a) => a.classList.toggle('on', a.dataset.r === name || (name === 'item' && a.dataset.r === 'learn') || (name === 'mock' && a.dataset.r === 'interview')));
  window.currentActivity = name === 'item' ? arg : name;
  window.scrollTo(0, 0);
  fn(arg ? decodeURIComponent(arg) : undefined);
  if (S.guard) S.guard.check();
}

// ------------------------------------------------------------------ home
function nextUp() {
  for (const t of S.topics) { const it = itemsIn(t.id).find((i) => !solved(i.id)); if (it) return it; }
  return null;
}
function home() {
  const p = S.progress, L = levelInfo(p.xp);
  const total = S.items.length, done = S.items.filter((i) => solved(i.id)).length;
  const iv = S.items.filter((i) => i.interview);
  const daily = S.byId.get(S.daily), dailyDone = p.completed.includes('daily-' + S.date);
  const nxt = nextUp();
  const ivPick = iv.filter((i) => !solved(i.id)).sort((a, b) => b.level - a.level)[0];
  view.innerHTML = `
  <section class="card hero">
    <p class="muted small" style="margin:0">Level ${L.n} · ${esc(L.name)}</p>
    <h1>Hi ${esc(S.user.display_name || S.user.reg_no)} 👋</h1>
    <div class="levelbar"><div class="bar"><span style="width:${Math.round(L.frac * 100)}%"></span></div>
    <p class="small muted">${p.xp} XP${L.hi ? ` · ${L.hi - p.xp} XP to ${esc(LEVELS[L.n][1])}` : ' · top level reached!'}</p></div>
    <div class="grid g3" style="margin-top:12px">
      <div class="stat"><b>${done}<span class="small muted">/${total}</span></b><small>Solved</small></div>
      <div class="stat"><b>🔥 ${p.streak || 0}</b><small>Day streak (best ${p.best_streak || 0})</small></div>
      <div class="stat"><b id="rankStat">#–</b><small>Class rank</small></div>
    </div>
  </section>
  <div class="grid g3" style="margin-top:18px">
    ${daily ? `<a class="card topic pick" href="#/item/${esc(daily.id)}"><span class="tag daily">Daily challenge · ${esc(S.date)}</span><h3>${esc(daily.title)}</h3><p class="small muted">${esc(topicOf(daily.topic).name)}</p><div class="row">${tags(daily)}</div><p class="small" style="margin-bottom:0">${dailyDone ? '✅ Done today — come back tomorrow!' : '+10 bonus XP if you solve it today'}</p></a>` : ''}
    ${nxt ? `<a class="card topic" href="#/item/${esc(nxt.id)}"><span class="tag">Continue your path</span><h3>${esc(nxt.title)}</h3><p class="small muted">${topicOf(nxt.topic).icon} ${esc(topicOf(nxt.topic).name)}</p><div class="row">${tags(nxt)}</div></a>` : '<div class="card"><h3>🏆 Path complete!</h3><p>You solved everything. Try a mock interview.</p></div>'}
    <div class="card"><div class="row spread"><h3 style="margin:0">Live leaderboard</h3><span class="live"><span class="dot on"></span><span id="onlineN">–</span> online</span></div><div id="mini" class="small" style="margin-top:8px">Loading…</div><a class="small" href="#/board">Full leaderboard →</a></div>
  </div>
  ${ivPick ? `<div class="card" style="margin-top:18px"><div class="row spread"><div><span class="tag int">Interview pick</span><h3 style="margin:6px 0 0">${esc(ivPick.title)}</h3></div><div class="row"><a class="btn btn-ghost" href="#/item/${esc(ivPick.id)}">Solve it</a><a class="btn btn-brand" href="#/interview">Mock interview</a></div></div></div>` : ''}
  <h2 style="margin:28px 0 12px">Your learning path</h2>
  <div id="path"></div>`;
  trackSection($('#path'));
  paintLive();
}
const trackOf = (tid) => topicOf(tid).track || 'programming';
const topicsOf = (track) => S.topics.filter((t) => (t.track || 'programming') === track && itemsIn(t.id).length);
function trackTabs(active) {
  return `<div class="tabs" role="tablist">${(S.tracks || []).filter((t) => topicsOf(t.id).length).map((t) => {
    const its = S.items.filter((i) => trackOf(i.topic) === t.id), d = its.filter((i) => solved(i.id)).length;
    return `<button class="tab ${t.id === active ? 'on' : ''}" data-track="${esc(t.id)}" role="tab">${t.icon} ${esc(t.name)} <span class="small muted">${d}/${its.length}</span></button>`;
  }).join('')}</div>`;
}
function trackSection(container) {
  const paint = () => {
    const tr = store.get('cq_track', 'programming'), active = topicsOf(tr).length ? tr : 'programming', meta = (S.tracks || []).find((t) => t.id === active);
    container.innerHTML = `${trackTabs(active)}${meta ? `<p class="muted small" style="margin:10px 0 14px">${esc(meta.blurb || '')}</p>` : ''}<div class="grid g4">${topicsOf(active).map(topicCard).join('')}</div>`;
    container.querySelectorAll('[data-track]').forEach((b) => b.addEventListener('click', () => { store.set('cq_track', b.dataset.track); paint(); }));
  };
  paint();
}
function topicCard(t) {
  const its = itemsIn(t.id), d = its.filter((i) => solved(i.id)).length;
  return `<a class="card topic" href="#/learn/${esc(t.id)}"><span class="ico">${t.icon}</span><h3>${esc(t.name)}</h3><p class="small muted" style="margin:0 0 8px">${d} / ${its.length} done</p><div class="bar"><span style="width:${pct(d, its.length)}%"></span></div></a>`;
}
function paintLive() {
  const d = S.live; if (!d) return;
  if ($('#rankStat') && d.me) $('#rankStat').textContent = '#' + d.me.rank;
  if ($('#onlineN')) $('#onlineN').textContent = d.online;
  if ($('#mini')) $('#mini').innerHTML = d.top.map((r) => `<div class="row spread" style="padding:4px 0;${r.reg_no === S.user.reg_no ? 'font-weight:700' : ''}"><span>${r.rank}. ${esc(r.name || r.reg_no)} ${r.online ? '<span class="dot on"></span>' : ''}</span><span>${r.xp} XP</span></div>`).join('') || 'No scores yet — be the first!';
}

// ------------------------------------------------------------------ learn
function learn(tid) {
  if (!tid) {
    view.innerHTML = `<h1>Practice</h1><p class="muted">Pick a section, then a topic. Each topic has key ideas, quick MCQs and — in Programming — auto-graded coding problems you can solve in C, C++, Java or Python.</p><div id="path"></div>`;
    trackSection($('#path'));
    return;
  }
  const t = topicOf(tid), its = itemsIn(tid), d = its.filter((i) => solved(i.id)).length;
  const f = store.get('cq_filter', 'all');
  view.innerHTML = `<p><a href="#/learn">← All topics</a></p>
  <div class="grid g2" style="grid-template-columns:minmax(0,2fr) minmax(0,3fr)">
    <section class="card"><span class="ico" style="font-size:30px">${t.icon}</span><h1>${esc(t.name)}</h1><p class="muted">${d} of ${its.length} done</p><div class="bar"><span style="width:${pct(d, its.length)}%"></span></div>
      <h3 style="margin-top:18px">Key ideas</h3><ul class="notes">${t.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></section>
    <section class="card"><div class="row spread"><h2 style="margin:0">Questions</h2><select id="filter" style="width:auto"><option value="all">All</option><option value="mcq">MCQ only</option><option value="code">Coding only</option><option value="todo">Not solved</option><option value="int">Interview</option></select></div><div class="items" id="list" style="margin-top:12px"></div></section>
  </div>`;
  const paint = (v) => {
    const sel = its.filter((i) => v === 'all' || (v === 'mcq' && i.type === 'mcq') || (v === 'code' && i.type === 'code') || (v === 'todo' && !solved(i.id)) || (v === 'int' && i.interview));
    $('#list').innerHTML = sel.map(itemRow).join('') || '<p class="muted">Nothing here — nice work!</p>';
  };
  $('#filter').value = f; paint(f);
  $('#filter').addEventListener('change', (e) => { store.set('cq_filter', e.target.value); paint(e.target.value); });
}

// ------------------------------------------------------------------ item (MCQ or code)
function item(id) {
  const it = S.byId.get(id);
  if (!it) { view.innerHTML = '<div class="card"><h2>Not found</h2><a href="#/learn">Back to practice</a></div>'; return; }
  const sib = itemsIn(it.topic), k = sib.indexOf(it), prev = sib[k - 1], next = sib[k + 1];
  const t = topicOf(it.topic);
  const nav = `<div class="row spread" style="margin-bottom:12px"><a href="#/learn/${esc(t.id)}">← ${t.icon} ${esc(t.name)}</a><span class="row">${prev ? `<a class="btn btn-ghost btn-sm" href="#/item/${esc(prev.id)}">‹ Prev</a>` : ''}${next ? `<a class="btn btn-ghost btn-sm" href="#/item/${esc(next.id)}">Next ›</a>` : ''}</span></div>`;
  const head = `<div class="row">${tags(it)}${solved(it.id) ? '<span class="tag done">Solved ✓</span>' : ''}</div><h1 style="margin-top:10px">${esc(it.title)}</h1>`;
  post('/api/event', { type: 'lesson-open', activity_id: it.id }).catch(() => {});
  if (it.type === 'mcq') return mcqView(it, nav, head, next);
  codeView(it, nav, head, next);
}

function mcqView(it, nav, head, next) {
  view.innerHTML = `${nav}<section class="card" style="max-width:820px">${head}
    ${it.code ? `<pre class="code">${esc(it.code)}</pre>` : ''}
    <h3>${esc(it.q)}</h3><div id="opts">${it.options.map((o, j) => `<button class="option" data-j="${j}">${String.fromCharCode(65 + j)}. ${esc(o)}</button>`).join('')}</div>
    <div id="fb"></div></section>`;
  $('#opts').addEventListener('click', async (e) => {
    const b = e.target.closest('.option'); if (!b) return;
    const opts = [...document.querySelectorAll('.option')]; opts.forEach((x) => (x.disabled = true));
    try {
      const x = await post('/api/quiz', { activity_id: it.id, answer: Number(b.dataset.j) });
      opts[x.correctAnswer].classList.add('good'); if (!x.correct) b.classList.add('bad');
      setProgress(x.progress); celebrate(x);
      $('#fb').innerHTML = `<div class="feedback ${x.correct ? 'good' : 'bad'}"><b>${x.correct ? 'Correct!' : 'Not quite.'}</b> ${esc(x.explain)}</div>
        <div class="row" style="margin-top:12px">${!x.correct ? '<button id="retry" class="btn-ghost">Try again</button>' : ''}${next ? `<a class="btn btn-brand" href="#/item/${esc(next.id)}">Next question →</a>` : `<a class="btn btn-brand" href="#/learn/${esc(it.topic)}">Back to topic</a>`}</div>`;
      $('#retry')?.addEventListener('click', () => render());
    } catch (err) { $('#fb').innerHTML = `<p class="notice">${esc(err.message)}</p>`; opts.forEach((x) => (x.disabled = false)); }
  });
}

function sampleBlock(s, i) {
  return `<div class="grid g2" style="gap:10px"><div><span class="small muted">Sample input ${i + 1}</span><pre class="io">${esc(s.in) || '<span class="muted">(none)</span>'}</pre></div><div><span class="small muted">Sample output ${i + 1}</span><pre class="io">${esc(s.out)}</pre></div></div>`;
}
function codeView(it, nav, head, next) {
  const L = langsFor(it);
  let lang = prefLang(L);
  view.innerHTML = `${nav}<div class="solve">
    <section class="card">${head}
      <p>${esc(it.statement)}</p>
      ${it.input ? `<p class="small"><b>Input:</b> ${esc(it.input)}</p>` : ''}${it.output ? `<p class="small"><b>Output:</b> ${esc(it.output)}</p>` : ''}
      ${it.samples.map(sampleBlock).join('')}
      <p class="small muted">Your code is checked against ${it.samples.length + it.hidden} test cases (${it.hidden} hidden). Output must match exactly; trailing spaces are ignored.</p>
      <div class="row"><button id="hintBtn" class="btn-ghost btn-sm">💡 Hint</button><button id="solBtn" class="btn-ghost btn-sm">🔑 Solution</button></div>
      <div id="hint"></div>
    </section>
    <section class="card">
      <div class="row spread" style="margin-bottom:8px"><h3 style="margin:0">Your solution</h3><span class="row">${langSelect('lang', L, lang)}<button id="resetBtn" class="btn-ghost btn-sm" title="Restore the starter code">↺ Reset</button></span></div>
      <textarea id="src"></textarea>
      <details><summary>Run with custom input</summary><textarea id="stdin" rows="3" style="font-family:var(--mono);margin-top:8px"></textarea></details>
      <div class="row" style="margin-top:10px"><button id="runBtn" class="btn-ghost">▶ Run</button><button id="submitBtn" class="btn-brand">✔ Submit</button><span class="small muted">Ctrl+Enter to run</span></div>
      <div id="out"></div>
    </section></div>`;
  const src = $('#src');
  src.value = store.get(draftKey(it.id, lang), null) ?? starterFor(it, lang);
  $('#stdin').value = it.samples[0]?.in || '';
  const ed = codeEditor(src, { onRun: () => $('#runBtn').click() });
  trackPaste(src);
  let t; src.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => store.set(draftKey(it.id, lang), src.value), 400); });
  $('#lang').addEventListener('change', (e) => {
    store.set(draftKey(it.id, lang), src.value);
    lang = e.target.value; store.set('cq_lang', lang);
    src.value = store.get(draftKey(it.id, lang), null) ?? starterFor(it, lang); src._len = src.value.length; ed.refresh();
  });
  $('#resetBtn').addEventListener('click', () => { if (confirmInline('#resetBtn')) { src.value = starterFor(it, lang); ed.refresh(); store.set(draftKey(it.id, lang), src.value); } });
  $('#hintBtn').addEventListener('click', () => { $('#hint').innerHTML = `<div class="notice" style="margin-top:10px">💡 ${esc(it.hint || 'No hint for this one.')}</div>`; });
  $('#solBtn').addEventListener('click', async () => {
    try { const x = await api('/api/solution/' + encodeURIComponent(it.id)); $('#hint').innerHTML = `<p class="small muted" style="margin-top:10px">Reference solution in ${esc((S.languages.find((l) => l.id === (x.lang || 'c')) || { label: 'C' }).label)}${lang !== (x.lang || 'c') ? ' — follow the same idea in your language' : ''}. Study it, close it, then write it again from memory.</p><pre class="code">${esc(x.solution)}</pre>`; }
    catch (e) { $('#hint').innerHTML = `<div class="notice" style="margin-top:10px">🔒 ${esc(e.message)}</div>`; }
  });
  const busy = (on) => { $('#runBtn').disabled = $('#submitBtn').disabled = on; };
  $('#runBtn').addEventListener('click', async () => {
    busy(true); $('#out').innerHTML = '<div class="console">Compiling…</div>';
    try {
      const x = await post('/api/run', { source_code: src.value, stdin: $('#stdin').value, activity_id: it.id, lang, paste_count: window.pasteCount || 0 });
      $('#out').innerHTML = `<div class="console">${x.status === 'compile_error' ? '❌ Compilation error\n\n' + esc(x.compile_output) : esc(x.stdout || '(no output)') + (x.stderr ? '\n— stderr —\n' + esc(x.stderr) : '') + (x.status !== 'ok' ? `\n\n⚠️ ${esc(x.status.replace('_', ' '))} ${esc(x.message || '')}` : '')}</div>`;
    } catch (e) { $('#out').innerHTML = `<div class="notice" style="margin-top:10px">${esc(e.message)}</div>`; } finally { busy(false); }
  });
  $('#submitBtn').addEventListener('click', async () => {
    busy(true); $('#out').innerHTML = '<div class="console">Compiling and running all tests…</div>';
    try {
      const x = await post('/api/submit', { activity_id: it.id, source_code: src.value, lang, paste_count: window.pasteCount || 0 });
      setProgress(x.progress); celebrate(x);
      if (x.compile_output) { $('#out').innerHTML = `<div class="result-banner bad">Compilation error</div><div class="console">${esc(x.compile_output)}</div>`; return; }
      $('#out').innerHTML = `<div class="result-banner ${x.success ? 'good' : 'bad'}">${x.success ? `🎉 All ${x.total} tests passed!` : `${x.passed} / ${x.total} tests passed`}</div>
        <table class="tests"><thead><tr><th>#</th><th>Result</th><th>Details</th></tr></thead><tbody>${x.results.map((r, i) => `<tr><td>${i + 1}</td><td class="${r.pass ? 'v-pass' : 'v-fail'}">${r.pass ? '✓' : '✗'} ${esc(r.verdict)}</td><td>${r.sample ? (r.pass ? '<span class="muted small">sample</span>' : `<span class="small muted">Input</span><pre class="io">${esc(r.input)}</pre><span class="small muted">Expected</span><pre class="io">${esc(r.expected)}</pre><span class="small muted">Your output</span><pre class="io">${esc(r.got) || '(nothing)'}</pre>`) : '<span class="muted small">hidden test</span>'}</td></tr>`).join('')}</tbody></table>
        ${x.success && next ? `<div class="row" style="margin-top:12px"><a class="btn btn-brand" href="#/item/${esc(next.id)}">Next problem →</a></div>` : ''}`;
    } catch (e) { $('#out').innerHTML = `<div class="notice" style="margin-top:10px">${esc(e.message)}</div>`; } finally { busy(false); }
  });
}
function confirmInline(sel) { // two-click confirm without a blocking dialog
  const b = $(sel);
  if (b.dataset.armed) { delete b.dataset.armed; b.textContent = '↺ Reset'; return true; }
  b.dataset.armed = '1'; b.textContent = 'Click again to reset';
  setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = '↺ Reset'; } }, 3000);
  return false;
}

// ------------------------------------------------------------------ interview prep
function interview() {
  const iv = S.items.filter((i) => i.interview), d = iv.filter((i) => solved(i.id)).length;
  const hist = store.get('cq_mock_hist', []);
  view.innerHTML = `<h1>Interview prep</h1><p class="muted">The C questions that come up again and again in campus placements and technical rounds: output prediction, pointers, memory, strings, arrays and bit tricks.</p>
  <div class="grid g2">
    <section class="card"><h3>⏱ Quick mock</h3><p class="small muted">5 MCQs + 1 coding problem · 15 minutes</p><button class="btn-brand" data-mock="quick">Start quick mock</button></section>
    <section class="card"><h3>🎯 Full mock</h3><p class="small muted">10 MCQs + 2 coding problems · 35 minutes</p><button class="btn-accent" data-mock="full">Start full mock</button></section>
  </div>
  ${hist.length ? `<section class="card" style="margin-top:18px"><h3>Your recent mocks</h3><table class="data"><thead><tr><th>Date</th><th>Type</th><th>MCQ</th><th>Coding tests</th><th>Score</th></tr></thead><tbody>${hist.slice(0, 8).map((h) => `<tr><td>${esc(new Date(h.at).toLocaleString())}</td><td>${esc(h.kind)}</td><td>${h.mcq}</td><td>${h.code}</td><td><b>${h.score}%</b></td></tr>`).join('')}</tbody></table></section>` : ''}
  <h2 style="margin:28px 0 12px">All interview questions</h2>
  ${S.topics.map((t) => { const its = iv.filter((i) => i.topic === t.id); return its.length ? `<section class="card" style="margin-bottom:14px"><h3>${t.icon} ${esc(t.name)}</h3><div class="items">${its.map(itemRow).join('')}</div></section>` : ''; }).join('')}`;
  view.querySelectorAll('[data-mock]').forEach((b) => b.addEventListener('click', () => { startMock(b.dataset.mock); }));
}

function shuffle(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function startMock(kind) {
  const cfg = kind === 'full' ? { mcq: 10, code: 2, min: 35 } : { mcq: 5, code: 1, min: 15 };
  const pickFrom = (list, n) => [...shuffle(list.filter((i) => !solved(i.id))), ...shuffle(list.filter((i) => solved(i.id)))].slice(0, n);
  const mcqs = pickFrom(S.items.filter((i) => i.interview && i.type === 'mcq'), cfg.mcq);
  const codes = pickFrom(S.items.filter((i) => i.interview && i.type === 'code' && i.level >= 2), cfg.code);
  window.mockState = { kind, ids: [...mcqs, ...codes].map((i) => i.id), ans: {}, code: {}, lang: {}, codeRes: {}, at: Date.now(), end: Date.now() + cfg.min * 60000, k: 0, done: false };
  post('/api/event', { type: 'mock-start', activity_id: kind }).catch(() => {});
  location.hash = '#/mock';
}
function mock() {
  const M = window.mockState;
  if (!M) { location.hash = '#/interview'; return; }
  if (M.done) return mockReport(M);
  const tick = setInterval(() => { const left = M.end - Date.now(); const el = $('#timer'); if (el) el.textContent = `${String(Math.max(0, Math.floor(left / 60000))).padStart(2, '0')}:${String(Math.max(0, Math.floor((left % 60000) / 1000))).padStart(2, '0')}`; if (left <= 0) { clearInterval(tick); finishMock(); } }, 500);
  onLeave(() => clearInterval(tick));
  const it = S.byId.get(M.ids[M.k]);
  view.innerHTML = `<section class="card" style="margin-bottom:14px"><div class="row spread"><div class="row">${M.ids.map((id, i) => `<button class="btn-sm ${i === M.k ? 'btn-brand' : (M.ans[id] !== undefined || M.codeRes[id]) ? 'btn-ghost' : 'btn-ghost'}" data-go="${i}" style="${(M.ans[id] !== undefined || M.codeRes[id]) ? 'outline:2px solid var(--brand-2)' : ''}">${i + 1}</button>`).join('')}</div><div class="row"><span class="timer" id="timer">--:--</span><button id="finish" class="btn-accent">Finish & score</button></div></div></section>
  <section class="card" id="q"></section>`;
  view.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => { saveMockCode(); M.k = Number(b.dataset.go); render(); }));
  $('#finish').addEventListener('click', () => { saveMockCode(); finishMock(); });
  const q = $('#q');
  const navBtns = `<div class="row" style="margin-top:14px">${M.k > 0 ? '<button id="pv" class="btn-ghost">‹ Previous</button>' : ''}${M.k < M.ids.length - 1 ? '<button id="nx" class="btn-brand">Next ›</button>' : ''}</div>`;
  if (it.type === 'mcq') {
    q.innerHTML = `<span class="tag">Question ${M.k + 1} of ${M.ids.length}</span><h2 style="margin-top:10px">${esc(it.title)}</h2>${it.code ? `<pre class="code">${esc(it.code)}</pre>` : ''}<h3>${esc(it.q)}</h3>${it.options.map((o, j) => `<button class="option" data-j="${j}" style="${M.ans[it.id] === j ? 'border-color:var(--brand);background:#e6fffb' : ''}">${String.fromCharCode(65 + j)}. ${esc(o)}</button>`).join('')}<p class="small muted">Answers are revealed when you finish.</p>${navBtns}`;
    q.querySelectorAll('.option').forEach((b) => b.addEventListener('click', () => { M.ans[it.id] = Number(b.dataset.j); render(); }));
  } else {
    q.innerHTML = `<span class="tag">Question ${M.k + 1} of ${M.ids.length} · coding</span><h2 style="margin-top:10px">${esc(it.title)}</h2><p>${esc(it.statement)}</p>${it.input ? `<p class="small"><b>Input:</b> ${esc(it.input)}</p>` : ''}${it.samples.map(sampleBlock).join('')}
      <div class="row spread" style="margin:6px 0"><span class="small muted">Language</span>${langSelect('mlang', langsFor(it), M.lang[it.id] || prefLang(langsFor(it)))}</div><textarea id="msrc"></textarea><div class="row" style="margin-top:10px"><button id="msub" class="btn-brand">✔ Submit code</button><span class="small muted">You can resubmit; your best result counts.</span></div><div id="mout">${M.codeRes[it.id] ? `<div class="result-banner ${M.codeRes[it.id].passed === M.codeRes[it.id].total ? 'good' : 'bad'}">Best so far: ${M.codeRes[it.id].passed}/${M.codeRes[it.id].total} tests</div>` : ''}</div>${navBtns}`;
    const src = $('#msrc'); M.lang[it.id] = $('#mlang').value; src.value = M.code[it.id] ?? starterFor(it, M.lang[it.id]); const med = codeEditor(src); trackPaste(src);
    $('#mlang').addEventListener('change', (e) => { M.lang[it.id] = e.target.value; store.set('cq_lang', e.target.value); if (!M.code[it.id] || confirm('Switch language and load the starter code?')) { src.value = starterFor(it, e.target.value); M.code[it.id] = src.value; med.refresh(); } });
    $('#msub').addEventListener('click', async () => {
      saveMockCode(); $('#msub').disabled = true; $('#mout').innerHTML = '<div class="console">Running tests…</div>';
      try {
        const x = await post('/api/submit', { activity_id: it.id, source_code: src.value, lang: M.lang[it.id] || 'c', paste_count: window.pasteCount || 0 });
        setProgress(x.progress);
        const best = M.codeRes[it.id]; if (!best || x.passed > best.passed) M.codeRes[it.id] = { passed: x.compile_output ? 0 : x.passed, total: x.total };
        $('#mout').innerHTML = x.compile_output ? `<div class="result-banner bad">Compilation error</div><div class="console">${esc(x.compile_output)}</div>` : `<div class="result-banner ${x.success ? 'good' : 'bad'}">${x.passed}/${x.total} tests passed</div>`;
      } catch (e) { $('#mout').innerHTML = `<div class="notice">${esc(e.message)}</div>`; } finally { const b = $('#msub'); if (b) b.disabled = false; }
    });
  }
  $('#pv')?.addEventListener('click', () => { saveMockCode(); M.k--; render(); });
  $('#nx')?.addEventListener('click', () => { saveMockCode(); M.k++; render(); });
}
function saveMockCode() { const M = window.mockState, s = $('#msrc'); if (M && s) M.code[M.ids[M.k]] = s.value; }
async function finishMock() {
  const M = window.mockState; if (!M || M.done || M.finishing) return;
  M.finishing = true;
  view.innerHTML = '<div class="card"><h2>Scoring your mock…</h2></div>';
  M.review = {};
  for (const id of M.ids) {
    const it = S.byId.get(id);
    if (it.type !== 'mcq' || M.ans[id] === undefined) continue;
    try { const x = await post('/api/quiz', { activity_id: id, answer: M.ans[id] }); M.review[id] = x; setProgress(x.progress); } catch {}
  }
  M.done = true;
  const mc = M.ids.filter((id) => S.byId.get(id).type === 'mcq'), cc = M.ids.filter((id) => S.byId.get(id).type === 'code');
  const right = mc.filter((id) => M.review[id]?.correct).length;
  const codeScore = cc.reduce((s, id) => s + (M.codeRes[id] ? M.codeRes[id].passed / M.codeRes[id].total : 0), 0);
  M.score = Math.round((100 * (right + 2 * codeScore)) / (mc.length + 2 * cc.length)); // a coding problem weighs as much as two MCQs
  const hist = store.get('cq_mock_hist', []);
  hist.unshift({ at: Date.now(), kind: M.kind, mcq: `${right}/${mc.length}`, code: cc.map((id) => M.codeRes[id] ? `${M.codeRes[id].passed}/${M.codeRes[id].total}` : '0').join(', '), score: M.score });
  store.set('cq_mock_hist', hist.slice(0, 20));
  post('/api/event', { type: 'mock-finish', activity_id: `${M.kind}:${M.score}` }).catch(() => {});
  if (location.hash === '#/mock') render(); else location.hash = '#/mock';
}
function mockReport(M) {
  const verdict = M.score >= 80 ? '🌟 Excellent work on these topics!' : M.score >= 50 ? '👍 Good base — review the misses below.' : '📚 Keep practising — the explanations below show what to revise.';
  view.innerHTML = `<section class="card hero"><h1>Mock interview: ${M.score}%</h1><p>${verdict}</p><p class="muted small">Time used: ${Math.min(Math.round((Date.now() - M.at) / 60000), Math.round((M.end - M.at) / 60000))} min</p><div class="row"><button id="again" class="btn-accent">Another mock</button><a class="btn btn-ghost" href="#/interview">Back to interview prep</a></div></section>
  <section class="card" style="margin-top:18px"><h2>Review</h2>${M.ids.map((id, i) => {
    const it = S.byId.get(id);
    if (it.type === 'code') { const r = M.codeRes[id]; return `<details ${r && r.passed === r.total ? '' : 'open'}><summary>${i + 1}. ${esc(it.title)} — ${r ? `${r.passed}/${r.total} tests` : 'not attempted'}</summary><p class="small">${esc(it.statement)}</p><a href="#/item/${esc(id)}">Practise this problem →</a></details>`; }
    const x = M.review[id];
    return `<details ${x?.correct ? '' : 'open'}><summary>${x ? (x.correct ? '✅' : '❌') : '⏭'} ${i + 1}. ${esc(it.title)}</summary>${it.code ? `<pre class="code">${esc(it.code)}</pre>` : ''}<p>${esc(it.q)}</p>${x ? `<p class="small">Your answer: <b>${esc(it.options[M.ans[id]])}</b> · Correct: <b>${esc(it.options[x.correctAnswer])}</b></p><div class="feedback ${x.correct ? 'good' : 'bad'}">${esc(x.explain)}</div>` : '<p class="small muted">Skipped.</p>'}</details>`;
  }).join('')}</section>`;
  $('#again').addEventListener('click', () => startMock(M.kind));
}

// ------------------------------------------------------------------ playground
function playground() {
  view.innerHTML = `<h1>Playground</h1><p class="muted">Write any program in C, C++, Java or Python and run it. Nothing here is graded.</p>
  <div class="solve"><section class="card"><div class="row spread" style="margin-bottom:8px"><h3 style="margin:0">Code</h3>${langSelect('plang', langsFor(null), prefLang(langsFor(null)))}</div><textarea id="psrc"></textarea><div class="row" style="margin-top:10px"><button id="prun" class="btn-brand">▶ Run</button><button id="preset" class="btn-ghost">↺ Reset</button><span class="small muted">Ctrl+Enter to run</span></div></section>
  <section class="card"><label for="pin" style="margin-top:0">Input (stdin)</label><textarea id="pin" rows="4" style="font-family:var(--mono)">5</textarea><label>Output</label><div id="pout" class="console">Press Run.</div></section></div>`;
  let plang = $('#plang').value;
  const pkey = (l) => (l === 'c' ? 'cq_play' : 'cq_play_' + l);
  const src = $('#psrc'); src.value = store.get(pkey(plang), PLAY[plang]);
  const ed = codeEditor(src, { onRun: () => $('#prun').click() }); trackPaste(src);
  src.addEventListener('input', () => store.set(pkey(plang), src.value));
  $('#plang').addEventListener('change', (e) => { plang = e.target.value; store.set('cq_lang', plang); src.value = store.get(pkey(plang), PLAY[plang]); src._len = src.value.length; ed.refresh(); });
  $('#preset').addEventListener('click', () => { src.value = PLAY[plang]; ed.refresh(); store.set(pkey(plang), src.value); });
  $('#prun').addEventListener('click', async () => {
    $('#prun').disabled = true; $('#pout').textContent = 'Compiling…';
    try {
      const x = await post('/api/run', { source_code: src.value, stdin: $('#pin').value, activity_id: 'code', lang: plang, paste_count: window.pasteCount || 0 });
      $('#pout').textContent = x.status === 'compile_error' ? '❌ Compilation error\n\n' + x.compile_output : (x.stdout || '(no output)') + (x.stderr ? '\n— stderr —\n' + x.stderr : '') + (x.status !== 'ok' ? `\n\n⚠️ ${x.status.replace('_', ' ')} ${x.message || ''}` : '');
    } catch (e) { $('#pout').textContent = e.message; } finally { $('#prun').disabled = false; }
  });
}

// ------------------------------------------------------------------ live leaderboard
function board() {
  view.innerHTML = `<div class="row spread"><h1 style="margin:0">Leaderboard</h1><span class="live"><span class="dot on"></span> Live · <span id="upd">updating…</span></span></div>
  <p class="muted">Updates automatically every 15 seconds while this page is open.</p><section class="card scroll"><table class="data"><thead><tr><th>#</th><th>Student</th><th>XP</th><th>Solved</th><th>Streak</th></tr></thead><tbody id="rows"></tbody></table><p id="meRow" class="small"></p></section>`;
  let last = 0;
  const load = async () => {
    if (document.visibilityState !== 'visible') return;
    try {
      const x = await api('/api/leaderboard'); last = Date.now();
      $('#rows').innerHTML = x.top.map((r) => `<tr class="${r.reg_no === S.user.reg_no ? 'me' : ''}"><td><b>${r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : r.rank}</b></td><td>${r.online ? '<span class="dot on" title="online"></span> ' : '<span class="dot"></span> '}${esc(r.name || r.reg_no)} <span class="muted small">${esc(r.reg_no)}</span></td><td><b>${r.xp}</b></td><td>${r.solved}</td><td>${r.streak ? '🔥 ' + r.streak : '–'}</td></tr>`).join('') || '<tr><td colspan="5">No scores yet.</td></tr>';
      $('#meRow').textContent = x.me ? `You are #${x.me.rank} with ${x.me.xp} XP · ${x.online} classmates online now` : '';
    } catch (e) { $('#upd').textContent = e.message; }
  };
  load();
  const a = setInterval(load, 15000), b = setInterval(() => { if (last && $('#upd')) $('#upd').textContent = `updated ${Math.round((Date.now() - last) / 1000)}s ago`; }, 1000);
  onLeave(() => { clearInterval(a); clearInterval(b); });
}

// ------------------------------------------------------------------ proctored exams
async function exams(id) {
  if (id) return examResult(id);
  view.innerHTML = '<h1>Exams</h1><p class="muted">Proctored tests set by your faculty for your class.</p><div id="elist" class="items">Loading…</div>';
  const paint = async () => {
    try {
      const x = await api('/api/exams');
      const now = Date.parse(x.serverNow);
      $('#elist').innerHTML = x.exams.map((e) => {
        const a = e.attempt, opens = Date.parse(e.opens_at);
        let action = '';
        if (a && a.status === 'in_progress') action = `<a class="btn btn-accent" href="/exam.html?id=${e.id}">Resume</a>`;
        else if (a) action = a.score !== null ? `<a class="btn btn-ghost" href="#/exams/${e.id}">Score ${a.score}/${a.max_score} · Review</a>` : `<span class="tag done">Submitted</span>`;
        else if (e.state === 'open') action = `<a class="btn btn-brand" href="/exam.html?id=${e.id}">Start</a>`;
        else if (e.state === 'upcoming') action = `<span class="tag">Opens in ${Math.max(1, Math.round((opens - now) / 60000))} min</span>`;
        else action = '<span class="tag">Closed</span>';
        return `<div class="item"><span class="check">📝</span><span class="t">${esc(e.title)}<br><span class="small muted">${e.questions} questions · ${e.duration_min} min · ${esc(new Date(e.opens_at).toLocaleString())} – ${esc(new Date(e.closes_at).toLocaleString())}${e.proctor.camera !== 'off' ? ' · 📷 camera required' : ''}</span></span>${action}</div>`;
      }).join('') || '<p class="muted">No exams for your class yet.</p>';
    } catch (e) { $('#elist').textContent = e.message; }
  };
  paint();
  const t = setInterval(paint, 30000); onLeave(() => clearInterval(t));
}
async function examResult(id) {
  view.innerHTML = '<p><a href="#/exams">← Exams</a></p><div class="card" id="res">Loading…</div>';
  try {
    const r = await api(`/api/exams/${encodeURIComponent(id)}/result`);
    $('#res').innerHTML = `<h1>Score: ${r.score} / ${r.max_score}</h1>${r.questions.map((q, i) => q.type === 'mcq'
      ? `<details ${q.yours === q.correct ? '' : 'open'}><summary>${q.yours === q.correct ? '✅' : q.yours === null ? '⏭' : '❌'} ${i + 1}. ${esc(q.title)}</summary>${q.code ? `<pre class="code">${esc(q.code)}</pre>` : ''}<p>${esc(q.q)}</p><p class="small">Your answer: <b>${q.yours === null ? '—' : esc(q.options[q.yours])}</b> · Correct: <b>${esc(q.options[q.correct])}</b></p><div class="feedback">${esc(q.explain)}</div></details>`
      : `<details><summary>${q.passed === q.total ? '✅' : '🟡'} ${i + 1}. ${esc(q.title)} — ${q.passed}/${q.total} tests</summary><a href="#/item/${esc(q.id)}">Practise this problem →</a></details>`).join('')}`;
  } catch (e) { $('#res').textContent = e.message; }
}

// ------------------------------------------------------------------ boot
(async function init() {
  $('#logoutBtn').addEventListener('click', logout);
  S.user = await requireLogin('student');
  if (!S.user) return;
  try {
    const [bank, progress] = await Promise.all([api('/api/bank'), api('/api/progress')]);
    S.topics = bank.topics; S.items = bank.items; S.daily = bank.daily; S.date = bank.date; S.tracks = bank.tracks || []; S.languages = bank.languages || [{ id: 'c', label: 'C' }];
    S.byId = new Map(S.items.map((i) => [i.id, i]));
    setProgress({ completed: [], streak: 0, best_streak: 0, ...progress });
  } catch (e) { view.innerHTML = `<div class="card"><h2>Could not load</h2><p>${esc(e.message)}</p></div>`; return; }
  S.guard = practiceGuard(() => FOCUS_ROUTES.includes(S.route)); // fullscreen + no copy/paste on work pages
  window.addEventListener('hashchange', render);
  render();
  startPulse((d) => { S.live = d; paintLive(); });
  window.addEventListener('blur', () => post('/api/event', { type: 'window-blur', activity_id: window.currentActivity || '' }).catch(() => {}));
})();
