// Interface translations. English, Turkish, Dutch and Spanish are built in;
// every other language is machine-translated once and cached in the browser.
import { EN } from './i18n-en.js';
import { TR } from './i18n-tr.js';
import { NL } from './i18n-nl.js';
import { ES } from './i18n-es.js';
import { RTL, normalizeLang } from './languages.js';
import { translateTexts } from './services.js';

const BUILTIN = { en: EN, tr: TR, nl: NL, es: ES };
export const BUILTIN_UI = Object.keys(BUILTIN);
const VERSION = 'v6';

let cur = 'en';
let dict = EN;
const inflight = {};

export const uiLang = () => cur;

export function t(key, vars) {
  let s = dict[key] ?? EN[key] ?? key;
  if (vars) {
    if (s.includes('|') && 'n' in vars) {
      const parts = s.split('|');
      s = Number(vars.n) === 1 ? parts[0] : parts[1];
    }
    s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m));
  } else if (s.includes('|')) s = s.split('|')[1];
  return s;
}

function cacheKey(code) { return `tg.ui.${VERSION}.${code}`; }
function readCache(code) { try { return JSON.parse(localStorage.getItem(cacheKey(code)) || 'null'); } catch { return null; } }

/**
 * Switch the interface language. Returns null when ready immediately, or a Promise<boolean>
 * that resolves to true once a machine-translated dictionary becomes available.
 */
export function setUiLang(code) {
  code = normalizeLang(code) || 'en';
  cur = code;
  document.documentElement.lang = code;
  document.documentElement.dir = RTL.has(code) ? 'rtl' : 'ltr';
  if (BUILTIN[code]) { dict = BUILTIN[code]; return null; }
  const cached = readCache(code);
  if (cached) { dict = { ...EN, ...cached }; return null; }
  dict = EN;
  inflight[code] ||= autoTranslate(code).finally(() => { delete inflight[code]; });
  return inflight[code].then((ok) => {
    if (ok && cur === code) { dict = { ...EN, ...(readCache(code) || {}) }; return true; }
    return false;
  });
}

async function autoTranslate(code) {
  const keys = Object.keys(EN);
  // Protect {placeholders} by turning them into numbered tokens that translators leave alone.
  const maps = [];
  const src = keys.map((k) => {
    const names = [];
    const txt = EN[k].replace(/\{(\w+)\}/g, (m, n) => { names.push(n); return `{${names.length - 1}}`; });
    maps.push(names);
    return txt;
  });
  try {
    const out = await translateTexts(src, code, 'en', { allowSlow: false });
    const res = {};
    keys.forEach((k, i) => {
      let s = out[i];
      if (!s) return;
      s = s.replace(/[<>"]/g, '').replace(/\{\s*(\d+)\s*\}/g, (m, n) => (maps[i][+n] ? `{${maps[i][+n]}}` : m));
      const needed = (EN[k].match(/\{\w+\}/g) || []);
      if (needed.every((p) => s.includes(p))) res[k] = s;
      // Plurals: keep English structure if the translator merged the two forms.
      if (EN[k].includes('|') && res[k] && !res[k].includes('|')) res[k] = `${res[k]}|${res[k]}`;
    });
    localStorage.setItem(cacheKey(code), JSON.stringify(res));
    return true;
  } catch (e) {
    console.warn('Interface translation failed', e);
    return false;
  }
}
