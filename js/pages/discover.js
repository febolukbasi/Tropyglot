import { store } from '../store.js';
import { t } from '../i18n.js';
import { $, esc, icon, pickLanguage, videoCard, sampleCard, skeletonCards } from '../ui.js';
import { langName, getLang } from '../languages.js';
import { hasWorker, searchVideos, translateTexts } from '../services.js';
import { SAMPLES } from '../samples.js';
import { rerender } from '../shell.js';

export const TOPICS = ['everyday', 'stories', 'interviews', 'travel', 'food', 'culture', 'news', 'science', 'music'];
const TOPIC_EN = {
  everyday: 'daily life conversation', stories: 'short stories', interviews: 'street interviews', travel: 'travel vlog',
  food: 'cooking recipe', culture: 'culture and traditions', news: 'news', science: 'science explained', music: 'songs with lyrics',
};

// Well-known learning channels. These open a YouTube search, so they always lead somewhere useful.
const CHANNELS = {
  es: ['Dreaming Spanish', 'Easy Spanish', 'Butterfly Spanish', 'SpanishPod101'],
  fr: ['Easy French', 'innerFrench', 'Learn French with Alexa', 'FrenchPod101'],
  de: ['Easy German', 'Deutsch für Euch', 'Nicos Weg DW', 'Learn German with Anja'],
  it: ['Easy Italian', 'Italy Made Easy', 'Podcast Italiano'],
  pt: ['Speaking Brazilian', 'Easy Portuguese', 'PortuguesePod101'],
  nl: ['Easy Dutch', 'Dutchies to be', 'Learn Dutch with Bart de Pau'],
  en: ['BBC Learning English', 'English with Lucy', 'Easy English', 'VOA Learning English'],
  tr: ['Easy Turkish', 'TurkishClass101', 'Turkish Tea Time'],
  ja: ['Comprehensible Japanese', 'Nihongo no Mori', 'JapanesePod101'],
  ko: ['Talk To Me In Korean', 'Go Billy Korean', 'KoreanClass101'],
  'zh-CN': ['Mandarin Corner', 'ChinesePod', 'ChineseClass101'],
  ru: ['Easy Russian', 'Russian with Max', 'RussianPod101'],
  ar: ['ArabicPod101', 'Easy Arabic'],
  pl: ['Easy Polish', 'PolishPod101'],
  el: ['Easy Greek', 'GreekPod101'],
};

/** Builds a YouTube search query that matches language, level and topic. */
export async function buildQuery(lang, level, topic) {
  const name = getLang(lang).name;
  const topicEn = TOPIC_EN[topic] || TOPIC_EN.everyday;
  if (level === 'beginner') return `${name} for beginners ${topicEn}`;
  if (level === 'intermediate') return `easy ${name} ${topicEn} comprehensible input`;
  if (lang === 'en') return topicEn;
  try { const [q] = await translateTexts([topicEn], lang, 'en', { allowSlow: false }); return q || `${name} ${topicEn}`; } catch { return `${name} ${topicEn}`; }
}

const state = { lang: null, level: null, topic: 'everyday' };

export async function discover(view, params) {
  const d = store.data;
  state.lang = params.lang || state.lang || d.targetLangs[0] || null;
  state.level = state.level || d.level;
  if (params.topic) state.topic = params.topic;

  if (!state.lang) {
    view.innerHTML = `<div class="page-head"><h1>${t('navDiscover')}</h1><p class="muted">${t('discoverSub')}</p></div>
      <div class="empty card"><div class="big-emoji">🧭</div><h3>${t('whichLanguage')}</h3><p class="muted">${t('whichLanguageSub')}</p>
      <button class="btn btn-primary" id="pickTarget">${t('chooseLanguages')}</button></div>`;
    $('#pickTarget').onclick = async () => {
      const codes = await pickLanguage({ title: t('learningLanguages'), multi: true, selected: d.targetLangs });
      if (codes && codes.length) { d.targetLangs = codes; store.save(); state.lang = codes[0]; rerender(); }
    };
    return;
  }

  const langs = [...new Set([...d.targetLangs, state.lang])];
  view.innerHTML = `<div class="page-head"><h1>${t('navDiscover')}</h1><p class="muted">${t('discoverSub')}</p></div>
    <div class="filters">
      <div class="chips" id="langChips">${langs.map((l) => `<button class="chip ${l === state.lang ? 'active' : ''}" data-lang="${l}">${esc(langName(l))}</button>`).join('')}
        <button class="chip chip-add" id="addLang" aria-label="${t('addLanguage')}">${icon('plus', 14)}</button></div>
      <div class="seg" id="levelSeg">${['beginner', 'intermediate', 'advanced'].map((l) => `<button class="${state.level === l ? 'active' : ''}" data-level="${l}">${t('level_' + l)}</button>`).join('')}</div>
    </div>
    <div class="chips topics" id="topicChips">${TOPICS.map((tp) => `<button class="chip ${state.topic === tp ? 'active' : ''}" data-topic="${tp}">${t('topic_' + tp)}</button>`).join('')}</div>
    <div id="discBody"></div>`;

  view.onclick = async (e) => {
    const l = e.target.closest('[data-lang]'); if (l) { state.lang = l.dataset.lang; rerender(); return; }
    const lv = e.target.closest('[data-level]'); if (lv) { state.level = lv.dataset.level; rerender(); return; }
    const tp = e.target.closest('[data-topic]'); if (tp) { state.topic = tp.dataset.topic; rerender(); return; }
    if (e.target.closest('#addLang')) {
      const codes = await pickLanguage({ title: t('learningLanguages'), multi: true, selected: d.targetLangs });
      if (codes) { d.targetLangs = codes; store.save(); if (codes.length && !codes.includes(state.lang)) state.lang = codes[0]; rerender(); }
    }
  };

  const body = $('#discBody');
  const sample = SAMPLES[state.lang];
  if (hasWorker()) {
    body.innerHTML = `<div class="grid-cards">${skeletonCards(8)}</div>`;
    try {
      const q = await buildQuery(state.lang, state.level, state.topic);
      const r = await searchVideos(q, state.lang);
      if (!document.body.contains(body)) return;
      const vids = (r.results || []).filter((v) => !d.videos[v.id]);
      body.innerHTML = `${sample ? `<div class="grid-cards">${sampleCard(sample)}</div>` : ''}
        ${vids.length ? `<p class="muted small results-note">${icon('search', 14)} ${t('resultsFor')} “${esc(q)}” · ${t('withSubtitles')}</p><div class="grid-cards">${vids.map(videoCard).join('')}</div>` : `<p class="muted">${t('noResults')}</p>`}`;
      return;
    } catch (e) {
      console.warn(e);
    }
  }
  renderOffline(body, sample);
}

async function renderOffline(body, sample) {
  const lang = state.lang;
  const name = getLang(lang).name;
  const channels = CHANNELS[lang] || [`${name}Pod101`, `Easy ${name}`, `${name} comprehensible input`];
  const q = await buildQuery(lang, state.level, state.topic);
  const ytSearch = (s) => `https://www.youtube.com/results?search_query=${encodeURIComponent(s)}&sp=EgIoAQ%253D%253D`;
  body.innerHTML = `
    ${sample ? `<div class="section-head"><h2>${t('startHere')}</h2></div><div class="grid-cards">${sampleCard(sample)}</div>` : ''}
    <div class="section-head"><h2>${t('popularChannels')}</h2></div>
    <div class="channel-grid">${channels.map((c) => `<a class="channel card" target="_blank" rel="noopener" href="${ytSearch(c)}"><span class="ch-avatar">${esc(c[0])}</span><span class="ch-name">${esc(c)}</span>${icon('external', 14)}</a>`).join('')}</div>
    <div class="card search-card">
      <div><h3>${t('findOnYouTube')}</h3><p class="muted small">${t('findOnYouTubeSub')}</p></div>
      <a class="btn btn-primary" target="_blank" rel="noopener" href="${ytSearch(q)}">${icon('search', 16)} “${esc(q)}”</a>
    </div>
    <p class="muted small center">${t('discoverOwnerTip')}</p>`;
}

