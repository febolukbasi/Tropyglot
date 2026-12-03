// The study page: video + interactive bilingual transcript + quiz + dictation + key words.
import { store } from '../store.js';
import { t } from '../i18n.js';
import { $, $$, esc, icon, toast, go, fmtTime, pickLanguage, downloadFile, openModal } from '../ui.js';
import { langName, normalizeLang, isRTL, usesSpaces, isKnownLang } from '../languages.js';
import { scriptLang } from '../bookmarklet.js';
import {
  fetchTranscript, translateTexts, translateWord, hasWorker, health, aiQuestions, aiTranslate,
  speak, stopSpeaking, canSpeak, cacheGet, cacheSet, detectLanguage,
} from '../services.js';
import { mergeFragments, computeEnds, cleanLines, tokenize, normWord, pickKeywords, looksFragmented } from '../transcript.js';
import { SAMPLES } from '../samples.js';
import { openPasteDialog, loadPasted } from '../lessons.js';
import { buildQuiz, runQuiz } from '../quiz.js';
import { runDictation } from '../dictation.js';
import { runSpeaking } from '../speaking.js';
import { SCRIPT_FOR_LANG } from '../scripts-data.js';
import { setNative, rerender } from '../shell.js';
import { buttonLinkHTML, bindButtonLinks, isOpera } from './helper.js';

let S = null;

/* ------------------------------------------------------------------ */
export async function study(view, params) {
  S = {
    view, params, lines: [], tr: [], lang: 'en', native: store.data.nativeLang, key: '', videoId: params.v || null,
    title: '', author: '', kind: 'manual', tracks: [], active: -1, display: store.data.prefs.display || 'both',
    loop: false, loopIndex: null, autoPause: !!store.data.prefs.autoPause, rate: 1, player: null, ready: false,
    timer: null, clipEnd: null, apDone: -1, visited: new Set(), lastUserScroll: 0, playing: false, playAcc: 0,
    ttsPlaying: false, destroyed: false, trPromise: null, tab: 'transcript', timed: false, keywords: null,
    quizCleanup: null, dictation: null, unsub: [], lastPosSave: 0,
  };
  const me = S;
  view.innerHTML = `<div class="study-loading"><div class="spinner"></div><p class="muted">${t('loadingTranscript')}</p></div>`;
  try {
    await loadLesson();
  } catch (e) {
    if (me.destroyed) return cleanup;
    renderFailure(e);
    return cleanup;
  }
  if (me.destroyed) return cleanup;
  renderLayout();
  setupPlayer();
  me.trPromise = translateAll();
  me.unsub.push(store.on('native', () => { if (S === me) onNativeChange(); }));
  me.unsub.push(store.on('uilang', () => { if (S === me) renderChromeText(); }));
  document.addEventListener('keydown', onKey);
  return cleanup;
}

function cleanup() {
  if (!S) return;
  const s = S;
  s.destroyed = true;
  clearInterval(s.timer);
  try { s.player && s.player.destroy && s.player.destroy(); } catch { /* */ }
  stopSpeaking();
  s.quizCleanup && s.quizCleanup();
  try { s.speaking && s.speaking.destroy(); } catch { /* */ }
  s.unsub.forEach((f) => f());
  document.removeEventListener('keydown', onKey);
  if (s.markScroll) window.removeEventListener('touchmove', s.markScroll);
  closeWordPop();
  saveHistory();
  S = null;
}

/* ------------------------------------------------------------------ */
async function loadLesson() {
  const p = S.params;
  if (p.sample) {
    const s = SAMPLES[p.sample] || SAMPLES.es;
    Object.assign(S, { key: 'sample:' + s.lang, lang: s.lang, title: s.title, author: 'Tropyglot', source: 'sample' });
    S.lines = s.lines.map((text) => ({ start: null, dur: null, text }));
  } else if (p.paste) {
    const l = loadPasted(p.paste);
    if (!l) throw Object.assign(new Error('Lesson not found'), { code: 'paste_missing' });
    Object.assign(S, { key: 'paste:' + p.paste, lang: l.lang, title: l.title, author: '', videoId: l.videoId || null, source: 'paste' });
    S.lines = l.lines.map((x) => ({ ...x }));
  } else if (S.videoId) {
    S.key = S.videoId; S.source = 'youtube';
    const ck = `tx:${S.videoId}:${p.lang || ''}`;
    let data = cacheGet(ck);
    if (!data) { data = await fetchTranscript(S.videoId, p.lang); cacheSet(ck, data); }
    Object.assign(S, {
      lang: normalizeLang(data.language) || 'en', title: data.title || 'YouTube video', author: data.author || '',
      kind: data.kind || 'manual', tracks: data.source === 'button' ? [] : (data.tracks || []), spoken: normalizeLang(data.spoken || ''), cacheKey: ck,
    });
    let lines = cleanLines(data.lines || []);
    if (S.kind === 'asr' || looksFragmented(lines)) lines = mergeFragments(lines, S.lang);
    S.lines = lines;
    if (!isKnownLang(S.lang) || S.lang === 'und') {
      const sample = lines.slice(0, 15).map((l) => l.text).join(' ');
      S.lang = scriptLang(sample) || normalizeLang(await detectLanguage(sample).catch(() => '')) || store.data.targetLangs[0] || 'en';
    }
  } else {
    throw Object.assign(new Error('No video'), { code: 'invalid_video' });
  }
  if (!S.lines.length) throw Object.assign(new Error('Empty transcript'), { code: 'empty' });
  computeEnds(S.lines);
  S.timed = S.lines[0].start != null;
  S.tr = new Array(S.lines.length).fill(null);
  const prev = store.data.videos[S.key];
  if (prev && prev.visited) prev.visited.forEach((i) => S.visited.add(i));
  saveHistory();
}

function saveHistory() {
  if (!S || !S.key || !S.lines.length) return;
  const prev = store.data.videos[S.key] || {};
  store.recordVideo(S.key, {
    id: S.videoId, title: S.title, author: S.author, lang: S.lang, n: S.lines.length, source: S.source,
    sample: S.source === 'sample' ? S.lang : undefined, paste: S.source === 'paste' ? S.params.paste : undefined,
    progress: Math.max(prev.progress || 0, S.visited.size / S.lines.length),
    visited: [...S.visited].slice(0, 2000), pos: S.lastPos ?? prev.pos ?? 0,
  });
}

/* ------------------------------------------------------------------ */
function renderFailure(e) {
  const code = e.code || 'error';
  const vid = S.videoId;
  const special = { no_captions: t('noCaptions'), paste_missing: t('lessonMissing'), invalid_video: t('invalidLink'), unavailable: t('videoUnavailable') }[code];
  const useButton = vid && !special;
  const ytUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(vid || '')}`;
  S.view.innerHTML = `<div class="fail">
    ${vid ? `<div class="fail-video"><div class="player-wrap"><iframe src="https://www.youtube.com/embed/${encodeURIComponent(vid)}?rel=0" title="YouTube video" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div></div>` : ''}
    <div class="card fail-card">
      ${useButton ? `
        <div class="fail-emoji">🌴</div>
        <h2>${t('blockedTitle')}</h2>
        <p class="muted">${t('blockedExplain')}</p>
        <ol class="fail-steps">
          <li>${isOpera() ? t('failStep1Opera') : t('failStep1')}<div class="bm-inline">${buttonLinkHTML()}<a class="link small" href="#/button?v=${encodeURIComponent(vid)}">${t('setupHelp')}</a></div></li>
          <li>${t('failStep2')}<div><a class="btn btn-primary btn-sm" target="_blank" rel="noopener" href="${ytUrl}">${icon('external', 14)} ${t('openOnYouTube')}</a></div></li>
          <li>${t('failStep3')}</li>
        </ol>
        <div class="fail-alt"><span class="muted small">${t('orPaste')}</span>
          <button class="btn btn-ghost btn-sm" id="failPaste">${icon('text', 16)} ${t('pasteTranscriptBtn')}</button></div>
        <details class="howto"><summary>${icon('help', 16)} ${t('howCopyTitle')}</summary><ol><li>${t('howCopy1')}</li><li>${t('howCopy2')}</li><li>${t('howCopy3')}</li><li>${t('howCopy4')}</li></ol></details>
      ` : `
        <div class="fail-emoji">📝</div>
        <h2>${t('noTranscriptTitle')}</h2>
        <p class="muted">${special || `${t('transcriptError')} (${esc(e.message || code)})`}</p>
        <div class="btn-col">
          ${vid ? `<button class="btn btn-primary" id="failPaste">${icon('text', 16)} ${t('pasteTranscriptBtn')}</button>` : ''}
          <button class="btn btn-ghost" id="failSample">${t('trySample')}</button>
          <a class="btn btn-ghost" href="#/">${t('backHome')}</a>
        </div>`}
    </div></div>`;
  bindButtonLinks(S.view);
  const fp = $('#failPaste'); if (fp) fp.onclick = () => openPasteDialog({ videoId: vid });
  const fs = $('#failSample'); if (fs) fs.onclick = () => go('study?sample=' + (store.data.targetLangs.find((l) => SAMPLES[l]) || 'es'));
}

/* ------------------------------------------------------------------ */
const DISPLAY = [['both', 'dispBoth'], ['orig', 'dispOrig'], ['tr', 'dispTr'], ['blur', 'dispBlur']];

function renderLayout() {
  const hasVideo = !!S.videoId;
  S.view.innerHTML = `<div class="study">
    <div class="study-head">
      <div class="study-titles">
        <h1 class="study-title" dir="auto">${esc(S.title)}</h1>
        <div class="study-meta" id="studyMeta"></div>
      </div>
      <div class="study-head-actions" id="headActions"></div>
    </div>
    <div class="study-grid">
      <div class="study-left">
        <div class="player-wrap ${hasVideo ? '' : 'tts-wrap'}" id="playerWrap">${hasVideo ? '<div id="ytPlayer"></div>' : ttsPanel()}</div>
        <div class="live-cap mode-${S.display}" id="liveCap" aria-live="polite"><p class="lc-orig" lang="${S.lang}" dir="auto"></p><p class="lc-tr" lang="${S.native}" dir="auto"></p></div>
        <div class="controls" id="controls"></div>
        <div class="seg" id="displaySeg" role="group"></div>
        <p class="muted small kbd-tip" id="kbdTip"></p>
      </div>
      <div class="study-right card">
        <div class="tabs" role="tablist" id="tabs"></div>
        <div class="tab-panel transcript mode-${S.display}" data-panel="transcript" id="transcript" lang="${S.lang}" ${isRTL(S.lang) ? 'dir="rtl"' : ''}></div>
        <div class="tab-panel" data-panel="quiz" id="quizPanel" hidden></div>
        <div class="tab-panel" data-panel="speaking" id="speakPanel" hidden></div>
        <div class="tab-panel" data-panel="dictation" id="dictPanel" hidden></div>
        <div class="tab-panel" data-panel="words" id="wordsPanel" hidden></div>
      </div>
    </div></div>`;
  renderChromeText();
  renderTranscript();
  bindLayout();
}

function ttsPanel() {
  return `<div class="tts-panel"><div class="tts-badge">${icon('volume', 16)} ${t('readAloud')}</div>
    <button class="tts-play" id="ttsPlay" aria-label="${t('play')}">${icon('play', 34)}</button>
    <p class="muted small">${canSpeak() ? t('ttsInfo') : t('ttsUnsupported')}</p></div>`;
}

/** All translatable chrome; re-rendered when the interface language changes. */
function renderChromeText() {
  if (!S || S.destroyed) return;
  const trackSel = S.tracks.length > 1
    ? `<button class="pill pill-sm" id="trackBtn">${icon('text', 14)} ${t('subtitles')}: ${esc(langName(S.lang))}${S.kind === 'asr' ? ' (' + t('auto') + ')' : ''} ${icon('chevron', 12)}</button>` : '';
  $('#studyMeta').innerHTML = `${S.author ? `<span>${esc(S.author)}</span><span class="dot">·</span>` : ''}
    ${SCRIPT_FOR_LANG[S.lang] ? `<a class="pill pill-sm" href="#/scripts?s=${SCRIPT_FOR_LANG[S.lang][0]}">${icon('alpha', 14)} ${t('learnScript')}</a>` : ''}<span class="badge badge-accent"><button class="link-btn inline" id="srcLang" title="${t('changeVideoLang')}">${esc(langName(S.lang))}</button> → <button class="link-btn inline" id="nativeInline">${esc(langName(S.native))} ${icon('chevron', 12)}</button></span>${trackSel}`;
  $('#headActions').innerHTML = `<button class="btn btn-ghost btn-sm" id="dlBtn" title="${t('downloadTranscript')}">${icon('download', 16)}<span class="hide-sm"> ${t('download')}</span></button>
    ${S.videoId && S.source === 'youtube' ? `<button class="btn btn-ghost btn-sm" id="pasteOwn" title="${t('pasteTranscriptBtn')}">${icon('text', 16)}<span class="hide-sm"> ${t('ownTranscript')}</span></button>` : ''}`;
  $('#controls').innerHTML = `
    <div class="ctrl-group">
      <button class="icon-btn" data-c="prev" title="${t('prevLine')} (←)">${icon('prev')}</button>
      <button class="icon-btn icon-btn-lg primary" data-c="play" title="${t('play')} (Space)">${icon(S.playing || S.ttsPlaying ? 'pause' : 'play')}</button>
      <button class="icon-btn" data-c="repeat" title="${t('repeatLine')} (R)">${icon('replay')}</button>
      <button class="icon-btn" data-c="next" title="${t('nextLine')} (→)">${icon('next')}</button>
    </div>
    <div class="ctrl-group">
      <label class="speed" title="${t('speed')}"><select id="speedSel" aria-label="${t('speed')}">${[0.5, 0.75, 0.9, 1, 1.25].map((r) => `<option value="${r}" ${r === S.rate ? 'selected' : ''}>${r}×</option>`).join('')}</select></label>
      <button class="toggle ${S.loop ? 'on' : ''}" data-c="loop" title="${t('loopTip')} (L)">${icon('repeat', 16)} ${t('loop')}</button>
      <button class="toggle ${S.autoPause ? 'on' : ''}" data-c="autopause" title="${t('autoPauseTip')} (P)">${icon('pausebar', 16)} ${t('autoPause')}</button>
    </div>`;
  $('#displaySeg').innerHTML = DISPLAY.map(([k, label]) => `<button class="${S.display === k ? 'active' : ''}" data-mode="${k}">${t(label)}</button>`).join('');
  $('#kbdTip').innerHTML = `${icon('keyboard', 14)} ${t('shortcutsTip')}`;
  $('#tabs').innerHTML = [['transcript', 'list', 'tabTranscript'], ['speaking', 'mic', 'tabSpeaking'], ['quiz', 'star', 'tabQuiz'], ['dictation', 'headphones', 'tabDictation'], ['words', 'bookmark', 'tabWords']]
    .map(([k, ic, l]) => `<button role="tab" class="tab ${S.tab === k ? 'active' : ''}" data-tab="${k}" aria-selected="${S.tab === k}">${icon(ic, 16)} <span>${t(l)}</span></button>`).join('');
  const tp = $('#ttsPlay'); if (tp) tp.setAttribute('aria-label', t('play'));
  if (S.tab === 'quiz' && !S.quizRunning) renderQuizStart();
  if (S.tab === 'words') renderWords();
}

function lineHTML(l, i) {
  const toks = tokenize(l.text, S.lang).map((tk) => (tk.word ? `<span class="w" data-w="${esc(tk.text)}">${esc(tk.text)}</span>` : esc(tk.text))).join('');
  return `<div class="line ${S.visited.has(i) ? 'seen' : ''}" data-i="${i}">
    ${S.timed ? `<button class="line-time" tabindex="-1">${fmtTime(l.start)}</button>` : `<span class="line-num">${i + 1}</span>`}
    <div class="line-body"><p class="line-orig" dir="auto">${toks}</p><p class="line-tr" lang="${S.native}" dir="auto">${S.tr[i] != null ? esc(S.tr[i]) : '<span class="tr-pending"></span>'}</p></div>
    <div class="line-actions"><button class="icon-btn line-speak" data-act="speak" aria-label="${t('listen')}" title="${t('listen')}" tabindex="-1">${icon('volume', 16)}</button>
    ${S.lang !== S.native ? `<button class="icon-btn line-speak" data-act="edit" aria-label="${t('fixTranslation')}" title="${t('fixTranslation')}" tabindex="-1">${icon('pencil', 15)}</button>` : ''}</div></div>`;
}

function renderTranscript() {
  const box = $('#transcript');
  setTimeout(renderTrTools, 0);
  const sameLang = S.lang === S.native;
  box.innerHTML = `${sameLang ? `<div class="notice">${icon('globe', 16)} ${t('sameLanguage')}</div>` : `<div class="tr-tools" id="trTools"></div>`}
    ${S.videoId && !S.timed ? `<div class="notice">${t('noTimestamps')}</div>` : ''}
    ${S.spoken && S.spoken !== S.lang ? `<div class="notice warn">${icon('globe', 16)} <span>${t('wrongSubLang', { sub: esc(langName(S.lang)), spoken: esc(langName(S.spoken)) })}</span></div>` : ''}
    <div class="lines">${S.lines.map(lineHTML).join('')}</div><div class="tr-status" id="trStatus"></div>`;
}

/* ------------------------------------------------------------------ */
function bindLayout() {
  const v = S.view;
  v.addEventListener('click', (e) => {
    const el = e.target;
    if (el.closest('#nativeInline')) return chooseNative();
    if (el.closest('#srcLang')) return chooseSource();
    if (el.closest('#trackBtn')) return chooseTrack();
    if (el.closest('#dlBtn')) return downloadTranscript();
    if (el.closest('#pasteOwn')) return openPasteDialog({ videoId: S.videoId, title: S.title, lang: S.lang });
    if (el.closest('#ttsPlay')) return togglePlay();
    const c = el.closest('[data-c]');
    if (c) return control(c.dataset.c);
    const mode = el.closest('[data-mode]');
    if (mode) return setDisplay(mode.dataset.mode);
    const tab = el.closest('[data-tab]');
    if (tab) return setTab(tab.dataset.tab);
    const w = el.closest('.w');
    if (w) { e.stopPropagation(); const ln = w.closest('[data-i]'); return openWordPop(w, w.dataset.w, ln ? +ln.dataset.i : S.active); }
    const ed = el.closest('[data-act="edit"]');
    if (ed) { const i = +ed.closest('.line').dataset.i; return editTranslation(i); }
    if (el.closest('#aiTrBtn')) return improveWithAI();
    const sp = el.closest('[data-act="speak"]');
    if (sp) { const i = +sp.closest('.line').dataset.i; return speakLine(i); }
    const line = el.closest('.line');
    if (line && el.closest('#transcript')) {
      if (el.closest('.line-tr') && S.display === 'blur') { line.classList.toggle('reveal'); return; }
      return jumpTo(+line.dataset.i);
    }
  });
  v.addEventListener('change', (e) => { if (e.target.id === 'speedSel') setRate(+e.target.value); });
  const tr = $('#transcript');
  const mark = () => { if (S) S.lastUserScroll = Date.now(); };
  S.markScroll = mark;
  tr.addEventListener('wheel', mark, { passive: true });
  tr.addEventListener('touchmove', mark, { passive: true });
  window.addEventListener('touchmove', mark, { passive: true });
}

function setRate(r) {
  S.rate = r;
  try { S.player && S.ready && S.player.setPlaybackRate(r); } catch { /* */ }
}

function control(c) {
  if (c === 'play') togglePlay();
  else if (c === 'prev') jumpTo(Math.max(0, (S.active < 0 ? 0 : S.active) - 1));
  else if (c === 'next') jumpTo(Math.min(S.lines.length - 1, S.active + 1));
  else if (c === 'repeat') jumpTo(Math.max(0, S.active));
  else if (c === 'loop') {
    S.loop = !S.loop; S.loopIndex = S.loop ? Math.max(0, S.active) : null;
    toast(S.loop ? t('loopOn') : t('loopOff'));
    renderChromeText();
  } else if (c === 'autopause') {
    S.autoPause = !S.autoPause; store.data.prefs.autoPause = S.autoPause; store.save();
    toast(S.autoPause ? t('autoPauseOn') : t('autoPauseOff'));
    renderChromeText();
  }
}

function setDisplay(mode) {
  S.display = mode; store.data.prefs.display = mode; store.save();
  const tr = $('#transcript');
  tr.className = tr.className.replace(/mode-\w+/, 'mode-' + mode);
  const cap = $('#liveCap'); cap.className = cap.className.replace(/\s?mode-\w+/g, '') + ' mode-' + mode;
  $$('#displaySeg button').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
}

function setTab(tab) {
  S.tab = tab;
  $$('#tabs .tab').forEach((b) => { b.classList.toggle('active', b.dataset.tab === tab); b.setAttribute('aria-selected', b.dataset.tab === tab); });
  $$('.tab-panel').forEach((p) => { p.hidden = p.dataset.panel !== tab; });
  if (tab === 'quiz' && !S.quizRunning) renderQuizStart();
  if (tab === 'dictation') renderDictation();
  if (tab === 'speaking') renderSpeakingTab();
  if (tab === 'words') renderWords();
  if (tab === 'transcript' && S.active >= 0) scrollToActive(true);
}

function onKey(e) {
  if (!S || S.destroyed) return;
  if (e.target.closest('input, textarea, select, [contenteditable]') || $('.modal-backdrop')) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (S.tab === 'quiz' && /^[1-4]$|^Enter$/.test(e.key)) return;
  const k = e.key;
  if (k === ' ' || k === 'k') { e.preventDefault(); togglePlay(); }
  else if (k === 'ArrowLeft') { e.preventDefault(); control('prev'); }
  else if (k === 'ArrowRight') { e.preventDefault(); control('next'); }
  else if (k === 'r' || k === 'R') control('repeat');
  else if (k === 'l' || k === 'L') control('loop');
  else if (k === 'p' || k === 'P') control('autopause');
  else if (k === 't' || k === 'T') { const order = DISPLAY.map((d) => d[0]); setDisplay(order[(order.indexOf(S.display) + 1) % order.length]); }
  else if (k === 'Escape') closeWordPop();
}

/* ------------------------------------------------------------------ */
/* Player: YouTube or text-to-speech                                    */
/* ------------------------------------------------------------------ */
let ytPromise = null;
function loadYT() {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (ytPromise) return ytPromise;
  ytPromise = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev && prev(); resolve(window.YT); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { ytPromise = null; reject(new Error('YouTube player failed to load')); };
    document.head.appendChild(s);
  });
  return ytPromise;
}

function setupPlayer() {
  const me = S;
  if (!S.videoId) return;
  const prev = store.data.videos[S.key];
  const start = prev && prev.pos > 5 && (prev.progress || 0) < 0.95 ? Math.floor(prev.pos) : 0;
  loadYT().then((YT) => {
    if (me.destroyed) return;
    me.player = new YT.Player('ytPlayer', {
      videoId: me.videoId,
      playerVars: { rel: 0, playsinline: 1, modestbranding: 1, cc_load_policy: 0, start, iv_load_policy: 3 },
      events: {
        onReady: () => { me.ready = true; try { me.player.setPlaybackRate(me.rate); } catch { /* */ } },
        onStateChange: (ev) => {
          me.playing = ev.data === 1;
          const pb = $('[data-c="play"]'); if (pb) pb.innerHTML = icon(me.playing ? 'pause' : 'play');
        },
      },
    });
    me.timer = setInterval(poll, 200);
  }).catch(() => toast(t('playerError'), { type: 'error' }));
}

function findLine(tm) {
  const L = S.lines; let lo = 0; let hi = L.length - 1; let ans = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (L[mid].start <= tm + 0.05) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
  return ans;
}

function poll() {
  const p = S && S.player;
  if (!p || !S.ready || typeof p.getCurrentTime !== 'function') return;
  let tm = 0;
  try { tm = p.getCurrentTime(); } catch { return; }
  S.lastPos = tm;
  if (S.clipEnd != null && tm >= S.clipEnd) { p.pauseVideo(); S.clipEnd = null; }
  if (S.timed) {
    if (S.loop && S.loopIndex != null) {
      const L = S.lines[S.loopIndex];
      if (S.playing && (tm >= L.end - 0.05 || tm < L.start - 1)) p.seekTo(L.start, true);
    } else if (S.autoPause && S.playing && S.active >= 0 && S.apDone !== S.active && S.clipEnd == null) {
      const L = S.lines[S.active];
      if (tm >= L.end - 0.15) { p.pauseVideo(); S.apDone = S.active; }
    }
    const i = findLine(tm);
    if (i !== S.active && i >= 0) setActive(i);
  }
  if (S.playing) {
    S.playAcc += 0.2;
    if (S.playAcc >= 60) { S.playAcc -= 60; store.data.stats.minutes++; store.addXP(S.lang, 2); }
    if (Date.now() - S.lastPosSave > 10000) { S.lastPosSave = Date.now(); saveHistory(); }
  }
}

function setActive(i) {
  if (i === S.active) return;
  const prev = $(`#transcript .line[data-i="${S.active}"]`);
  if (prev) prev.classList.remove('active');
  S.active = i;
  const el = $(`#transcript .line[data-i="${i}"]`);
  if (el) { el.classList.add('active', 'seen'); }
  S.visited.add(i);
  updateLiveCap();
  scrollToActive(false);
  checkCompletion();
}

function updateLiveCap() {
  const l = S.lines[S.active]; if (!l) return;
  const cap = $('#liveCap'); if (!cap) return;
  cap.classList.add('show');
  $('.lc-orig', cap).innerHTML = tokenize(l.text, S.lang).map((tk) => (tk.word ? `<span class="w" data-w="${esc(tk.text)}">${esc(tk.text)}</span>` : esc(tk.text))).join('');
  $('.lc-tr', cap).textContent = S.tr[S.active] || '';
}

function scrollToActive(force) {
  if (S.tab !== 'transcript') return;
  if (!force && Date.now() - S.lastUserScroll < 4000) return;
  const box = $('#transcript'); const el = $(`#transcript .line[data-i="${S.active}"]`);
  if (!box || !el) return;
  if (box.scrollHeight > box.clientHeight + 4) {
    const top = el.offsetTop - box.offsetTop - box.clientHeight / 3;
    box.scrollTo({ top, behavior: 'smooth' });
  } else {
    // Mobile: the page scrolls, not the panel. Keep the active line just below the sticky video.
    const stickyBottom = ($('.study-left')?.getBoundingClientRect().bottom || 0);
    const r = el.getBoundingClientRect();
    if (r.top < stickyBottom + 8 || r.bottom > window.innerHeight - 90) {
      window.scrollTo({ top: window.scrollY + r.top - stickyBottom - 24, behavior: 'smooth' });
    }
  }
}

function checkCompletion() {
  const ratio = S.visited.size / S.lines.length;
  const rec = store.data.videos[S.key] || {};
  if (ratio >= 0.8 && !rec.completed) {
    store.recordVideo(S.key, { completed: true, progress: Math.max(rec.progress || 0, ratio) });
    store.data.stats.videosCompleted++;
    store.addXP(S.lang, 20);
    toast(t('videoCompleted'), { type: 'success', emoji: '🎬' });
  }
}

function togglePlay() {
  if (S.videoId) {
    if (!S.ready) return;
    S.clipEnd = null;
    if (S.playing) S.player.pauseVideo(); else S.player.playVideo();
    return;
  }
  if (S.ttsPlaying) { stopTTS(); return; }
  playTTS(Math.max(0, S.active), true);
}

function jumpTo(i) {
  if (i < 0 || i >= S.lines.length) return;
  closeWordPop();
  S.apDone = -1;
  if (S.loop) S.loopIndex = i;
  if (S.videoId && S.timed && S.ready) {
    S.clipEnd = null;
    S.player.seekTo(S.lines[i].start, true);
    S.player.playVideo();
    setActive(i);
  } else if (!S.videoId) {
    playTTS(i, !S.autoPause);
  } else {
    setActive(i); speakLine(i);
  }
}

/* text-to-speech "player" for lessons without video */
function playTTS(i, continuous) {
  if (!canSpeak()) { toast(t('ttsUnsupported'), { type: 'error' }); return; }
  S.ttsPlaying = true; setActive(i); updateTTSButtons();
  speak(S.lines[i].text, S.lang, {
    rate: S.rate * (store.data.prefs.ttsRate || 0.9),
    onend: () => {
      if (!S || S.destroyed || !S.ttsPlaying) return;
      if (S.loop) return playTTS(S.loopIndex ?? i, continuous);
      if (continuous && !S.autoPause && i + 1 < S.lines.length) return setTimeout(() => S && S.ttsPlaying && playTTS(i + 1, true), 350);
      S.ttsPlaying = false; updateTTSButtons();
    },
  });
}
function stopTTS() { S.ttsPlaying = false; stopSpeaking(); updateTTSButtons(); }
function updateTTSButtons() {
  const tp = $('#ttsPlay'); if (tp) tp.innerHTML = icon(S.ttsPlaying ? 'pause' : 'play', 34);
  const pb = $('[data-c="play"]'); if (pb) pb.innerHTML = icon(S.ttsPlaying ? 'pause' : 'play');
}

function speakLine(i, slow = false) {
  if (S.videoId && S.timed && S.ready) return playClip(i, slow);
  if (S.player && S.ready) S.player.pauseVideo();
  speak(S.lines[i].text, S.lang, { rate: (slow ? 0.65 : 1) * (store.data.prefs.ttsRate || 0.9) });
}

/** Play just one line of the video (used by quiz, dictation and the speaker buttons). */
function playClip(i, slow = false) {
  if (!S.videoId || !S.timed) { stopSpeaking(); speak(S.lines[i].text, S.lang, { rate: (slow ? 0.65 : 1) * (store.data.prefs.ttsRate || 0.9) }); return; }
  if (!S.ready) return;
  const L = S.lines[i];
  try { S.player.setPlaybackRate(slow ? 0.75 : S.rate); } catch { /* */ }
  S.player.seekTo(Math.max(0, L.start - 0.05), true);
  S.clipEnd = L.end + 0.25;
  S.apDone = i;
  S.player.playVideo();
  if (slow) setTimeout(() => { try { S && S.player && S.player.setPlaybackRate(S.rate); } catch { /* */ } }, ((L.end - L.start) / 0.75) * 1000 + 600);
}

/* ------------------------------------------------------------------ */
/* Translation                                                          */
/* ------------------------------------------------------------------ */
async function translateAll() {
  const me = S;
  const status = () => $('#trStatus');
  if (me.lang === me.native) { me.tr = me.lines.map(() => ''); fillTranslations(); return; }
  const ck = `tr:${me.key}:${me.native}`;
  const cached = cacheGet(ck);
  if (cached && cached.length === me.lines.length) { me.tr = cached; fillTranslations(); return; }
  const texts = me.lines.map((l) => l.text);
  const chunk = 60;
  try {
    for (let i = 0; i < texts.length; i += chunk) {
      const part = await translateTexts(texts.slice(i, i + chunk), me.native, me.lang, { context: true });
      if (me.destroyed || S !== me) return;
      part.forEach((s, k) => { me.tr[i + k] = s; });
      fillTranslations();
    }
    cacheSet(ck, me.tr);
  } catch (e) {
    if (me.destroyed) return;
    console.warn(e);
    const st = status();
    if (st) st.innerHTML = `<div class="notice warn">${icon('globe', 16)} ${e.code === 'quota' ? t('translateQuota') : t('translateFailed')} <button class="link-btn" id="retryTr">${t('retry')}</button></div>`;
    const r = $('#retryTr'); if (r) r.onclick = () => { st.innerHTML = ''; me.trPromise = translateAll(); };
    me.tr = me.tr.map((x) => x ?? '');
    fillTranslations();
  }
}

async function renderTrTools() {
  const el = $('#trTools'); if (!el) return;
  const h = await health();
  if (!el.isConnected) return;
  el.innerHTML = h && h.ai
    ? `<button class="btn btn-ghost btn-sm" id="aiTrBtn">${icon('sparkles', 14)} ${t('betterTranslation')}</button><span class="muted small">${t('betterTranslationSub')}</span>`
    : `<span class="muted small">${icon('pencil', 13)} ${t('fixTranslationHint')}</span>`;
}

function editTranslation(i) {
  const me = S;
  const m = openModal({
    title: t('fixTranslation'),
    content: `<p class="small" lang="${me.lang}" dir="auto"><strong>${esc(me.lines[i].text)}</strong></p>
      <textarea class="input" rows="3" lang="${me.native}" dir="auto">${esc(me.tr[i] || '')}</textarea>
      <p class="muted small">${t('fixTranslationSub')}</p>
      <div class="modal-actions"><button class="btn btn-ghost" data-close>${t('cancel')}</button><button class="btn btn-primary" data-save>${t('save')}</button></div>`,
  });
  $('[data-save]', m.body).onclick = () => {
    const v = $('textarea', m.body).value.trim();
    if (v && v !== me.tr[i]) {
      store.sendFeedback('translation-fix', { lang: me.lang, native: me.native, text: me.lines[i].text, before: me.tr[i], after: v, video: me.key });
      me.tr[i] = v; fillTranslations(); cacheSet(`tr:${me.key}:${me.native}`, me.tr);
      toast(t('thanksFeedback'), { type: 'success' });
    }
    m.close();
  };
}

async function improveWithAI() {
  const me = S; const btn = $('#aiTrBtn'); if (!btn || me.lang === me.native) return;
  btn.disabled = true;
  const label = (n) => { if (btn.isConnected) btn.innerHTML = `${icon('sparkles', 14)} ${t('improving')} ${n}%`; };
  try {
    await me.trPromise;
    const N = me.lines.length; const step = 40;
    for (let s0 = 0; s0 < N; s0 += step) {
      label(Math.round((s0 / N) * 100));
      const res = await aiTranslate({
        lines: me.lines.slice(s0, s0 + step).map((l) => l.text), context: me.lines.slice(Math.max(0, s0 - 6), s0).map((l) => l.text),
        sourceName: langName(me.lang, 'en'), targetName: langName(me.native, 'en'), title: me.title,
      });
      if (me.destroyed || S !== me) return;
      res.translations.forEach((tx, k) => { if (tx) me.tr[s0 + k] = tx; });
      fillTranslations();
    }
    cacheSet(`tr:${me.key}:${me.native}`, me.tr);
    if (btn.isConnected) { btn.innerHTML = `${icon('check', 14)} ${t('improved')}`; }
    toast(t('improved'), { type: 'success' });
  } catch (e) {
    toast(`${t('aiUnavailable')} (${e.message || ''})`, { type: 'error' });
    if (btn.isConnected) { btn.disabled = false; btn.innerHTML = `${icon('sparkles', 14)} ${t('betterTranslation')}`; }
  }
}

function fillTranslations() {
  S.lines.forEach((_, i) => {
    const el = $(`#transcript .line[data-i="${i}"] .line-tr`);
    if (el && S.tr[i] != null) { el.textContent = S.tr[i]; el.lang = S.native; }
  });
  if (S.active >= 0) updateLiveCap();
}

async function onNativeChange() {
  S.native = store.data.nativeLang;
  S.tr = new Array(S.lines.length).fill(null);
  S.keywords = null;
  S.dictation = null; $('#dictPanel').innerHTML = '';
  if (S.speaking) { S.speaking.destroy(); S.speaking = null; $('#speakPanel').innerHTML = ''; if (S.tab === 'speaking') renderSpeakingTab(); }
  if (S.tab === 'dictation') renderDictation();
  $$('#transcript .line-tr').forEach((el) => { el.innerHTML = '<span class="tr-pending"></span>'; });
  renderTranscript();
  const act = $(`#transcript .line[data-i="${S.active}"]`); if (act) act.classList.add('active');
  S.trPromise = translateAll();
}

function chooseNative() {
  pickLanguage({ title: t('translateToTitle'), subtitle: t('translateToSub'), selected: [S.native] }).then((c) => { if (c) setNative(c); });
}

function chooseSource() {
  pickLanguage({ title: t('changeVideoLang'), selected: [S.lang] }).then((c) => {
    if (!c || c === S.lang) return;
    if (S.cacheKey) { const d = cacheGet(S.cacheKey); if (d) { d.language = c; cacheSet(S.cacheKey, d, 40); } }
    if (S.source === 'paste') { const l = loadPasted(S.params.paste); if (l) { l.lang = c; try { localStorage.setItem('tg.paste.' + S.params.paste, JSON.stringify(l)); } catch { /* */ } } }
    if (S.source === 'sample') return;
    rerender();
  });
}

function chooseTrack() {
  const items = S.tracks.map((tr) => `<button class="picker-item ${normalizeLang(tr.lang) === S.lang && tr.kind === S.kind ? 'selected' : ''}" data-lang="${esc(tr.lang)}">
    <span class="pi-native">${esc(langName(tr.lang))}</span><span class="pi-local">${tr.kind === 'asr' ? t('autoGenerated') : esc(tr.name || '')}</span><span class="pi-check">${icon('check', 16)}</span></button>`).join('');
  const m = openModal({ title: t('chooseSubtitles'), content: `<p class="muted small">${t('chooseSubtitlesSub')}</p><div class="picker-list">${items}</div>` });
  m.body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-lang]'); if (!b) return;
    m.close(); go(`study?v=${S.videoId}&lang=${encodeURIComponent(b.dataset.lang)}`);
  });
}

function downloadTranscript() {
  const text = `${S.title}\n${S.videoId ? 'https://youtu.be/' + S.videoId + '\n' : ''}${langName(S.lang)} → ${langName(S.native)}\n\n`
    + S.lines.map((l, i) => `${S.timed ? '[' + fmtTime(l.start) + '] ' : ''}${l.text}${S.tr[i] ? '\n' + S.tr[i] : ''}`).join('\n\n');
  downloadFile((S.title || 'transcript').replace(/[\\/:*?"<>|]+/g, '').slice(0, 60) + '.txt', text);
}

/* ------------------------------------------------------------------ */
/* Word popup                                                           */
/* ------------------------------------------------------------------ */
let pop = null;
function closeWordPop() {
  if (pop) { pop.remove(); pop = null; document.removeEventListener('mousedown', outside, true); }
}
function outside(e) { if (pop && !pop.contains(e.target) && !e.target.closest('.w')) closeWordPop(); }

async function openWordPop(el, surface, lineIndex) {
  closeWordPop();
  if (S.playing && S.player) S.player.pauseVideo();
  if (S.ttsPlaying) stopTTS();
  const me = S;
  const word = normWord(surface, S.lang);
  const saved = !!store.findWord(S.lang, word);
  pop = document.createElement('div');
  pop.className = 'word-pop';
  pop.setAttribute('role', 'dialog');
  pop.innerHTML = `<div class="wp-head"><span class="wp-word" lang="${S.lang}">${esc(surface)}</span>
      <button class="icon-btn" data-speak aria-label="${t('listen')}">${icon('volume', 18)}</button></div>
    <div class="wp-tr" lang="${S.native}">${S.lang === S.native ? '' : `<span class="muted">${t('translating')}</span>`}</div>
    <div class="wp-actions">
      <button class="btn btn-primary btn-sm" data-save ${saved ? 'disabled' : ''}>${saved ? icon('check', 16) + ' ' + t('saved') : icon('plus', 16) + ' ' + t('saveWord')}</button>
      <a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="https://en.wiktionary.org/wiki/${encodeURIComponent(word)}">${t('dictionary')} ${icon('external', 14)}</a>
    </div>`;
  document.body.appendChild(pop);
  const r = el.getBoundingClientRect();
  const w = Math.min(300, window.innerWidth - 24);
  pop.style.width = w + 'px';
  let left = r.left + window.scrollX + r.width / 2 - w / 2;
  left = Math.max(12 + window.scrollX, Math.min(left, window.scrollX + window.innerWidth - w - 12));
  pop.style.left = left + 'px';
  pop.style.top = (r.bottom + window.scrollY + 8) + 'px';
  requestAnimationFrame(() => {
    if (!pop) return;
    const pr = pop.getBoundingClientRect();
    if (pr.bottom > window.innerHeight - 8) pop.style.top = (r.top + window.scrollY - pr.height - 8) + 'px';
  });
  setTimeout(() => document.addEventListener('mousedown', outside, true), 0);
  speak(surface, S.lang, { rate: store.data.prefs.ttsRate || 0.9 });
  store.data.stats.lookups = (store.data.stats.lookups || 0) + 1;

  let tr = '';
  $('[data-speak]', pop).onclick = () => speak(surface, me.lang, { rate: store.data.prefs.ttsRate || 0.9 });
  $('[data-save]', pop).onclick = (e) => {
    const ok = store.addWord({
      word, tr, lang: me.lang, native: me.native, ctx: me.lines[lineIndex]?.text || '', ctxTr: me.tr[lineIndex] || '',
      src: { key: me.key, id: me.videoId, title: me.title, t: me.lines[lineIndex]?.start ?? null },
    });
    if (ok) { e.currentTarget.innerHTML = icon('check', 16) + ' ' + t('saved'); e.currentTarget.disabled = true; toast(t('wordSaved'), { type: 'success' }); }
  };
  if (me.lang === me.native) return;
  try {
    tr = await translateWord(surface, me.lang, me.native);
    if (pop && !me.destroyed) $('.wp-tr', pop).textContent = tr || '—';
  } catch {
    if (pop) $('.wp-tr', pop).innerHTML = `<span class="muted">${t('translateFailed')}</span>`;
  }
}

/* ------------------------------------------------------------------ */
/* Quiz tab                                                             */
/* ------------------------------------------------------------------ */
async function renderQuizStart() {
  const box = $('#quizPanel'); if (!box) return;
  const best = store.data.videos[S.key]?.quizBest;
  box.innerHTML = `<div class="quiz-start">
    <div class="big-emoji">📝</div>
    <h3>${t('quizTitle')}</h3>
    <p class="muted">${t('quizDesc')}</p>
    <div class="btn-col narrow">
      <button class="btn btn-primary btn-lg" data-quiz>${t('startQuiz')}</button>
      <button class="btn btn-soft" data-ai hidden>${icon('sparkles', 16)} ${t('aiQuiz')}</button>
    </div>
    ${best != null ? `<p class="muted small">${t('bestScore')}: ${best}%</p>` : ''}
  </div>`;
  $('[data-quiz]', box).onclick = () => startQuiz(false);
  const h = await health();
  const aiBtn = $('[data-ai]', box);
  if (h && h.ai && aiBtn) { aiBtn.hidden = false; aiBtn.onclick = () => startQuiz(true); }
}

async function startQuiz(ai) {
  const me = S; const box = $('#quizPanel');
  me.quizRunning = true;
  box.innerHTML = `<div class="study-loading"><div class="spinner"></div><p class="muted">${t('preparingQuiz')}</p></div>`;
  try {
    await me.trPromise;
    let qs;
    if (ai) {
      const transcript = me.lines.map((l) => l.text).join(usesSpaces(me.lang) ? ' ' : '');
      const res = await aiQuestions({
        transcript, lang: me.lang, native: me.native, level: store.data.level, count: 6,
        languageName: langName(me.lang, 'en'), nativeName: langName(me.native, 'en'),
      });
      qs = (res.questions || []).map((q) => ({ type: 'ai', question: q.question, question_native: q.question_native, options: q.options, answer: q.options[q.answer], explanation: q.explanation }));
    } else {
      qs = await buildQuiz({ lines: me.lines, tr: me.tr.map((x) => x || ''), lang: me.lang, native: me.native, level: store.data.level, hasAudio: !!me.videoId && me.timed || canSpeak() });
    }
    if (me.destroyed) return;
    if (!qs || qs.length < 3) { box.innerHTML = `<div class="empty"><p class="muted">${t('quizTooShort')}</p></div>`; me.quizRunning = false; return; }
    me.quizCleanup && me.quizCleanup();
    me.quizCleanup = runQuiz(box, qs, {
      lang: me.lang, native: me.native, lines: me.lines, tr: me.tr,
      src: { key: me.key, id: me.videoId, title: me.title },
      playLine: (i) => playClip(i),
      onRetry: () => startQuiz(ai),
      onFinish: ({ pct }) => {
        const prev = store.data.videos[me.key]?.quizBest || 0;
        store.recordVideo(me.key, { quizBest: Math.max(prev, pct) });
        me.quizRunning = false;
      },
    });
  } catch (e) {
    console.warn(e);
    me.quizRunning = false;
    if (!me.destroyed) box.innerHTML = `<div class="empty"><p class="muted">${t('quizError')} (${esc(e.message || '')})</p><button class="btn btn-ghost" data-back>${t('retry')}</button></div>`;
    const b = $('[data-back]', box); if (b) b.onclick = () => renderQuizStart();
  }
}

/* ------------------------------------------------------------------ */
/* Dictation tab                                                        */
/* ------------------------------------------------------------------ */
function renderDictation() {
  const box = $('#dictPanel'); if (!box) return;
  if (S.dictation) return;
  S.dictation = runDictation(box, {
    lines: S.lines, tr: S.tr, lang: S.lang, native: S.native,
    startIndex: Math.max(0, S.active),
    playLine: (i, slow) => { setActive(i); speakLine(i, slow); },
  });
}

/* ------------------------------------------------------------------ */
/* Speaking tab                                                         */
/* ------------------------------------------------------------------ */
function renderSpeakingTab() {
  const box = $('#speakPanel'); if (!box || S.speaking) return;
  S.speaking = runSpeaking(box, {
    lines: S.lines, tr: S.tr, lang: S.lang, native: S.native, title: S.title,
    startIndex: Math.max(0, S.active),
    playLine: (i, slow) => { setActive(i); speakLine(i, slow); },
  });
}

/* ------------------------------------------------------------------ */
/* Words tab                                                            */
/* ------------------------------------------------------------------ */
async function renderWords() {
  const box = $('#wordsPanel'); if (!box) return;
  const me = S;
  if (!me.keywords) {
    box.innerHTML = `<div class="study-loading"><div class="spinner"></div></div>`;
    const kws = pickKeywords(me.lines, me.lang, 20, () => 0.5);
    let trs = [];
    if (me.lang !== me.native) { try { trs = await translateTexts(kws.map((k) => k.surface || k.word), me.native, me.lang); } catch { trs = []; } }
    if (me.destroyed) return;
    me.keywords = kws.map((k, i) => ({ ...k, tr: trs[i] || '' }));
  }
  const savedHere = store.data.vocab.filter((v) => v.src && v.src.key === me.key);
  box.innerHTML = `<div class="words-panel">
    <div class="section-head"><h3>${t('keyWords')}</h3><span class="muted small">${t('keyWordsSub')}</span></div>
    <div class="kw-list">${me.keywords.map((k, i) => {
      const saved = !!store.findWord(me.lang, k.word);
      return `<div class="kw"><button class="icon-btn" data-sp="${i}" aria-label="${t('listen')}">${icon('volume', 16)}</button>
        <div class="kw-text"><span class="kw-word" lang="${me.lang}">${esc(k.surface || k.word)}</span><span class="kw-tr" lang="${me.native}">${esc(k.tr)}</span></div>
        <button class="btn btn-sm ${saved ? 'btn-ghost' : 'btn-soft'}" data-add="${i}" ${saved ? 'disabled' : ''}>${saved ? icon('check', 14) : icon('plus', 14)}</button></div>`;
    }).join('')}</div>
    <div class="section-head"><h3>${t('savedFromVideo')} (${savedHere.length})</h3>${savedHere.length ? `<a class="link" href="#/review">${t('reviewNow')} ${icon('chevronRight', 14)}</a>` : ''}</div>
    ${savedHere.length ? `<div class="kw-list">${savedHere.map((v) => `<div class="kw"><div class="kw-text"><span class="kw-word" lang="${v.lang}">${esc(v.word)}</span><span class="kw-tr">${esc(v.tr)}</span></div></div>`).join('')}</div>` : `<p class="muted small">${t('savedHint')}</p>`}
  </div>`;
  box.onclick = (e) => {
    const sp = e.target.closest('[data-sp]');
    if (sp) { speak(me.keywords[+sp.dataset.sp].surface, me.lang, { rate: store.data.prefs.ttsRate || 0.9 }); return; }
    const add = e.target.closest('[data-add]');
    if (add) {
      const k = me.keywords[+add.dataset.add];
      store.addWord({ word: k.word, tr: k.tr, lang: me.lang, native: me.native, ctx: me.lines[k.line]?.text || '', ctxTr: me.tr[k.line] || '', src: { key: me.key, id: me.videoId, title: me.title, t: me.lines[k.line]?.start ?? null } });
      renderWords();
    }
  };
}
