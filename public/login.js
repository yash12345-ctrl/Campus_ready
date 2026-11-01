'use strict';
const params = new URLSearchParams(location.search);
const msg = $('#message');
const go = (role) => { const next = params.get('next'); location.href = role === 'faculty' ? '/faculty.html' : next && next.startsWith('/') && !next.startsWith('//') ? next : '/'; };

if (params.get('change') && token()) {
  // Arrived from another page with a temporary password: ask for it again plus a new one.
  $('#loginForm').classList.add('hidden');
  $('#change').classList.remove('hidden');
  $('#cur').classList.remove('hidden'); $('#curLabel').classList.remove('hidden'); $('#cur').required = true;
}

$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  msg.textContent = 'Signing in…';
  try {
    const x = await post('/api/auth/login', { reg_no: $('#reg').value.trim(), password: $('#pass').value });
    setToken(x.token);
    if (x.user.must_change_password) { $('#change').classList.remove('hidden'); msg.textContent = 'Set your own password before continuing.'; $('#newpass').focus(); }
    else go(x.user.role);
  } catch (err) { msg.textContent = err.message; }
});

$('#change').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const current = $('#cur').classList.contains('hidden') ? $('#pass').value : $('#cur').value;
    await post('/api/auth/change-password', { current_password: current, new_password: $('#newpass').value });
    const me = await api('/api/me');
    go(me.role);
  } catch (err) { msg.textContent = err.message; }
});
