import { store } from '../store.js';
import { t } from '../i18n.js';
import { $, esc, icon, toast, go, pickLanguage, LOGO } from '../ui.js';
import { langName } from '../languages.js';
import { setNative } from '../shell.js';

export function errText(e) {
  const code = e && e.code;
  const key = 'err_' + code;
  const txt = t(key);
  return txt !== key ? txt : (e && e.message) || t('err_generic');
}

export async function login(view) {
  if (store.user) { go('progress'); return; }
  view.innerHTML = `<div class="auth">
    <form class="card auth-card" id="loginForm">
      <div class="auth-logo">${LOGO}</div>
      <h1>${t('welcomeBack')}</h1>
      <p class="muted">${t('loginSub')}</p>
      <label class="field"><span>${store.isCloud ? t('email') : t('emailOrUsername')}</span><input class="input" name="id" type="${store.isCloud ? 'email' : 'text'}" autocomplete="username" required></label>
      <label class="field"><span>${t('password')}</span><input class="input" name="pw" type="password" autocomplete="current-password" required></label>
      <div class="auth-error" hidden></div>
      <button class="btn btn-primary btn-lg full" type="submit">${t('logIn')}</button>
      <p class="muted small center">${t('noAccount')} <a href="#/signup">${t('signUp')}</a></p>
      ${!store.isCloud ? `<p class="muted small center note">${icon('help', 14)} ${t('localAccountNote')}</p>` : ''}
    </form></div>`;
  const f = $('#loginForm');
  f.onsubmit = async (e) => {
    e.preventDefault();
    const err = $('.auth-error', f); err.hidden = true;
    const btn = $('button[type=submit]', f); btn.disabled = true;
    try {
      await store.login({ identifier: f.id.value, password: f.pw.value });
      toast(t('welcomeBackUser', { name: store.user.username }), { type: 'success', emoji: '👋' });
      go('');
    } catch (ex) { err.textContent = errText(ex); err.hidden = false; btn.disabled = false; }
  };
}

export async function signup(view) {
  if (store.user) { go('progress'); return; }
  const d = store.data;
  view.innerHTML = `<div class="auth">
    <form class="card auth-card" id="signupForm">
      <div class="auth-logo">${LOGO}</div>
      <h1>${t('createAccount')}</h1>
      <p class="muted">${t('signupSub')}</p>
      <label class="field"><span>${t('username')}</span><input class="input" name="u" autocomplete="nickname" required minlength="2" maxlength="24"><small class="muted">${t('usernameHint')}</small></label>
      <label class="field"><span>${t('email')}</span><input class="input" name="e" type="email" autocomplete="email" required></label>
      <label class="field"><span>${t('password')}</span><input class="input" name="pw" type="password" autocomplete="new-password" minlength="6" required><small class="muted">${t('passwordHint')}</small></label>
      <div class="field"><span>${t('iSpeak')}</span><button type="button" class="select-btn" id="suNative">${esc(langName(d.nativeLang))} ${icon('chevron', 14)}</button></div>
      <div class="auth-error" hidden></div>
      <button class="btn btn-primary btn-lg full" type="submit">${t('createAccount')}</button>
      <p class="muted small center">${t('haveAccount')} <a href="#/login">${t('logIn')}</a></p>
      ${!store.isCloud ? `<p class="muted small center note">${icon('help', 14)} ${t('localAccountNote')}</p>` : ''}
    </form></div>`;
  const f = $('#signupForm');
  $('#suNative').onclick = async () => {
    const c = await pickLanguage({ title: t('translateToTitle'), subtitle: t('translateToSub'), selected: [store.data.nativeLang] });
    if (c) setNative(c);
  };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const err = $('.auth-error', f); err.hidden = true;
    const btn = $('button[type=submit]', f); btn.disabled = true;
    try {
      const res = await store.register({ username: f.u.value, email: f.e.value, password: f.pw.value });
      if (res.needsConfirm) {
        f.innerHTML = `<div class="auth-logo">📬</div><h1>${t('checkEmail')}</h1><p class="muted">${t('checkEmailSub', { email: esc(f.e.value) })}</p><a class="btn btn-primary full" href="#/login">${t('logIn')}</a>`;
        return;
      }
      toast(t('accountCreated'), { type: 'success', emoji: '🎉' });
      go('');
    } catch (ex) { err.textContent = errText(ex); err.hidden = false; btn.disabled = false; }
  };
}
