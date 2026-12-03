import { store, dayKey, addDays, ACHIEVEMENTS, levelFromXP } from '../store.js';
import { t, uiLang } from '../i18n.js';
import { esc, icon, ring, fmtNum, relTime } from '../ui.js';
import { langName } from '../languages.js';

export async function progress(view) {
  const d = store.data; const s = d.stats;
  const total = store.totalXP(); const week = store.totalXP('week');
  const by = Object.entries(store.xpByLang()).sort((a, b) => b[1] - a[1]);
  const lvl = levelFromXP(total);
  const accuracy = s.answered ? Math.round((s.correct / s.answered) * 100) : null;
  const mastered = d.vocab.filter((v) => (v.interval || 0) >= 21).length;
  const history = Object.values(d.videos).sort((a, b) => b.last - a.last).slice(0, 12);
  const unlocked = Object.keys(d.achievements).length;

  view.innerHTML = `
  <div class="page-head row-between">
    <div><h1>${store.user ? esc(store.user.username) : t('yourProgress')}</h1><p class="muted">${store.user ? t('progressSub') : t('guestProgress')}</p></div>
    <div class="btn-row"><a class="btn btn-ghost" href="#/leaderboard">🏆 ${t('navLeaderboard')}</a>${!store.user ? `<a class="btn btn-primary" href="#/signup">${t('createAccount')}</a>` : ''}</div>
  </div>

  <section class="level-card card">
    <div class="result-ring">${ring(lvl.progress, 110, 9)}<span>${lvl.level}</span></div>
    <div class="level-info">
      <div class="muted small">${t('level')}</div>
      <div class="level-title">${t('levelN', { n: lvl.level })}</div>
      <div class="muted small">${t('xpToNext', { n: fmtNum(lvl.toNext) })}</div>
      <div class="level-stats"><span>⭐ ${fmtNum(total)} XP</span><span>📅 ${t('thisWeek')}: ${fmtNum(week)} XP</span><span>🔥 ${t('nDays', { n: store.streak() })} (${t('best')}: ${store.bestStreak()})</span></div>
    </div>
  </section>

  <section class="stats-grid">
    ${statTile('🎬', t('videosCompleted'), s.videosCompleted)}
    ${statTile('⏱️', t('minutesWatched'), s.minutes)}
    ${statTile('📚', t('wordsSaved'), d.vocab.length)}
    ${statTile('🏆', t('mastered'), mastered)}
    ${statTile('📝', t('quizzesTaken'), s.quizzes)}
    ${statTile('🎯', t('accuracy'), accuracy == null ? '—' : accuracy + '%')}
    ${statTile('🎧', t('dictations'), s.dictations)}
    ${statTile('🧠', t('reviews'), s.reviews)}
    ${statTile('🎤', t('linesSpoken'), s.speaking || 0)}
    ${statTile('✍️', t('charsLearned'), Object.values(d.scripts || {}).reduce((a, m) => a + Object.values(m).filter((e) => e.s >= 3).length, 0))}
  </section>

  <section class="card chart-card">
    <div class="section-head"><h2>${t('last30Days')}</h2><span class="muted small">${t('dailyGoalLine', { n: d.dailyGoal })}</span></div>
    ${chart(d)}
  </section>

  <section class="two-col">
    <div class="card">
      <div class="section-head"><h2>${t('languages')}</h2></div>
      ${by.length ? by.map(([l, xp]) => { const lv = levelFromXP(xp); return `<div class="lang-row">
        <div class="lr-top"><strong>${esc(langName(l))}</strong><span class="muted small">${t('levelN', { n: lv.level })} · ${fmtNum(xp)} XP</span></div>
        <div class="bar"><div style="width:${Math.round(lv.progress * 100)}%"></div></div></div>`; }).join('') : `<p class="muted">${t('noXPYet')}</p>`}
    </div>
    <div class="card">
      <div class="section-head"><h2>${t('achievements')}</h2><span class="muted small">${unlocked} / ${ACHIEVEMENTS.length}</span></div>
      <div class="ach-grid">${ACHIEVEMENTS.map((a) => {
        const at = d.achievements[a.id];
        return `<div class="ach ${at ? 'on' : ''}" title="${t('ach_' + a.id + '_d')}"><span class="ach-icon">${a.icon}</span><span class="ach-name">${t('ach_' + a.id)}</span><span class="ach-desc">${t('ach_' + a.id + '_d')}</span></div>`;
      }).join('')}</div>
    </div>
  </section>

  <section class="card">
    <div class="section-head"><h2>${t('history')}</h2></div>
    ${history.length ? `<div class="history-list">${history.map((v) => {
      const href = v.id && v.source !== 'paste' ? `#/study?v=${v.id}` : v.sample ? `#/study?sample=${v.sample}` : v.paste ? `#/study?paste=${v.paste}` : '#/';
      return `<a class="history-row" href="${href}"><span class="hr-title" dir="auto">${esc(v.title || '')}</span>
        <span class="badge">${esc(langName(v.lang))}</span>
        <span class="muted small">${Math.round((v.progress || 0) * 100)}%${v.quizBest != null ? ' · 📝 ' + v.quizBest + '%' : ''}</span>
        <span class="muted small hide-sm">${relTime(v.last)}</span>${v.completed ? icon('check', 16) : ''}</a>`;
    }).join('')}</div>` : `<p class="muted">${t('noHistory')}</p>`}
  </section>`;
}

function statTile(emoji, label, value) {
  return `<div class="stat-tile"><span class="st-emoji">${emoji}</span><span class="st-value">${typeof value === 'number' ? fmtNum(value) : value}</span><span class="st-label">${label}</span></div>`;
}

function chart(d) {
  const days = []; let k = addDays(dayKey(), -29);
  for (let i = 0; i < 30; i++) { days.push(k); k = addDays(k, 1); }
  const vals = days.map((day) => Object.values(d.xpLog[day] || {}).reduce((a, b) => a + b, 0));
  const max = Math.max(d.dailyGoal * 1.2, ...vals, 10);
  const W = 600; const H = 160; const bw = W / 30;
  const gy = H - (d.dailyGoal / max) * H;
  let fmt;
  try { fmt = new Intl.DateTimeFormat(uiLang(), { day: 'numeric', month: 'short' }); } catch { fmt = { format: (x) => x.toDateString() }; }
  const bars = vals.map((v, i) => {
    const h = Math.max(v ? 3 : 0, (v / max) * H);
    const [y, m, dd] = days[i].split('-').map(Number);
    const label = fmt.format(new Date(y, m - 1, dd));
    return `<g><title>${esc(label)}: ${v} XP</title><rect x="${i * bw + 3}" y="${H - h}" width="${bw - 6}" height="${h}" rx="3" class="${v >= d.dailyGoal ? 'met' : v ? 'part' : ''}"/>
      ${!v ? `<rect x="${i * bw + 3}" y="${H - 3}" width="${bw - 6}" height="3" rx="1.5" class="empty"/>` : ''}</g>`;
  }).join('');
  const lbl = (i) => { const [y, m, dd] = days[i].split('-').map(Number); return esc(fmt.format(new Date(y, m - 1, dd))); };
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${t('last30Days')}">
    <line x1="0" x2="${W}" y1="${gy}" y2="${gy}" class="goal-line" vector-effect="non-scaling-stroke"/>${bars}</svg>
    <div class="chart-axis"><span>${lbl(0)}</span><span>${lbl(15)}</span><span>${lbl(29)}</span></div>`;
}
