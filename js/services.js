// Network services: transcripts, translation, search, AI questions, text-to-speech, caching.
import { CONFIG } from './config.js';
import { speechLang } from './languages.js';

const rawGet = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };

export function workerUrl() {
  return (rawGet('tg.workerUrl') || CONFIG.WORKER_URL || '').trim().replace(/\/+$/, '');
}
export const hasWorker = () => !!workerUrl();

export class AppError extends Error {
  constructor(code, message) { super(message || code); this.code = code; }
}

async function wfetch(path, opts = {}) {
  const base = workerUrl();
  if (!base) throw new AppError('no_worker');
  let res;
  try { res = await fetch(base + path, opts); } catch { throw new AppError('network', 'Could not reach the Tropyglot worker.'); }
  let json = null;
  try { json = await res.json(); } catch { /* not json */ }
  if (!res.ok || !json || json.error) throw new AppError(json?.error || `http_${res.status}`, json?.message || `Error ${res.status}`);
  return json;
}

let healthPromise = null;
export function health(force = false) {
  if (!hasWorker()) return Promise.resolve(null);
  if (!healthPromise || force) healthPromise = wfetch('/health').catch(() => null);
  return healthPromise;
}

export const fetchTranscript = (videoId, lang) =>
  wfetch(`/transcript?v=${encodeURIComponent(videoId)}${lang ? `&lang=${encodeURIComponent(lang)}` : ''}`);

export const searchVideos = (q, hl) =>
  wfetch(`/search?q=${encodeURIComponent(q)}&hl=${encodeURIComponent(hl || 'en')}`);

const post = (path, payload) => wfetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
export const aiTranslate = (payload) => post('/ai/translate', payload);
export const aiCheck = (payload) => post('/ai/check', payload);
export const aiChat = (payload) => post('/ai/chat', payload);
export const speechToText = (payload) => post('/stt', payload);

export const aiQuestions = (payload) =>
  wfetch('/ai/questions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });

/* ------------------------------------------------------------------ */
/* Translation                                                          */
/* ------------------------------------------------------------------ */
const memo = new Map();
const gcode = (c) => (c === 'jv' ? 'jw' : c);

/**
 * Translate many short texts. Uses the Worker if configured, otherwise tries
 * Google's free endpoint directly and finally MyMemory.
 */
export async function translateTexts(texts, target, source = 'auto', { allowSlow = true, context = false } = {}) {
  const result = new Array(texts.length);
  const need = []; const needIdx = [];
  texts.forEach((s, i) => {
    const key = `${context ? 'c' : ''}${source}|${target}|${s}`;
    if (!s || !String(s).trim()) result[i] = '';
    else if (memo.has(key)) result[i] = memo.get(key);
    else { need.push(String(s)); needIdx.push(i); }
  });
  if (!need.length) return result;

  let out = null; let lastErr = null;
  const attempts = [];
  if (hasWorker()) attempts.push(() => viaWorker(need, target, source, context));
  attempts.push(() => viaGoogleDirect(need, target, source, context));
  if (allowSlow) attempts.push(() => viaMyMemory(need, target, source));
  for (const attempt of attempts) {
    try { out = await attempt(); break; } catch (e) { lastErr = e; }
  }
  if (!out) throw lastErr || new AppError('translate_failed');
  out.forEach((s, k) => { result[needIdx[k]] = s; memo.set(`${context ? 'c' : ''}${source}|${target}|${need[k]}`, s); });
  return result;
}

async function viaWorker(texts, target, source, context) {
  const out = [];
  for (let i = 0; i < texts.length; i += 150) {
    const j = await wfetch('/translate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texts: texts.slice(i, i + 150), target, source, context }),
    });
    out.push(...j.translations);
  }
  return out;
}

async function gtxRaw(text, sl, tl) {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(gcode(sl))}&tl=${encodeURIComponent(gcode(tl))}&dt=t&q=${encodeURIComponent(text)}`;
  const r = await fetch(url);
  if (!r.ok) throw new AppError('translate_failed', `Translate error ${r.status}`);
  return r.json();
}
async function gtxOnce(text, sl, tl) {
  const j = await gtxRaw(text, sl, tl);
  return (j?.[0] || []).map((seg) => seg?.[0] || '').join('');
}

const ENDS = /[.!?。！？…;:]["'”’)\]]?$/;
/** Map Google's sentence segments back onto our lines. Returns null if they don't line up. */
export function mapSegments(lines, segs) {
  const norm = (x) => String(x || '').replace(/\s+/g, '');
  const out = []; let li = 0; let accO = ''; let accT = '';
  for (const seg of segs) {
    if (!seg || seg[1] == null) continue;
    accO += seg[1]; accT += seg[0] || '';
    const a = norm(accO); const b = norm(lines[li]);
    if (a === b) { out.push(accT.trim()); li++; accO = ''; accT = ''; if (li >= lines.length) break; }
    else if (a.length > b.length) return null;
  }
  return li === lines.length ? out : null;
}
/**
 * Translate whole paragraphs so the translator sees context (who "he/she/it" is, etc.),
 * then split the result back into lines. Falls back to line-by-line when that is impossible.
 */
async function translateWithContext(lines, sl, tl, raw) {
  const out = new Array(lines.length).fill(null);
  const chunks = []; let cur = []; let len = 0;
  lines.forEach((s, i) => {
    if (len + s.length > 1400 && cur.length) { chunks.push(cur); cur = []; len = 0; }
    cur.push(i); len += s.length + 1;
  });
  if (cur.length) chunks.push(cur);
  await mapLimit(chunks, 3, async (idxs) => {
    const ls = idxs.map((i) => lines[i]);
    if (ls.every((x) => ENDS.test(x.trim()))) {
      try {
        const j = await raw(ls.join(' '), sl, tl);
        const mapped = mapSegments(ls, j?.[0] || []);
        if (mapped) { mapped.forEach((t, k) => { out[idxs[k]] = t; }); return; }
      } catch { /* fall back */ }
    }
  });
  return out;
}

async function viaGoogleDirect(texts, target, source, context) {
  const clean = texts.map((s) => s.replace(/\s+/g, ' ').trim());
  if (context) {
    const ctx = await translateWithContext(clean, source || 'auto', target, gtxRaw);
    const missing = ctx.map((x, i) => (x == null ? i : -1)).filter((i) => i >= 0);
    if (!missing.length) return ctx;
    const rest = await viaGoogleDirect(missing.map((i) => clean[i]), target, source, false);
    missing.forEach((i, k) => { ctx[i] = rest[k]; });
    return ctx;
  }
  const chunks = []; let cur = []; let len = 0;
  clean.forEach((s, i) => {
    const l = encodeURIComponent(s).length + 3;
    if (len + l > 5000 && cur.length) { chunks.push(cur); cur = []; len = 0; }
    cur.push(i); len += l;
  });
  if (cur.length) chunks.push(cur);
  const out = new Array(texts.length).fill('');
  await mapLimit(chunks, 3, async (idxs) => {
    const joined = idxs.map((i) => clean[i]).join('\n');
    const res = await gtxOnce(joined, source || 'auto', target);
    const parts = res.split('\n');
    if (parts.length === idxs.length) idxs.forEach((i, k) => { out[i] = parts[k].trim(); });
    else await mapLimit(idxs, 4, async (i) => { out[i] = (await gtxOnce(clean[i], source || 'auto', target)).trim(); });
  });
  return out;
}

async function viaMyMemory(texts, target, source) {
  const src = !source || source === 'auto' ? 'autodetect' : source;
  const email = CONFIG.MYMEMORY_EMAIL ? `&de=${encodeURIComponent(CONFIG.MYMEMORY_EMAIL)}` : '';
  const out = new Array(texts.length).fill('');
  await mapLimit(texts.map((s, i) => [s, i]), 4, async ([s, i]) => {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(s.slice(0, 480))}&langpair=${encodeURIComponent(src)}|${encodeURIComponent(target)}${email}`;
    const r = await fetch(url);
    const j = await r.json();
    const txt = j?.responseData?.translatedText || '';
    if (j?.quotaFinished || /MYMEMORY WARNING/i.test(txt)) throw new AppError('quota', 'Free translation limit reached for today.');
    if (+j?.responseStatus !== 200) throw new AppError('translate_failed', j?.responseDetails || 'Translation failed');
    out[i] = txt;
  });
  return out;
}

/** Detect the language of a piece of text. Returns a language code or ''. */
export async function detectLanguage(text) {
  const sample = String(text || '').slice(0, 400);
  if (!sample.trim()) return '';
  if (hasWorker()) {
    try {
      const j = await wfetch('/translate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texts: [sample], target: 'en', source: 'auto' }) });
      if (j.detected) return j.detected;
    } catch { /* try next */ }
  }
  try {
    const r = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=en&dt=t&q=${encodeURIComponent(sample)}`);
    const j = await r.json();
    if (j && j[2]) return j[2];
  } catch { /* offline */ }
  return '';
}

/* Word translations are cached in localStorage (they are reused a lot). */
const WC_KEY = 'tg.wordcache';
let wordCache = null;
function wc() {
  if (!wordCache) { try { wordCache = JSON.parse(localStorage.getItem(WC_KEY) || '{}'); } catch { wordCache = {}; } }
  return wordCache;
}
export async function translateWord(word, source, target) {
  const key = `${source}|${target}|${word.toLowerCase()}`;
  const cache = wc();
  if (cache[key]) return cache[key];
  const [res] = await translateTexts([word], target, source);
  cache[key] = res;
  const keys = Object.keys(cache);
  if (keys.length > 3000) keys.slice(0, 500).forEach((k) => delete cache[k]);
  try { localStorage.setItem(WC_KEY, JSON.stringify(cache)); } catch { /* full */ }
  return res;
}

/* ------------------------------------------------------------------ */
/* Small LRU cache for transcripts & translations in localStorage       */
/* ------------------------------------------------------------------ */
const IDX = 'tg.cache.idx';
export function cacheGet(key) {
  try { const v = localStorage.getItem('tg.cache.' + key); return v ? JSON.parse(v) : null; } catch { return null; }
}
export function cacheSet(key, value, max = 25) {
  let idx = [];
  try { idx = JSON.parse(localStorage.getItem(IDX) || '[]'); } catch { /* */ }
  idx = idx.filter((k) => k !== key); idx.push(key);
  while (idx.length > max) { const old = idx.shift(); try { localStorage.removeItem('tg.cache.' + old); } catch { /* */ } }
  const payload = JSON.stringify(value);
  for (let tries = 0; tries < 6; tries++) {
    try {
      localStorage.setItem('tg.cache.' + key, payload);
      localStorage.setItem(IDX, JSON.stringify(idx));
      return;
    } catch {
      const old = idx.shift();
      if (!old || old === key) return;
      try { localStorage.removeItem('tg.cache.' + old); } catch { /* */ }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Text to speech                                                      */
/* ------------------------------------------------------------------ */
let voices = [];
let speakId = 0;
export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window;
if (canSpeak()) {
  const load = () => { voices = window.speechSynthesis.getVoices(); };
  load();
  try { window.speechSynthesis.addEventListener('voiceschanged', load); } catch { window.speechSynthesis.onvoiceschanged = load; }
}
function pickVoice(tag) {
  const lower = tag.toLowerCase(); const base = lower.split('-')[0];
  return voices.find((v) => v.lang.toLowerCase() === lower)
    || voices.find((v) => v.lang.toLowerCase().replace('_', '-').startsWith(base + '-'))
    || voices.find((v) => v.lang.toLowerCase() === base) || null;
}
export function hasVoice(lang) { return !!pickVoice(speechLang(lang)); }

export function speak(text, lang, { rate = 1, onend } = {}) {
  if (!canSpeak()) { onend && onend(); return; }
  const id = ++speakId;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const tag = speechLang(lang);
  u.lang = tag;
  const v = pickVoice(tag);
  if (v) u.voice = v;
  u.rate = rate;
  const done = () => { if (id === speakId && onend) onend(); };
  u.onend = done; u.onerror = done;
  window.speechSynthesis.speak(u);
}
export function stopSpeaking() {
  speakId++;
  if (canSpeak()) window.speechSynthesis.cancel();
}

/* ------------------------------------------------------------------ */
export async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; results[i] = await fn(items[i], i); }
  });
  await Promise.all(workers);
  return results;
}
