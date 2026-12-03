import { store } from '../store.js';
import { t } from '../i18n.js';
import { $, esc, icon, pickLanguage, fmtNum } from '../ui.js';
import { langName } from '../languages.js';

const state = { lang: 'all', period: 'week', extra: [] };

export async function leaderboard(view) {
  const d = store.data;
  const langs = [...new Set([...d.targetLangs, ...Object.keys(store.xpByLang()), ...state.extra])].filter((l) => l !== 'other');
  view.innerHTML = `<div class="page-head"><h1>${t('navLeaderboard')}</h1><p class="muted">${t('leaderboardSub')}</p></div>
    <div class="filters">
      <div class="chips"><button class="chip ${state.lang === 'all' ? 'active' : ''}" data-lang="all">🌍 ${t('allLanguages')}</button>
        ${langs.map((l) => `<button class="chip ${state.lang === l ? 'active' : ''}" data-lang="${l}">${esc(langName(l))}</button>`).join('')}
        <button class="chip chip-add" id="moreLang" aria-label="${t('addLanguage')}">${icon('plus', 14)}</button></div>
      <div class="seg"><button class="${state.period === 'week' ? 'active' : ''}" data-period="week">${t('last7Days')}</button><button class="${state.period === 'all' ? 'active' : ''}" data-period="all">${t('allTime')}</button></div>
    </div>
    ${!store.user ? `<div class="banner"><span>🏆 ${t('joinLeaderboard')}</span><a class="btn btn-primary btn-sm" href="#/signup">${t('signUp')}</a></div>` : ''}
    <div class="card lb-card" id="lbBody"><div class="study-loading"><div class="spinner"></div></div></div>
    ${!store.isCloud ? `<p class="muted small center">${icon('help', 14)} ${t('localLeaderboard')}</p>` : ''}`;

  view.onclick = async (e) => {
    const l = e.target.closest('[data-lang]'); if (l) { state.lang = l.dataset.lang; leaderboard(view); return; }
    const p = e.target.closest('[data-period]'); if (p) { state.period = p.dataset.period; leaderboard(view); return; }
    if (e.target.closest('#moreLang')) {
      const c = await pickLanguage({ title: t('chooseLanguage') });
      if (c) { if (!state.extra.includes(c)) state.extra.push(c); state.lang = c; leaderboard(view); }
    }
  };

  const body = $('#lbBody');
  let rows = [];
  try { rows = await store.leaderboard({ lang: state.lang, period: state.period }); } catch (e) {
    body.innerHTML = `<p class="muted center pad">${t('leaderboardError')} (${esc(e.message)})</p>`; return;
  }
  if (!body.isConnected) return;
  const me = store.user && store.user.id;
  if (!rows.length) { body.innerHTML = `<div class="empty"><div class="big-emoji">🏁</div><p class="muted">${t('leaderboardEmpty')}</p></div>`; return; }
  const medal = ['🥇', '🥈', '🥉'];
  const myIdx = rows.findIndex((r) => r.id === me);
  body.innerHTML = `<ol class="lb-list">${rows.map((r, i) => `<li class="lb-row ${r.id === me ? 'me' : ''} ${i < 3 ? 'top' : ''}">
      <span class="lb-rank">${i < 3 ? medal[i] : i + 1}</span>
      <span class="avatar sm" style="--h:${hue(r.username)}">${esc(r.username.slice(0, 1).toUpperCase())}</span>
      <span class="lb-name">${esc(r.username)}${r.id === me ? ` <span class="badge badge-accent">${t('you')}</span>` : ''}</span>
      ${state.lang === 'all' && r.languages > 1 ? `<span class="muted small hide-sm">${t('nLanguages', { n: r.languages })}</span>` : ''}
      <span class="lb-xp">${fmtNum(r.xp)} XP</span></li>`).join('')}</ol>
    ${me && myIdx < 0 ? `<div class="lb-row me standalone"><span class="lb-rank">—</span><span class="lb-name">${esc(store.user.username)}</span><span class="lb-xp">${fmtNum(state.lang === 'all' ? store.totalXP(state.period === 'week' ? 'week' : undefined) : (store.xpByLang(state.period === 'week' ? 'week' : undefined)[state.lang] || 0))} XP</span></div>` : ''}`;
}

function hue(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
