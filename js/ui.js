// Small UI toolkit: icons, toasts, modals, language picker, cards.
import { t, uiLang } from './i18n.js';
import { LANGUAGES, langName, normalizeLang } from './languages.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const go = (path) => { location.hash = '#/' + path; };

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  cards: '<rect x="3" y="7" width="13" height="14" rx="2"/><path d="M8 3h11a2 2 0 0 1 2 2v12"/>',
  chart: '<path d="M4 20V11"/><path d="M10 20V4"/><path d="M16 20v-6"/><path d="M21 20H3"/>',
  trophy: '<path d="M8 21h8"/><path d="M12 17v4"/><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3"/><path d="M7 5H4v2a3 3 0 0 0 3 3"/>',
  settings: '<path d="M4 6h9"/><path d="M17 6h3"/><circle cx="15" cy="6" r="2"/><path d="M4 12h3"/><path d="M11 12h9"/><circle cx="9" cy="12" r="2"/><path d="M4 18h11"/><path d="M19 18h1"/><circle cx="17" cy="18" r="2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none"/>',
  pause: '<rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/>',
  prev: '<path d="M18 6 9 12l9 6z"/><path d="M6 6v12"/>',
  next: '<path d="m6 6 9 6-9 6z"/><path d="M18 6v12"/>',
  repeat: '<path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12"/><path d="M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/>',
  replay: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>',
  pausebar: '<path d="M10 5v14"/><path d="M14 5v14"/><path d="M4 12h2"/><path d="M18 12h2"/>',
  volume: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="M5 12.5 10 17 19 7"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/>',
  download: '<path d="M12 4v12"/><path d="m7 11 5 5 5-5"/><path d="M4 20h16"/>',
  upload: '<path d="M12 20V8"/><path d="m7 13 5-5 5 5"/><path d="M4 4h16"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  chevronRight: '<path d="m9 6 6 6-6 6"/>',
  chevronLeft: '<path d="m15 6-6 6 6 6"/>',
  sparkles: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  headphones: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="7" rx="1.5"/><rect x="17" y="14" width="4" height="7" rx="1.5"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  logout: '<path d="M15 4h4v16h-4"/><path d="M10 8l-4 4 4 4"/><path d="M6 12h10"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14"/><path d="M12 17.5v.01"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  bookmark: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  text: '<path d="M4 6h16M4 12h10M4 18h13"/>',
  keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/>',
  pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  alpha: '<path d="M4 19 9 5l5 14"/><path d="M6 14h6"/><path d="M17 9v10"/><path d="M17 12a3 3 0 1 1 3 3"/>',
  external: '<path d="M14 4h6v6"/><path d="M20 4 10 14"/><path d="M18 14v6H4V6h6"/>',
};
export function icon(name, size = 18) {
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

export const LOGO = `<svg class="logo" width="30" height="30" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="var(--accent)"/><path d="M9 11.5h14M16 11.5v11" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><path d="M21.5 6.5c2.6.2 4.2 1.7 4.4 4.3-2.5.1-4.3-1.4-4.4-4.3z" fill="#FFD166"/></svg>`;

/* ---------- toasts ---------- */
export function toast(msg, { type = 'info', timeout = 3200, emoji = '' } = {}) {
  const host = $('#toasts'); if (!host) return;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  if (emoji) { const e = document.createElement('span'); e.className = 'toast-emoji'; e.textContent = emoji; el.appendChild(e); }
  const s = document.createElement('span'); s.textContent = msg; el.appendChild(s);
  host.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, timeout);
}

export function floatXP(n) {
  const el = document.createElement('div');
  el.className = 'xp-float'; el.textContent = `+${n} XP`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1300);
}

/* ---------- modal ---------- */
export function openModal({ title = '', content = '', wide = false, onClose, dismissible = true, className = '' } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop';
  wrap.innerHTML = `<div class="modal ${wide ? 'modal-wide' : ''} ${className}" role="dialog" aria-modal="true" ${title ? 'aria-label="' + esc(title) + '"' : ''}>
    ${title || dismissible ? `<div class="modal-head"><h2>${esc(title)}</h2>${dismissible ? `<button class="icon-btn" data-close aria-label="${t('close')}">${icon('x')}</button>` : ''}</div>` : ''}
    <div class="modal-body"></div></div>`;
  const body = $('.modal-body', wrap);
  if (typeof content === 'string') body.innerHTML = content; else body.appendChild(content);
  document.body.appendChild(wrap);
  document.body.classList.add('no-scroll');
  requestAnimationFrame(() => wrap.classList.add('show'));
  let closed = false;
  const onKey = (e) => { if (e.key === 'Escape' && dismissible) close(); };
  function close() {
    if (closed) return; closed = true;
    wrap.remove();
    if (!$('.modal-backdrop')) document.body.classList.remove('no-scroll');
    document.removeEventListener('keydown', onKey);
    onClose && onClose();
  }
  document.addEventListener('keydown', onKey);
  wrap.addEventListener('mousedown', (e) => { if (dismissible && e.target === wrap) close(); });
  wrap.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
  return { el: wrap, body, close, setTitle: (s) => { const h = $('.modal-head h2', wrap); if (h) h.textContent = s; } };
}

export function confirmDialog({ title, message, confirm, danger = false }) {
  return new Promise((resolve) => {
    let done = false;
    const m = openModal({
      title,
      content: `<p class="muted">${esc(message)}</p><div class="modal-actions"><button class="btn btn-ghost" data-close>${t('cancel')}</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(confirm || t('confirm'))}</button></div>`,
      onClose: () => { if (!done) resolve(false); },
    });
    $('[data-ok]', m.body).onclick = () => { done = true; m.close(); resolve(true); };
  });
}

/* ---------- language picker ---------- */
export function langListHTML(selected, filter = '') {
  const sel = new Set(selected);
  const q = filter.trim().toLowerCase();
  const nav = (navigator.languages || [navigator.language]).map(normalizeLang);
  const items = LANGUAGES.map((l) => ({ ...l, local: langName(l.code) }))
    .filter((l) => !q || l.native.toLowerCase().includes(q) || l.name.toLowerCase().includes(q) || l.local.toLowerCase().includes(q) || l.code.toLowerCase() === q)
    .sort((a, b) => {
      const pa = sel.has(a.code) ? 0 : nav.includes(a.code) ? 1 : 2;
      const pb = sel.has(b.code) ? 0 : nav.includes(b.code) ? 1 : 2;
      return pa - pb || a.local.localeCompare(b.local, uiLang());
    });
  if (!items.length) return `<p class="muted center pad">${t('noResults')}</p>`;
  return items.map((l) => `<button type="button" class="picker-item ${sel.has(l.code) ? 'selected' : ''}" data-code="${l.code}" role="option" aria-selected="${sel.has(l.code)}">
      <span class="pi-native" lang="${l.code}">${esc(l.native)}</span>
      <span class="pi-local">${l.local !== l.native ? esc(l.local) : ''}</span>
      <span class="pi-check">${icon('check', 16)}</span></button>`).join('');
}

/** Opens a searchable language list. Resolves to a code (single) or array of codes (multi), or null. */
export function pickLanguage({ title, subtitle = '', selected = [], multi = false } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const sel = new Set(selected);
    const m = openModal({
      title, className: 'modal-picker',
      content: `${subtitle ? `<p class="muted small picker-sub">${esc(subtitle)}</p>` : ''}
        <label class="search-field">${icon('search', 16)}<input type="search" placeholder="${t('searchLanguages')}" aria-label="${t('searchLanguages')}"></label>
        <div class="picker-list" role="listbox"></div>
        ${multi ? `<div class="modal-actions"><button class="btn btn-primary" data-done>${t('done')}</button></div>` : ''}`,
      onClose: () => { if (!done) resolve(null); },
    });
    const list = $('.picker-list', m.body); const input = $('input', m.body);
    const draw = () => { list.innerHTML = langListHTML([...sel], input.value); };
    draw();
    setTimeout(() => input.focus(), 50);
    input.addEventListener('input', draw);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { const first = $('.picker-item', list); if (first) first.click(); }
    });
    list.addEventListener('click', (e) => {
      const b = e.target.closest('.picker-item'); if (!b) return;
      const code = b.dataset.code;
      if (multi) { sel.has(code) ? sel.delete(code) : sel.add(code); b.classList.toggle('selected'); b.setAttribute('aria-selected', sel.has(code)); }
      else { done = true; m.close(); resolve(code); }
    });
    const doneBtn = $('[data-done]', m.body);
    if (doneBtn) doneBtn.onclick = () => { done = true; m.close(); resolve([...sel]); };
  });
}

/* ---------- misc ---------- */
export function fmtTime(sec) {
  if (sec == null || isNaN(sec)) return '';
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600); const m = Math.floor((sec % 3600) / 60); const s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}
export function fmtNum(n) { try { return new Intl.NumberFormat(uiLang()).format(n); } catch { return String(n); } }
export function relTime(ts) {
  const diff = (ts - Date.now()) / 1000;
  const units = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
  try {
    const rtf = new Intl.RelativeTimeFormat(uiLang(), { numeric: 'auto' });
    for (const [u, s] of units) if (Math.abs(diff) >= s) return rtf.format(Math.round(diff / s), u);
    return rtf.format(0, 'minute');
  } catch { return ''; }
}

export function ring(frac, size = 44, stroke = 5) {
  const r = (size - stroke) / 2; const c = 2 * Math.PI * r;
  const f = Math.max(0, Math.min(1, frac || 0));
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--surface-3)" stroke-width="${stroke}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--accent)" stroke-width="${stroke}" stroke-linecap="round"
      stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - f)}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>`;
}

export function videoCard(v) {
  return `<a class="vcard" href="#/study?v=${encodeURIComponent(v.id)}">
    <div class="vthumb"><img loading="lazy" src="https://i.ytimg.com/vi/${encodeURIComponent(v.id)}/mqdefault.jpg" alt="">${v.duration ? `<span class="vdur">${esc(v.duration)}</span>` : ''}</div>
    <div class="vbody"><div class="vtitle">${esc(v.title)}</div><div class="vmeta">${esc(v.channel || '')}${v.views ? ' · ' + esc(v.views) : ''}</div></div></a>`;
}

export function sampleCard(s) {
  return `<a class="vcard" href="#/study?sample=${s.lang}">
    <div class="vthumb vthumb-text"><span class="sample-lang" lang="${s.lang}">${esc(langName(s.lang))}</span><span class="vdur">${esc(s.level)}</span></div>
    <div class="vbody"><div class="vtitle" lang="${s.lang}">${esc(s.title)}</div><div class="vmeta">${icon('volume', 14)} ${t('sampleLesson')}</div></div></a>`;
}

export function skeletonCards(n = 4) {
  return Array.from({ length: n }, () => '<div class="vcard skeleton"><div class="vthumb"></div><div class="vbody"><div class="sk-line"></div><div class="sk-line short"></div></div></div>').join('');
}

export function downloadFile(name, text, type = 'text/plain') {
  const blob = new Blob([text], { type: type + ';charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
