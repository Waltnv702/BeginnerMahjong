// Accounts: sign up, log in, password reset and profile, using Supabase Auth.
// The game stays hidden (body.gate) until the player is signed in and has a profile.
{
  const $ = id => document.getElementById(id);
  const sb = window.MJ_SB;
  const VIEWS = ['avLoading', 'avSignin', 'avSignup', 'avCheck', 'avForgot', 'avReset', 'avProfile'];
  const here = () => location.origin + location.pathname;
  let profile = null, user = null, recovering = false, pendingEmail = '';

  const show = id => { document.body.classList.add('gate'); for (const v of VIEWS.concat('avStats')) $(v).classList.toggle('hide', v !== id); const f = $(id).querySelector('input'); if (f) setTimeout(() => f.focus(), 30); };
  const msg = (id, text, good) => { const el = $(id); el.textContent = text || ''; el.classList.toggle('good', !!good); };
  const fe = (id, text) => { $(id).textContent = text || ''; };
  const busy = (form, on, label) => { const b = form.querySelector('button[type=submit]'); if (!b.dataset.label) b.dataset.label = b.textContent; b.disabled = on; b.textContent = on ? label : b.dataset.label; };

  // No Supabase configured: play without accounts (solo only).
  if (!sb) { document.body.classList.remove('gate'); }
  else init();

  // ---------- age ----------
  const adultCutoff = () => { const d = new Date(); d.setFullYear(d.getFullYear() - 18); return d; };
  const isoLocal = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  // Date of birth: month / day / year dropdowns (works the same on every phone and browser)
  {
    const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const opt = (v, t) => `<option value="${v}">${t}</option>`;
    $('suDobM').innerHTML = opt('', 'Month') + MONTHS.map((m, i) => opt(String(i + 1).padStart(2, '0'), m)).join('');
    $('suDobD').innerHTML = opt('', 'Day') + Array.from({ length: 31 }, (_, i) => opt(String(i + 1).padStart(2, '0'), i + 1)).join('');
    const top = adultCutoff().getFullYear();
    let years = opt('', 'Year'); for (let y = top; y >= 1900; y--) years += opt(String(y), y);
    $('suDobY').innerHTML = years;
    const sync = () => {
      const y = $('suDobY').value, m = $('suDobM').value, d = $('suDobD').value;
      const days = y && m ? new Date(+y, +m, 0).getDate() : 31;
      for (const o of $('suDobD').options) if (o.value) o.disabled = +o.value > days;
      $('suDob').value = y && m && d ? (+d <= days ? `${y}-${m}-${d}` : 'bad') : '';
      fe('eDob');
    };
    for (const id of ['suDobM', 'suDobD', 'suDobY']) $(id).addEventListener('change', sync);
  }
  const isAdult = iso => { if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false; return iso <= isoLocal(adultCutoff()) && iso >= '1900-01-01'; };

  // ---------- show/hide password, view links ----------
  document.addEventListener('click', e => {
    const s = e.target.closest('[data-show]');
    if (s) { const i = $(s.dataset.show); const hidden = i.type === 'password'; i.type = hidden ? 'text' : 'password'; s.textContent = hidden ? 'Hide' : 'Show'; return; }
    const g = e.target.closest('[data-go]');
    if (g && $('authScr').contains(g)) { msg('siMsg'); msg('suMsg'); msg('fgMsg'); show(g.dataset.go); }
  });

  // ---------- signed-in bar on the start card ----------
  const bar = document.createElement('div');
  bar.className = 'who hide'; bar.id = 'whoBar';
  bar.innerHTML = '<b id="whoName"></b><button type="button" class="lnk" id="whoStats">Stats</button><button type="button" class="lnk" id="whoProfile">Profile</button><button type="button" class="lnk" id="whoOut">Sign out</button><span class="lastt hide" id="lastTable"></span>';
  $('startCard').insertBefore(bar, $('startCard').querySelector('h1').nextSibling);
  const nameField = $('nm').closest('.fld');

  function enterGame() {
    $('whoName').textContent = 'Playing as ' + profile.screen_name;
    bar.classList.remove('hide');
    nameField.classList.add('hide');
    $('nm').value = profile.screen_name;
    try { localStorage.setItem('mj.name', JSON.stringify(profile.screen_name)); } catch (e) {}
    document.body.classList.remove('gate');
  }
  $('whoProfile').addEventListener('click', openProfile);
  $('whoOut').addEventListener('click', signOut);
  $('pfOut').addEventListener('click', signOut);
  $('pfBack').addEventListener('click', () => enterGame());
  async function signOut() { await sb.auth.signOut(); }
  function savedPwNote() {
    const t = document.getElementById('toast'); if (!t) return;
    t.textContent = 'New password saved. If your browser asks to update your saved password, choose Update. Your other devices may still remember the old one.';
    t.classList.remove('hide'); setTimeout(() => t.classList.add('hide'), 7000);
  }
  window.MJ_AUTH = { user: () => user, profile: () => profile, show, back: () => enterGame() };

  // ---------- startup ----------
  async function init() {
    const isRecovery = /type=recovery/.test(location.hash);
    if (isRecovery) recovering = true;
    sb.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') { recovering = true; user = session && session.user; $('rsEmail').value = (user && user.email) || ''; show('avReset'); return; }
      if (event === 'SIGNED_OUT') { user = null; profile = null; bar.classList.add('hide'); show('avSignin'); return; }
      if (event === 'SIGNED_IN' && session && !recovering && (!user || user.id !== session.user.id)) { user = session.user; setTimeout(afterSignIn, 0); }
    });
    const { data } = await sb.auth.getSession();
    if (recovering) { $('rsEmail').value = (data.session && data.session.user.email) || (user && user.email) || ''; show('avReset'); return; }
    if (data.session) { user = data.session.user; await afterSignIn(); }
    else show('avSignin');
  }

  async function afterSignIn() {
    if (!user) return;
    const { data, error } = await sb.from('mj_profiles').select('first_name,last_name,screen_name,birth_date,city,state').eq('id', user.id).maybeSingle();
    if (error || !data) {
      show('avSignin');
      msg('siMsg', error ? 'We couldn’t load your profile. Check your connection and try again.' : 'This account has no Mah Jongg profile. Create an account with a different email, or contact support.');
      await sb.auth.signOut({ scope: 'local' });
      return;
    }
    profile = data;
    enterGame();
  }

  // ---------- log in ----------
  $('fSignin').addEventListener('submit', async e => {
    e.preventDefault();
    const email = $('siEmail').value.trim(), password = $('siPw').value;
    msg('siMsg'); $('siResend').classList.add('hide');
    if (!email || !password) return msg('siMsg', 'Enter your email and password.');
    if (!email.includes('@')) return msg('siMsg', 'Log in with the email address you signed up with, not your screen name.');
    busy(e.target, true, 'Logging in…');
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    busy(e.target, false);
    if (error) {
      if (/confirm/i.test(error.message)) { pendingEmail = email; $('siResend').classList.remove('hide'); return msg('siMsg', 'Please confirm your email first: open the link we sent you. Need a new one?'); }
      if (/invalid/i.test(error.message)) return msg('siMsg', 'That email and password don’t match. If your browser filled in the password, it may be an old one: type it yourself, or reset your password.');
      return msg('siMsg', 'Couldn’t log in right now. Please try again in a minute.');
    }
    user = data.user; await afterSignIn();
  });
  $('siResend').addEventListener('click', () => resend(pendingEmail, 'siMsg'));
  $('ckResend').addEventListener('click', () => resend(pendingEmail, 'ckMsg'));
  async function resend(email, out) {
    if (!email) return;
    const { error } = await sb.auth.resend({ type: 'signup', email, options: { emailRedirectTo: here() } });
    msg(out, error ? 'Couldn’t send another email yet. Wait a minute and try again.' : 'Sent. Check your inbox (and spam folder).', !error);
  }

  // ---------- sign up ----------
  const SCREEN_RE = /^[A-Za-z0-9_-]{3,20}$/;
  let screenCheck = 0;
  async function screenFree(name) {
    const { data, error } = await sb.rpc('mj_screen_name_available', { p_name: name });
    return error ? null : !!data;
  }
  $('suScreen').addEventListener('input', () => { fe('eScreen'); $('okScreen').classList.add('hide'); });
  $('suScreen').addEventListener('blur', async () => {
    const v = $('suScreen').value.trim(); if (!v) return;
    if (!SCREEN_RE.test(v)) return fe('eScreen', 'Use 3 to 20 letters, numbers, - or _ (no spaces).');
    const n = ++screenCheck, free = await screenFree(v);
    if (n !== screenCheck) return;
    if (free === false) fe('eScreen', 'That screen name is taken. Try another.');
    else if (free) $('okScreen').classList.remove('hide');
  });

  $('fSignup').addEventListener('submit', async e => {
    e.preventDefault();
    msg('suMsg');
    const v = id => $(id).value.trim();
    const first = v('suFirst'), last = v('suLast'), screen = v('suScreen'), email = v('suEmail'), pw = $('suPw').value, pw2 = $('suPw2').value, dob = v('suDob'), city = v('suCity'), state = v('suState');
    let bad = false;
    const req = (cond, id, text) => { fe(id, cond ? '' : text); if (!cond) bad = true; };
    req(first, 'eFirst', 'Enter your first name.');
    req(last, 'eLast', 'Enter your last name.');
    req(SCREEN_RE.test(screen), 'eScreen', 'Use 3 to 20 letters, numbers, - or _ (no spaces).');
    req(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'eEmail', 'Enter a valid email address.');
    req(pw.length >= 8, 'ePw', 'Use at least 8 characters.');
    req(pw === pw2, 'ePw2', 'The passwords don’t match.');
    req(dob, 'eDob', 'Choose your birth month, day and year.');
    if (dob === 'bad') { fe('eDob', 'That month doesn’t have that many days. Check the day.'); bad = true; }
    else if (dob && !isAdult(dob)) { fe('eDob', 'You must be 18 or older to play.'); bad = true; }
    if (bad) { const err = e.target.querySelector('.fe:not(:empty)'); if (err) err.closest('.fld').querySelector('input,select').focus(); return; }
    busy(e.target, true, 'Creating account…');
    const free = await screenFree(screen);
    if (free === false) { busy(e.target, false); fe('eScreen', 'That screen name is taken. Try another.'); $('suScreen').focus(); return; }
    const { data, error } = await sb.auth.signUp({
      email, password: pw,
      options: { emailRedirectTo: here(), data: { app: 'mahjong', first_name: first, last_name: last, screen_name: screen, birth_date: dob, city, state } },
    });
    busy(e.target, false);
    if (error) {
      if (/already|registered/i.test(error.message)) return msg('suMsg', 'An account with that email already exists. Log in, or reset your password.');
      if (/password/i.test(error.message)) return msg('suMsg', 'Please choose a stronger password: ' + error.message);
      if (/database|saving/i.test(error.message)) {
        const again = await screenFree(screen);
        return msg('suMsg', again === false ? 'That screen name was just taken. Please choose another.' : 'We couldn’t create your account. Check your date of birth and try again.');
      }
      if (/rate|too many/i.test(error.message)) return msg('suMsg', 'Too many sign-ups right now. Please wait a few minutes and try again.');
      return msg('suMsg', 'We couldn’t create your account right now. Please try again.');
    }
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return msg('suMsg', 'An account with that email already exists. Log in, or reset your password.');
    }
    if (data.session) { user = data.user; await afterSignIn(); return; }
    pendingEmail = email;
    $('ckText').textContent = `We sent a confirmation link to ${email}. Open it to finish signing up, then you’ll be logged in.`;
    msg('ckMsg');
    show('avCheck');
  });

  // ---------- forgot / reset password ----------
  $('fForgot').addEventListener('submit', async e => {
    e.preventDefault();
    const email = $('fgEmail').value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return msg('fgMsg', 'Enter the email you signed up with.');
    busy(e.target, true, 'Sending…');
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: here() });
    busy(e.target, false);
    if (error && /rate|too many|seconds/i.test(error.message)) return msg('fgMsg', 'Please wait a minute before asking for another link.');
    msg('fgMsg', 'If an account uses that email, a reset link is on its way. Check your inbox (and spam folder).', true);
  });
  $('fReset').addEventListener('submit', async e => {
    e.preventDefault();
    const pw = $('rsPw').value, pw2 = $('rsPw2').value;
    if (pw.length < 8) return msg('rsMsg', 'Use at least 8 characters.');
    if (pw !== pw2) return msg('rsMsg', 'The passwords don’t match.');
    busy(e.target, true, 'Saving…');
    const { data, error } = await sb.auth.updateUser({ password: pw });
    busy(e.target, false);
    if (error) return msg('rsMsg', /same|different/i.test(error.message) ? 'Choose a password you haven’t used for this account.' : 'That reset link has expired. Ask for a new one from the log-in page.');
    recovering = false;
    history.replaceState(null, '', here());
    user = data.user; await afterSignIn();
    savedPwNote();
  });

  // ---------- profile ----------
  function openProfile() {
    if (!profile) return;
    $('pfEmail').textContent = 'Signed in with ' + (user && user.email || 'your email');
    $('pfUser').value = (user && user.email) || '';
    $('pfFirst').value = profile.first_name; $('pfLast').value = profile.last_name; $('pfScreen').value = profile.screen_name;
    $('pfCity').value = profile.city || ''; $('pfState').value = profile.state || '';
    $('pfDob').textContent = 'Date of birth: ' + new Date(profile.birth_date + 'T12:00:00').toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) + ' (can’t be changed).';
    $('pfPw').value = ''; $('pfPw2').value = ''; msg('pfMsg');
    show('avProfile');
  }
  $('fProfile').addEventListener('submit', async e => {
    e.preventDefault();
    const v = id => $(id).value.trim();
    const upd = { first_name: v('pfFirst'), last_name: v('pfLast'), screen_name: v('pfScreen'), city: v('pfCity') || null, state: v('pfState') || null };
    if (!upd.first_name || !upd.last_name) return msg('pfMsg', 'First and last name are required.');
    if (!SCREEN_RE.test(upd.screen_name)) return msg('pfMsg', 'Screen names use 3 to 20 letters, numbers, - or _ (no spaces).');
    const pw = $('pfPw').value, pw2 = $('pfPw2').value;
    if (pw || pw2) { if (pw.length < 8) return msg('pfMsg', 'New passwords need at least 8 characters.'); if (pw !== pw2) return msg('pfMsg', 'The new passwords don’t match.'); }
    busy(e.target, true, 'Saving…');
    const { data, error } = await sb.from('mj_profiles').update(upd).eq('id', user.id).select('first_name,last_name,screen_name,birth_date,city,state').single();
    if (error) { busy(e.target, false); return msg('pfMsg', error.code === '23505' ? 'That screen name is taken. Try another.' : 'Couldn’t save your profile. Please try again.'); }
    profile = data;
    if (pw) {
      const r = await sb.auth.updateUser({ password: pw });
      if (r.error) { busy(e.target, false); return msg('pfMsg', 'Profile saved, but the password wasn’t changed: ' + r.error.message); }
    }
    busy(e.target, false);
    $('pfPw').value = ''; $('pfPw2').value = '';
    msg('pfMsg', pw ? 'Profile and password saved. If your browser asks to update your saved password, choose Update, and do the same on your other devices.' : 'Profile saved.', true);
    $('whoName').textContent = 'Playing as ' + profile.screen_name; $('nm').value = profile.screen_name;
  });
}
