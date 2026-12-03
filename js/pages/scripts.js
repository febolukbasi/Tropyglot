// Writing-system trainer: charts, practice drills, writing pad, mastery tracking.
import { store } from '../store.js';
import { t, uiLang } from '../i18n.js';
import { $, $$, esc, icon, toast, openModal, shuffle, ring } from '../ui.js';
import { langName } from '../languages.js';
import { speak, hasVoice, translateTexts, cacheGet, cacheSet } from '../services.js';
import { SCRIPTS, SCRIPT_FOR_LANG, allItems } from '../scripts-data.js';
import { looseKey } from '../transcript.js';
import { rerender } from '../shell.js';

const state = { script: null, groups: {}, tab: 'chart', mode: 'read', count: 15 };

/* ---------- mastery ---------- */
const mastery = (sid) => (store.data.scripts ||= {})[sid] ||= {};
const levelOf = (sid, c) => Math.min(5, (mastery(sid)[c] || {}).s || 0);
function record(sid, c, ok) {
  const m = mastery(sid); const e = (m[c] ||= { s: 0, n: 0, ok: 0 });
  e.n++; e.t = Date.now();
  if (ok) { e.ok++; e.s = Math.min(8, e.s + 1); } else e.s = Math.max(0, e.s - 2);
  store.save();
}
function scriptProgress(sc) {
  const items = allItems(sc);
  const learned = items.filter((it) => levelOf(sc.id, it.c) >= 3).length;
  return { learned, total: items.length };
}

/* ---------- meanings in the learner's language ---------- */
async function meanings(sc) {
  const native = store.data.nativeLang;
  if (!sc.meaning || native === 'en') return {};
  const key = `mean:${sc.id}:${native}`;
  const cached = cacheGet(key); if (cached) return cached;
  const items = allItems(sc);
  try {
    const tr = await translateTexts(items.map((it) => it.n), native, 'en', { allowSlow: false });
    const map = {}; items.forEach((it, i) => { if (tr[i]) map[it.c] = tr[i]; });
    cacheSet(key, map, 40); return map;
  } catch { return {}; }
}
/** Script description and group names in the interface language. */
async function uiTexts(sc) {
  const ui = uiLang();
  const src = [sc.desc, ...sc.groups.map((g) => g.name)];
  if (ui === 'en') return src;
  const key = `ui:${sc.id}:${ui}`;
  const cached = cacheGet(key); if (cached && cached.length === src.length) return cached;
  try {
    const tr = await translateTexts(src, ui, 'en', { allowSlow: false });
    const out = src.map((x, i) => tr[i] || x);
    cacheSet(key, out, 40); return out;
  } catch { return src; }
}

const answerOf = (sc, it, mode, mean) => {
  if (mode === 'meaning') return mean[it.c] || it.n;
  if (mode === 'read' && sc.id === 'kanji') return (it.kun || it.on).split('・')[0].replace(/[()]/g, '');
  if (mode === 'read' && sc.pinyin) return it.pinyin;
  return it.r;
};

/* ------------------------------------------------------------------ */
export async function scripts(view, params) {
  const d = store.data;
  const recommended = [...new Set(d.targetLangs.flatMap((l) => SCRIPT_FOR_LANG[l] || []))];
  if (params.s && SCRIPTS[params.s]) state.script = params.s;
  if (!state.script || !SCRIPTS[state.script]) state.script = recommended[0] || 'hiragana';
  const sc = SCRIPTS[state.script];
  if (!state.groups[sc.id]) state.groups[sc.id] = [sc.groups[0].id];
  const order = [...recommended, ...Object.keys(SCRIPTS).filter((k) => !recommended.includes(k))];
  const prog = scriptProgress(sc);
  const selected = state.groups[sc.id];

  view.innerHTML = `<div class="page-head"><h1>${t('scriptsTitle')}</h1><p class="muted">${t('scriptsSub')}</p></div>
    <div class="chips script-chips">${order.map((k) => `<button class="chip ${k === sc.id ? 'active' : ''}" data-script="${k}">${recommended.includes(k) ? '★ ' : ''}<span lang="${SCRIPTS[k].lang}">${esc(SCRIPTS[k].native)}</span> · ${esc(SCRIPTS[k].name)}</button>`).join('')}</div>
    <section class="card script-hero">
      <div class="result-ring">${ring(prog.learned / prog.total, 84, 8)}<span class="small-ring-txt">${prog.learned}/${prog.total}</span></div>
      <div><h2><span lang="${sc.lang}">${esc(sc.native)}</span> · ${esc(sc.name)}</h2><p class="muted small">${esc(sc.desc)}</p>
        <p class="muted small">${t('usedFor')}: ${Object.entries(SCRIPT_FOR_LANG).filter(([, v]) => v.includes(sc.id)).map(([l]) => esc(langName(l))).join(', ')}</p></div>
    </section>
    <div class="filters">
      <div class="chips" id="groupChips">${sc.groups.map((g) => `<button class="chip ${selected.includes(g.id) ? 'active' : ''}" data-group="${g.id}">${esc(g.name)} <span class="muted small">${g.items.length}</span></button>`).join('')}
        <button class="chip" data-allgroups>${t('all')}</button></div>
      <div class="seg" id="scriptTabs">${[['chart', 'tabChart'], ['practice', 'tabPractice'], ['write', 'tabWrite']].map(([k, l]) => `<button class="${state.tab === k ? 'active' : ''}" data-tab="${k}">${t(l)}</button>`).join('')}</div>
    </div>
    <div id="scriptBody"></div>`;

  view.onclick = (e) => {
    const s = e.target.closest('[data-script]'); if (s) { state.script = s.dataset.script; location.hash = '#/scripts?s=' + state.script; return; }
    const g = e.target.closest('[data-group]');
    if (g) {
      const arr = state.groups[sc.id]; const id = g.dataset.group;
      state.groups[sc.id] = arr.includes(id) ? (arr.length > 1 ? arr.filter((x) => x !== id) : arr) : [...arr, id];
      rerender(); return;
    }
    if (e.target.closest('[data-allgroups]')) { state.groups[sc.id] = sc.groups.map((x) => x.id); rerender(); return; }
    const tb = e.target.closest('[data-tab]'); if (tb) { state.tab = tb.dataset.tab; rerender(); }
  };

  const items = sc.groups.filter((g2) => selected.includes(g2.id)).flatMap((g2) => g2.items);
  const body = $('#scriptBody');
  uiTexts(sc).then(([desc, ...names]) => {
    if (!view.isConnected) return;
    const d0 = $('.script-hero .muted.small', view); if (d0) d0.textContent = desc;
    sc.groups.forEach((g2, k) => {
      const chip = view.querySelector(`[data-group="${g2.id}"]`); if (chip && chip.firstChild) chip.firstChild.textContent = names[k] + ' ';
      const h = view.querySelector(`[data-gh="${g2.id}"]`); if (h) h.textContent = names[k];
    });
  });
  if (state.tab === 'chart') renderChart(body, sc);
  else if (state.tab === 'practice') renderPracticeStart(body, sc, items);
  else renderWrite(body, sc, items);
  return () => { try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch { /* */ } };
}

/* ---------- chart ---------- */
async function renderChart(body, sc) {
  const mean = await meanings(sc);
  const sel = state.groups[sc.id];
  const names = await uiTexts(sc);
  body.innerHTML = sc.groups.filter((g) => sel.includes(g.id)).map((g) => `<div class="section-head"><h3 data-gh="${g.id}">${esc(names[sc.groups.indexOf(g) + 1] || g.name)}</h3></div>
    <div class="char-grid ${sc.meaning ? 'wide' : ''}">${g.items.map((it) => {
      const lv = levelOf(sc.id, it.c);
      return `<button class="char-cell lv${lv}" data-c="${esc(it.c)}"><span class="cc-char" lang="${sc.lang}" ${sc.rtl ? 'dir="rtl"' : ''}>${esc(it.c)}</span>
        <span class="cc-r">${esc(sc.pinyin ? it.pinyin : sc.id === 'kanji' ? (mean[it.c] || it.n) : it.r)}</span>${sc.meaning && sc.pinyin ? `<span class="cc-m">${esc(mean[it.c] || it.n)}</span>` : ''}
        <span class="cc-bar"><i style="width:${lv * 20}%"></i></span></button>`;
    }).join('')}</div>`).join('') + `<p class="muted small center">${t('chartTip')}</p>`;
  body.onclick = (e) => {
    const cell = e.target.closest('.char-cell'); if (!cell) return;
    const it = allItems(sc).find((x) => x.c === cell.dataset.c);
    if (it) charDetail(sc, it, mean);
  };
}

function charDetail(sc, it, mean) {
  speak(it.say || it.c, sc.lang, { rate: 0.8 });
  const m = openModal({
    title: it.c,
    content: `<div class="char-detail">
      <div class="cd-big" lang="${sc.lang}">${esc(it.c)}</div>
      <div class="cd-info">
        <div class="cd-r">${esc(sc.pinyin ? it.pinyin : it.r)}</div>
        ${it.n && it.n !== it.r ? `<div class="muted">${esc(mean[it.c] || it.n)}</div>` : ''}
        ${it.on ? `<div class="small"><strong>On:</strong> ${esc(it.on)}${it.kun ? ` · <strong>Kun:</strong> ${esc(it.kun)}` : ''}</div>` : ''}
        ${it.ex ? `<div class="small"><strong>${t('example')}:</strong> <span lang="${sc.lang}">${esc(it.ex)}</span></div>` : ''}
        ${it.alt && it.alt.length ? `<div class="muted small">${t('alsoWritten')}: ${esc(it.alt.join(', '))}</div>` : ''}
        <button class="btn btn-soft btn-sm" data-say>${icon('volume', 15)} ${t('listen')}</button>
      </div></div>
      <div class="write-pad-wrap"></div>`,
  });
  $('[data-say]', m.body).onclick = () => speak(it.say || it.c, sc.lang, { rate: 0.8 });
  writePad($('.write-pad-wrap', m.body), sc, [it], 0, true);
}

/* ---------- practice ---------- */
function modesFor(sc) {
  const modes = [['read', sc.meaning && !sc.pinyin && sc.id !== 'kanji' ? 'modeMeaning' : 'modeRead']];
  if (sc.meaning) modes.splice(0, 1, ['meaning', 'modeMeaning'], ['read', sc.pinyin ? 'modePinyin' : 'modeReading']);
  if (sc.typing) modes.push(['type', 'modeType']);
  modes.push(['reverse', 'modeReverse']);
  if (hasVoice(sc.lang)) modes.push(['listen', 'modeListen']);
  return modes;
}

function renderPracticeStart(body, sc, items) {
  const modes = modesFor(sc);
  if (!modes.some(([k]) => k === state.mode)) state.mode = modes[0][0];
  body.innerHTML = `<div class="card practice-start">
    <div class="big-emoji">✍️</div>
    <h3>${t('practiceTitle', { n: items.length })}</h3>
    <div class="seg wrap-seg" id="modeSeg">${modes.map(([k, l]) => `<button class="${state.mode === k ? 'active' : ''}" data-mode="${k}">${t(l)}</button>`).join('')}</div>
    <p class="muted small">${t('modeHelp_' + state.mode)}</p>
    <div class="btn-row center"><label class="muted small">${t('questions')}: <select class="input select" id="countSel">${[10, 15, 25, 40].map((n) => `<option ${state.count === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <button class="btn btn-primary btn-lg" id="startPractice">${t('startPractice')}</button></div>
    ${!hasVoice(sc.lang) ? `<p class="muted small">${t('noVoiceForLang', { lang: langName(sc.lang) })}</p>` : ''}
  </div>`;
  $('#modeSeg', body).onclick = (e) => { const b = e.target.closest('[data-mode]'); if (b) { state.mode = b.dataset.mode; renderPracticeStart(body, sc, items); } };
  $('#countSel', body).onchange = (e) => { state.count = +e.target.value; };
  $('#startPractice', body).onclick = async () => runPractice(body, sc, items, state.mode, await meanings(sc));
}

function pickWeighted(sc, items, n) {
  const weighted = items.map((it) => ({ it, w: 6 - levelOf(sc.id, it.c) + Math.random() * 2 }));
  weighted.sort((a, b) => b.w - a.w);
  const out = [];
  while (out.length < n) out.push(...shuffle(weighted.slice(0, Math.max(n, 6)).map((x) => x.it)));
  return out.slice(0, n);
}

function runPractice(body, sc, items, mode, mean) {
  const pool = allItems(sc);
  const qs = pickWeighted(sc, items, Math.min(state.count, Math.max(items.length * 2, 6)));
  let i = 0; let score = 0; let answered = false;

  function options(it) {
    const right = answerOf(sc, it, mode === 'listen' || mode === 'reverse' ? 'char' : mode, mean);
    const near = items.length >= 4 ? items : pool;
    const others = shuffle(near.filter((x) => x.c !== it.c)).map((x) => (mode === 'listen' || mode === 'reverse' ? x.c : answerOf(sc, x, mode, mean)))
      .filter((v, k, arr) => v !== right && arr.indexOf(v) === k).slice(0, 3);
    return { right: mode === 'listen' || mode === 'reverse' ? it.c : right, opts: shuffle([mode === 'listen' || mode === 'reverse' ? it.c : right, ...others]) };
  }

  function draw() {
    if (i >= qs.length) return finish();
    answered = false;
    const it = qs[i];
    const { right, opts } = options(it);
    const prompt = mode === 'reverse' ? `<div class="pr-roman">${esc(answerOf(sc, it, sc.meaning ? 'meaning' : 'read', mean))}</div>`
      : mode === 'listen' ? `<button class="btn btn-soft btn-lg" data-say>${icon('headphones', 20)} ${t('playAudio')}</button>`
        : `<div class="pr-char" lang="${sc.lang}">${esc(it.c)}</div>`;
    body.innerHTML = `<div class="card practice">
      <div class="quiz-top"><div class="bar"><div style="width:${(i / qs.length) * 100}%"></div></div><span class="muted small">${i + 1} / ${qs.length}</span></div>
      <div class="pr-prompt">${prompt}</div>
      ${mode === 'type'
    ? `<form class="pr-type" autocomplete="off"><input class="input" id="prInput" placeholder="${t('typeReading')}" autocapitalize="off" spellcheck="false"><button class="btn btn-primary">${t('check')}</button></form>`
    : `<div class="options ${mode === 'listen' || mode === 'reverse' ? 'char-options' : ''}">${opts.map((o, k) => `<button class="option" data-o="${esc(o)}"><span class="opt-key">${k + 1}</span><span ${mode === 'listen' || mode === 'reverse' ? `lang="${sc.lang}" class="opt-char"` : ''}>${esc(o)}</span></button>`).join('')}</div>`}
      <div class="q-feedback" hidden></div>
      <div class="q-next" hidden><button class="btn btn-primary" data-next>${t('next')} ${icon('chevronRight', 16)}</button></div></div>`;
    const sayIt = () => speak(it.say || it.c, sc.lang, { rate: 0.8 });
    if (mode === 'listen') { sayIt(); $('[data-say]', body).onclick = sayIt; }
    $$('.option', body).forEach((b) => { b.onclick = () => grade(it, b.dataset.o === right, b.dataset.o, right, b); });
    const f = $('.pr-type', body);
    if (f) {
      const inp = $('#prInput', body); setTimeout(() => inp.focus(), 30);
      f.onsubmit = (e) => {
        e.preventDefault(); if (answered) { next(); return; }
        const v = inp.value.trim(); if (!v) return;
        const accepted = [it.r, ...(it.alt || [])];
        const ok = accepted.some((a) => looseKey(a, 'en') === looseKey(v, 'en'));
        grade(it, ok, v, it.r);
      };
    }
    $('[data-next]', body).onclick = next;
  }

  function grade(it, ok, given, right, btn) {
    if (answered) return; answered = true;
    record(sc.id, it.c, ok);
    if (ok) { score++; store.addXP(sc.lang, 2); }
    $$('.option', body).forEach((o) => { o.disabled = true; if (o.dataset.o === right) o.classList.add('correct'); });
    if (btn && !ok) btn.classList.add('wrong');
    if (mode !== 'listen' && mode !== 'reverse') speak(it.say || it.c, sc.lang, { rate: 0.8 });
    const fb = $('.q-feedback', body);
    fb.className = 'q-feedback ' + (ok ? 'ok' : 'bad');
    fb.innerHTML = `<strong>${ok ? '✓ ' + t('correct') : '✗ ' + t('notQuite')}</strong>
      <div><span lang="${sc.lang}" class="fb-char">${esc(it.c)}</span> = ${esc(sc.pinyin ? `${it.pinyin} · ${mean[it.c] || it.n}` : it.r)}${it.n && it.n !== it.r && !sc.pinyin ? ` · ${esc(mean[it.c] || it.n)}` : ''}</div>
      ${!ok && mode === 'type' ? `<div class="override-row"><span class="muted small">${t('thinkCorrect')}</span><button class="btn btn-ghost btn-sm" data-override>${icon('check', 14)} ${t('myAnswerCorrect')}</button></div>` : ''}`;
    fb.hidden = false;
    $('.q-next', body).hidden = false;
    const ov = $('[data-override]', fb);
    if (ov) ov.onclick = () => {
      it.alt = [...(it.alt || []), given];
      record(sc.id, it.c, true); score++; store.addXP(sc.lang, 2);
      store.sendFeedback('answer-accepted', { exercise: 'script-' + sc.id, how: 'manual', expected: it.r, given, char: it.c });
      fb.className = 'q-feedback ok'; fb.innerHTML = `<strong>✓ ${t('countedCorrect')}</strong>`;
    };
    $('[data-next]', body).focus();
  }

  function next() { i++; draw(); }

  function onKey(e) {
    if (!body.isConnected) { document.removeEventListener('keydown', onKey); return; }
    if (e.target.matches('input, textarea')) return;
    if (/^[1-4]$/.test(e.key) && !answered) { const b = $$('.option', body)[+e.key - 1]; if (b) b.click(); }
    else if (e.key === 'Enter' && answered) { e.preventDefault(); next(); }
  }
  document.addEventListener('keydown', onKey);

  function finish() {
    document.removeEventListener('keydown', onKey);
    store.bump('scriptPractice');
    const pct = Math.round((score / qs.length) * 100);
    body.innerHTML = `<div class="card quiz-result"><div class="result-ring">${ring(score / qs.length, 110, 9)}<span>${pct}%</span></div>
      <h3>${pct >= 90 ? t('resultPerfect') : pct >= 60 ? t('resultGreat') : t('resultKeepGoing')}</h3>
      <p class="muted">${t('scoreLine', { score, total: qs.length })} · +${score * 2} XP</p>
      <div class="btn-row center"><button class="btn btn-primary" data-again>${icon('replay', 16)} ${t('practiceAgain')}</button><button class="btn btn-ghost" data-chart>${t('tabChart')}</button></div></div>`;
    $('[data-again]', body).onclick = () => runPractice(body, sc, items, mode, mean);
    $('[data-chart]', body).onclick = () => { state.tab = 'chart'; rerender(); };
  }
  draw();
}

/* ---------- writing pad ---------- */
function renderWrite(body, sc, items) {
  body.innerHTML = `<div class="card write-card"><div class="write-pad-wrap"></div><p class="muted small center">${t('writeTip')}</p></div>`;
  writePad($('.write-pad-wrap', body), sc, shuffle(items), 0, false);
}

function writePad(host, sc, list, start, single) {
  let idx = start; let guide = true;
  function draw() {
    const it = list[idx];
    host.innerHTML = `<div class="write-pad">
      <div class="wp-top">${single ? '' : `<button class="icon-btn" data-prev ${idx === 0 ? 'disabled' : ''}>${icon('chevronLeft')}</button>`}
        <div class="wp-label"><span lang="${sc.lang}" class="wp-char">${esc(it.c)}</span> <span class="muted">${esc(sc.pinyin ? it.pinyin : it.r)}</span></div>
        ${single ? '' : `<button class="icon-btn" data-next ${idx >= list.length - 1 ? 'disabled' : ''}>${icon('chevronRight')}</button>`}</div>
      <canvas width="560" height="560" aria-label="${t('writeHere')}"></canvas>
      <div class="btn-row center wrap"><button class="btn btn-ghost btn-sm" data-clear>${t('clear')}</button><button class="btn btn-ghost btn-sm" data-guide>${guide ? t('hideGuide') : t('showGuide')}</button><button class="btn btn-ghost btn-sm" data-say>${icon('volume', 14)}</button>${single ? '' : `<button class="btn btn-soft btn-sm" data-done>${t('wroteIt')} ✓</button>`}</div></div>`;
    const cv = $('canvas', host); const g = cv.getContext('2d');
    const css = getComputedStyle(document.documentElement);
    const paint = () => {
      g.clearRect(0, 0, cv.width, cv.height);
      g.strokeStyle = css.getPropertyValue('--border').trim() || '#ddd'; g.lineWidth = 2; g.setLineDash([10, 10]);
      g.beginPath(); g.moveTo(280, 0); g.lineTo(280, 560); g.moveTo(0, 280); g.lineTo(560, 280); g.stroke(); g.setLineDash([]);
      if (guide) {
        g.fillStyle = css.getPropertyValue('--surface-3').trim() || '#e8e8e1';
        const size = [...it.c].length > 1 ? 360 / Math.min([...it.c].length, 2) : 400;
        g.font = `${size}px ${sc.lang === 'ja' ? '"Hiragino Mincho ProN","Yu Mincho","Noto Serif JP",serif' : 'serif'}`;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText([...it.c].length > 2 ? it.c.slice(0, 2) : it.c, 280, 300);
      }
    };
    paint();
    let drawing = false; let last = null;
    const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * (cv.width / r.width), (e.clientY - r.top) * (cv.height / r.height)]; };
    cv.onpointerdown = (e) => { drawing = true; last = pos(e); cv.setPointerCapture(e.pointerId); };
    cv.onpointermove = (e) => {
      if (!drawing) return; const p = pos(e);
      g.strokeStyle = css.getPropertyValue('--text').trim() || '#111'; g.lineWidth = 16; g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(...last); g.lineTo(...p); g.stroke(); last = p;
    };
    cv.onpointerup = () => { drawing = false; };
    cv.onpointercancel = () => { drawing = false; };
    host.querySelector('[data-clear]').onclick = paint;
    host.querySelector('[data-guide]').onclick = () => { guide = !guide; draw(); };
    host.querySelector('[data-say]').onclick = () => speak(it.say || it.c, sc.lang, { rate: 0.8 });
    const pv = host.querySelector('[data-prev]'); if (pv) pv.onclick = () => { idx--; draw(); };
    const nx = host.querySelector('[data-next]'); if (nx) nx.onclick = () => { idx++; draw(); };
    const dn = host.querySelector('[data-done]');
    if (dn) dn.onclick = () => { store.addXP(sc.lang, 1); toast(t('nice'), { type: 'success' }); if (idx < list.length - 1) { idx++; draw(); } };
  }
  draw();
}
