'use strict';
// Shared helpers for every page.

// Practice "focus mode" rules (exams have their own, stricter settings chosen per exam).
// Change true -> false here to switch a rule off for all practice pages.
const PRACTICE_RULES = { fullscreen: true, blockCopyPaste: true };
const token = () => { try { return sessionStorage.getItem('cq_token'); } catch { return null; } };
const setToken = (t) => { try { sessionStorage.setItem('cq_token', t); } catch {} };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (sel, root = document) => root.querySelector(sel);

async function api(url, options = {}) {
  const r = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (token() || ''), ...(options.headers || {}) } });
  let x = {};
  try { x = await r.json(); } catch {}
  if (r.status === 401 && !url.startsWith('/api/auth/')) { logout(); throw Error('Session expired'); }
  if (!r.ok) throw Error(x.error || `Request failed (${r.status})`);
  return x;
}
const post = (url, body) => api(url, { method: 'POST', body: JSON.stringify(body || {}) });

async function requireLogin(role) {
  if (!token()) { location.href = '/login.html?next=' + encodeURIComponent(location.pathname + location.hash); return null; }
  try {
    const u = await api('/api/me');
    if (u.must_change_password) { location.href = '/login.html?change=1'; return null; }
    if (role && u.role !== role) { location.href = u.role === 'faculty' ? '/faculty.html' : '/'; return null; }
    return u;
  } catch { try { sessionStorage.removeItem('cq_token'); } catch {} location.href = '/login.html'; return null; }
}
function logout() { try { sessionStorage.removeItem('cq_token'); } catch {} location.href = '/login.html'; }

function trackPaste(el) {
  if (el) el.addEventListener('paste', () => {
    window.pasteCount = (window.pasteCount || 0) + 1;
    post('/api/event', { type: 'paste', activity_id: window.currentActivity || '' }).catch(() => {});
  });
}

// Live presence: ping once a minute while the tab is visible.
function startPulse(onData) {
  let timer = null;
  const beat = () => post('/api/pulse').then(onData || (() => {})).catch(() => {});
  const schedule = () => { clearInterval(timer); if (document.visibilityState === 'visible') { beat(); timer = setInterval(beat, 60000); } };
  document.addEventListener('visibilitychange', schedule);
  schedule();
}

function toast(msg, ms = 2600) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}
function ago(iso) {
  if (!iso) return 'never';
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + ' min ago';
  if (s < 86400) return Math.floor(s / 3600) + ' h ago';
  return Math.floor(s / 86400) + ' d ago';
}

// Turns a <textarea> into a friendlier code editor: line numbers, Tab indent, auto-indent, Ctrl+Enter.
function codeEditor(textarea, { onRun } = {}) {
  const wrap = document.createElement('div'); wrap.className = 'editor';
  const gutter = document.createElement('div'); gutter.className = 'gutter';
  textarea.parentNode.insertBefore(wrap, textarea); wrap.append(gutter, textarea);
  textarea.spellcheck = false; textarea.setAttribute('autocapitalize', 'off'); textarea.setAttribute('autocomplete', 'off');
  const lines = () => { const n = textarea.value.split('\n').length; gutter.textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n'); };
  textarea.addEventListener('input', lines);
  textarea.addEventListener('scroll', () => { gutter.scrollTop = textarea.scrollTop; });
  textarea.addEventListener('keydown', (e) => {
    const { selectionStart: s, selectionEnd: en, value: v } = textarea;
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); onRun && onRun(); return; }
    if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) {
        const ls = v.lastIndexOf('\n', s - 1) + 1;
        const rm = v.slice(ls, ls + 4).match(/^ {1,4}/)?.[0].length || 0;
        if (rm) { textarea.setRangeText('', ls, ls + rm, 'preserve'); textarea.selectionStart = textarea.selectionEnd = Math.max(ls, s - rm); }
      } else textarea.setRangeText('    ', s, en, 'end');
      lines(); return;
    }
    if (e.key === 'Enter') {
      const ls = v.lastIndexOf('\n', s - 1) + 1;
      let indent = v.slice(ls, s).match(/^\s*/)[0];
      const before = v.slice(0, s).trimEnd();
      if (before.endsWith('{')) indent += '    ';
      e.preventDefault();
      if (before.endsWith('{') && v[en] === '}') textarea.setRangeText('\n' + indent + '\n' + indent.slice(4), s, en, 'start'), (textarea.selectionStart = textarea.selectionEnd = s + 1 + indent.length);
      else textarea.setRangeText('\n' + indent, s, en, 'end');
      lines(); return;
    }
    if (e.key === '}') {
      const ls = v.lastIndexOf('\n', s - 1) + 1;
      if (/^\s+$/.test(v.slice(ls, s)) && s - ls >= 4) { e.preventDefault(); textarea.setRangeText('}', s - 4, en, 'end'); lines(); }
    }
  });
  lines();
  return { refresh: lines };
}

// Focus mode for practice pages: fullscreen + no copy/paste while isActive() returns true.
// Blocked attempts and leaving fullscreen are logged for faculty (Review -> Browser events).
function practiceGuard(isActive, homeHref = '#/home') {
  const canFs = PRACTICE_RULES.fullscreen && document.fullscreenEnabled; // iPhone Safari has no fullscreen: rule is skipped there
  const log = (type) => post('/api/event', { type, activity_id: window.currentActivity || '' }).catch(() => {});
  let gate = null;
  function showGate(show) {
    if (!canFs) return;
    if (!gate) {
      gate = document.createElement('div');
      gate.className = 'overlay hidden';
      gate.innerHTML = `<div class="card" style="max-width:460px;text-align:center"><h2>🎯 Focus mode</h2>
        <p>Practice runs in fullscreen. Copy and paste are turned off — type your own code, that is how you learn it.</p>
        <button class="btn-brand" id="fsGo">Enter fullscreen</button>
        <p class="small" style="margin:14px 0 0"><a href="${homeHref}" id="fsHome">Back to home</a></p></div>`;
      document.body.appendChild(gate);
      gate.querySelector('#fsGo').addEventListener('click', () => document.documentElement.requestFullscreen().catch(() => toast('Your browser blocked fullscreen. Try again.')));
      gate.querySelector('#fsHome').addEventListener('click', () => gate.classList.add('hidden'));
    }
    gate.classList.toggle('hidden', !show);
  }
  const check = () => showGate(isActive() && !document.fullscreenElement);
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && isActive()) log('fullscreen-exit'); check(); });
  if (PRACTICE_RULES.blockCopyPaste) {
    const block = (kind) => (e) => {
      if (!isActive()) return;
      e.preventDefault();
      toast(kind === 'paste' ? '🚫 Paste is disabled in practice — type it yourself' : '🚫 Copying is disabled in practice');
      if (kind === 'copy') log('copy-blocked'); // paste attempts are already counted by trackPaste()
    };
    document.addEventListener('copy', block('copy'));
    document.addEventListener('cut', block('copy'));
    document.addEventListener('paste', block('paste'));
    document.addEventListener('drop', block('paste'));
    document.addEventListener('contextmenu', (e) => { if (isActive()) e.preventDefault(); });
  }
  let leaving = false; // moving to another page of this site is not a tab switch
  window.addEventListener('beforeunload', () => { leaving = true; });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && isActive() && !leaving) log('tab-hidden'); });
  return { check };
}
