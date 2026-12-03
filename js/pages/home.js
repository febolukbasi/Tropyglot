import { store } from '../store.js';
import { t } from '../i18n.js';
import { $, esc, icon, toast, go, pickLanguage, videoCard, sampleCard, skeletonCards, ring, fmtNum } from '../ui.js';
import { langName } from '../languages.js';
import { extractVideoId } from '../transcript.js';
import { openPasteDialog, openSamplePicker } from '../lessons.js';
import { setNative } from '../shell.js';
import { hasWorker, searchVideos } from '../services.js';
import { buildQuery } from './discover.js';
import { SAMPLES } from '../samples.js';

export async function home(view) {
  const d = store.data;
  const due = store.dueWords().length;
  const today = store.xpToday();
  const streak = store.streak();
  const history = Object.values(d.videos).sort((a, b) => b.last - a.last).slice(0, 6);
  const isNew = !history.length && !Object.keys(d.xpLog).length;

  view.innerHTML = `
  <section class="hero">
    <span class="eyebrow">${icon('sparkles', 14)} ${t('heroEyebrow')}</span>
    <h1>${t('heroTitle')}</h1>
    <p class="lead">${t('heroSub')}</p>
    <form class="url-form" id="urlForm" novalidate>
      <label class="url-field">${icon('link')}<input id="urlInput" type="text" inputmode="url" autocomplete="off" spellcheck="false" placeholder="${t('pastePlaceholder')}" aria-label="${t('pastePlaceholder')}"></label>
      <button class="btn btn-primary btn-lg" type="submit">${t('startLearning')} ${icon('chevronRight', 18)}</button>
    </form>
    <div class="hero-meta">
      <button class="pill" id="heroLang">${icon('globe', 15)} ${t('translateTo')}: <strong>${esc(langName(d.nativeLang))}</strong> ${icon('chevron', 14)}</button>
      <span class="hero-or">${t('or')}</span>
      <button class="link-btn" id="trySample">${t('trySample')}</button>
      <span class="dot">·</span>
      <button class="link-btn" id="pasteText">${t('pasteTranscript')}</button>
    </div>
  </section>

  ${isNew ? howItWorks() : `
  <section class="stats-row">
    <a class="stat-card" href="#/progress"><div class="ring-wrap">${ring(today / d.dailyGoal, 48, 5)}<span>${Math.min(100, Math.round((today / d.dailyGoal) * 100))}%</span></div>
      <div><div class="stat-label">${t('todayGoal')}</div><div class="stat-value">${today} / ${d.dailyGoal} XP</div></div></a>
    <a class="stat-card" href="#/progress"><div class="stat-emoji">🔥</div><div><div class="stat-label">${t('streak')}</div><div class="stat-value">${t('nDays', { n: streak })}</div></div></a>
    <a class="stat-card" href="#/review"><div class="stat-emoji">🧠</div><div><div class="stat-label">${t('wordsToReview')}</div><div class="stat-value">${due}</div></div></a>
    <a class="stat-card" href="#/leaderboard"><div class="stat-emoji">⭐</div><div><div class="stat-label">${t('totalXP')}</div><div class="stat-value">${fmtNum(store.totalXP())}</div></div></a>
  </section>`}

  ${due > 0 ? `<a class="banner" href="#/review"><span>🧠 ${t('dueBanner', { n: due })}</span><span class="btn btn-primary btn-sm">${t('reviewNow')}</span></a>` : ''}

  ${history.length ? `<section class="section"><div class="section-head"><h2>${t('continueLearning')}</h2><a class="link" href="#/progress">${t('history')} ${icon('chevronRight', 16)}</a></div>
    <div class="grid-cards">${history.map(historyCard).join('')}</div></section>` : ''}

  <a class="bm-promo card" href="#/button"><span class="bm-promo-icon">🌴</span><div><h3>${t('homeBtnTitle')}</h3><p class="muted small">${t('homeBtnSub')}</p></div><span class="btn btn-soft btn-sm">${t('setupButton')} ${icon('chevronRight', 14)}</span></a>

  <section class="section"><div class="section-head"><h2>${t('recommendedForYou')}</h2><a href="#/discover" class="link">${t('seeAll')} ${icon('chevronRight', 16)}</a></div>
    <div id="recBody" class="grid-cards"></div></section>

  ${!store.user ? `<section class="cta card"><div><h3>${t('ctaTitle')}</h3><p class="muted">${t('ctaSub')}</p></div><a class="btn btn-primary" href="#/signup">${t('createAccount')}</a></section>` : ''}
  `;

  $('#urlForm').onsubmit = (e) => {
    e.preventDefault();
    const val = $('#urlInput').value.trim();
    if (!val) { $('#urlInput').focus(); return; }
    const id = extractVideoId(val);
    if (!id) { toast(t('invalidLink'), { type: 'error' }); return; }
    go('study?v=' + id);
  };
  $('#heroLang').onclick = async () => {
    const c = await pickLanguage({ title: t('translateToTitle'), subtitle: t('translateToSub'), selected: [d.nativeLang] });
    if (c) setNative(c);
  };
  $('#trySample').onclick = openSamplePicker;
  $('#pasteText').onclick = () => openPasteDialog();
  $('#urlInput').addEventListener('paste', () => setTimeout(() => { if (extractVideoId($('#urlInput').value)) $('#urlForm').requestSubmit(); }, 30));

  loadRecs();
}

function historyCard(v) {
  const pct = Math.round((v.progress || 0) * 100);
  const href = v.id && v.source !== 'paste' ? `#/study?v=${v.id}` : v.sample ? `#/study?sample=${v.sample}` : v.paste ? `#/study?paste=${v.paste}` : `#/study?v=${v.id}`;
  return `<a class="vcard" href="${href}">
    <div class="vthumb ${v.id ? '' : 'vthumb-text'}">${v.id ? `<img loading="lazy" src="https://i.ytimg.com/vi/${encodeURIComponent(v.id)}/mqdefault.jpg" alt="">` : `<span class="sample-lang">${esc(langName(v.lang))}</span>`}
      ${v.completed ? `<span class="vdone">${icon('check', 14)}</span>` : ''}</div>
    <div class="vbody"><div class="vtitle" dir="auto">${esc(v.title || '')}</div>
      <div class="vmeta">${esc(langName(v.lang))} · ${pct}%</div>
      <div class="bar thin"><div style="width:${pct}%"></div></div></div></a>`;
}

function howItWorks() {
  const steps = [['link', 'how1Title', 'how1'], ['text', 'how2Title', 'how2'], ['star', 'how3Title', 'how3']];
  return `<section class="how">${steps.map(([ic, h, p], i) => `<div class="how-step"><div class="how-num">${i + 1}</div><div class="how-icon">${icon(ic, 22)}</div><h3>${t(h)}</h3><p class="muted">${t(p)}</p></div>`).join('')}</section>`;
}

async function loadRecs() {
  const body = $('#recBody'); if (!body) return;
  const d = store.data;
  const langs = d.targetLangs;
  const fallback = () => {
    const samples = Object.values(SAMPLES).sort((a, b) => (langs.includes(b.lang) - langs.includes(a.lang))).slice(0, 4);
    body.innerHTML = samples.map(sampleCard).join('');
  };
  if (!hasWorker() || !langs.length) return fallback();
  body.innerHTML = skeletonCards(4);
  try {
    const q = await buildQuery(langs[0], d.level, d.interests[0] || 'everyday');
    const r = await searchVideos(q, langs[0]);
    const vids = (r.results || []).filter((v) => !d.videos[v.id]).slice(0, 4);
    if (!document.body.contains(body)) return;
    if (!vids.length) return fallback();
    body.innerHTML = vids.map(videoCard).join('');
  } catch { fallback(); }
}
