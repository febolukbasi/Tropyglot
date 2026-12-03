// App-wide helpers shared by pages: theme, interface language, "translate to" language.
import { store } from './store.js';
import { setUiLang } from './i18n.js';

const hooks = { render: () => {}, chrome: () => {}, path: () => '' };
export function registerHooks(h) { Object.assign(hooks, h); }
export const rerender = () => hooks.render();
export const currentPath = () => hooks.path();

const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
export function applyTheme() {
  const th = store.data.theme || 'auto';
  const dark = th === 'dark' || (th === 'auto' && mq && mq.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  try { localStorage.setItem('tg.theme', JSON.stringify(th)); } catch { /* */ }
}
mq && mq.addEventListener && mq.addEventListener('change', applyTheme);

function refresh() {
  if (hooks.path() === 'study') hooks.chrome(); else hooks.render();
  store.emit('uilang');
}

/** Applies the interface language. If it needs machine translation, re-renders once ready. */
export function applyUi() {
  const d = store.data;
  const ui = !d.uiLang || d.uiLang === 'auto' ? d.nativeLang : d.uiLang;
  const pending = setUiLang(ui);
  if (pending) pending.then((changed) => { if (changed) refresh(); });
}

/** Change the language everything is translated into (and the interface, when set to automatic). */
export function setNative(code) {
  const d = store.data;
  if (!code || d.nativeLang === code) return;
  d.nativeLang = code;
  store.save();
  applyUi();
  store.emit('native', code);
  refresh();
}
