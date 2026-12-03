// Quiz generation from a transcript + the interactive quiz runner.
import { store } from './store.js';
import { t } from './i18n.js';
import { $, $$, esc, icon, shuffle, ring } from './ui.js';
import { tokenize, normWord, pickKeywords, looseKey } from './transcript.js';
import { translateTexts, health, aiCheck } from './services.js';
import { usesSpaces, langName } from './languages.js';
import { toast } from './ui.js';

const sameish = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
function distinctOptions(correct, pool, n = 3) {
  const out = [];
  for (const p of shuffle(pool)) {
    if (!p || sameish(p, correct) || out.some((o) => sameish(o, p))) continue;
    out.push(p); if (out.length >= n) break;
  }
  return out.length >= 2 ? shuffle([correct, ...out]) : null;
}

/**
 * Build a varied quiz.
 * lines: [{text, start, end}], tr: translations per line, lang/native codes.
 */
export async function buildQuiz({ lines, tr, lang, native, level = 'beginner', hasAudio = true, count = 10 }) {
  const qs = [];
  const sameLang = lang === native;
  const kws = pickKeywords(lines, lang, 16);
  let wordTr = [];
  if (!sameLang && kws.length) {
    try { wordTr = await translateTexts(kws.map((k) => k.surface || k.word), native, lang); } catch { wordTr = []; }
  }
  const vocab = kws.map((k, i) => ({ ...k, tr: wordTr[i] || '' })).filter((k) => k.tr && !sameish(k.tr, k.word) && !sameish(k.tr, k.surface));

  const plan = level === 'advanced'
    ? { vocab: 2, reverse: 1, cloze: 3, meaning: 1, listen: 2, order: 1 }
    : level === 'intermediate'
      ? { vocab: 3, reverse: 1, cloze: 2, meaning: 2, listen: 1, order: 1 }
      : { vocab: 4, reverse: 1, cloze: 1, meaning: 2, listen: 1, order: 1 };
  if (sameLang) { plan.cloze += plan.vocab + plan.reverse + plan.meaning; plan.vocab = 0; plan.reverse = 0; plan.meaning = 0; }
  if (!hasAudio) { plan.cloze += plan.listen; plan.listen = 0; }

  // 1. word → meaning
  const vpool = vocab.map((v) => v.tr);
  for (const v of shuffle(vocab).slice(0, plan.vocab)) {
    const options = distinctOptions(v.tr, vpool);
    if (options) qs.push({ type: 'vocab', word: v.surface || v.word, answer: v.tr, options, line: v.line, saveWord: { word: v.word, tr: v.tr, line: v.line } });
  }
  // 2. meaning → word
  const used = new Set(qs.map((q) => q.word));
  for (const v of shuffle(vocab.filter((x) => !used.has(x.surface || x.word))).slice(0, plan.reverse)) {
    const options = distinctOptions(v.surface || v.word, vocab.map((x) => x.surface || x.word));
    if (options) qs.push({ type: 'reverse', prompt: v.tr, answer: v.surface || v.word, options, line: v.line, saveWord: { word: v.word, tr: v.tr, line: v.line } });
  }
  // 3. fill in the blank
  const allWords = [];
  lines.forEach((l) => tokenize(l.text, lang).forEach((tk) => { if (tk.word && [...tk.text].length >= (usesSpaces(lang) ? 3 : 1)) allWords.push(tk.text); }));
  const kwSet = new Set(kws.map((k) => k.word));
  const clozeLines = shuffle(lines.map((l, i) => ({ l, i })).filter(({ l }) => {
    const n = tokenize(l.text, lang).filter((x) => x.word).length;
    return n >= 4 && n <= 30;
  }));
  for (const { l, i } of clozeLines) {
    if (qs.filter((q) => q.type === 'cloze').length >= plan.cloze) break;
    const toks = tokenize(l.text, lang);
    const cands = toks.map((tk, k) => ({ tk, k })).filter(({ tk }) => tk.word && (kwSet.has(normWord(tk.text, lang)) || [...tk.text].length >= (usesSpaces(lang) ? 5 : 2)));
    if (!cands.length) continue;
    const pick = cands[Math.floor(Math.random() * cands.length)];
    const pool = allWords.filter((w) => !sameish(w, pick.tk.text) && Math.abs([...w].length - [...pick.tk.text].length) <= 4);
    const options = distinctOptions(pick.tk.text, pool.length >= 3 ? pool : allWords);
    if (!options) continue;
    qs.push({
      type: 'cloze', before: toks.slice(0, pick.k).map((x) => x.text).join(''), after: toks.slice(pick.k + 1).map((x) => x.text).join(''),
      answer: pick.tk.text, options, line: i, translation: tr[i] || '',
    });
  }
  // 4. sentence → translation
  if (plan.meaning && tr.filter(Boolean).length >= 4) {
    const cand = shuffle(lines.map((l, i) => i).filter((i) => tr[i] && lines[i].text.length >= 12 && lines[i].text.length <= 160));
    for (const i of cand.slice(0, plan.meaning)) {
      const options = distinctOptions(tr[i], tr.filter((x, k) => k !== i && x));
      if (options) qs.push({ type: 'meaning', sentence: lines[i].text, answer: tr[i], options, line: i });
    }
  }
  // 5. listening
  if (plan.listen && lines.length >= 4) {
    const cand = shuffle(lines.map((l, i) => i).filter((i) => lines[i].text.length >= 10 && lines[i].text.length <= 140));
    for (const i of cand.slice(0, plan.listen)) {
      const options = distinctOptions(lines[i].text, lines.filter((_, k) => k !== i).map((l) => l.text));
      if (options) qs.push({ type: 'listen', answer: lines[i].text, options, line: i, translation: tr[i] || '' });
    }
  }
  // 6. word order
  if (plan.order) {
    const cand = shuffle(lines.map((l, i) => i).filter((i) => {
      const n = tokenize(lines[i].text, lang).filter((x) => x.word).length;
      return n >= 4 && n <= 9;
    }));
    for (const i of cand.slice(0, plan.order)) {
      const words = tokenize(lines[i].text, lang).filter((x) => x.word).map((x) => x.text);
      let shuffled = shuffle(words); let guard = 0;
      while (shuffled.join('|') === words.join('|') && guard++ < 5) shuffled = shuffle(words);
      qs.push({ type: 'order', answer: words, tiles: shuffled, line: i, translation: tr[i] || '', joiner: usesSpaces(lang) ? ' ' : '' });
    }
  }
  // Fill up with any type if we are short.
  return shuffle(qs).slice(0, count);
}

const TYPE_LABEL = {
  vocab: 'qtVocab', reverse: 'qtReverse', cloze: 'qtCloze', meaning: 'qtMeaning', listen: 'qtListen', order: 'qtOrder', ai: 'qtAI',
};

/**
 * Runs a quiz inside `root`.
 * ctx: { lang, native, playLine(i), onFinish({score,total,missed}), onRetry() }
 */
export function runQuiz(root, questions, ctx) {
  let i = 0; let score = 0; const missed = [];
  const total = questions.length;

  function header() {
    return `<div class="quiz-top"><div class="bar"><div style="width:${(i / total) * 100}%"></div></div><span class="muted small">${i + 1} / ${total}</span></div>`;
  }
  function optionsHTML(q, langAttr) {
    return `<div class="options">${q.options.map((o, k) => `<button class="option" data-k="${k}" ${langAttr ? `lang="${langAttr}"` : ''}><span class="opt-key">${k + 1}</span><span>${esc(o)}</span></button>`).join('')}</div>`;
  }
  function body(q) {
    const L = ctx.lang; const N = ctx.native;
    switch (q.type) {
      case 'vocab': return `<p class="q-prompt">${t('qVocab')}</p><div class="q-word" lang="${L}">${esc(q.word)}</div>${optionsHTML(q, N)}`;
      case 'reverse': return `<p class="q-prompt">${t('qReverse')}</p><div class="q-word" lang="${N}">${esc(q.prompt)}</div>${optionsHTML(q, L)}`;
      case 'cloze': return `<p class="q-prompt">${t('qCloze')}</p><div class="q-sentence" lang="${L}">${esc(q.before)}<span class="blank">____</span>${esc(q.after)}</div>${optionsHTML(q, L)}`;
      case 'meaning': return `<p class="q-prompt">${t('qMeaning')}</p><div class="q-sentence" lang="${L}">${esc(q.sentence)}</div>${optionsHTML(q, N)}`;
      case 'listen': return `<p class="q-prompt">${t('qListen')}</p><button class="btn btn-soft btn-lg q-play" data-play>${icon('headphones')} ${t('playAudio')}</button>${optionsHTML(q, L)}`;
      case 'order': return `<p class="q-prompt">${t('qOrder')}</p>${q.translation ? `<p class="q-hint" lang="${N}">“${esc(q.translation)}”</p>` : ''}
        <div class="order-answer" lang="${L}"></div><div class="order-tiles" lang="${L}">${q.tiles.map((w, k) => `<button class="tile" data-k="${k}">${esc(w)}</button>`).join('')}</div>
        <div class="row-end"><button class="btn btn-primary" data-check disabled>${t('check')}</button></div>`;
      case 'ai': return `<p class="q-prompt">${esc(q.question)}</p>${q.question_native ? `<p class="q-hint" lang="${N}">${esc(q.question_native)}</p>` : ''}${optionsHTML(q)}`;
      default: return '';
    }
  }
  function render() {
    const q = questions[i];
    root.innerHTML = `<div class="quiz">${header()}<div class="q-type">${t(TYPE_LABEL[q.type] || 'qtVocab')}</div>${body(q)}
      <div class="q-feedback" hidden></div>
      <div class="q-next" hidden><button class="btn btn-primary" data-next>${i === total - 1 ? t('seeResults') : t('next')} ${icon('chevronRight', 16)}</button></div></div>`;
    bind(q);
    if (q.type === 'listen') setTimeout(() => ctx.playLine(q.line), 250);
  }
  function answered(q, correct, chosenText) {
    q.done = true;
    if (correct) { score++; store.addXP(ctx.lang, 10); }
    else missed.push({ ...q, chosen: chosenText });
    store.data.stats.answered++; if (correct) store.data.stats.correct++;
    store.save();
    const fb = $('.q-feedback', root);
    const right = q.type === 'order' ? q.answer.join(q.joiner) : q.answer;
    let extra = '';
    if (q.type === 'cloze' && q.translation) extra = `<div class="fb-extra" lang="${ctx.native}">${esc(q.translation)}</div>`;
    if ((q.type === 'listen' || q.type === 'order') && q.translation) extra = `<div class="fb-extra" lang="${ctx.native}">${esc(q.translation)}</div>`;
    if (q.type === 'ai' && q.explanation) extra = `<div class="fb-extra">${esc(q.explanation)}</div>`;
    if (!correct && q.saveWord && store.data.prefs.autoAddMissed) {
      const added = store.addWord({ word: q.saveWord.word, tr: q.saveWord.tr, lang: ctx.lang, native: ctx.native, ctx: ctx.lines?.[q.saveWord.line]?.text || '', ctxTr: ctx.tr?.[q.saveWord.line] || '', src: ctx.src });
      if (added) { q.addedWord = store.findWord(ctx.lang, q.saveWord.word)?.id; extra += `<div class="fb-extra small">${icon('bookmark', 14)} ${t('addedToReview')}</div>`; }
    }
    fb.className = 'q-feedback ' + (correct ? 'ok' : 'bad');
    fb.innerHTML = `<strong>${correct ? '✓ ' + t('correct') : '✗ ' + t('notQuite')}</strong>${correct ? '' : `<div>${t('correctAnswer')}: <span lang="${['vocab', 'meaning'].includes(q.type) ? ctx.native : ctx.lang}">${esc(right)}</span></div>`}${extra}
      ${correct ? '' : `<div class="override-row"><span class="muted small">${t('thinkCorrect')}</span>
        <button class="btn btn-ghost btn-sm" data-override>${icon('check', 14)} ${t('iWasRight')}</button>
        ${q.type === 'order' ? `<button class="btn btn-ghost btn-sm" data-aicheck hidden>${icon('sparkles', 14)} ${t('checkWithAI')}</button>` : ''}</div>
        <div class="ai-verdict small" hidden></div>`}`;
    fb.hidden = false;
    const ov = fb.querySelector('[data-override]');
    if (ov) ov.onclick = () => override(q, chosenText, 'manual');
    const ai = fb.querySelector('[data-aicheck]');
    if (ai) {
      health().then((h) => { if (h && h.ai && ai.isConnected) ai.hidden = false; });
      ai.onclick = async () => {
        ai.disabled = true;
        const v = fb.querySelector('.ai-verdict'); v.hidden = false; v.textContent = t('checking');
        try {
          const r = await aiCheck({ task: t('aiTaskOrder'), expected: right, given: chosenText, languageName: langName(ctx.lang, 'en'), nativeName: langName(ctx.native, 'en') });
          v.className = 'ai-verdict small ' + (r.correct ? 'ok' : 'bad');
          v.textContent = `${r.correct ? '✓' : '✗'} ${r.explanation}`;
          if (r.correct) override(q, chosenText, 'ai');
        } catch { v.textContent = t('aiUnavailable'); }
      };
    }
    $('.q-next', root).hidden = false;
    $('[data-next]', root).focus();
  }
  function override(q, given, how) {
    if (q.overridden) return;
    q.overridden = true;
    score++;
    const k = missed.indexOf(missed.find((m) => m.prompt === q.prompt && m.answer === q.answer && m.type === q.type && m.line === q.line));
    if (k >= 0) missed.splice(k, 1);
    store.data.stats.correct++; store.save();
    store.addXP(ctx.lang, 10);
    if (q.addedWord) store.removeWord(q.addedWord);
    const expected = q.type === 'order' ? q.answer.join(q.joiner) : q.answer;
    if (q.type === 'order') store.acceptAnswer(ctx.lang, expected, given);
    store.sendFeedback('answer-accepted', { exercise: 'quiz-' + q.type, how, lang: ctx.lang, expected, given });
    const fb = $('.q-feedback', root);
    fb.className = 'q-feedback ok';
    fb.innerHTML = `<strong>✓ ${t('countedCorrect')}</strong><div class="muted small">${t('thanksFeedback')}</div>`;
    toast(t('countedCorrect'), { type: 'success' });
  }

  function bind(q) {
    root.onclick = null;
    $$('.option', root).forEach((b) => b.addEventListener('click', () => {
      if (q.done) return;
      const choice = q.options[+b.dataset.k];
      const ok = sameish(choice, q.answer);
      $$('.option', root).forEach((o) => {
        o.disabled = true;
        if (sameish(q.options[+o.dataset.k], q.answer)) o.classList.add('correct');
      });
      if (!ok) b.classList.add('wrong');
      answered(q, ok, choice);
    }));
    const play = $('[data-play]', root);
    if (play) play.onclick = () => ctx.playLine(q.line);
    if (q.type === 'order') {
      const ans = $('.order-answer', root); const tiles = $('.order-tiles', root); const check = $('[data-check]', root);
      const picked = [];
      const draw = () => {
        ans.innerHTML = picked.length ? picked.map((k, p) => `<button class="tile placed" data-p="${p}">${esc(q.tiles[k])}</button>`).join('') : `<span class="muted small">${t('tapWords')}</span>`;
        $$('.tile', tiles).forEach((b) => { b.disabled = picked.includes(+b.dataset.k); });
        check.disabled = picked.length !== q.tiles.length;
      };
      draw();
      tiles.onclick = (e) => { const b = e.target.closest('.tile'); if (!b || q.done) return; picked.push(+b.dataset.k); draw(); };
      ans.onclick = (e) => { const b = e.target.closest('.tile'); if (!b || q.done) return; picked.splice(+b.dataset.p, 1); draw(); };
      check.onclick = () => {
        const built = picked.map((k) => q.tiles[k]);
        const builtText = built.join(q.joiner);
        const ok = built.every((w, k) => looseKey(w, ctx.lang) === looseKey(q.answer[k], ctx.lang))
          || store.acceptedAnswers(ctx.lang, q.answer.join(q.joiner)).some((a) => looseKey(a, ctx.lang) === looseKey(builtText, ctx.lang));
        ans.classList.add(ok ? 'ok' : 'bad'); check.disabled = true;
        answered(q, ok, builtText);
      };
    }
    $('[data-next]', root).onclick = () => { i++; if (i < total) render(); else finish(); };
  }
  function onKey(e) {
    if (!root.isConnected) { document.removeEventListener('keydown', onKey); return; }
    if (e.target.matches('input, textarea') || root.closest('[hidden]') || document.querySelector('.modal-backdrop')) return;
    const q = questions[i]; if (!q) return;
    if (/^[1-4]$/.test(e.key) && !q.done) { const b = $(`.option[data-k="${+e.key - 1}"]`, root); if (b) { e.preventDefault(); b.click(); } }
    else if (e.key === 'Enter' && q.done) { const n = $('[data-next]', root); if (n) { e.preventDefault(); n.click(); } }
  }
  document.addEventListener('keydown', onKey);

  function finish() {
    document.removeEventListener('keydown', onKey);
    const pct = Math.round((score / total) * 100);
    const s = store.data.stats;
    s.quizzes++; if (score === total) s.perfect++;
    store.save();
    store.addXP(ctx.lang, 10 + (score === total ? 20 : 0));
    store.checkAchievements();
    const msg = pct === 100 ? t('resultPerfect') : pct >= 70 ? t('resultGreat') : pct >= 40 ? t('resultGood') : t('resultKeepGoing');
    root.innerHTML = `<div class="quiz-result">
      <div class="result-ring">${ring(score / total, 120, 10)}<span>${pct}%</span></div>
      <h3>${msg}</h3>
      <p class="muted">${t('scoreLine', { score, total })} · +${score * 10 + 10 + (score === total ? 20 : 0)} XP</p>
      ${missed.length ? `<div class="missed"><h4>${t('reviewMistakes')}</h4>${missed.map((q) => `<div class="missed-item"><div lang="${ctx.lang}">${esc(q.word || q.sentence || q.prompt || q.question || (q.type === 'order' ? q.answer.join(q.joiner) : q.answer))}</div><div class="muted small">${t('correctAnswer')}: ${esc(q.type === 'order' ? q.answer.join(q.joiner) : q.answer)}</div></div>`).join('')}</div>` : ''}
      <div class="row-center"><button class="btn btn-primary" data-retry>${icon('replay', 16)} ${t('newQuestions')}</button></div></div>`;
    $('[data-retry]', root).onclick = () => ctx.onRetry && ctx.onRetry();
    ctx.onFinish && ctx.onFinish({ score, total, pct, missed });
  }

  render();
  return () => document.removeEventListener('keydown', onKey);
}
