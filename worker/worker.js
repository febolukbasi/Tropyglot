/**
 * Tropyglot Worker — a free Cloudflare Worker that powers the website.
 *
 *   GET  /health                          → status (and whether AI questions are on)
 *   GET  /transcript?v=VIDEO_ID[&lang=xx] → YouTube subtitles as JSON
 *   POST /translate  {texts:[], target, source}
 *   GET  /search?q=...&hl=xx              → YouTube search (only videos with subtitles)
 *   POST /ai/questions {transcript, ...}  → optional AI comprehension questions
 *
 * Deploy: see README.md → "Step 2". Optional settings (Worker → Settings → Variables and Secrets):
 *   ALLOWED_ORIGINS   e.g. https://yourname.github.io   (recommended; comma-separated, default *)
 *   Workers AI binding named AI   (recommended, FREE: speaking practice, AI translation, AI questions,
 *                                  answer checking and the conversation partner — see README)
 *   ANTHROPIC_API_KEY or GEMINI_API_KEY                 (optional, paid alternative for the AI features)
 *   SUPADATA_API_KEY                                     (optional, backup subtitle source, free tier at supadata.ai)
 *   AI_MODEL                                            (optional, overrides the default model)
 */

const WEB_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const ANDROID = { clientName: 'ANDROID', clientVersion: '20.10.38', androidSdkVersion: 30, hl: 'en', gl: 'US' };
const ANDROID_UA = `com.google.android.youtube/${ANDROID.clientVersion} (Linux; U; Android 11) gzip`;
const YT_COOKIE = 'CONSENT=YES+cb.20210328-17-p0.en+FX+000; SOCS=CAI';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    try {
      const path = url.pathname.replace(/\/+$/, '') || '/';
      if (path === '/' || path === '/health') {
        return json({ ok: true, name: 'tropyglot-worker', version: 5, ai: aiProvider(env) !== null, aiProvider: aiProvider(env), stt: !!(env.AI && env.AI.run), supadata: !!env.SUPADATA_API_KEY }, 200, cors);
      }
      if (path === '/transcript') return await cached(request, ctx, cors, 60 * 60 * 12, () => getTranscript(url, env));
      if (path === '/search') return await cached(request, ctx, cors, 60 * 60 * 6, () => search(url));
      if (path === '/translate' && request.method === 'POST') return json(await translate(await request.json()), 200, cors);
      if (path === '/ai/questions' && request.method === 'POST') return json(await aiQuestions(await request.json(), env), 200, cors);
      if (path === '/ai/translate' && request.method === 'POST') return json(await aiTranslate(await request.json(), env), 200, cors);
      if (path === '/ai/check' && request.method === 'POST') return json(await aiCheck(await request.json(), env), 200, cors);
      if (path === '/ai/chat' && request.method === 'POST') return json(await aiChat(await request.json(), env), 200, cors);
      if (path === '/stt' && request.method === 'POST') return json(await speechToText(await request.json(), env), 200, cors);
      throw httpError(404, 'not_found', 'Unknown endpoint');
    } catch (e) {
      return json({ error: e.code || 'server_error', message: e.message || String(e) }, e.status || 500, cors);
    }
  },
};

/* ------------------------------------------------------------------ */
function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = String(env.ALLOWED_ORIGINS || '*').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
  const allow = allowed.includes('*') ? '*' : allowed.includes(origin) ? origin : allowed[0] || '*';
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}
function json(data, status, cors) {
  return new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' } });
}
function httpError(status, code, message) { const e = new Error(message); e.status = status; e.code = code; return e; }

async function cached(request, ctx, cors, ttl, produce) {
  const cache = caches.default;
  const key = new Request(new URL(request.url).toString(), { method: 'GET' });
  try {
    const hit = await cache.match(key);
    if (hit) return new Response(await hit.text(), { headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'X-Cache': 'HIT' } });
  } catch { /* cache not available */ }
  const body = JSON.stringify(await produce());
  try {
    ctx.waitUntil(cache.put(key, new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${ttl}` } })));
  } catch { /* ignore */ }
  return new Response(body, { headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' } });
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

/* ------------------------------------------------------------------ */
/* YouTube transcripts                                                 */
/* ------------------------------------------------------------------ */
async function getTranscript(url, env) {
  const v = url.searchParams.get('v') || '';
  if (!/^[A-Za-z0-9_-]{11}$/.test(v)) throw httpError(400, 'invalid_video', 'Invalid YouTube video id');
  const want = (url.searchParams.get('lang') || '').trim();
  let info = null; let infoErr = null;
  try { info = await getVideoInfo(v); } catch (e) { infoErr = e; }
  const tried = [];

  // 1) Caption tracks (best: lets us pick the spoken language)
  if (info && info.tracks.length) {
    for (const tr of orderTracks(info.tracks, want).slice(0, 4)) {
      let lines = [];
      try { lines = await fetchTrack(tr.baseUrl); } catch { lines = []; }
      if (lines.length) return result(v, info, tr.languageCode, tr.kind, tr.name, lines, 'captions');
    }
    tried.push('captions');
  }
  // 2) The transcript panel endpoint (what YouTube's "Show transcript" button uses)
  if (info && info.html) {
    try {
      const panel = await fetchPanelTranscript(info.html, v);
      if (panel && panel.length) {
        const asr = info.tracks.find((t) => t.kind === 'asr');
        const lang = (asr || info.tracks[0] || {}).languageCode || 'und';
        return result(v, info, lang, 'transcript', 'Transcript', panel, 'panel');
      }
    } catch { /* next */ }
    tried.push('panel');
  }
  // 3) Optional paid fallback (free tier: 100 videos / month) — set SUPADATA_API_KEY to enable
  if (env.SUPADATA_API_KEY) {
    try {
      const sd = await fetchSupadata(v, want, env.SUPADATA_API_KEY);
      if (sd && sd.lines.length) return result(v, info || { title: '', author: '', lengthSeconds: 0, tracks: [] }, sd.lang, 'manual', 'Supadata', sd.lines, 'supadata');
    } catch { /* next */ }
    tried.push('supadata');
  }
  if (infoErr && !info) throw infoErr;
  if (info && !info.tracks.length && !tried.includes('panel')) throw httpError(404, 'no_captions', 'This video has no subtitles.');
  throw httpError(502, 'blocked', `YouTube did not give the subtitles to this server (tried: ${tried.join(', ') || 'none'}). Use the Tropyglot button on YouTube or paste the transcript.`);
}

function result(v, info, language, kind, name, lines, via) {
  const seen = new Set();
  const tracks = (info.tracks || []).filter((t) => { const k = t.languageCode + t.kind; if (seen.has(k)) return false; seen.add(k); return true; })
    .map((t) => ({ lang: t.languageCode, name: t.name, kind: t.kind }));
  return { videoId: v, title: info.title, author: info.author, lengthSeconds: info.lengthSeconds, language, kind, trackName: name, tracks, lines, via };
}

async function fetchPanelTranscript(html, v) {
  const data = extractJsonVar(html, 'ytInitialData');
  let params = null;
  (function walk(o) {
    if (!o || typeof o !== 'object' || params) return;
    if (o.getTranscriptEndpoint && o.getTranscriptEndpoint.params) { params = o.getTranscriptEndpoint.params; return; }
    for (const k in o) walk(o[k]);
  })(data);
  if (!params) return null;
  const clientVersion = (html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/) || [])[1] || '2.20251201.01.00';
  const visitorData = (html.match(/"VISITOR_DATA":"([^"]+)"/) || [])[1] || '';
  const r = await fetch('https://www.youtube.com/youtubei/v1/get_transcript?prettyPrint=false', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json', 'User-Agent': WEB_UA, 'Accept-Language': 'en-US,en;q=0.9', Cookie: YT_COOKIE,
      Origin: 'https://www.youtube.com', Referer: `https://www.youtube.com/watch?v=${v}`,
      'X-Youtube-Client-Name': '1', 'X-Youtube-Client-Version': clientVersion, ...(visitorData ? { 'X-Goog-Visitor-Id': visitorData } : {}),
    },
    body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion, hl: 'en', gl: 'US', visitorData } }, params }),
  });
  if (!r.ok) return null;
  const j = await r.json();
  const lines = [];
  (function walk(o) {
    if (!o || typeof o !== 'object') return;
    if (o.transcriptSegmentRenderer) {
      const s = o.transcriptSegmentRenderer;
      const text = clean((s.snippet?.runs || []).map((x) => x.text).join('') || s.snippet?.simpleText || '');
      const start = (+s.startMs || 0) / 1000; const end = (+s.endMs || 0) / 1000;
      if (text) lines.push({ start: round(start), dur: round(Math.max(0.3, end - start)), text });
      return;
    }
    for (const k in o) walk(o[k]);
  })(j);
  return lines;
}

async function fetchSupadata(v, want, key) {
  const u = `https://api.supadata.ai/v1/youtube/transcript?url=${encodeURIComponent('https://www.youtube.com/watch?v=' + v)}${want ? '&lang=' + encodeURIComponent(want) : ''}`;
  const r = await fetch(u, { headers: { 'x-api-key': key } });
  if (!r.ok) return null;
  const j = await r.json();
  if (!Array.isArray(j.content)) return null;
  return {
    lang: j.lang || want || 'und',
    lines: j.content.map((c) => ({ start: round((+c.offset || 0) / 1000), dur: round((+c.duration || 0) / 1000), text: clean(String(c.text || '')) })).filter((l) => l.text),
  };
}

function normTracks(list, source) {
  return (list || []).filter((t) => t && t.baseUrl).map((t) => ({
    baseUrl: t.baseUrl.startsWith('http') ? t.baseUrl : 'https://www.youtube.com' + t.baseUrl,
    languageCode: t.languageCode || 'und',
    kind: t.kind === 'asr' ? 'asr' : 'manual',
    name: t.name?.simpleText || (t.name?.runs || []).map((r) => r.text).join('') || t.languageCode,
    source,
  }));
}

async function getVideoInfo(v) {
  const res = await fetch(`https://www.youtube.com/watch?v=${v}&hl=en&bpctr=9999999999&has_verified=1`, {
    headers: { 'User-Agent': WEB_UA, 'Accept-Language': 'en-US,en;q=0.9', Cookie: YT_COOKIE },
  });
  const html = await res.text();
  if (/class="g-recaptcha"/.test(html)) throw httpError(429, 'blocked', 'YouTube is temporarily blocking requests from this server. Try again later or paste the transcript.');
  const web = extractJsonVar(html, 'ytInitialPlayerResponse');
  let title = web?.videoDetails?.title || '';
  let author = web?.videoDetails?.author || '';
  let lengthSeconds = +(web?.videoDetails?.lengthSeconds || 0);
  const status = web?.playabilityStatus?.status;
  let tracks = [];
  const apiKey = (html.match(/"INNERTUBE_API_KEY":\s*"([^"]+)"/) || [])[1];
  if (apiKey) {
    try {
      const r = await fetch(`https://www.youtube.com/youtubei/v1/player?key=${apiKey}&prettyPrint=false`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': ANDROID_UA, 'Accept-Language': 'en-US,en;q=0.9' },
        body: JSON.stringify({ context: { client: ANDROID }, videoId: v, contentCheckOk: true, racyCheckOk: true }),
      });
      if (r.ok) {
        const pj = await r.json();
        tracks = normTracks(pj?.captions?.playerCaptionsTracklistRenderer?.captionTracks, 'android');
        title ||= pj?.videoDetails?.title || '';
        author ||= pj?.videoDetails?.author || '';
        lengthSeconds ||= +(pj?.videoDetails?.lengthSeconds || 0);
      }
    } catch { /* fall back to the web player response */ }
  }
  // Web tracks are a fallback (they sometimes need extra tokens and come back empty).
  const webTracks = normTracks(web?.captions?.playerCaptionsTracklistRenderer?.captionTracks, 'web');
  tracks.push(...webTracks);
  if (!tracks.length && status && status !== 'OK') {
    const reason = web?.playabilityStatus?.reason || 'Video unavailable';
    if (status === 'LOGIN_REQUIRED') throw httpError(403, 'blocked', reason);
    throw httpError(404, 'unavailable', reason);
  }
  return { title, author, lengthSeconds, tracks, html };
}

function orderTracks(tracks, want) {
  const base = (c) => (c || '').toLowerCase().split('-')[0];
  const asr = tracks.find((t) => t.kind === 'asr');
  const score = (t) => {
    let s = 0;
    if (want) {
      if (t.languageCode.toLowerCase() === want.toLowerCase()) s += 100;
      else if (base(t.languageCode) === base(want)) s += 80;
    } else if (asr && base(t.languageCode) === base(asr.languageCode)) s += 50; // spoken language
    if (t.kind !== 'asr') s += 10;
    if (t.source === 'android') s += 5;
    return s;
  };
  return tracks.map((t, i) => ({ t, i })).sort((a, b) => score(b.t) - score(a.t) || a.i - b.i).map((x) => x.t);
}

async function fetchTrack(baseUrl) {
  const u = baseUrl.replace(/&fmt=[^&]*/g, '');
  const r = await fetch(u, { headers: { 'User-Agent': WEB_UA, 'Accept-Language': 'en-US,en;q=0.9', Cookie: YT_COOKIE } });
  if (!r.ok) return [];
  return parseCaptionXml(await r.text());
}

function attrs(s) {
  const out = {}; let m; const re = /(\w+)="([^"]*)"/g;
  while ((m = re.exec(s))) out[m[1]] = m[2];
  return out;
}
function decode(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (m, e) => {
    const k = e.toLowerCase();
    if (k[0] === '#') {
      const n = k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
      try { return String.fromCodePoint(n); } catch { return m; }
    }
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }[k] ?? m;
  });
}
function clean(s) {
  s = s.replace(/<[^>]+>/g, '');
  s = decode(decode(s));
  s = s.replace(/<[^>]+>/g, '');
  return s.replace(/\s+/g, ' ').trim();
}
const round = (n) => Math.round(n * 1000) / 1000;

function parseCaptionXml(xml) {
  const lines = []; let m;
  const reText = /<text\b([^>]*)>([\s\S]*?)<\/text>/g;
  while ((m = reText.exec(xml))) {
    const a = attrs(m[1]); const text = clean(m[2]);
    if (text) lines.push({ start: round(+a.start || 0), dur: round(+a.dur || 0), text });
  }
  if (lines.length) return lines;
  const reP = /<p\b([^>]*)>([\s\S]*?)<\/p>/g;
  while ((m = reP.exec(xml))) {
    const a = attrs(m[1]); const text = clean(m[2]);
    if (text) lines.push({ start: round((+a.t || 0) / 1000), dur: round((+a.d || 0) / 1000), text });
  }
  return lines;
}

function extractJsonVar(html, name) {
  const re = new RegExp(`${name}\\s*=\\s*\\{`);
  const m = re.exec(html);
  if (!m) return null;
  const start = m.index + m[0].length - 1;
  let depth = 0; let inStr = false; let esc = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') { inStr = true; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) { try { return JSON.parse(html.slice(start, i + 1)); } catch { return null; } } }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Search                                                              */
/* ------------------------------------------------------------------ */
async function search(url) {
  const q = (url.searchParams.get('q') || '').slice(0, 120).trim();
  if (!q) throw httpError(400, 'missing_query', 'Missing q');
  const hl = (url.searchParams.get('hl') || 'en').replace(/[^\w-]/g, '').slice(0, 10) || 'en';
  const r = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=EgIoAQ%253D%253D&hl=${hl}`, {
    headers: { 'User-Agent': WEB_UA, 'Accept-Language': `${hl},en;q=0.8`, Cookie: YT_COOKIE },
  });
  const data = extractJsonVar(await r.text(), 'ytInitialData');
  const out = []; const seen = new Set();
  const text = (x) => (!x ? '' : x.simpleText || (x.runs || []).map((y) => y.text).join(''));
  (function walk(o) {
    if (!o || typeof o !== 'object' || out.length >= 30) return;
    if (Array.isArray(o)) { for (const x of o) walk(x); return; }
    if (o.videoRenderer) {
      const v = o.videoRenderer;
      if (v.videoId && !seen.has(v.videoId)) {
        seen.add(v.videoId);
        out.push({
          id: v.videoId, title: text(v.title), channel: text(v.ownerText || v.longBylineText),
          duration: text(v.lengthText), views: text(v.shortViewCountText || v.viewCountText), published: text(v.publishedTimeText),
        });
      }
      return;
    }
    for (const k in o) walk(o[k]);
  })(data);
  return { query: q, results: out.filter((v) => v.duration) };
}

/* ------------------------------------------------------------------ */
/* Translation                                                         */
/* ------------------------------------------------------------------ */
const gcode = (c) => ({ jv: 'jw', he: 'iw' }[c] || c);

const ENDS = /[.!?。！？…;:]["'”’)\]]?$/;
function mapSegments(lines, segs) {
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
async function gtxRaw(text, sl, tl) {
  const base = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(gcode(sl))}&tl=${encodeURIComponent(gcode(tl))}&dt=t`;
  const r = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8', 'User-Agent': WEB_UA }, body: 'q=' + encodeURIComponent(text) });
  if (!r.ok) throw httpError(502, 'translate_failed', `Translation service error (${r.status})`);
  return r.json();
}

async function gtx(text, sl, tl) {
  const base = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(gcode(sl))}&tl=${encodeURIComponent(gcode(tl))}&dt=t`;
  let r = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8', 'User-Agent': WEB_UA }, body: 'q=' + encodeURIComponent(text) });
  if (!r.ok && text.length < 1800) r = await fetch(base + '&q=' + encodeURIComponent(text), { headers: { 'User-Agent': WEB_UA } });
  if (!r.ok) throw httpError(502, 'translate_failed', `Translation service error (${r.status})`);
  const j = await r.json();
  return { text: (j?.[0] || []).map((seg) => seg?.[0] || '').join(''), detected: j?.[2] || null };
}

async function translate(body) {
  const texts = Array.isArray(body?.texts) ? body.texts.map((s) => String(s ?? '').replace(/\s+/g, ' ').trim()) : null;
  const target = String(body?.target || '').trim();
  const source = String(body?.source || 'auto').trim() || 'auto';
  const context = !!body?.context;
  if (!texts || !target) throw httpError(400, 'bad_request', 'texts[] and target are required');
  if (texts.length > 400) throw httpError(413, 'too_many', 'Max 400 texts per request');
  if (texts.reduce((a, s) => a + s.length, 0) > 40000) throw httpError(413, 'too_long', 'Max 40,000 characters per request');
  const out = new Array(texts.length).fill('');
  const chunks = []; let cur = []; let len = 0;
  texts.forEach((s, i) => {
    if (!s) return;
    if (len + s.length > 3500 && cur.length) { chunks.push(cur); cur = []; len = 0; }
    cur.push(i); len += s.length + 1;
  });
  if (cur.length) chunks.push(cur);
  let detected = null;
  await mapLimit(chunks, 4, async (idxs) => {
    if (context && idxs.every((i) => ENDS.test(texts[i]))) {
      try {
        const raw = await gtxRaw(idxs.map((i) => texts[i]).join(' '), source, target);
        detected ||= raw?.[2] || null;
        const mapped = mapSegments(idxs.map((i) => texts[i]), raw?.[0] || []);
        if (mapped) { mapped.forEach((t, k) => { out[idxs[k]] = t; }); return; }
      } catch { /* fall back to line by line */ }
    }
    const r = await gtx(idxs.map((i) => texts[i]).join('\n'), source, target);
    detected ||= r.detected;
    const parts = r.text.split('\n');
    if (parts.length === idxs.length) idxs.forEach((i, k) => { out[i] = parts[k].trim(); });
    else await mapLimit(idxs, 5, async (i) => { out[i] = (await gtx(texts[i], source, target)).text.trim(); });
  });
  return { translations: out, detected, provider: 'google' };
}

/* ------------------------------------------------------------------ */
/* AI features: Workers AI (free), Anthropic or Gemini                 */
/* ------------------------------------------------------------------ */
function aiProvider(env) {
  if (env.ANTHROPIC_API_KEY) return 'anthropic';
  if (env.GEMINI_API_KEY) return 'gemini';
  if (env.AI && env.AI.run) return 'workers-ai';
  return null;
}

async function generate(env, prompt, { maxTokens = 2500, system = '' } = {}) {
  const provider = aiProvider(env);
  if (!provider) throw httpError(501, 'ai_disabled', 'AI is not configured on this worker.');
  if (provider === 'anthropic') {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: env.AI_MODEL || 'claude-haiku-5-5', max_tokens: maxTokens, ...(system ? { system } : {}), messages: [{ role: 'user', content: prompt }] }),
    });
    const j = await r.json();
    if (!r.ok) throw httpError(502, 'ai_failed', j?.error?.message || 'AI error');
    return (j.content || []).map((c) => c.text || '').join('');
  }
  if (provider === 'gemini') {
    const model = env.AI_MODEL || 'gemini-2.5-flash';
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify({
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.4, maxOutputTokens: maxTokens },
      }),
    });
    const j = await r.json();
    if (!r.ok) throw httpError(502, 'ai_failed', j?.error?.message || 'AI error');
    return (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
  }
  // Cloudflare Workers AI (free daily allowance)
  const model = env.CF_AI_MODEL || '@cf/openai/gpt-oss-20b';
  const messages = [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: prompt }];
  let res;
  try { res = await env.AI.run(model, { messages, max_tokens: maxTokens }); }
  catch (e) { throw httpError(502, 'ai_failed', String(e.message || e)); }
  return extractText(res);
}

function extractText(res) {
  if (!res) return '';
  if (typeof res === 'string') return res;
  if (typeof res.response === 'string') return res.response;
  if (res.response && typeof res.response === 'object') return JSON.stringify(res.response);
  if (res.choices?.[0]?.message?.content) return res.choices[0].message.content;
  if (typeof res.output_text === 'string') return res.output_text;
  if (Array.isArray(res.output)) {
    const msgs = res.output.filter((o) => o.type === 'message' || o.content);
    const texts = [];
    for (const m of msgs) for (const c of m.content || []) if (c.text) texts.push(c.text);
    if (texts.length) return texts.join('');
  }
  return JSON.stringify(res);
}

function parseJson(text) {
  const t = String(text || '').replace(/```(?:json)?/g, '');
  const firstObj = t.indexOf('{'); const firstArr = t.indexOf('[');
  const start = firstArr >= 0 && (firstObj < 0 || firstArr < firstObj) ? firstArr : firstObj;
  if (start < 0) throw httpError(502, 'ai_bad_json', 'The AI returned an unexpected answer. Try again.');
  const open = t[start]; const close = open === '[' ? ']' : '}';
  const end = t.lastIndexOf(close);
  try { return JSON.parse(t.slice(start, end + 1)); } catch { throw httpError(502, 'ai_bad_json', 'The AI returned an unexpected answer. Try again.'); }
}

const LANG_RULES = 'Gender-neutral pronouns (for example Turkish "o", Finnish "hän", Japanese omitted subjects) must be translated using the context: if the text is about a named woman, use "she"; a man, "he"; an object, "it". Keep names unchanged.';

async function aiQuestions(body, env) {
  const transcript = String(body?.transcript || '').slice(0, 12000);
  if (transcript.length < 80) throw httpError(400, 'too_short', 'Transcript too short');
  const count = Math.min(Math.max(+body?.count || 6, 3), 10);
  const level = ['beginner', 'intermediate', 'advanced'].includes(body?.level) ? body.level : 'intermediate';
  const lang = String(body?.languageName || body?.lang || 'the video language').slice(0, 40);
  const native = String(body?.nativeName || body?.native || 'English').slice(0, 40);
  const prompt = `You are an expert language teacher. A ${level} learner of ${lang} has just watched a video. Using ONLY the transcript below, write ${count} multiple-choice questions that check whether they understood it.

Rules:
- Test understanding of what is said: main ideas, details, opinions, and useful vocabulary in context.
- ${level === 'beginner'
    ? `Write "question", "options" and "explanation" in ${native}. Leave "question_native" empty.`
    : `Write "question" and "options" in ${lang}. Put a ${native} translation of the question in "question_native". Write "explanation" in ${native}.`}
- Exactly 4 short options, exactly one correct. "answer" is the 0-based index of the correct option. Vary where the correct answer is.
- Respond with JSON only: {"questions":[{"question":"","question_native":"","options":["","","",""],"answer":0,"explanation":""}]}

Transcript:
"""${transcript}"""`;
  const parsed = parseJson(await generate(env, prompt, { maxTokens: 3000 }));
  const questions = (parsed.questions || []).filter((q) => q && q.question && Array.isArray(q.options) && q.options.length >= 2
    && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length).slice(0, count);
  if (!questions.length) throw httpError(502, 'ai_bad_json', 'The AI returned no usable questions.');
  return { questions };
}

/** Context-aware translation of transcript lines (fixes he/she/it, idioms, fragments). */
async function aiTranslate(body, env) {
  const lines = Array.isArray(body?.lines) ? body.lines.map((x) => String(x || '').slice(0, 400)).slice(0, 60) : [];
  if (!lines.length) throw httpError(400, 'bad_request', 'lines[] required');
  const before = Array.isArray(body?.context) ? body.context.map((x) => String(x || '').slice(0, 300)).slice(-6) : [];
  const source = String(body?.sourceName || body?.source || 'the source language').slice(0, 40);
  const target = String(body?.targetName || body?.target || 'English').slice(0, 40);
  const title = String(body?.title || '').slice(0, 150);
  const prompt = `Translate these numbered subtitle lines from ${source} into natural ${target} for a language learner.
${title ? `Video title: "${title}"\n` : ''}${before.length ? `Earlier lines for context (do NOT translate these):\n${before.map((l) => '- ' + l).join('\n')}\n` : ''}
Rules:
- Translate every line separately and keep exactly ${lines.length} lines in the same order. Lines may be fragments of one sentence; translate them so they still read well.
- ${LANG_RULES}
- Respond with JSON only: {"t":["translation of line 1", "..."]}

Lines:
${lines.map((l, i) => `${i + 1}. ${l}`).join('\n')}`;
  const parsed = parseJson(await generate(env, prompt, { maxTokens: 4000 }));
  const t = Array.isArray(parsed) ? parsed : parsed.t || parsed.translations || [];
  if (!Array.isArray(t) || t.length !== lines.length) throw httpError(502, 'ai_bad_json', 'The AI returned a different number of lines.');
  return { translations: t.map((x) => String(x || '')) };
}

/** Is the learner's answer acceptable? (alternative word order, synonyms, small typos) */
async function aiCheck(body, env) {
  const lang = String(body?.languageName || body?.lang || '').slice(0, 40);
  const native = String(body?.nativeName || body?.native || 'English').slice(0, 40);
  const task = String(body?.task || 'answer').slice(0, 200);
  const expected = String(body?.expected || '').slice(0, 600);
  const given = String(body?.given || '').slice(0, 600);
  const prompt = `A learner of ${lang} did this exercise: ${task}
Expected answer: "${expected}"
Learner's answer: "${given}"
Is the learner's answer also correct? Accept different but grammatical word order, equivalent meaning, missing punctuation, capital letters and keyboard limitations (like i/ı, missing accents). Reject wrong words, wrong grammar or a different meaning.
Respond with JSON only: {"correct": true or false, "explanation": "one or two short sentences in ${native}"}`;
  const parsed = parseJson(await generate(env, prompt, { maxTokens: 600 }));
  return { correct: !!parsed.correct, explanation: String(parsed.explanation || '') };
}

/** Speaking partner: talks with the learner about the video. */
async function aiChat(body, env) {
  const lang = String(body?.languageName || 'the target language').slice(0, 40);
  const native = String(body?.nativeName || 'English').slice(0, 40);
  const level = ['beginner', 'intermediate', 'advanced'].includes(body?.level) ? body.level : 'beginner';
  const transcript = String(body?.transcript || '').slice(0, 6000);
  const history = (Array.isArray(body?.history) ? body.history : []).slice(-10)
    .map((m) => `${m.role === 'user' ? 'Learner' : 'Tutor'}: ${String(m.text || '').slice(0, 500)}`).join('\n');
  const system = `You are a friendly, patient ${lang} conversation tutor. You talk with a ${level} learner about a video they watched. Always reply in simple ${lang} suited to their level (beginner: very short sentences). Ask one question at a time. ${LANG_RULES}`;
  const prompt = `Video transcript (for context):
"""${transcript}"""

Conversation so far:
${history || '(none yet — start the conversation with a short greeting and an easy question about the video)'}

Write your next turn. If the learner's last message had mistakes, give a corrected version of it.
Respond with JSON only:
{"reply": "your next message in ${lang}", "reply_native": "the same message in ${native}", "correction": "the learner's last message corrected in ${lang}, or empty if it was correct", "tip": "one short grammar or vocabulary tip in ${native}, or empty"}`;
  const parsed = parseJson(await generate(env, prompt, { maxTokens: 1200, system }));
  return {
    reply: String(parsed.reply || ''), reply_native: String(parsed.reply_native || ''),
    correction: String(parsed.correction || ''), tip: String(parsed.tip || ''),
  };
}

/** Speech to text with Workers AI Whisper (free daily allowance). Audio: base64 WAV/MP3/WebM. */
async function speechToText(body, env) {
  if (!env.AI || !env.AI.run) throw httpError(501, 'stt_disabled', 'Speech recognition needs the Workers AI binding (README step 2).');
  const audio = String(body?.audio || '');
  if (!audio || audio.length > 6_000_000) throw httpError(400, 'bad_audio', 'Audio missing or too long (max ~30 seconds).');
  const lang = String(body?.lang || '').toLowerCase().split('-')[0].replace(/[^a-z]/g, '').slice(0, 3);
  const whisperLang = { he: 'he', jv: 'jw', no: 'no', tl: 'tl' }[lang] || lang;
  let res;
  try {
    res = await env.AI.run('@cf/openai/whisper-large-v3-turbo', { audio, ...(whisperLang ? { language: whisperLang } : {}) });
  } catch (e) {
    try {
      const bin = Uint8Array.from(atob(audio), (c) => c.charCodeAt(0));
      res = await env.AI.run('@cf/openai/whisper', { audio: [...bin] });
    } catch (e2) { throw httpError(502, 'stt_failed', String(e2.message || e2)); }
  }
  const text = res?.text || (res?.segments || []).map((x) => x.text).join(' ') || '';
  return { text: text.trim(), language: res?.transcription_info?.language || lang };
}
