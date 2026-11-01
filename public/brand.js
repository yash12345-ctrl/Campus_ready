'use strict';
// ─── Branding ──────────────────────────────────────────────────────────────────────────
// Rename the platform here (and replace logo.svg if you like). Every page reads this file.
window.BRAND = {
  name: 'CampusReady',
  tagline: 'Placement · Academics · Practice',
};
// ────────────────────────────────────────────────────────────────────────────────────────
(function applyBrand() {
  const B = window.BRAND;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  document.title = document.title.replace(/\{brand\}/g, B.name);
  document.querySelectorAll('[data-brand]').forEach((el) => {
    const tag = el.getAttribute('data-brand');
    el.innerHTML = `<img src="/logo.svg" alt="" class="logo" width="28" height="28"><span>${esc(B.name)}</span>${tag ? `<small>${esc(tag)}</small>` : ''}`;
  });
  document.querySelectorAll('[data-brand-text]').forEach((el) => { el.textContent = el.textContent.replace(/\{brand\}/g, B.name); });
  document.querySelectorAll('[data-tagline]').forEach((el) => { el.textContent = B.tagline; });
})();
