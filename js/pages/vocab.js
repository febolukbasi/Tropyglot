// Vocabulary list + spaced-repetition review.
import { store } from '../store.js';
import { t } from '../i18n.js';
import { $, esc, icon, toast, go, downloadFile, confirmDialog, openModal, pickLanguage, relTime } from '../ui.js';
import { langName } from '../languages.js';
import { speak, translateTexts } from '../services.js';

const DAY = 86400000;

/* ---------- spaced repetition (SM-2 inspired) ---------- */
export function schedule(card, grade) {
  // grade: 0 again, 1 hard, 2 good, 3 easy
  const c = { ...card };
  const now = Date.now();
  if (grade === 0) {
    c.reps = 0; c.lapses = (c.lapses || 0) + 1; c.interval = 0;
    c.ease = Math.max(1.3, (c.ease || 2.5) - 0.2);
    c.due = now + 10 * 60 * 1000;
  } else {
    c.reps = (c.reps || 0) + 1;
    const ease = c.ease || 2.5;
    if (c.reps === 1) c.interval = grade === 3 ? 3 : 1;
    else if (c.reps === 2) c.interval = grade === 1 ? 2 : grade === 3 ? 5 : 3;
    else c.interval = Math.round((c.interval || 1) * ease * (grade === 1 ? 0.8 : grade === 3 ? 1.3 : 1));
    c.interval = Math.min(Math.max(1, c.interval), 365);
    c.ease = Math.min(3, Math.max(1.3, ease + (grade === 1 ? -0.15 : grade === 3 ? 0.15 : 0)));
    c.due = now + c.interval * DAY;
  }
  return c;
}
function previewLabel(card, grade) {
  const c = schedule(card, grade);
  if (grade === 0) return '10m';
  return c.interval >= 30 ? Math.round(c.interval / 30) + 'mo' : c.interval + 'd';
}
const strength = (w) => Math.min(1, (w.interval || 0) / 21);

/* ---------- list page ---------- */
const filters = { lang: 'all', q: '' };

export async function vocab(view) {
  const d = store.data;
  const langs = [...new Set(d.vocab.map((v) => v.lang))];
  if (filters.lang !== 'all' && !langs.includes(filters.lang)) filters.lang = 'all';
  const due = store.dueWords(filters.lang === 'all' ? null : filters.lang).length;
  const mastered = d.vocab.filter((v) => (v.interval || 0) >= 21).length;

  view.innerHTML = `<div class="page-head row-between">
      <div><h1>${t('navWords')}</h1><p class="muted">${t('vocabSub')}</p></div>
      <div class="btn-row"><button class="btn btn-ghost btn-sm" id="addWord">${icon('plus', 16)} ${t('addWord')}</button>
      <button class="btn btn-ghost btn-sm" id="exportCsv" ${d.vocab.length ? '' : 'disabled'}>${icon('download', 16)} ${t('exportAnki')}</button></div>
    </div>
    <div class="stats-row three">
      <div class="stat-card"><div class="stat-emoji">📚</div><div><div class="stat-label">${t('totalWords')}</div><div class="stat-value">${d.vocab.length}</div></div></div>
      <div class="stat-card"><div class="stat-emoji">🧠</div><div><div class="stat-label">${t('dueNow')}</div><div class="stat-value">${due}</div></div></div>
      <div class="stat-card"><div class="stat-emoji">🏆</div><div><div class="stat-label">${t('mastered')}</div><div class="stat-value">${mastered}</div></div></div>
    </div>
    <div class="review-cta card"><div><h3>${due ? t('readyToReview', { n: due }) : t('allCaughtUp')}</h3><p class="muted small">${t('srsExplain')}</p></div>
      <button class="btn btn-primary" id="startReview" ${due ? '' : 'disabled'}>${t('startReview')}</button></div>
    ${d.vocab.length ? `<div class="filters">
      <div class="chips"><button class="chip ${filters.lang === 'all' ? 'active' : ''}" data-lang="all">${t('all')}</button>${langs.map((l) => `<button class="chip ${filters.lang === l ? 'active' : ''}" data-lang="${l}">${esc(langName(l))}</button>`).join('')}</div>
      <label class="search-field small">${icon('search', 16)}<input type="search" id="vocabSearch" placeholder="${t('searchWords')}" value="${esc(filters.q)}"></label>
    </div><div class="word-list" id="wordList"></div>`
    : `<div class="empty card"><div class="big-emoji">🌱</div><h3>${t('noWordsYet')}</h3><p class="muted">${t('noWordsHint')}</p><a class="btn btn-primary" href="#/">${t('startLearning')}</a></div>`}`;

  const drawList = () => {
    const box = $('#wordList'); if (!box) return;
    const q = filters.q.trim().toLowerCase();
    const list = d.vocab.filter((v) => (filters.lang === 'all' || v.lang === filters.lang) && (!q || v.word.toLowerCase().includes(q) || (v.tr || '').toLowerCase().includes(q)));
    box.innerHTML = list.length ? list.map((v) => `<div class="word-row" data-id="${v.id}">
        <button class="icon-btn" data-speak aria-label="${t('listen')}">${icon('volume', 16)}</button>
        <div class="wr-main"><div class="wr-word" lang="${v.lang}">${esc(v.word)} <span class="badge">${esc(langName(v.lang))}</span></div>
          <div class="wr-tr" lang="${v.native || ''}">${esc(v.tr || '—')}</div>
          ${v.ctx ? `<div class="wr-ctx muted small" lang="${v.lang}" dir="auto">${esc(v.ctx)}</div>` : ''}
          ${v.src && (v.src.id || v.src.key) ? `<a class="wr-src small" href="${v.src.id ? `#/study?v=${v.src.id}` : '#/'}">${icon('play', 12)} ${esc((v.src.title || '').slice(0, 60))}</a>` : ''}</div>
        <div class="wr-side"><div class="strength" title="${t('strength')}"><div style="width:${Math.round(strength(v) * 100)}%"></div></div>
          <span class="muted small">${(v.due || 0) <= Date.now() ? t('dueNow') : relTime(v.due)}</span>
          <button class="icon-btn" data-del aria-label="${t('delete')}">${icon('trash', 16)}</button></div></div>`).join('')
      : `<p class="muted center pad">${t('noResults')}</p>`;
  };
  drawList();

  view.onclick = async (e) => {
    const chip = e.target.closest('[data-lang]');
    if (chip) { filters.lang = chip.dataset.lang; vocab(view); return; }
    const row = e.target.closest('.word-row');
    if (row) {
      const w = d.vocab.find((x) => x.id === row.dataset.id); if (!w) return;
      if (e.target.closest('[data-speak]')) speak(w.word, w.lang, { rate: d.prefs.ttsRate });
      if (e.target.closest('[data-del]')) {
        if (await confirmDialog({ title: t('deleteWord'), message: w.word, confirm: t('delete'), danger: true })) { store.removeWord(w.id); vocab(view); }
      }
    }
  };
  const s = $('#vocabSearch'); if (s) s.addEventListener('input', () => { filters.q = s.value; drawList(); });
  $('#startReview').onclick = () => go('review' + (filters.lang !== 'all' ? '?lang=' + filters.lang : ''));
  $('#exportCsv').onclick = () => {
    const rows = d.vocab.map((v) => [v.word, v.tr || '', v.ctx || '', v.lang].map((x) => `"${String(x).replace(/"/g, '""')}"`).join(','));
    downloadFile('tropyglot-words.csv', 'word,translation,example,language\n' + rows.join('\n'), 'text/csv');
    toast(t('exported'));
  };
  $('#addWord').onclick = () => addWordDialog(() => vocab(view));
}

function addWordDialog(done) {
  const d = store.data;
  let lang = filters.lang !== 'all' ? filters.lang : d.targetLangs[0] || 'en';
  const m = openModal({
    title: t('addWord'),
    content: `<form class="form" id="awForm">
      <div class="field"><span>${t('language')}</span><button type="button" class="select-btn" id="awLang">${esc(langName(lang))} ${icon('chevron', 14)}</button></div>
      <label class="field"><span>${t('word')}</span><input class="input" name="word" required maxlength="80"></label>
      <label class="field"><span>${t('translation')} <span class="muted small">(${t('autoIfEmpty')})</span></span><input class="input" name="tr" maxlength="160"></label>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-close>${t('cancel')}</button><button class="btn btn-primary">${t('save')}</button></div></form>`,
  });
  $('#awLang', m.body).onclick = async () => { const c = await pickLanguage({ title: t('language'), selected: [lang] }); if (c) { lang = c; $('#awLang', m.body).innerHTML = `${esc(langName(c))} ${icon('chevron', 14)}`; } };
  $('#awForm', m.body).onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target; const word = f.word.value.trim(); if (!word) return;
    let tr = f.tr.value.trim();
    if (!tr && lang !== d.nativeLang) { try { [tr] = await translateTexts([word], d.nativeLang, lang); } catch { /* */ } }
    if (!store.addWord({ word, tr, lang, native: d.nativeLang })) toast(t('alreadySaved'));
    m.close(); done();
  };
}

/* ---------- review page ---------- */
export async function review(view, params) {
  const d = store.data;
  const queue = store.dueWords(params.lang || null).sort((a, b) => (a.due || 0) - (b.due || 0)).slice(0, 20);
  let i = 0; let flipped = false; let reviewed = 0;
  if (!queue.length) {
    view.innerHTML = `<div class="empty card"><div class="big-emoji">🎉</div><h2>${t('allCaughtUp')}</h2><p class="muted">${t('allCaughtUpSub')}</p><a class="btn btn-primary" href="#/">${t('keepLearning')}</a></div>`;
    return;
  }
  function render() {
    if (i >= queue.length) {
      view.innerHTML = `<div class="empty card"><div class="big-emoji">✅</div><h2>${t('reviewDone')}</h2><p class="muted">${t('reviewDoneSub', { n: reviewed })}</p>
        <div class="btn-row center"><a class="btn btn-primary" href="#/">${t('keepLearning')}</a><a class="btn btn-ghost" href="#/vocab">${t('navWords')}</a></div></div>`;
      return;
    }
    const c = queue[i];
    const ctxHTML = c.ctx ? esc(c.ctx).replace(new RegExp(`(${c.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'iu'), '<mark>$1</mark>') : '';
    view.innerHTML = `<div class="review">
      <div class="quiz-top"><div class="bar"><div style="width:${(i / queue.length) * 100}%"></div></div><span class="muted small">${i + 1} / ${queue.length}</span></div>
      <div class="flashcard ${flipped ? 'flipped' : ''}" id="card" tabindex="0">
        <div class="fc-lang badge">${esc(langName(c.lang))}</div>
        <div class="fc-word" lang="${c.lang}">${esc(c.word)} <button class="icon-btn" data-speak aria-label="${t('listen')}">${icon('volume', 18)}</button></div>
        ${ctxHTML ? `<div class="fc-ctx" lang="${c.lang}" dir="auto">${ctxHTML}</div>` : ''}
        ${flipped ? `<div class="fc-divider"></div><div class="fc-tr" lang="${c.native || d.nativeLang}">${esc(c.tr || '—')}</div>${c.ctxTr ? `<div class="fc-ctx muted" dir="auto">${esc(c.ctxTr)}</div>` : ''}` : ''}
      </div>
      ${flipped ? `<div class="grades">
        ${[[0, 'again'], [1, 'hard'], [2, 'good'], [3, 'easy']].map(([g, k]) => `<button class="grade g${g}" data-g="${g}"><span>${t('grade_' + k)}</span><small>${previewLabel(c, g)}</small><kbd>${g + 1}</kbd></button>`).join('')}
      </div>` : `<div class="row-center"><button class="btn btn-primary btn-lg" id="flip">${t('showAnswer')} <kbd>Space</kbd></button></div>`}
    </div>`;
    if (!flipped) speak(c.word, c.lang, { rate: d.prefs.ttsRate });
  }
  function grade(g) {
    const c = queue[i];
    const next = schedule(c, g);
    const idx = d.vocab.findIndex((v) => v.id === c.id);
    if (idx >= 0) d.vocab[idx] = next;
    reviewed++;
    store.bump('reviews');
    store.addXP(c.lang, g === 0 ? 1 : 3);
    if (g === 0) queue.push(next); // see it again in this session
    i++; flipped = false; render();
  }
  view.addEventListener('click', (e) => {
    if (e.target.closest('[data-speak]')) { const c = queue[i]; speak(c.word, c.lang, { rate: d.prefs.ttsRate }); return; }
    if (e.target.closest('#flip') || (e.target.closest('#card') && !flipped)) { flipped = true; render(); return; }
    const g = e.target.closest('[data-g]'); if (g) grade(+g.dataset.g);
  });
  const onKey = (e) => {
    if (!view.isConnected) { document.removeEventListener('keydown', onKey); return; }
    if (e.target.closest('input, textarea')) return;
    if (i >= queue.length) return;
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!flipped) { flipped = true; render(); } }
    else if (flipped && /^[1-4]$/.test(e.key)) grade(+e.key - 1);
  };
  document.addEventListener('keydown', onKey);
  render();
  return () => document.removeEventListener('keydown', onKey);
}
