// "The Tropyglot button" setup page + the import page that receives subtitles from it.
import { store } from '../store.js';
import { t } from '../i18n.js';
import { $, esc, icon, toast, LOGO } from '../ui.js';
import { normalizeLang } from '../languages.js';
import { cacheSet, detectLanguage } from '../services.js';
import { bookmarkletHref, decodePayload, scriptLang } from '../bookmarklet.js';

export const siteAddress = () => location.origin + location.pathname;
export const isOpera = () => /\bOPR\/|\bOPX\/|Opera/.test(navigator.userAgent);

export function buttonLinkHTML(extraClass = '') {
  return `<a class="bm-btn ${extraClass}" href="${esc(bookmarkletHref(siteAddress()))}" draggable="true" title="${t('btnDragMe')}">${LOGO}<span>Tropyglot</span></a>`;
}

export function bindButtonLinks(root) {
  root.querySelectorAll('.bm-btn').forEach((a) => {
    a.addEventListener('click', (e) => { e.preventDefault(); toast(t('btnDragMe'), { emoji: '👆' }); });
  });
}

export async function button(view, params) {
  const vid = params.v && /^[\w-]{11}$/.test(params.v) ? params.v : '';
  view.innerHTML = `<div class="btn-page">
    <div class="page-head center"><div class="big-emoji">🌴</div><h1>${t('btnPageTitle')}</h1><p class="muted lead-sm">${t('btnPageSub')}</p></div>

    <div class="card bm-steps">
      <div class="bm-step"><div class="how-num-inline">1</div><div><h3>${t('btnStep1Title')}</h3><p class="muted">${isOpera() ? t('btnStep1Opera') : t('btnStep1')}</p></div></div>
      <div class="bm-step"><div class="how-num-inline">2</div><div><h3>${t('btnStep2Title')}</h3><p class="muted">${t('btnStep2')}</p>
        <div class="bm-drag-zone">${buttonLinkHTML('big')}<span class="muted small">← ${t('btnDragMe')}</span></div></div></div>
      <div class="bm-step"><div class="how-num-inline">3</div><div><h3>${t('btnStep3Title')}</h3><p class="muted">${t('btnStep3')}</p>
        ${vid ? `<a class="btn btn-primary" target="_blank" rel="noopener" href="https://www.youtube.com/watch?v=${vid}">${icon('external', 16)} ${t('openOnYouTube')}</a>` : ''}</div></div>
    </div>

    <details class="card howto-card"><summary>${icon('help', 16)} ${t('btnCantDrag')}</summary>
      <p class="muted small">${t('btnCopyHelp')}${isOpera() ? ' ' + t('btnCopyHelpOpera') : ''}</p>
      <button class="btn btn-ghost btn-sm" id="copyBm">${icon('file', 16)} ${t('btnCopy')}</button>
    </details>
    <details class="card howto-card"><summary>${icon('help', 16)} ${t('btnWhy')}</summary><p class="muted small">${t('btnWhyText')}</p></details>
    <p class="muted small center">📱 ${t('btnMobile')}</p>
  </div>`;
  bindButtonLinks(view);
  $('#copyBm').onclick = async () => {
    try { await navigator.clipboard.writeText(bookmarkletHref(siteAddress())); toast(t('btnCopied'), { type: 'success' }); }
    catch { prompt(t('btnCopy'), bookmarkletHref(siteAddress())); }
  };
}

/* ------------------------------------------------------------------ */
export async function importPage(view, params) {
  if (params.err) {
    view.innerHTML = `<div class="empty card"><div class="big-emoji">📭</div><h2>${t('importFailed')}</h2><p class="muted">${t('importNoTranscript')}</p><a class="btn btn-primary" href="#/">${t('backHome')}</a></div>`;
    return;
  }
  if (!params.d) {
    view.innerHTML = `<div class="empty"><div class="spinner center-block"></div><h2>${t('importWaiting')}</h2><p class="muted">${t('importWaitingSub')}</p></div>`;
    return;
  }
  view.innerHTML = `<div class="empty"><div class="spinner center-block"></div><h2>${t('importWaiting')}</h2></div>`;
  let p;
  try { p = await decodePayload(params.d); } catch (e) { p = null; }
  if (!p || !p.v || !Array.isArray(p.s) || !p.s.length) {
    view.innerHTML = `<div class="empty card"><div class="big-emoji">📭</div><h2>${t('importFailed')}</h2><p class="muted">${t('importBroken')}</p><a class="btn btn-primary" href="#/button">${t('setupButton')}</a></div>`;
    return;
  }
  const lines = p.s.map(([start, text, dur], i) => {
    const next = p.s[i + 1];
    return { start, dur: dur || (next ? Math.max(0.5, next[0] - start) : 5), text };
  });
  const sample = lines.slice(0, 15).map((l) => l.text).join(' ');
  const spoken = normalizeLang(p.sp || '');
  // Trust the language when it came from the player's own subtitle track; otherwise detect it from the text.
  let lang = p.k === 'asr' || p.k === 'manual' ? normalizeLang(p.l) : '';
  if (!lang) lang = scriptLang(sample);
  if (!lang) lang = normalizeLang(await detectLanguage(sample).catch(() => ''));
  if (!lang) lang = spoken || store.data.targetLangs[0] || 'en';
  const data = {
    videoId: p.v, title: p.t || 'YouTube video', author: p.a || '', language: lang, spoken,
    kind: p.k === 'asr' ? 'asr' : 'transcript', source: 'button', tracks: Array.isArray(p.tr) ? p.tr : [], lines,
  };
  cacheSet(`tx:${p.v}:`, data, 40);
  if (!store.data.targetLangs.includes(lang) && lang !== store.data.nativeLang) {
    store.data.targetLangs = [...store.data.targetLangs, lang]; store.save();
  }
  location.replace(location.pathname + '#/study?v=' + p.v);
}
