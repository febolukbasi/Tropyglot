// Data layer: guest data, accounts (local or Supabase), XP, streaks, vocabulary, leaderboard.
import { CONFIG } from './config.js';
import { normalizeLang } from './languages.js';

export const ls = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { console.warn('Storage error', e); return false; } },
  del(k) { try { localStorage.removeItem(k); } catch { /* */ } },
};
const raw = (k) => { try { return localStorage.getItem(k); } catch { return null; } };

const K = {
  accounts: 'tg.accounts',
  session: 'tg.session',
  data: (id) => 'tg.data.' + id,
  guest: 'tg.data.guest',
};

export function dayKey(d = new Date()) {
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}
export function addDays(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(y, m - 1, d); dt.setDate(dt.getDate() + n);
  return dayKey(dt);
}
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export function cloudSettings() {
  return {
    url: (raw('tg.sbUrl') || CONFIG.SUPABASE_URL || '').trim(),
    key: (raw('tg.sbKey') || CONFIG.SUPABASE_ANON_KEY || '').trim(),
  };
}

export class StoreError extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }

/* ------------------------------------------------------------------ */
export const ACHIEVEMENTS = [
  { id: 'first_video', icon: '🎬', test: (s) => s.data.stats.videosCompleted >= 1 },
  { id: 'first_quiz', icon: '📝', test: (s) => s.data.stats.quizzes >= 1 },
  { id: 'perfect_quiz', icon: '💯', test: (s) => s.data.stats.perfect >= 1 },
  { id: 'streak_3', icon: '🔥', test: (s) => s.bestStreak() >= 3 },
  { id: 'streak_7', icon: '🌋', test: (s) => s.bestStreak() >= 7 },
  { id: 'streak_30', icon: '☀️', test: (s) => s.bestStreak() >= 30 },
  { id: 'words_10', icon: '🌱', test: (s) => s.data.vocab.length >= 10 },
  { id: 'words_100', icon: '🌴', test: (s) => s.data.vocab.length >= 100 },
  { id: 'xp_1000', icon: '⭐', test: (s) => s.totalXP() >= 1000 },
  { id: 'polyglot', icon: '🦜', test: (s) => Object.values(s.xpByLang()).filter((v) => v >= 50).length >= 3 },
  { id: 'dictation_25', icon: '🎧', test: (s) => s.data.stats.dictations >= 25 },
  { id: 'reviews_100', icon: '🧠', test: (s) => s.data.stats.reviews >= 100 },
  { id: 'speaker_25', icon: '🎤', test: (s) => (s.data.stats.speaking || 0) >= 25 },
  { id: 'script_50', icon: '✍️', test: (s) => Object.values(s.data.scripts || {}).reduce((a, m) => a + Object.values(m).filter((e) => e.s >= 3).length, 0) >= 50 },
];

export function levelFromXP(xp) {
  const level = Math.floor(Math.sqrt(Math.max(0, xp) / 25)) + 1;
  const lo = 25 * (level - 1) ** 2; const hi = 25 * level ** 2;
  return { level, progress: (xp - lo) / (hi - lo), next: hi, toNext: hi - xp };
}

export function defaultData() {
  const nav = normalizeLang(navigator.language || 'en') || 'en';
  return {
    v: 1, nativeLang: nav, uiLang: 'auto', targetLangs: [], level: 'beginner', dailyGoal: 50,
    interests: [], theme: 'auto', onboarded: false,
    prefs: { display: 'both', autoAddMissed: true, ttsRate: 0.9, autoPause: false },
    xpLog: {}, videos: {}, vocab: [], achievements: {}, bestStreak: 0, feedback: [], accepted: {}, scripts: {},
    stats: { quizzes: 0, answered: 0, correct: 0, perfect: 0, dictations: 0, reviews: 0, minutes: 0, videosCompleted: 0, speaking: 0, scriptPractice: 0 },
  };
}
function withDefaults(d) {
  const def = defaultData();
  if (!d || typeof d !== 'object') return def;
  return {
    ...def, ...d,
    prefs: { ...def.prefs, ...(d.prefs || {}) },
    stats: { ...def.stats, ...(d.stats || {}) },
    xpLog: d.xpLog || {}, videos: d.videos || {}, vocab: Array.isArray(d.vocab) ? d.vocab : [],
    achievements: d.achievements || {}, targetLangs: Array.isArray(d.targetLangs) ? d.targetLangs : [],
    feedback: Array.isArray(d.feedback) ? d.feedback : [], accepted: d.accepted || {}, scripts: d.scripts || {},
  };
}
function hasProgress(d) {
  return !!(d && ((d.vocab && d.vocab.length) || Object.keys(d.xpLog || {}).length || Object.keys(d.videos || {}).length));
}
export function xpByLangOf(data, period) {
  const out = {};
  const from = period === 'week' ? addDays(dayKey(), -6) : null;
  for (const [d, m] of Object.entries(data?.xpLog || {})) {
    if (from && d < from) continue;
    for (const [l, v] of Object.entries(m)) out[l] = (out[l] || 0) + v;
  }
  return out;
}

async function hashPassword(password, salt) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: 150000, hash: 'SHA-256' }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function mapSbError(e) {
  const m = (e?.message || '').toLowerCase();
  if (m.includes('already registered') || m.includes('already been registered')) return new StoreError('email_taken');
  if (m.includes('password')) return new StoreError('password_short', e.message);
  if (m.includes('invalid login')) return new StoreError('invalid_login');
  if (m.includes('not confirmed')) return new StoreError('email_unconfirmed');
  if (m.includes('rate limit')) return new StoreError('rate_limit', e.message);
  return new StoreError('generic', e?.message || 'Error');
}

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('Timed out')), ms))]);

/* ------------------------------------------------------------------ */
class Store {
  constructor() {
    this.user = null; this.data = defaultData(); this.mode = 'local';
    this.sb = null; this.ev = {}; this._t = null; this.cloudError = null;
    window.addEventListener('pagehide', () => { if (this._t) this._persist(); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && this._t) this._persist(); });
  }
  on(n, f) { (this.ev[n] ||= []).push(f); return () => { this.ev[n] = (this.ev[n] || []).filter((x) => x !== f); }; }
  emit(n, p) { (this.ev[n] || []).slice().forEach((f) => { try { f(p); } catch (e) { console.error(e); } }); }

  get isCloud() { return this.mode === 'cloud'; }

  async init() {
    const c = cloudSettings();
    if (c.url && c.key) {
      try { await withTimeout(this._initCloud(c), 10000); this.mode = 'cloud'; return; } catch (e) {
        console.warn('Supabase unavailable, using local mode', e); this.cloudError = e.message || String(e); this.sb = null;
      }
    }
    this.mode = 'local';
    const sid = ls.get(K.session);
    const acc = sid && Object.values(this._accounts()).find((a) => a.id === sid);
    if (acc) { this.user = { id: acc.id, username: acc.username, email: acc.email }; this.data = withDefaults(ls.get(K.data(acc.id))); }
    else this.data = withDefaults(ls.get(K.guest));
  }

  async _initCloud(c) {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
    this.sb = createClient(c.url, c.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    const { data: { session } } = await this.sb.auth.getSession();
    if (session) await this._loadCloudUser(session.user);
    else this.data = withDefaults(ls.get(K.guest));
  }

  async _loadCloudUser(u) {
    const [prof, ud] = await Promise.all([
      this.sb.from('profiles').select('username').eq('id', u.id).maybeSingle(),
      this.sb.from('user_data').select('data').eq('id', u.id).maybeSingle(),
    ]);
    this.user = { id: u.id, email: u.email, username: prof.data?.username || u.user_metadata?.username || (u.email || 'user').split('@')[0] };
    let d = ud.data?.data;
    if (!d || !Object.keys(d).length) {
      const guest = ls.get(K.guest);
      d = guest || this.data;
      if (hasProgress(guest)) await this._pushHistoricXP(guest);
      ls.del(K.guest);
    }
    this.data = withDefaults(d);
    if (!ud.data) await this.sb.from('user_data').upsert({ id: u.id, data: this.data });
  }

  async _pushHistoricXP(d) {
    const rows = [];
    for (const [day, m] of Object.entries(d.xpLog || {})) {
      for (const [lang, amt] of Object.entries(m)) {
        let left = amt;
        while (left > 0) { const a = Math.min(500, left); rows.push({ user_id: this.user.id, language: lang.slice(0, 10), amount: a, created_at: new Date(day + 'T12:00:00').toISOString() }); left -= a; }
      }
    }
    if (rows.length) { const { error } = await this.sb.from('xp_events').insert(rows); if (error) console.warn(error); }
  }

  /* ---------- persistence ---------- */
  save(now = false) {
    clearTimeout(this._t);
    if (now) return this._persist();
    this._t = setTimeout(() => this._persist(), 700);
    return null;
  }
  async _persist() {
    this._t = null;
    const d = this.data;
    if (!this.user) { ls.set(K.guest, d); return; }
    if (this.mode === 'local') { ls.set(K.data(this.user.id), d); return; }
    try {
      const { error } = await this.sb.from('user_data').upsert({ id: this.user.id, data: d, updated_at: new Date().toISOString() });
      if (error) throw error;
    } catch (e) { console.warn('Cloud save failed', e); }
  }

  /* ---------- XP & stats ---------- */
  addXP(lang, amount) {
    amount = Math.round(amount);
    if (!(amount > 0)) return;
    lang = (normalizeLang(lang) || 'other').slice(0, 10);
    const k = dayKey();
    const before = this.xpToday();
    const day = (this.data.xpLog[k] ||= {});
    day[lang] = (day[lang] || 0) + amount;
    this.data.bestStreak = Math.max(this.data.bestStreak || 0, this.streak());
    this.save();
    if (this.isCloud && this.user) {
      this.sb.from('xp_events').insert({ user_id: this.user.id, language: lang, amount: Math.min(amount, 500) })
        .then(({ error }) => error && console.warn(error));
    }
    this.emit('xp', { amount, lang });
    const goal = this.data.dailyGoal;
    if (before < goal && before + amount >= goal) this.emit('goal');
    this.checkAchievements();
  }
  xpByLang(period) { return xpByLangOf(this.data, period); }
  totalXP(period) { return Object.values(this.xpByLang(period)).reduce((a, b) => a + b, 0); }
  xpOn(day) { return Object.values(this.data.xpLog[day] || {}).reduce((a, b) => a + b, 0); }
  xpToday() { return this.xpOn(dayKey()); }
  streak() {
    let k = dayKey();
    if (!this.xpOn(k)) k = addDays(k, -1);
    let n = 0;
    while (this.xpOn(k) > 0) { n++; k = addDays(k, -1); }
    return n;
  }
  bestStreak() { return Math.max(this.data.bestStreak || 0, this.streak()); }
  bump(stat, n = 1) { this.data.stats[stat] = (this.data.stats[stat] || 0) + n; this.save(); this.checkAchievements(); }

  checkAchievements() {
    for (const a of ACHIEVEMENTS) {
      if (this.data.achievements[a.id]) continue;
      let ok = false;
      try { ok = a.test(this); } catch { /* */ }
      if (ok) { this.data.achievements[a.id] = Date.now(); this.save(); this.emit('achievement', a); }
    }
  }

  /* ---------- vocabulary ---------- */
  findWord(lang, word) {
    const w = String(word).toLowerCase();
    return this.data.vocab.find((v) => v.lang === lang && v.word.toLowerCase() === w);
  }
  addWord(item) {
    if (!item.word || this.findWord(item.lang, item.word)) return false;
    this.data.vocab.unshift({ id: uid(), added: Date.now(), due: Date.now(), interval: 0, ease: 2.5, reps: 0, lapses: 0, ...item });
    this.save();
    this.addXP(item.lang, 2);
    this.emit('vocab');
    return true;
  }
  removeWord(id) {
    this.data.vocab = this.data.vocab.filter((v) => v.id !== id);
    this.save(); this.emit('vocab');
  }
  dueWords(lang) {
    const now = Date.now();
    return this.data.vocab.filter((w) => (w.due || 0) <= now && (!lang || w.lang === lang));
  }

  /* ---------- feedback & accepted answers ---------- */
  sendFeedback(kind, payload = {}) {
    const item = { kind, ...payload, at: Date.now(), user: this.user ? this.user.username : null };
    this.data.feedback = [item, ...(this.data.feedback || [])].slice(0, 200);
    this.save();
    if (this.isCloud) {
      this.sb.from('feedback').insert({ user_id: this.user ? this.user.id : null, kind, payload: item })
        .then(({ error }) => error && console.warn('feedback', error));
    }
    return item;
  }
  acceptAnswer(lang, expected, given) {
    const k = `${lang}|${expected}`;
    const m = (this.data.accepted ||= {});
    m[k] = [...new Set([...(m[k] || []), String(given).trim()])].slice(-6);
    const keys = Object.keys(m); if (keys.length > 500) delete m[keys[0]];
    this.save();
  }
  acceptedAnswers(lang, expected) { return (this.data.accepted || {})[`${lang}|${expected}`] || []; }

  recordVideo(key, patch) {
    const prev = this.data.videos[key] || {};
    this.data.videos[key] = { ...prev, ...patch, key, last: Date.now() };
    const keys = Object.keys(this.data.videos);
    if (keys.length > 200) {
      keys.sort((a, b) => this.data.videos[a].last - this.data.videos[b].last).slice(0, keys.length - 200).forEach((k) => delete this.data.videos[k]);
    }
    this.save();
  }

  /* ---------- accounts ---------- */
  _accounts() { return ls.get(K.accounts, {}); }

  async register({ username, email, password }) {
    username = String(username || '').trim(); email = String(email || '').trim().toLowerCase();
    if (!/^[\p{L}\p{N}_.-]{2,24}$/u.test(username)) throw new StoreError('username_invalid');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new StoreError('email_invalid');
    if (!password || password.length < 6) throw new StoreError('password_short');

    if (this.isCloud) {
      const { data: taken } = await this.sb.from('profiles').select('id').ilike('username', username).limit(1);
      if (taken && taken.length) throw new StoreError('username_taken');
      ls.set(K.guest, this.data);
      const { data, error } = await this.sb.auth.signUp({
        email, password,
        options: { data: { username, native_lang: this.data.nativeLang }, emailRedirectTo: location.origin + location.pathname },
      });
      if (error) throw mapSbError(error);
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) throw new StoreError('email_taken');
      if (data.session) { await this._loadCloudUser(data.session.user); this.emit('auth'); return { ok: true }; }
      return { ok: true, needsConfirm: true };
    }

    const accs = this._accounts();
    const list = Object.values(accs);
    if (list.some((a) => a.username.toLowerCase() === username.toLowerCase())) throw new StoreError('username_taken');
    if (list.some((a) => a.email === email)) throw new StoreError('email_taken');
    const salt = uid(); const hash = await hashPassword(password, salt); const id = uid();
    accs[id] = { id, username, email, salt, hash, created: Date.now() };
    ls.set(K.accounts, accs);
    const data = withDefaults(this.user ? null : this.data);
    if (this.user) { data.nativeLang = this.data.nativeLang; data.uiLang = this.data.uiLang; data.onboarded = true; }
    ls.set(K.data(id), data); ls.del(K.guest); ls.set(K.session, id);
    this.user = { id, username, email }; this.data = data;
    this.emit('auth');
    return { ok: true };
  }

  async login({ identifier, password }) {
    identifier = String(identifier || '').trim();
    if (this.isCloud) {
      if (!identifier.includes('@')) throw new StoreError('email_invalid');
      if (!this.user) ls.set(K.guest, this.data);
      const { data, error } = await this.sb.auth.signInWithPassword({ email: identifier.toLowerCase(), password });
      if (error) throw mapSbError(error);
      await this._loadCloudUser(data.user);
      this.emit('auth');
      return { ok: true };
    }
    const idl = identifier.toLowerCase();
    const acc = Object.values(this._accounts()).find((a) => a.email === idl || a.username.toLowerCase() === idl);
    if (!acc) throw new StoreError('invalid_login');
    const h = await hashPassword(password, acc.salt);
    if (h !== acc.hash) throw new StoreError('invalid_login');
    if (!this.user) ls.set(K.guest, this.data);
    ls.set(K.session, acc.id);
    this.user = { id: acc.id, username: acc.username, email: acc.email };
    this.data = withDefaults(ls.get(K.data(acc.id)));
    this.emit('auth');
    return { ok: true };
  }

  async logout() {
    await this.save(true);
    const keep = { nativeLang: this.data.nativeLang, uiLang: this.data.uiLang, theme: this.data.theme, onboarded: true };
    if (this.isCloud) { try { await this.sb.auth.signOut(); } catch { /* */ } }
    ls.del(K.session);
    this.user = null;
    this.data = withDefaults({ ...(ls.get(K.guest) || {}), ...keep });
    this.emit('auth');
  }

  async updateUsername(username) {
    username = String(username || '').trim();
    if (!/^[\p{L}\p{N}_.-]{2,24}$/u.test(username)) throw new StoreError('username_invalid');
    if (!this.user) return;
    if (this.isCloud) {
      const { error } = await this.sb.from('profiles').update({ username }).eq('id', this.user.id);
      if (error) throw new StoreError(error.code === '23505' ? 'username_taken' : 'generic', error.message);
    } else {
      const accs = this._accounts();
      if (Object.values(accs).some((a) => a.id !== this.user.id && a.username.toLowerCase() === username.toLowerCase())) throw new StoreError('username_taken');
      accs[this.user.id].username = username; ls.set(K.accounts, accs);
    }
    this.user.username = username;
    this.emit('profile');
  }

  async deleteAccount() {
    if (!this.user) return;
    if (this.isCloud) {
      const { error } = await this.sb.rpc('delete_my_account');
      if (error) throw new StoreError('generic', error.message);
      try { await this.sb.auth.signOut(); } catch { /* */ }
    } else {
      const accs = this._accounts(); delete accs[this.user.id]; ls.set(K.accounts, accs);
      ls.del(K.data(this.user.id)); ls.del(K.session);
    }
    const keep = { nativeLang: this.data.nativeLang, uiLang: this.data.uiLang, theme: this.data.theme, onboarded: true };
    this.user = null; this.data = withDefaults(keep); ls.set(K.guest, this.data);
    this.emit('auth');
  }

  async resetProgress() {
    const d = this.data; const fresh = defaultData();
    Object.assign(d, { xpLog: {}, videos: {}, vocab: [], achievements: {}, stats: fresh.stats, bestStreak: 0, scripts: {}, accepted: {} });
    if (this.isCloud && this.user) await this.sb.from('xp_events').delete().eq('user_id', this.user.id);
    await this.save(true);
    this.emit('reset');
  }

  importData(obj) {
    if (!obj || typeof obj !== 'object' || !obj.xpLog) throw new StoreError('import_invalid');
    this.data = withDefaults(obj);
    this.save(true);
  }

  /* ---------- leaderboard ---------- */
  async leaderboard({ lang = 'all', period = 'week' } = {}) {
    if (this.isCloud) {
      const col = period === 'week' ? 'xp_week' : 'xp_total';
      let q;
      if (lang === 'all') q = this.sb.from('leaderboard_all').select('user_id, username, xp_total, xp_week, languages');
      else q = this.sb.from('leaderboard').select('user_id, username, xp_total, xp_week').eq('language', lang);
      const { data, error } = await q.gt(col, 0).order(col, { ascending: false }).limit(100);
      if (error) throw new StoreError('generic', error.message);
      return data.map((r) => ({ id: r.user_id, username: r.username, xp: r[col], languages: r.languages || 1 }));
    }
    const rows = Object.values(this._accounts()).map((a) => {
      const d = this.user && a.id === this.user.id ? this.data : ls.get(K.data(a.id));
      const by = xpByLangOf(d || {}, period);
      const xp = lang === 'all' ? Object.values(by).reduce((x, y) => x + y, 0) : by[lang] || 0;
      return { id: a.id, username: a.username, xp, languages: Object.keys(by).length };
    });
    return rows.filter((r) => r.xp > 0).sort((a, b) => b.xp - a.xp).slice(0, 100);
  }
}

export const store = new Store();
