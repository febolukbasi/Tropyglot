// The "Tropyglot button": a bookmarklet that runs on a YouTube video page in the
// visitor's own browser, reads the transcript panel and sends it to Tropyglot.
// (YouTube blocks servers from reading subtitles, but your own browser is allowed.)
//
// The function below is turned into a `javascript:` link, so it must be fully
// self-contained (no imports, no outside variables) and must not use innerHTML
// (YouTube blocks it with Trusted Types).

function tropyglotButton(SITE) {
  (async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    let box = document.getElementById('tropyglot-toast');
    const say = (msg) => {
      if (!box) {
        box = document.createElement('div');
        box.id = 'tropyglot-toast';
        box.style.cssText = 'position:fixed;z-index:2147483647;top:18px;left:50%;transform:translateX(-50%);background:#0E9F6E;color:#fff;font:600 15px/1.4 system-ui,-apple-system,sans-serif;padding:12px 18px;border-radius:14px;box-shadow:0 10px 40px rgba(0,0,0,.35);max-width:90vw;text-align:center';
        document.body.appendChild(box);
      }
      box.textContent = msg;
    };
    const done = (ms) => setTimeout(() => { if (box) box.remove(); }, ms);
    const url = new URL(location.href);
    const id = url.searchParams.get('v') || (url.pathname.match(/\/(?:shorts|live|embed)\/([\w-]{11})/) || [])[1];
    if (!/(^|\.)youtube\.com$/.test(location.hostname) || !id) {
      alert('Tropyglot: open a YouTube video first, then click this button again.');
      return;
    }
    const win = window.open(SITE + '#/import', '_blank');
    const send = (hash) => {
      const target = SITE + '#/import?' + hash;
      if (win && !win.closed) { try { win.location.href = target; return; } catch (e) { /* fall through */ } }
      const w2 = window.open(target, '_blank');
      if (!w2) location.href = target;
    };
    say('🌴 Tropyglot: reading the subtitles…');

    const toSec = (s) => s.trim().split(':').map(Number).reduce((a, b) => a * 60 + b, 0);
    let lines = [];
    let title = document.title.replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube$/, '');
    let author = '';
    let lang = '';
    let kind = '';
    let tracks = [];
    const mp = document.querySelector('#movie_player');
    try {
      const pr = (mp && mp.getPlayerResponse && mp.getPlayerResponse()) || window.ytInitialPlayerResponse;
      if (pr && pr.videoDetails && pr.videoDetails.videoId === id) {
        title = pr.videoDetails.title || title;
        author = pr.videoDetails.author || '';
        tracks = ((pr.captions && pr.captions.playerCaptionsTracklistRenderer && pr.captions.playerCaptionsTracklistRenderer.captionTracks) || [])
          .map((t) => ({ lang: t.languageCode, kind: t.kind === 'asr' ? 'asr' : 'manual', name: (t.name && (t.name.simpleText || (t.name.runs || []).map((r) => r.text).join(''))) || t.languageCode }));
      }
    } catch (e) { /* ignore */ }

    /* 1) Best: switch the player to the SPOKEN language and read the subtitles it downloads. */
    const asr = tracks.find((t) => t.kind === 'asr');
    const spoken = asr ? asr.lang : (tracks[0] && tracks[0].lang) || '';
    const pick = tracks.find((t) => t.kind === 'manual' && t.lang.split('-')[0] === spoken.split('-')[0]) || asr || tracks[0];
    if (mp && pick && mp.setOption) {
      let prev = null;
      try { prev = mp.getOption('captions', 'track'); } catch (e) { /* */ }
      try {
        if (mp.loadModule) mp.loadModule('captions');
        mp.setOption('captions', 'track', pick.kind === 'asr' ? { languageCode: pick.lang, kind: 'asr' } : { languageCode: pick.lang });
      } catch (e) { /* */ }
      let entry = null;
      let nudged = null;
      const wanted = (u) => { try { const q = new URL(u).searchParams; return q.get('lang') === pick.lang && (pick.kind !== 'asr' || q.get('kind') === 'asr'); } catch (e) { return false; } };
      for (let i = 0; i < 40 && !entry; i++) {
        await sleep(200);
        const all = performance.getEntriesByType('resource').filter((x) => /\/api\/timedtext/.test(x.name) && wanted(x.name));
        if (all.length) entry = all[all.length - 1];
        if (i === 12 && !entry && mp.getPlayerState && mp.getPlayerState() !== 1) {
          try { nudged = { t: mp.getCurrentTime(), muted: mp.isMuted() }; mp.mute(); mp.playVideo(); } catch (e) { /* */ }
        }
      }
      if (nudged) { try { mp.pauseVideo(); mp.seekTo(nudged.t, true); if (!nudged.muted) mp.unMute(); } catch (e) { /* */ } }
      if (entry) {
        try {
          const u = new URL(entry.name); u.searchParams.set('fmt', 'json3');
          const j = await (await fetch(u.toString(), { credentials: 'include' })).json();
          for (const ev of j.events || []) {
            if (!ev.segs) continue;
            const tx = ev.segs.map((sg) => sg.utf8 || '').join('').replace(/\s+/g, ' ').trim();
            if (tx) lines.push([Math.round((ev.tStartMs || 0) / 10) / 100, tx, Math.round((ev.dDurationMs || 0) / 10) / 100]);
          }
          if (lines.length) { lang = pick.lang; kind = pick.kind; }
        } catch (e) { lines = []; }
      }
      try {
        if (prev && prev.languageCode) mp.setOption('captions', 'track', prev);
        else if (mp.unloadModule) mp.unloadModule('captions');
      } catch (e) { /* */ }
    }

    /* 2) Fallback: read the transcript panel ("Show transcript"). */
    if (!lines.length) {
      const SEG = 'transcript-segment-view-model, ytd-transcript-segment-renderer';
      if (!document.querySelectorAll(SEG).length) {
        const expand = document.querySelector('#description #expand, ytd-text-inline-expander #expand');
        if (expand) expand.click();
        await sleep(400);
        const btn = document.querySelector('ytd-video-description-transcript-section-renderer button, ytd-video-description-transcript-section-renderer [role="button"]');
        if (btn) btn.click();
        for (let i = 0; i < 48 && !document.querySelectorAll(SEG).length; i++) await sleep(250);
      }
      let prevN = -1; let same = 0;
      for (let i = 0; i < 80 && same < 3; i++) {
        const list = document.querySelectorAll(SEG);
        if (!list.length) break;
        let sc = list[list.length - 1].parentElement;
        while (sc && sc !== document.body && sc.scrollHeight <= sc.clientHeight + 2) sc = sc.parentElement;
        if (sc && sc !== document.body) sc.scrollTop = sc.scrollHeight;
        await sleep(300);
        const n = document.querySelectorAll(SEG).length;
        same = n === prevN ? same + 1 : 0;
        prevN = n;
      }
      document.querySelectorAll(SEG).forEach((el) => {
        const tsEl = el.querySelector('.ytwTranscriptSegmentViewModelTimestamp, .segment-timestamp');
        const txEl = el.querySelector('.ytAttributedStringHost, .segment-text');
        let ts = tsEl ? tsEl.textContent : '';
        let tx = txEl ? txEl.textContent : '';
        if (!tsEl || !txEl) {
          const parts = el.innerText.split('\n').map((s) => s.trim()).filter(Boolean);
          ts = parts.find((p) => /^\d+(:\d{2}){1,2}$/.test(p)) || '';
          tx = parts[parts.length - 1] || '';
        }
        tx = tx.replace(/\s+/g, ' ').trim();
        if (tx && /^\s*\d+(:\d{2}){1,2}\s*$/.test(ts)) lines.push([toSec(ts), tx]);
      });
      kind = 'panel';
      lang = '';
    }
    if (!lines.length) {
      say('Tropyglot: this video has no subtitles on YouTube. Try a video with subtitles (CC).');
      send('err=none');
      done(6000);
      return;
    }
    const json = JSON.stringify({ v: id, t: title, a: author, l: lang, k: kind, sp: spoken, tr: tracks, s: lines });
    let payload;
    try {
      const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      const buf = new Uint8Array(await new Response(stream).arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      payload = 'z' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    } catch (e) {
      payload = 'j' + encodeURIComponent(json);
    }
    send('d=' + payload);
    say('🌴 Tropyglot: ' + lines.length + ' lines sent ✓');
    done(3500);
  })();
}

/** Builds the `javascript:` link for this website's address. */
export function bookmarkletHref(site) {
  const src = `(${tropyglotButton.toString()})(${JSON.stringify(site)})`;
  return 'javascript:' + encodeURIComponent(src.replace(/\n\s*/g, '\n'));
}

/** Decodes what the button sends. */
export async function decodePayload(d) {
  if (!d) return null;
  if (d[0] === 'z') {
    let b64 = d.slice(1).replace(/-/g, '+').replace(/_/g, '/');
    b64 += '='.repeat((4 - (b64.length % 4)) % 4);
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return JSON.parse(await new Response(stream).text());
  }
  if (d[0] === 'j') return JSON.parse(d.slice(1));
  return null;
}

/** Guess a language from its writing system (works offline). Returns '' when unsure. */
export function scriptLang(text) {
  const s = String(text || '');
  const count = (re) => (s.match(re) || []).length;
  const letters = count(/\p{L}/gu) || 1;
  const share = (re) => count(re) / letters;
  if (share(/[぀-ヿ]/g) > 0.05) return 'ja';
  if (share(/[가-힯]/g) > 0.2) return 'ko';
  if (share(/\p{Script=Han}/gu) > 0.3) return 'zh-CN';
  const table = [
    [/\p{Script=Thai}/gu, 'th'], [/\p{Script=Lao}/gu, 'lo'], [/\p{Script=Khmer}/gu, 'km'], [/\p{Script=Myanmar}/gu, 'my'],
    [/\p{Script=Georgian}/gu, 'ka'], [/\p{Script=Armenian}/gu, 'hy'], [/\p{Script=Greek}/gu, 'el'], [/\p{Script=Hebrew}/gu, 'he'],
    [/\p{Script=Devanagari}/gu, 'hi'], [/\p{Script=Bengali}/gu, 'bn'], [/\p{Script=Tamil}/gu, 'ta'], [/\p{Script=Telugu}/gu, 'te'],
    [/\p{Script=Kannada}/gu, 'kn'], [/\p{Script=Malayalam}/gu, 'ml'], [/\p{Script=Gujarati}/gu, 'gu'], [/\p{Script=Gurmukhi}/gu, 'pa'],
    [/\p{Script=Sinhala}/gu, 'si'], [/\p{Script=Ethiopic}/gu, 'am'],
  ];
  for (const [re, code] of table) if (share(re) > 0.3) return code;
  return '';
}
