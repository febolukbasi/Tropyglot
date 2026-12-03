// Dictation (listen & type) with forgiving, language-aware comparison.
import { store } from './store.js';
import { t } from './i18n.js';
import { $, esc, icon, toast } from './ui.js';
import { tokenize, exactKey, looseKey } from './transcript.js';
import { usesSpaces, langName } from './languages.js';
import { health, aiCheck } from './services.js';

function units(text, lang) {
  if (!usesSpaces(lang)) {
    return [...String(text || '')].filter((c) => /[\p{L}\p{N}]/u.test(c)).map((c) => ({ surface: c, exact: exactKey(c, lang), loose: looseKey(c, lang) }));
  }
  return tokenize(String(text || ''), lang).filter((x) => x.word)
    .map((x) => ({ surface: x.text, exact: exactKey(x.text, lang), loose: looseKey(x.text, lang) }))
    .filter((u) => u.loose);
}

/**
 * Word-level comparison. Words that only differ in accents, i/ı, apostrophes or capitals
 * count as "near" (almost full points). Returns { a, status[], acc }.
 */
export function compare(target, typed, lang) {
  const a = units(target, lang); const b = units(typed, lang);
  const n = a.length; const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i].loose === b[j].loose ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const status = new Array(n).fill('miss'); const extra = new Array(m).fill(true);
  let i = 0; let j = 0; let points = 0;
  while (i < n && j < m) {
    if (a[i].loose === b[j].loose) {
      const exact = a[i].exact === b[j].exact;
      status[i] = exact ? 'ok' : 'near'; extra[j] = false; points += exact ? 1 : 0.9; i++; j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++;
  }
  const wrongExtra = extra.filter(Boolean).length;
  const acc = n ? Math.max(0, (points - wrongExtra * 0.25) / n) : 0;
  return { a, status, acc: Math.min(1, acc) };
}

/** Like compare(), but answers the learner marked as correct before count as 100%. */
export function bestCompare(target, typed, lang) {
  const base = compare(target, typed, lang);
  const lt = looseKey(typed, lang);
  if (store.acceptedAnswers(lang, target).some((alt) => looseKey(alt, lang) === lt)) return { ...base, acc: 1, status: base.status.map(() => 'ok') };
  return base;
}

/**
 * ctx: { lines, tr, lang, native, playLine(i, slow), startIndex }
 */
export function runDictation(root, ctx) {
  let i = Math.max(0, Math.min(ctx.startIndex || 0, ctx.lines.length - 1));
  const scored = new Map();
  const sep = usesSpaces(ctx.lang) ? ' ' : '';

  function render() {
    root.innerHTML = `<div class="dict">
      <div class="dict-top"><span class="muted small">${t('lineXofY', { x: i + 1, y: ctx.lines.length })}</span>
        <div class="btn-row"><button class="icon-btn" data-prev aria-label="${t('previous')}" ${i === 0 ? 'disabled' : ''}>${icon('chevronLeft')}</button><button class="icon-btn" data-next aria-label="${t('next')}" ${i >= ctx.lines.length - 1 ? 'disabled' : ''}>${icon('chevronRight')}</button></div></div>
      <div class="dict-play"><button class="btn btn-primary btn-lg" data-play>${icon('headphones')} ${t('playLine')}</button><button class="btn btn-ghost" data-slow>${t('slower')}</button></div>
      <textarea class="input dict-input" rows="3" lang="${ctx.lang}" dir="auto" placeholder="${t('typeWhatYouHear')}" spellcheck="false" autocapitalize="off" autocomplete="off"></textarea>
      <div class="dict-actions">
        <button class="btn btn-ghost btn-sm" data-hint>${t('hint')}</button>
        ${ctx.tr[i] ? `<button class="btn btn-ghost btn-sm" data-showtr>${t('showTranslation')}</button>` : ''}
        <span class="spacer"></span>
        <button class="btn btn-ghost btn-sm" data-reveal>${t('showAnswer')}</button>
        <button class="btn btn-primary" data-check>${t('check')}</button>
      </div>
      <div class="dict-hint muted" hidden></div>
      <div class="dict-result" hidden></div>
      <p class="muted small kbd-tip">${t('dictationTip')}</p>
    </div>`;
    const input = $('.dict-input', root);
    const line = ctx.lines[i];
    $('[data-play]', root).onclick = () => { ctx.playLine(i, false); input.focus(); };
    $('[data-slow]', root).onclick = () => { ctx.playLine(i, true); input.focus(); };
    $('[data-prev]', root).onclick = () => { i--; render(); };
    $('[data-next]', root).onclick = () => { i++; render(); };
    $('[data-hint]', root).onclick = () => {
      const h = $('.dict-hint', root);
      h.textContent = units(line.text, ctx.lang).map((u) => (usesSpaces(ctx.lang) ? u.surface[0] + '…' : '＿')).join(sep);
      h.hidden = false;
    };
    const st = $('[data-showtr]', root);
    if (st) st.onclick = () => { const h = $('.dict-hint', root); h.textContent = ctx.tr[i]; h.lang = ctx.native; h.hidden = false; };
    $('[data-reveal]', root).onclick = () => show(compare(line.text, '', ctx.lang), true, '');
    $('[data-check]', root).onclick = check;
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); check(); }
    });
    setTimeout(() => input.focus({ preventScroll: true }), 30);
  }

  function award(acc) {
    const prev = scored.get(i) || 0;
    const xp = Math.round(acc * 8) - Math.round(prev * 8);
    if (!scored.has(i)) store.bump('dictations');
    if (acc > prev) scored.set(i, acc);
    if (xp > 0) store.addXP(ctx.lang, xp);
  }

  function check() {
    const input = $('.dict-input', root);
    if (!input.value.trim()) { ctx.playLine(i, false); return; }
    const res = bestCompare(ctx.lines[i].text, input.value, ctx.lang);
    show(res, false, input.value);
    award(res.acc);
  }

  function show(res, revealed, typed) {
    const box = $('.dict-result', root);
    const pct = Math.round(res.acc * 100);
    const words = res.a.map((u, k) => `<span class="dw ${revealed ? '' : res.status[k]}">${esc(u.surface)}</span>`).join(sep);
    box.innerHTML = `${revealed ? '' : `<div class="dict-score ${pct >= 90 ? 'ok' : pct >= 60 ? 'mid' : 'bad'}">${pct}%</div>`}
      <div class="dict-answer" lang="${ctx.lang}">${words}</div>
      ${ctx.tr[i] ? `<div class="muted small" lang="${ctx.native}">${esc(ctx.tr[i])}</div>` : ''}
      ${!revealed && pct < 100 ? `<div class="override-row"><span class="muted small">${t('thinkCorrect')}</span>
        <button class="btn btn-ghost btn-sm" data-override>${icon('check', 14)} ${t('myAnswerCorrect')}</button>
        <button class="btn btn-ghost btn-sm" data-aicheck hidden>${icon('sparkles', 14)} ${t('checkWithAI')}</button></div>
        <div class="ai-verdict small" hidden></div>` : ''}
      ${i < ctx.lines.length - 1 ? `<div class="row-end"><button class="btn btn-soft" data-nextline>${t('nextLine')} ${icon('chevronRight', 16)}</button></div>` : ''}`;
    box.hidden = false;
    const nl = $('[data-nextline]', box);
    if (nl) nl.onclick = () => { i++; render(); ctx.playLine(i, false); };
    const ov = $('[data-override]', box);
    if (ov) ov.onclick = () => accept(typed, 'manual');
    const ai = $('[data-aicheck]', box);
    if (ai) {
      health().then((h) => { if (h && h.ai && ai.isConnected) ai.hidden = false; });
      ai.onclick = async () => {
        ai.disabled = true;
        const v = $('.ai-verdict', box); v.hidden = false; v.textContent = t('checking');
        try {
          const r = await aiCheck({ task: t('aiTaskDictation'), expected: ctx.lines[i].text, given: typed, languageName: langName(ctx.lang, 'en'), nativeName: langName(ctx.native, 'en') });
          v.className = 'ai-verdict small ' + (r.correct ? 'ok' : 'bad');
          v.textContent = `${r.correct ? '✓' : '✗'} ${r.explanation}`;
          if (r.correct) accept(typed, 'ai');
        } catch (e) { v.textContent = t('aiUnavailable'); }
      };
    }
  }

  function accept(typed, how) {
    const expected = ctx.lines[i].text;
    store.acceptAnswer(ctx.lang, expected, typed);
    store.sendFeedback('answer-accepted', { exercise: 'dictation', how, lang: ctx.lang, expected, given: typed });
    award(1);
    toast(t('countedCorrect'), { type: 'success' });
    const res = compare(expected, expected, ctx.lang);
    show(res, false, typed);
  }

  render();
  return { setIndex(n) { i = n; render(); } };
}
