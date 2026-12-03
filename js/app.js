// Tropyglot — app entry: router, header, navigation, global events.
import { store } from './store.js';
import { t } from './i18n.js';
import { $, esc, icon, toast, go, pickLanguage, floatXP, LOGO, openModal } from './ui.js';
import { langName } from './languages.js';
import { registerHooks, applyTheme, applyUi, setNative } from './shell.js';
import { home } from './pages/home.js';
import { study } from './pages/study.js';
import { discover } from './pages/discover.js';
import { vocab, review } from './pages/vocab.js';
import { progress } from './pages/progress.js';
import { leaderboard } from './pages/leaderboard.js';
import { settings } from './pages/settings.js';
import { login, signup } from './pages/auth.js';
import { maybeOnboard } from './pages/onboarding.js';
import { button, importPage } from './pages/helper.js';
import { scripts } from './pages/scripts.js';
import { CONFIG } from './config.js';

const routes = { '': home, study, discover, vocab, review, progress, leaderboard, settings, login, signup, button, import: importPage, scripts };
let current = { path: '', params: {} };
let cleanup = null;
let renderSeq = 0;

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, qs] = h.split('?');
  return { path: routes[path] ? path : '', params: Object.fromEntries(new URLSearchParams(qs || '')) };
}

async function render() {
  const seq = ++renderSeq;
  const { path, params } = parseHash();
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  document.querySelectorAll('.word-pop, .menu-pop').forEach((e) => e.remove());
  current = { path, params };
  renderChrome();
  const view = $('#view');
  view.className = 'view view-' + (path || 'home');
  view.innerHTML = '';
  const page = document.createElement('div');
  page.className = 'page';
  view.appendChild(page);
  window.scrollTo(0, 0);
  try {
    const c = await routes[path](page, params);
    if (seq !== renderSeq) { if (typeof c === 'function') c(); return; }
    cleanup = typeof c === 'function' ? c : null;
  } catch (e) {
    console.error(e);
    page.innerHTML = `<div class="empty card"><div class="big-emoji">😵</div><h2>${t('somethingWrong')}</h2><p class="muted">${esc(e.message || e)}</p><a class="btn btn-primary" href="#/">${t('backHome')}</a></div>`;
  }
}

function renderChrome() { renderHeader(); renderBottomNav(); renderFooter(); }

const NAV = () => [
  ['', 'home', t('navLearn')], ['discover', 'compass', t('navDiscover')], ['vocab', 'cards', t('navWords')], ['scripts', 'alpha', t('navScripts')],
  ['progress', 'chart', t('navProgress')], ['leaderboard', 'trophy', t('navLeaderboard')],
];
const isActive = (r) => current.path === r || (r === '' && current.path === 'study') || (r === 'vocab' && current.path === 'review');
const MOBILE_NAV = ['', 'discover', 'vocab', 'scripts', 'progress'];

function renderHeader() {
  const d = store.data; const u = store.user;
  const streak = store.streak();
  $('#topbar').innerHTML = `<div class="topbar-inner">
    <a href="#/" class="brand" aria-label="Tropyglot">${LOGO}<span>Tropyglot</span></a>
    <nav class="main-nav" aria-label="Main">${NAV().map(([r, , l]) => `<a href="#/${r}" class="nav-link ${isActive(r) ? 'active' : ''}">${l}</a>`).join('')}</nav>
    <div class="top-actions">
      <button class="lang-btn" id="nativeBtn" title="${t('translateTo')}: ${esc(langName(d.nativeLang))}">${icon('globe', 16)}<span class="lang-btn-label">${esc(langName(d.nativeLang))}</span><span class="lang-btn-code">${esc(d.nativeLang.split('-')[0].toUpperCase())}</span>${icon('chevron', 12)}</button>
      <a href="#/progress" class="streak-chip ${streak ? 'on' : ''}" id="streakChip" title="${t('streak')}">🔥 <span>${streak}</span></a>
      ${u ? `<button class="avatar" id="avatarBtn" aria-label="${t('account')}" aria-haspopup="menu">${esc(u.username.slice(0, 1).toUpperCase())}</button>`
    : `<a href="#/login" class="btn btn-ghost btn-sm hide-sm">${t('logIn')}</a><a href="#/signup" class="btn btn-primary btn-sm">${t('signUp')}</a>`}
      <a href="#/settings" class="icon-btn ${u ? 'hide-sm' : ''}" aria-label="${t('settings')}" title="${t('settings')}">${icon('settings')}</a>
    </div></div>`;
  $('#nativeBtn').onclick = async () => {
    const c = await pickLanguage({ title: t('translateToTitle'), subtitle: t('translateToSub'), selected: [store.data.nativeLang] });
    if (c) setNative(c);
  };
  const av = $('#avatarBtn');
  if (av) av.onclick = (e) => { e.stopPropagation(); toggleMenu(av); };
}

function toggleMenu(anchor) {
  const existing = $('.menu-pop'); if (existing) { existing.remove(); return; }
  const m = document.createElement('div');
  m.className = 'menu-pop'; m.setAttribute('role', 'menu');
  m.innerHTML = `<div class="menu-head"><strong>${esc(store.user.username)}</strong><span class="muted small">${esc(store.user.email || '')}</span></div>
    <a href="#/progress" role="menuitem">${icon('chart', 16)} ${t('navProgress')}</a>
    <a href="#/vocab" role="menuitem">${icon('cards', 16)} ${t('navWords')}</a>
    <a href="#/settings" role="menuitem">${icon('settings', 16)} ${t('settings')}</a>
    <button role="menuitem" id="menuLogout">${icon('logout', 16)} ${t('logOut')}</button>`;
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect();
  m.style.top = r.bottom + window.scrollY + 8 + 'px';
  m.style.right = Math.max(12, window.innerWidth - r.right) + 'px';
  $('#menuLogout', m).onclick = async () => { m.remove(); await store.logout(); toast(t('loggedOut')); go(''); };
  setTimeout(() => document.addEventListener('click', function close(e) { if (!m.contains(e.target) || e.target.closest('a')) { m.remove(); document.removeEventListener('click', close); } }), 0);
}

function renderBottomNav() {
  $('#bottomNav').innerHTML = NAV().filter(([r]) => MOBILE_NAV.includes(r)).map(([r, ic, l]) => `<a href="#/${r}" class="bn-link ${isActive(r) ? 'active' : ''}">${icon(ic, 22)}<span>${l}</span></a>`).join('');
}

function openFeedback() {
  const m = openModal({
    title: t('feedbackTitle'),
    content: `<form class="form" id="fbForm"><p class="muted small">${t('feedbackSub')}</p>
      <div class="seg" id="fbKind">${[['idea', 'fbIdea'], ['bug', 'fbBug'], ['translation', 'fbTranslation'], ['other', 'fbOther']].map(([k, l], i) => `<button type="button" class="${i === 0 ? 'active' : ''}" data-k="${k}">${t(l)}</button>`).join('')}</div>
      <label class="field"><span>${t('feedbackMessage')}</span><textarea class="input" name="msg" rows="5" required maxlength="3000"></textarea></label>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-close>${t('cancel')}</button><button class="btn btn-primary">${t('send')}</button></div></form>`,
  });
  let kind = 'idea';
  $('#fbKind', m.body).onclick = (e) => { const b = e.target.closest('[data-k]'); if (!b) return; kind = b.dataset.k; m.body.querySelectorAll('#fbKind button').forEach((x) => x.classList.toggle('active', x === b)); };
  $('#fbForm', m.body).onsubmit = (e) => {
    e.preventDefault();
    const msg = e.target.msg.value.trim(); if (!msg) return;
    store.sendFeedback('message', { category: kind, message: msg, page: location.hash, ua: navigator.userAgent.slice(0, 160) });
    m.close();
    if (!store.isCloud && CONFIG.FEEDBACK_EMAIL) {
      location.href = `mailto:${CONFIG.FEEDBACK_EMAIL}?subject=${encodeURIComponent('Tropyglot feedback: ' + kind)}&body=${encodeURIComponent(msg)}`;
    }
    toast(t('thanksFeedback'), { type: 'success', emoji: '💚' });
  };
}

function renderFooter() {
  $('#footer').innerHTML = `<div class="footer-inner"><span>${LOGO} Tropyglot</span><span class="muted small">${t('footerLine')}</span>
    <nav><a href="#/button">🌴 ${t('btnPageTitle')}</a><button class="link-btn footer-link" id="feedbackBtn">💬 ${t('feedback')}</button><a href="#/settings">${t('settings')}</a><a href="#/discover">${t('navDiscover')}</a></nav></div>`;
}

/* ---------- global events ---------- */
store.on('xp', ({ amount }) => {
  floatXP(amount);
  const chip = $('#streakChip');
  if (chip) { const s = store.streak(); chip.classList.toggle('on', s > 0); $('span', chip).textContent = s; }
});
store.on('goal', () => toast(t('goalReached'), { type: 'success', emoji: '🎉', timeout: 4500 }));
store.on('achievement', (a) => toast(`${t('achUnlocked')}: ${t('ach_' + a.id)}`, { type: 'success', emoji: a.icon, timeout: 5000 }));
store.on('auth', () => { applyTheme(); applyUi(); render(); });
store.on('profile', () => renderHeader());

registerHooks({ render, chrome: renderChrome, path: () => current.path });

(async function init() {
  try { await store.init(); } catch (e) { console.error(e); }
  applyTheme();
  applyUi();
  window.addEventListener('hashchange', render);
  await render();
  if (!['login', 'signup', 'import', 'button'].includes(current.path)) maybeOnboard();
  if (store.cloudError) console.info('Tropyglot: Supabase not reachable, running in local mode.');
})();
