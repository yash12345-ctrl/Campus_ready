'use strict';
// Exam proctoring engine. Watches the page and reports events; the server decides how serious each one is.
// Honest limits: a browser cannot see a phone, another person, or a second computer. These signals
// (plus the optional camera) make cheating harder and visible to the invigilator — they are not proof.
class Proctor {
  constructor({ cfg, send, onNotice, onCamera, onAi }) {
    this.cfg = cfg; this.send = send; this.notice = onNotice || (() => {}); this.onCamera = onCamera || (() => {}); this.onAi = onAi || (() => {});
    this.queue = []; this.counts = {}; this.handlers = []; this.timers = [];
    this.lastActive = Date.now(); this.idleSince = null; this.burst = null;
    this.hiddenAt = null; this.blurAt = null; this.offlineAt = null;
    this.video = null; this.stream = null; this.detector = null; this.ai = { phone: 0, none: 0, many: 0, cool: {} };
    this.active = false;
  }
  // ---------------------------------------------------------------- reporting
  report(type, detail = '', withSnap = false) {
    const ev = { type, detail, at: new Date().toISOString() };
    if (withSnap) { const s = this.snapshot(); if (s) ev.snapshot = s; }
    this.queue.push(ev);
    this.counts[type] = (this.counts[type] || 0) + 1;
    const label = Proctor.LABELS[type];
    if (label) this.notice(`⚠️ ${label} — recorded (${this.counts[type]})`);
  }
  drain() { const q = this.queue; this.queue = []; return q; }
  on(target, type, fn, opts) { target.addEventListener(type, fn, opts); this.handlers.push([target, type, fn, opts]); }

  // ---------------------------------------------------------------- start / stop
  async start() {
    this.active = true;
    const c = this.cfg;
    const d = document, w = window;
    // Tab switching / minimising
    this.on(d, 'visibilitychange', () => {
      if (d.visibilityState === 'hidden') this.hiddenAt = Date.now();
      else if (this.hiddenAt) { const s = Math.round((Date.now() - this.hiddenAt) / 1000); this.hiddenAt = null; this.blurAt = null; this.report('tab-hidden', `Left the exam tab for ${s} s`, true); }
    });
    // Switching to another window / app (Alt+Tab, clicking another monitor, an overlay app)
    this.on(w, 'blur', () => { if (d.visibilityState === 'visible') this.blurAt = Date.now(); });
    this.on(w, 'focus', () => {
      if (this.blurAt) { const s = (Date.now() - this.blurAt) / 1000; this.blurAt = null; if (s >= 2) this.report('window-blur', `Focus left the exam window for ${Math.round(s)} s`, s >= 5); }
      this.touch();
    });
    // Fullscreen
    if (c.fullscreen) this.on(d, 'fullscreenchange', () => { if (!d.fullscreenElement && this.active) { this.report('fullscreen-exit', 'Left fullscreen', true); this.onFullscreenLost && this.onFullscreenLost(); } });
    // Copy / paste / drag-drop
    if (c.blockCopyPaste) {
      for (const t of ['copy', 'cut']) this.on(d, t, (e) => { e.preventDefault(); this.report('copy-blocked', `${t} blocked`); });
      this.on(d, 'paste', (e) => { e.preventDefault(); this.report('paste-blocked', 'Paste blocked'); });
      this.on(d, 'drop', (e) => { e.preventDefault(); this.report('paste-blocked', 'Drag-and-drop text blocked'); });
    }
    this.on(d, 'contextmenu', (e) => { e.preventDefault(); this.report('context-menu', 'Right-click'); });
    // Keys: DevTools, view-source, print, save, PrintScreen
    this.on(d, 'keydown', (e) => {
      const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
      if (e.key === 'F12' || (ctrl && e.shiftKey && ['i', 'j', 'c', 'k'].includes(k)) || (ctrl && k === 'u') || (e.metaKey && e.altKey && ['i', 'j', 'c'].includes(k))) { e.preventDefault(); this.report('devtools-key', `Pressed ${e.key === 'F12' ? 'F12' : (e.shiftKey ? 'Ctrl+Shift+' : 'Ctrl+') + e.key.toUpperCase()}`, true); return; }
      if (e.metaKey && e.shiftKey && ['3', '4', '5'].includes(e.key)) { this.report('printscreen', `Mac screenshot keys (Cmd+Shift+${e.key})`, true); return; }
      if (ctrl && ['p', 's', 'f', 'g'].includes(k)) { e.preventDefault(); this.report('shortcut-blocked', `Ctrl+${e.key.toUpperCase()} blocked`); return; }
    }, true);
    this.on(d, 'keyup', (e) => { if (e.key === 'PrintScreen') { this.report('printscreen', 'PrintScreen key', true); try { navigator.clipboard.writeText(''); } catch {} } }, true);
    // Typing analysis: big jumps without paste (auto-typers) and bursts after an idle spell (copying from a phone/notes)
    this.on(d, 'input', (e) => {
      const el = e.target; if (!(el instanceof HTMLTextAreaElement)) return;
      const prev = el._len ?? el.value.length, delta = el.value.length - prev; el._len = el.value.length;
      if (delta > 80 && e.inputType !== 'insertFromPaste') this.report('large-insert', `${delta} characters appeared at once`, true);
      if (this.burst && delta > 0) {
        this.burst.chars += delta;
        if (!this.burst.flagged && this.burst.chars >= 150 && Date.now() - this.burst.t0 < 40000) {
          this.burst.flagged = true;
          this.report('burst-after-idle', `Typed ${this.burst.chars} characters in ${Math.round((Date.now() - this.burst.t0) / 1000)} s right after ${this.burst.idle} s idle`, true);
        }
      }
    }, true);
    // Idle detection
    for (const t of ['mousemove', 'mousedown', 'keydown', 'wheel', 'touchstart', 'scroll']) this.on(d, t, () => this.touch(), { passive: true, capture: true });
    if (c.idleSeconds > 0) this.timers.push(setInterval(() => {
      if (!this.idleSince && d.visibilityState === 'visible' && Date.now() - this.lastActive > c.idleSeconds * 1000) { this.idleSince = this.lastActive; this.idleSnap = this.snapshot(); }
    }, 3000));
    // Split-screen / small window, second monitor, going offline
    let rt; this.on(w, 'resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (w.innerWidth < screen.availWidth * 0.7 || w.innerHeight < screen.availHeight * 0.6) this.report('resize', `Window resized to ${w.innerWidth}×${w.innerHeight}`); }, 800); });
    if (screen.isExtended) this.report('multi-screen', 'A second screen is connected');
    try { if (screen.addEventListener) this.on(screen, 'change', () => { if (screen.isExtended) this.report('multi-screen', 'A second screen was connected'); }); } catch {}
    // Pointer leaving the window while in fullscreen usually means a second monitor or another app.
    this.on(d.documentElement, 'mouseleave', () => { if (d.fullscreenElement) this.pointerOut = Date.now(); });
    this.on(d.documentElement, 'mouseenter', () => { if (this.pointerOut) { const s = (Date.now() - this.pointerOut) / 1000; this.pointerOut = null; if (s >= 3) this.report('pointer-left', `Mouse left the exam window for ${Math.round(s)} s`); } });
    this.on(w, 'offline', () => { this.offlineAt = Date.now(); });
    this.on(w, 'online', () => { if (this.offlineAt) { this.report('offline', `Offline for ${Math.round((Date.now() - this.offlineAt) / 1000)} s`); this.offlineAt = null; } });
    this.on(w, 'beforeunload', (e) => { if (this.active) { e.preventDefault(); e.returnValue = ''; } });
  }
  touch() {
    const now = Date.now();
    if (this.idleSince) {
      const s = Math.round((now - this.idleSince) / 1000);
      const ev = { type: 'idle', detail: `No activity for ${s} s`, at: new Date().toISOString() };
      if (this.idleSnap) ev.snapshot = this.idleSnap;
      this.queue.push(ev); this.counts.idle = (this.counts.idle || 0) + 1;
      this.burst = { t0: now, chars: 0, idle: s, flagged: false };
      setTimeout(() => { this.burst = null; }, 40000);
      this.idleSince = null; this.idleSnap = null;
    }
    this.lastActive = now;
  }
  stop() {
    this.active = false;
    for (const [t, ty, fn, o] of this.handlers) t.removeEventListener(ty, fn, o);
    this.handlers = []; this.timers.forEach(clearInterval); this.timers = [];
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
  }

  // ---------------------------------------------------------------- camera
  async startCamera(videoEl) {
    if (this.cfg.camera === 'off') return true;
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240, facingMode: 'user' }, audio: false });
    } catch (e) { this.report('camera-denied', 'Camera permission denied or no camera'); this.onCamera('denied'); return false; }
    this.video = videoEl; videoEl.srcObject = this.stream; videoEl.muted = true; await videoEl.play().catch(() => {});
    this.stream.getVideoTracks()[0].addEventListener('ended', () => { if (this.active) { this.report('camera-stopped', 'Camera was turned off'); this.onCamera('stopped'); } });
    this.onCamera('on');
    return true;
  }
  snapshot(w = 160, h = 120) {
    const v = this.video;
    if (!v || !v.videoWidth || this.cfg.camera === 'off') return null;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(v, 0, 0, w, h);
    const url = c.toDataURL('image/jpeg', 0.6);
    return url.length < 38000 ? url : c.toDataURL('image/jpeg', 0.35);
  }
  async startAi() {
    if (this.cfg.camera !== 'ai' || !this.video) return;
    try {
      this.onAi('loading');
      // tf.min.js assigns a global regeneratorRuntime and falls back to eval() if it can't; pre-declaring it keeps the strict CSP intact.
      if (!('regeneratorRuntime' in window)) window.regeneratorRuntime = undefined;
      await Proctor.loadScript('/vendor/tf.min.js');
      await Proctor.loadScript('/vendor/coco-ssd.min.js');
      this.detector = await window.cocoSsd.load({ base: 'lite_mobilenet_v2' });
      this.onAi('on');
    } catch (e) { this.onAi('unavailable'); return; }
    const tick = async () => {
      if (!this.active || !this.video?.videoWidth || document.visibilityState !== 'visible') return;
      let preds = [];
      try { preds = await this.detector.detect(this.video, 10, 0.5); } catch { return; }
      const people = preds.filter((p) => p.class === 'person').length;
      const phone = preds.find((p) => p.class === 'cell phone' && p.score >= 0.55);
      const cool = (k, ms) => { const t = Date.now(); if ((this.ai.cool[k] || 0) > t) return false; this.ai.cool[k] = t + ms; return true; };
      this.ai.phone = phone ? this.ai.phone + 1 : 0;
      this.ai.none = people === 0 ? this.ai.none + 1 : 0;
      this.ai.many = people > 1 ? this.ai.many + 1 : 0;
      if (this.ai.phone >= 2 && cool('phone', 30000)) this.report('phone-detected', `Phone visible on camera (${Math.round(phone.score * 100)}% confidence)`, true);
      if (this.ai.none >= 3 && cool('none', 60000)) this.report('no-person', 'Nobody visible on camera', true);
      if (this.ai.many >= 2 && cool('many', 60000)) this.report('multiple-people', `${people} people visible on camera`, true);
    };
    this.timers.push(setInterval(tick, 4000));
  }
  static loadScript(src) {
    return new Promise((ok, bad) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => bad(new Error('load ' + src)); document.head.appendChild(s); });
  }
}
Proctor.LABELS = {
  'tab-hidden': 'You left the exam tab', 'window-blur': 'You switched to another window', 'fullscreen-exit': 'You left fullscreen',
  'paste-blocked': 'Pasting is not allowed', 'copy-blocked': 'Copying is not allowed', 'large-insert': 'Unusual text insertion',
  'burst-after-idle': 'Unusual typing after idle time', 'devtools-key': 'Developer tools are not allowed', 'printscreen': 'Screenshots are not allowed',
  'multi-screen': 'Second screen detected', 'resize': 'Keep the exam window full size', 'shortcut-blocked': 'That shortcut is disabled',
  'phone-detected': 'Phone detected on camera', 'no-person': 'Stay in front of the camera', 'multiple-people': 'More than one person on camera',
  'camera-stopped': 'Camera turned off', 'pointer-left': 'Mouse left the exam window',
};
window.Proctor = Proctor;
