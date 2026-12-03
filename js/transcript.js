// Transcript helpers: link parsing, subtitle parsing, merging, tokenising.
import { usesSpaces } from './languages.js';

const validId = (id) => (/^[A-Za-z0-9_-]{11}$/.test(id || '') ? id : null);

/** Accepts every common YouTube link format (watch, youtu.be, shorts, embed, live, music, mobile). */
export function extractVideoId(input) {
  if (!input) return null;
  const s = String(input).trim();
  if (validId(s)) return s;
  let u;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  if (host === 'youtu.be') return validId(u.pathname.slice(1, 12));
  if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
    if (u.searchParams.get('v')) return validId(u.searchParams.get('v'));
    const m = u.pathname.match(/^\/(?:shorts|embed|live|v|e)\/([A-Za-z0-9_-]{11})/);
    if (m) return m[1];
  }
  return null;
}

export function cleanLines(lines) {
  return lines
    .map((l) => ({ ...l, text: String(l.text || '').replace(/\s+/g, ' ').trim() }))
    .filter((l) => l.text && !/^[[(（【][^\])）】]{0,30}[\])）】]$/.test(l.text) && !/^[♪♫\s]+$/.test(l.text));
}

/** Auto-generated captions come in tiny overlapping fragments – merge them into readable sentences. */
export function mergeFragments(lines, lang) {
  const out = []; let cur = null;
  const sep = usesSpaces(lang) ? ' ' : '';
  const maxLen = usesSpaces(lang) ? 72 : 30;
  const maxDur = 6.5;
  const fin = (c) => ({ start: c.start, dur: Math.max(0.5, c.end - c.start), text: c.text });
  for (const l of lines) {
    const end = l.start + (l.dur || 2);
    if (!cur) { cur = { start: l.start, end, text: l.text }; continue; }
    const gap = l.start - cur.end;
    const sentenceEnd = /[.!?。！？…]["'”)\]]?$/.test(cur.text);
    if (sentenceEnd || gap > 1.2 || cur.text.length + l.text.length > maxLen || end - cur.start > maxDur) {
      out.push(fin(cur)); cur = { start: l.start, end, text: l.text };
    } else {
      cur.text += sep + l.text; cur.end = Math.max(cur.end, end);
    }
  }
  if (cur) out.push(fin(cur));
  return out;
}

/** Adds an `end` time to every line so we always know when a line finishes. */
export function computeEnds(lines) {
  lines.forEach((l, i) => {
    if (l.start == null) { l.end = null; return; }
    const next = lines[i + 1];
    let end = l.start + (l.dur || 4);
    if (next && next.start != null && next.start > l.start) end = Math.min(end, next.start);
    if (end - l.start < 0.4) end = l.start + Math.max(0.4, l.dur || 1);
    l.end = end;
  });
  return lines;
}

const toSec = (ts) => {
  const p = ts.replace(',', '.').split(':').map(Number);
  return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p.length === 2 ? p[0] * 60 + p[1] : +p[0] || 0;
};

function parseCues(text) {
  const blocks = text.split(/\n\s*\n/);
  const out = [];
  for (const b of blocks) {
    const rows = b.split('\n');
    const ti = rows.findIndex((r) => r.includes('-->'));
    if (ti < 0) continue;
    const m = rows[ti].match(/((?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3})\s*-->\s*((?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3})/);
    if (!m) continue;
    const start = toSec(m[1]); const end = toSec(m[2]);
    const body = rows.slice(ti + 1).join(' ').replace(/<[^>]+>/g, '').replace(/\{\\[^}]+\}/g, '').trim();
    if (!body) continue;
    const prev = out[out.length - 1];
    if (prev && prev.text === body) { prev.dur = end - prev.start; continue; }
    out.push({ start, dur: Math.max(0.3, end - start), text: body });
  }
  return cleanLines(out);
}

export function splitSentences(text, lang) {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    try {
      const seg = new Intl.Segmenter(lang || undefined, { granularity: 'sentence' });
      return Array.from(seg.segment(clean), (s) => s.segment.trim()).filter(Boolean);
    } catch { /* fall through */ }
  }
  return (clean.match(/[^.!?。！？]+[.!?。！？]*["'”)]?/g) || [clean]).map((s) => s.trim()).filter(Boolean);
}

/** Parse pasted text: SRT/VTT, YouTube "Show transcript" copy (with timestamps) or plain text. */
export function parseTranscriptText(raw, lang) {
  const text = String(raw || '').replace(/\r/g, '').replace(/^﻿/, '');
  if (/-->/.test(text)) return parseCues(text);
  const tsRe = /^\s*\(?((?:\d{1,2}:)?\d{1,2}:\d{2})\)?\s*(.*)$/;
  const accessibility = /^(\d+\s+(hours?|minutes?|seconds?),?\s*)+$/i;
  const rows = text.split('\n').map((s) => s.trim()).filter((s) => s && !accessibility.test(s));
  const timed = rows.filter((r) => tsRe.test(r)).length;
  if (timed >= 2 && timed >= rows.length * 0.2) {
    const out = []; let pending = null;
    for (const r of rows) {
      const m = r.match(tsRe);
      if (m) { if (pending && pending.text) out.push(pending); pending = { start: toSec(m[1]), text: m[2] || '' }; }
      else if (pending) pending.text = (pending.text ? pending.text + ' ' : '') + r;
    }
    if (pending && pending.text) out.push(pending);
    out.forEach((l, i) => { l.dur = out[i + 1] ? Math.max(0.5, out[i + 1].start - l.start) : 4; });
    return cleanLines(out);
  }
  const sentences = splitSentences(text.replace(/\n+/g, ' '), lang);
  return cleanLines(sentences.map((s) => ({ start: null, dur: null, text: s })));
}

/* ------------------------------------------------------------------ */
const segCache = new Map();
export function tokenize(text, lang) {
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    try {
      let seg = segCache.get(lang);
      if (!seg) { seg = new Intl.Segmenter(lang || undefined, { granularity: 'word' }); segCache.set(lang, seg); }
      return Array.from(seg.segment(text), (s) => ({ text: s.segment, word: !!s.isWordLike }));
    } catch { /* fall through */ }
  }
  const out = [];
  const re = /([\p{L}\p{M}\p{N}]+(?:['’-][\p{L}\p{M}\p{N}]+)*)|([^\p{L}\p{M}\p{N}]+)/gu;
  let m;
  while ((m = re.exec(text))) out.push({ text: m[0], word: !!m[1] });
  return out;
}

export function normWord(w, lang) {
  let s = String(w).normalize('NFC').trim();
  try { s = s.toLocaleLowerCase(lang); } catch { s = s.toLowerCase(); }
  return s.replace(/^['’\-]+|['’\-]+$/g, '');
}

// Very common short words to skip when choosing vocabulary (only words of 4+ letters matter).
const STOP = {
  en: 'that this with have they what there their about would which when your will were been them then than just like from into some could very because really know going also only well more other here where these those does doing don’t dont it’s that’s i’m you’re yeah okay gonna even much many most such over after before should being said every thing things something anything',
  es: 'para pero como esto esta este estos estas porque cuando donde también entonces todo todos todas toda sobre desde hasta entre nosotros ellos ellas ustedes usted aquí allí pues bueno algo nada solo sólo menos cual cuál quien quién tiene tienen está están estoy eres somos sido mucho muchos mucha muchas otro otra otros otras cada mismo misma hace vamos estaba había',
  fr: 'pour mais comme cette avec dans sont nous vous elle elles ils leur leurs aussi alors donc tout tous toute toutes être avoir fait faire bien très plus moins quand quoi quel quelle même autre autres dont ainsi encore était avait c’est j’ai qu’il qu’on',
  de: 'aber auch noch nicht sind sein seine ihre ihr wird werden wurde haben habe hast dass oder wenn dann denn doch schon sehr mehr hier dort diese dieser dieses einen einem einer eine also ganz immer kann können muss müssen will wollen nach über unter durch beim zum zur ihnen euch wieder',
  it: 'questo questa quello quella come anche perché quando dove sono sei siamo hanno della delle dello degli nella nelle molto tutto tutti tutte ancora allora però quindi essere avere fatto cosa sempre',
  pt: 'para mas como isso essa esse este esta porque quando onde também então tudo todos todas sobre desde até entre eles elas você vocês aqui muito muita muitos mais menos está estão estou tenho temos cada mesmo mesma',
  nl: 'maar ook niet nog zijn heeft hebben wordt worden werd deze dit dat die wat waar wanneer omdat want toen alles over naar voor door zich zijn haar hun jullie heel echt even hier daar gewoon misschien eigenlijk zoals',
  tr: 'için ama gibi daha çok kadar sonra önce şimdi bunu şunu onun bunlar şunlar onlar bizim sizin değil olarak olan ancak ya da veya hem çünkü eğer artık bile işte yani hiç',
};
const stopCache = {};
export function isStopword(w, lang) {
  const base = String(lang || '').split('-')[0];
  if (!STOP[base]) return false;
  stopCache[base] ||= new Set(STOP[base].split(' '));
  return stopCache[base].has(w.replace(/'/g, '’')) || stopCache[base].has(w);
}

/** Pick the most useful vocabulary words in a transcript. */
export function pickKeywords(lines, lang, max = 15, seed = Math.random) {
  const counts = new Map(); const ctx = new Map();
  const spaced = usesSpaces(lang);
  lines.forEach((l, i) => {
    for (const tok of tokenize(l.text, lang)) {
      if (!tok.word) continue;
      const w = normWord(tok.text, lang);
      if (!w || /\d/.test(w)) continue;
      const len = [...w].length;
      if (spaced ? len < 4 : len < 2) continue;
      if (isStopword(w, lang)) continue;
      counts.set(w, (counts.get(w) || 0) + 1);
      if (!ctx.has(w)) ctx.set(w, { line: i, surface: tok.text.trim() });
    }
  });
  const tooCommon = Math.max(8, lines.length / 3);
  const arr = [...counts].map(([w, c]) => ({
    word: w, count: c, ...ctx.get(w),
    score: Math.min(c, 3) * 1.3 + Math.min([...w].length, 10) * 0.45 - (c > tooCommon ? 6 : 0) + seed() * 1.6,
  }));
  arr.sort((a, b) => b.score - a.score);
  return arr.slice(0, max);
}

/* ------------------------------------------------------------------ */
/* Forgiving text comparison (used by dictation, quizzes, speaking)    */
/* ------------------------------------------------------------------ */
/** Lower-case, unify apostrophes and remove them inside words ("İstanbul'da" = "Istanbulda"). */
export function exactKey(s, lang) {
  let x = String(s || '').normalize('NFC');
  try { x = x.toLocaleLowerCase(lang); } catch { x = x.toLowerCase(); }
  return x.replace(/[’'`´ʼ‘]/g, '').replace(/[‐‑–—]/g, '-').trim();
}
/** Very forgiving key: also ignores accents/diacritics, dotted/dotless i, ß/ss, ligatures. */
export function looseKey(s, lang) {
  return exactKey(s, lang)
    .replace(/[ıi̇]/g, 'i').replace(/ß/g, 'ss').replace(/æ/g, 'ae').replace(/œ/g, 'oe').replace(/ĳ/g, 'ij')
    .normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
}
export function sameLoose(a, b, lang) { return looseKey(a, lang) === looseKey(b, lang); }

/** True when subtitles are short fragments without punctuation (typical for auto-generated captions). */
export function looksFragmented(lines) {
  if (lines.length < 6) return false;
  const withPunct = lines.filter((l) => /[.!?。！？…]["'”)\]]?$/.test(l.text)).length;
  return withPunct / lines.length < 0.25;
}
