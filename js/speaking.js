// Speaking practice: repeat lines (pronunciation score) and talk with an AI tutor.
import { store } from './store.js';
import { t } from './i18n.js';
import { $, $$, esc, icon, toast } from './ui.js';
import { health, speechToText, aiChat, speak } from './services.js';
import { langName, speechLang, usesSpaces } from './languages.js';
import { compare, bestCompare } from './dictation.js';

/* ------------------------------------------------------------------ */
/* Recording helpers                                                   */
/* ------------------------------------------------------------------ */
const SR = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
let browserSRBroken = false;

export async function speechEngine() {
  const h = await health();
  if (h && h.stt) return 'cloud';
  if (SR && !browserSRBroken) return 'browser';
  return 'self';
}

function toBase64(buf) {
  const bytes = new Uint8Array(buf); let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Convert any recorded audio to 16 kHz mono WAV (what speech recognisers like best). */
async function toWav16k(blob) {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  ctx.close && ctx.close();
  const rate = 16000;
  const length = Math.max(1, Math.ceil(decoded.duration * rate));
  const off = new OfflineAudioContext(1, length, rate);
  const src = off.createBufferSource(); src.buffer = decoded; src.connect(off.destination); src.start();
  const rendered = await off.startRendering();
  const data = rendered.getChannelData(0);
  const buf = new ArrayBuffer(44 + data.length * 2); const v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + data.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, data.length * 2, true);
  for (let i = 0; i < data.length; i++) { const x = Math.max(-1, Math.min(1, data[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
  return toBase64(buf);
}

/**
 * Start recording. Returns { stop(): Promise<{ url, text, engine }>, cancel() }.
 * onLevel(0..1) is called for a live volume meter.
 */
export async function startRecording(lang, { onLevel, engine } = {}) {
  engine = engine || await speechEngine();
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const chunks = [];
  const rec = new MediaRecorder(stream);
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  rec.start();

  let raf = 0; let actx = null;
  try {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    const an = actx.createAnalyser(); an.fftSize = 512;
    actx.createMediaStreamSource(stream).connect(an);
    const arr = new Uint8Array(an.fftSize);
    const tick = () => {
      an.getByteTimeDomainData(arr);
      let sum = 0; for (const x of arr) sum += ((x - 128) / 128) ** 2;
      onLevel && onLevel(Math.min(1, Math.sqrt(sum / arr.length) * 4));
      raf = requestAnimationFrame(tick);
    };
    tick();
  } catch { /* meter is optional */ }

  let srText = ''; let srErr = null; let recog = null;
  if (engine === 'browser') {
    try {
      recog = new SR();
      recog.lang = speechLang(lang); recog.interimResults = true; recog.continuous = true; recog.maxAlternatives = 1;
      recog.onresult = (e) => { srText = Array.from(e.results).map((r) => r[0].transcript).join(' '); };
      recog.onerror = (e) => { srErr = e.error; if (['network', 'service-not-allowed', 'language-not-supported'].includes(e.error)) browserSRBroken = true; };
      recog.start();
    } catch (e) { srErr = 'start'; }
  }

  const cleanup = () => {
    cancelAnimationFrame(raf);
    try { actx && actx.close(); } catch { /* */ }
    stream.getTracks().forEach((tr) => tr.stop());
  };

  return {
    engine,
    cancel() { try { rec.stop(); } catch { /* */ } try { recog && recog.abort(); } catch { /* */ } cleanup(); },
    async stop() {
      const done = new Promise((r) => { rec.onstop = r; });
      try { rec.stop(); } catch { /* */ }
      if (recog) { try { recog.stop(); } catch { /* */ } }
      await done;
      cleanup();
      if (recog) await new Promise((r) => setTimeout(r, 500));
      const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
      const url = URL.createObjectURL(blob);
      let text = ''; let used = engine;
      if (engine === 'cloud') {
        try {
          const audio = await toWav16k(blob);
          const r = await speechToText({ audio, lang: lang.split('-')[0] });
          text = r.text || '';
        } catch (e) { used = 'self'; console.warn('STT failed', e); }
      } else if (engine === 'browser') {
        text = srText.trim();
        if (!text && srErr) used = 'self';
      }
      return { url, text, engine: used, error: srErr };
    },
  };
}

/* ------------------------------------------------------------------ */
/* UI                                                                   */
/* ------------------------------------------------------------------ */
/**
 * ctx: { lines, tr, lang, native, playLine(i, slow), startIndex, title }
 */
export function runSpeaking(root, ctx) {
  let mode = 'repeat';
  let i = Math.max(0, Math.min(ctx.startIndex || 0, ctx.lines.length - 1));
  let recorder = null; let autoStop = null;
  const best = new Map();
  const chat = { history: [], busy: false, started: false };

  root.innerHTML = `<div class="speak">
    <div class="seg full speak-modes">
      <button class="active" data-mode="repeat">${icon('replay', 15)} ${t('speakRepeat')}</button>
      <button data-mode="talk">${icon('sparkles', 15)} ${t('speakTalk')}</button>
    </div>
    <div class="speak-body"></div>
    <p class="muted small engine-note"></p>
  </div>`;
  const body = $('.speak-body', root);
  const note = $('.engine-note', root);

  speechEngine().then((e) => {
    note.innerHTML = e === 'cloud' ? `${icon('check', 14)} ${t('sttCloud')}` : e === 'browser' ? `${icon('check', 14)} ${t('sttBrowser')}` : `${icon('help', 14)} ${t('sttSelf')}`;
  });

  root.querySelector('.speak-modes').onclick = (e) => {
    const b = e.target.closest('[data-mode]'); if (!b) return;
    stopRec(true);
    mode = b.dataset.mode;
    $$('.speak-modes button', root).forEach((x) => x.classList.toggle('active', x === b));
    draw();
  };

  function stopRec(cancel) {
    clearTimeout(autoStop);
    if (recorder && cancel) { recorder.cancel(); recorder = null; }
  }

  function micHTML(label) {
    return `<div class="mic-zone"><button class="mic-btn" data-rec aria-label="${t('record')}">${micIcon()}</button>
      <div class="mic-meter"><div></div></div><div class="mic-label muted small">${label}</div></div>`;
  }
  const micIcon = () => '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/></svg>';

  async function record(zone, maxSec, onResult) {
    const btn = $('[data-rec]', zone); const label = $('.mic-label', zone); const meter = $('.mic-meter div', zone);
    if (recorder) { // stop
      clearTimeout(autoStop);
      btn.classList.remove('on'); btn.disabled = true; label.textContent = t('listeningResult');
      const r = recorder; recorder = null;
      const res = await r.stop();
      btn.disabled = false; meter.style.width = '0';
      onResult(res);
      return;
    }
    try {
      recorder = await startRecording(ctx.lang, { onLevel: (x) => { meter.style.width = Math.round(x * 100) + '%'; } });
    } catch (e) {
      toast(e && e.name === 'NotAllowedError' ? t('micDenied') : t('micError'), { type: 'error' });
      return;
    }
    btn.classList.add('on'); label.textContent = t('recordingTapStop');
    autoStop = setTimeout(() => { if (recorder) record(zone, maxSec, onResult); }, maxSec * 1000);
  }

  /* ---------- repeat mode ---------- */
  function drawRepeat() {
    const L = ctx.lines[i];
    const dur = L.end != null && L.start != null ? L.end - L.start : L.text.length / 12;
    body.innerHTML = `
      <div class="dict-top"><span class="muted small">${t('lineXofY', { x: i + 1, y: ctx.lines.length })}</span>
        <div class="btn-row"><button class="icon-btn" data-prev ${i === 0 ? 'disabled' : ''}>${icon('chevronLeft')}</button><button class="icon-btn" data-next ${i >= ctx.lines.length - 1 ? 'disabled' : ''}>${icon('chevronRight')}</button></div></div>
      <div class="speak-card">
        <p class="speak-line" lang="${ctx.lang}" dir="auto">${esc(L.text)}</p>
        ${ctx.tr[i] ? `<p class="muted small" lang="${ctx.native}" dir="auto">${esc(ctx.tr[i])}</p>` : ''}
        <div class="btn-row center"><button class="btn btn-soft btn-sm" data-listen>${icon('headphones', 16)} ${t('listen')}</button><button class="btn btn-ghost btn-sm" data-slow>${t('slower')}</button></div>
      </div>
      ${micHTML(t('tapAndSay'))}
      <div class="speak-result" hidden></div>`;
    $('[data-prev]', body).onclick = () => { i--; draw(); };
    $('[data-next]', body).onclick = () => { i++; draw(); };
    $('[data-listen]', body).onclick = () => ctx.playLine(i, false);
    $('[data-slow]', body).onclick = () => ctx.playLine(i, true);
    const zone = $('.mic-zone', body);
    $('[data-rec]', zone).onclick = () => record(zone, Math.min(25, Math.max(5, dur * 2.5 + 2)), showRepeatResult);
  }

  function award(acc) {
    const prev = best.get(i) || 0;
    if (!best.has(i)) store.bump('speaking');
    const xp = Math.round(acc * 10) - Math.round(prev * 10);
    if (acc > prev) best.set(i, acc);
    if (xp > 0) store.addXP(ctx.lang, xp);
  }

  function showRepeatResult(res) {
    const box = $('.speak-result', body); if (!box) return;
    const L = ctx.lines[i];
    const sep = usesSpaces(ctx.lang) ? ' ' : '';
    let html = '';
    if (res.engine !== 'self' && res.text) {
      const c = bestCompare(L.text, res.text, ctx.lang);
      const pct = Math.round(c.acc * 100);
      award(c.acc);
      html = `<div class="dict-score ${pct >= 85 ? 'ok' : pct >= 60 ? 'mid' : 'bad'}">${pct}% ${pct >= 85 ? '🎉' : ''}</div>
        <div class="dict-answer" lang="${ctx.lang}">${c.a.map((u, k) => `<span class="dw ${c.status[k]}">${esc(u.surface)}</span>`).join(sep)}</div>
        <div class="muted small">${t('youSaid')}: <span lang="${ctx.lang}">“${esc(res.text)}”</span></div>
        ${pct < 100 ? `<div class="override-row"><span class="muted small">${t('recognitionWrong')}</span><button class="btn btn-ghost btn-sm" data-override>${icon('check', 14)} ${t('iSaidItRight')}</button></div>` : ''}`;
    } else {
      html = `<p class="muted">${res.engine === 'self' && res.error ? t('sttFailedSelf') : t('selfCheck')}</p>
        <div class="btn-row center wrap"><button class="btn btn-ghost btn-sm" data-self="0.4">😕 ${t('selfNeedsWork')}</button><button class="btn btn-ghost btn-sm" data-self="0.8">🙂 ${t('selfGood')}</button><button class="btn btn-ghost btn-sm" data-self="1">🤩 ${t('selfPerfect')}</button></div>`;
    }
    box.innerHTML = `${html}
      <div class="btn-row center wrap">
        <button class="btn btn-ghost btn-sm" data-mine>${icon('play', 14)} ${t('myRecording')}</button>
        <button class="btn btn-ghost btn-sm" data-orig>${icon('headphones', 14)} ${t('original')}</button>
        ${i < ctx.lines.length - 1 ? `<button class="btn btn-soft btn-sm" data-nextline>${t('nextLine')} ${icon('chevronRight', 14)}</button>` : ''}
      </div>`;
    box.hidden = false;
    const audio = new Audio(res.url);
    $('[data-mine]', box).onclick = () => { audio.currentTime = 0; audio.play(); };
    $('[data-orig]', box).onclick = () => ctx.playLine(i, false);
    const nl = $('[data-nextline]', box); if (nl) nl.onclick = () => { i++; draw(); ctx.playLine(i, false); };
    box.querySelectorAll('[data-self]').forEach((b) => { b.onclick = () => { award(+b.dataset.self); toast(t('nice'), { type: 'success' }); box.querySelectorAll('[data-self]').forEach((x) => { x.disabled = true; }); }; });
    const ov = $('[data-override]', box);
    if (ov) ov.onclick = () => {
      store.acceptAnswer(ctx.lang, L.text, res.text);
      store.sendFeedback('answer-accepted', { exercise: 'speaking', how: 'manual', lang: ctx.lang, expected: L.text, given: res.text });
      award(1); ov.disabled = true; toast(t('countedCorrect'), { type: 'success' });
      const c = compare(L.text, L.text, ctx.lang);
      $('.dict-score', box).textContent = '100% 🎉'; $('.dict-score', box).className = 'dict-score ok';
      $('.dict-answer', box).innerHTML = c.a.map((u) => `<span class="dw ok">${esc(u.surface)}</span>`).join(sep);
    };
  }

  /* ---------- talk mode (AI tutor) ---------- */
  async function drawTalk() {
    const h = await health();
    if (mode !== 'talk') return;
    if (!h || !h.ai) {
      body.innerHTML = `<div class="empty"><div class="big-emoji">💬</div><p class="muted">${t('talkNeedsAI')}</p></div>`;
      return;
    }
    body.innerHTML = `<div class="chat">
      <div class="chat-log" aria-live="polite"></div>
      <div class="chat-input">
        <button class="mic-btn small" data-rec aria-label="${t('record')}">${micIcon()}</button>
        <input class="input" type="text" lang="${ctx.lang}" dir="auto" placeholder="${t('chatPlaceholder')}" autocomplete="off">
        <button class="btn btn-primary" data-send>${t('send')}</button>
      </div>
      <div class="mic-meter thin"><div></div></div>
      <p class="muted small">${t('talkInfo')}</p>
    </div>`;
    const input = $('.chat-input input', body);
    $('[data-send]', body).onclick = () => send(input.value);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(input.value); });
    const zone = $('.chat', body);
    const micBtn = $('[data-rec]', zone);
    micBtn.onclick = async () => {
      if (recorder) {
        clearTimeout(autoStop);
        micBtn.classList.remove('on'); micBtn.disabled = true;
        const r = recorder; recorder = null;
        const res = await r.stop();
        micBtn.disabled = false; $('.mic-meter div', zone).style.width = '0';
        if (res.text) send(res.text); else toast(t('sttNothing'), { type: 'error' });
        return;
      }
      try { recorder = await startRecording(ctx.lang, { onLevel: (x) => { const m = $('.mic-meter div', zone); if (m) m.style.width = Math.round(x * 100) + '%'; } }); }
      catch (e) { toast(e && e.name === 'NotAllowedError' ? t('micDenied') : t('micError'), { type: 'error' }); return; }
      micBtn.classList.add('on');
      autoStop = setTimeout(() => { if (recorder) micBtn.click(); }, 30000);
    };
    chat.history.forEach(renderMsg);
    if (!chat.started) { chat.started = true; turn(); }
  }

  function renderMsg(m) {
    const log = $('.chat-log', body); if (!log) return;
    const el = document.createElement('div');
    el.className = 'msg ' + (m.role === 'user' ? 'me' : 'ai');
    el.innerHTML = m.role === 'user'
      ? `<div class="bubble" lang="${ctx.lang}" dir="auto">${esc(m.text)}</div>${m.correction ? `<div class="msg-fix"><span class="muted small">${t('betterSay')}:</span> <span lang="${ctx.lang}">${esc(m.correction)}</span></div>` : ''}`
      : `<div class="bubble" lang="${ctx.lang}" dir="auto">${esc(m.text)} <button class="icon-btn tiny" data-say>${icon('volume', 14)}</button></div>
         ${m.native ? `<details class="msg-tr"><summary class="muted small">${t('showTranslation')}</summary><span lang="${ctx.native}">${esc(m.native)}</span></details>` : ''}
         ${m.tip ? `<div class="msg-tip small">💡 ${esc(m.tip)}</div>` : ''}`;
    const say = el.querySelector('[data-say]'); if (say) say.onclick = () => speak(m.text, ctx.lang, { rate: store.data.prefs.ttsRate });
    log.appendChild(el);
    log.scrollTop = log.scrollHeight;
    return el;
  }

  async function turn() {
    if (chat.busy) return;
    chat.busy = true;
    const log = $('.chat-log', body);
    const typing = document.createElement('div'); typing.className = 'msg ai'; typing.innerHTML = '<div class="bubble typing"><span></span><span></span><span></span></div>';
    log && log.appendChild(typing);
    try {
      const r = await aiChat({
        languageName: langName(ctx.lang, 'en'), nativeName: langName(ctx.native, 'en'), level: store.data.level,
        transcript: ctx.lines.map((l) => l.text).join(usesSpaces(ctx.lang) ? ' ' : '').slice(0, 6000),
        history: chat.history.map((m) => ({ role: m.role, text: m.text })),
      });
      typing.remove();
      const lastUser = [...chat.history].reverse().find((m) => m.role === 'user');
      if (lastUser && r.correction && r.correction.trim() && r.correction.trim() !== lastUser.text.trim()) {
        lastUser.correction = r.correction;
        const els = $$('.msg.me', body); const el = els[els.length - 1];
        if (el && !el.querySelector('.msg-fix')) el.insertAdjacentHTML('beforeend', `<div class="msg-fix"><span class="muted small">${t('betterSay')}:</span> <span lang="${ctx.lang}">${esc(r.correction)}</span></div>`);
      }
      const m = { role: 'ai', text: r.reply, native: r.reply_native, tip: r.tip };
      chat.history.push(m);
      renderMsg(m);
      speak(r.reply, ctx.lang, { rate: store.data.prefs.ttsRate });
    } catch (e) {
      typing.remove();
      toast(t('aiUnavailable'), { type: 'error' });
    }
    chat.busy = false;
  }

  function send(text) {
    text = String(text || '').trim();
    if (!text || chat.busy) return;
    const input = $('.chat-input input', body); if (input) input.value = '';
    const m = { role: 'user', text };
    chat.history.push(m); renderMsg(m);
    store.bump('speaking');
    store.addXP(ctx.lang, 5);
    turn();
  }

  function draw() { if (mode === 'repeat') drawRepeat(); else drawTalk(); }
  draw();
  return { destroy() { stopRec(true); } };
}
