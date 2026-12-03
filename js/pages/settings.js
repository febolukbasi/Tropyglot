import { store, cloudSettings } from '../store.js';
import { t, BUILTIN_UI } from '../i18n.js';
import { $, esc, icon, toast, go, pickLanguage, confirmDialog, downloadFile } from '../ui.js';
import { langName } from '../languages.js';
import { workerUrl, health } from '../services.js';
import { CONFIG } from '../config.js';
import { applyTheme, applyUi, setNative, rerender } from '../shell.js';
import { TOPICS } from './discover.js';
import { errText } from './auth.js';

export async function settings(view) {
  const d = store.data; const u = store.user;
  const goals = [[20, 'goalCasual'], [50, 'goalRegular'], [100, 'goalSerious'], [200, 'goalIntense']];
  view.innerHTML = `<div class="page-head"><h1>${t('settings')}</h1></div>
  <div class="settings">
    <section class="card set-section">
      <h2>${icon('user', 18)} ${t('account')}</h2>
      ${u ? `<div class="set-row"><div><div class="set-label">${t('username')}</div><div class="muted small">${esc(u.email || '')}</div></div>
          <form class="inline-form" id="unameForm"><input class="input" name="u" value="${esc(u.username)}" maxlength="24"><button class="btn btn-ghost btn-sm">${t('save')}</button></form></div>
        <div class="set-row"><div class="set-label">${t('storageMode')}</div><span class="badge">${store.isCloud ? t('modeCloud') : t('modeLocal')}</span></div>
        <div class="set-row"><button class="btn btn-ghost" id="logout">${icon('logout', 16)} ${t('logOut')}</button></div>`
      : `<p class="muted">${t('guestInfo')}</p><div class="btn-row"><a class="btn btn-primary" href="#/signup">${t('createAccount')}</a><a class="btn btn-ghost" href="#/login">${t('logIn')}</a></div>`}
    </section>

    <section class="card set-section">
      <h2>${icon('globe', 18)} ${t('languages')}</h2>
      <div class="set-row"><div><div class="set-label">${t('translateTo')}</div><div class="muted small">${t('translateToSub')}</div></div>
        <button class="select-btn" id="setNative">${esc(langName(d.nativeLang))} ${icon('chevron', 14)}</button></div>
      <div class="set-row"><div><div class="set-label">${t('interfaceLanguage')}</div><div class="muted small">${t('interfaceLanguageSub')}</div></div>
        <button class="select-btn" id="setUi">${d.uiLang === 'auto' ? t('sameAsTranslation') : esc(langName(d.uiLang))} ${icon('chevron', 14)}</button></div>
      <div class="set-row"><div><div class="set-label">${t('learningLanguages')}</div><div class="muted small">${d.targetLangs.length ? d.targetLangs.map((l) => esc(langName(l))).join(', ') : t('noneYet')}</div></div>
        <button class="btn btn-ghost btn-sm" id="setTargets">${t('edit')}</button></div>
      <div class="set-row"><div class="set-label">${t('yourLevel')}</div>
        <div class="seg" id="levelSeg">${['beginner', 'intermediate', 'advanced'].map((l) => `<button class="${d.level === l ? 'active' : ''}" data-level="${l}">${t('level_' + l)}</button>`).join('')}</div></div>
      <div class="set-row col"><div class="set-label">${t('interests')}</div>
        <div class="chips" id="interestChips">${TOPICS.map((tp) => `<button class="chip ${d.interests.includes(tp) ? 'active' : ''}" data-topic="${tp}">${t('topic_' + tp)}</button>`).join('')}</div></div>
    </section>

    <section class="card set-section">
      <h2>${icon('star', 18)} ${t('goalsAndStudy')}</h2>
      <div class="set-row col"><div class="set-label">${t('dailyGoal')}</div>
        <div class="goal-grid">${goals.map(([n, k]) => `<button class="goal ${d.dailyGoal === n ? 'active' : ''}" data-goal="${n}"><strong>${t(k)}</strong><span class="muted small">${n} XP / ${t('day')}</span></button>`).join('')}</div></div>
      <div class="set-row"><div><div class="set-label">${t('autoAddMissed')}</div><div class="muted small">${t('autoAddMissedSub')}</div></div>
        <label class="switch"><input type="checkbox" id="autoAdd" ${d.prefs.autoAddMissed ? 'checked' : ''}><span></span></label></div>
      <div class="set-row"><div><div class="set-label">${t('voiceSpeed')}</div><div class="muted small">${t('voiceSpeedSub')}</div></div>
        <select class="input select" id="ttsRate">${[0.6, 0.75, 0.9, 1, 1.1].map((r) => `<option value="${r}" ${d.prefs.ttsRate === r ? 'selected' : ''}>${r}×</option>`).join('')}</select></div>
    </section>

    <section class="card set-section">
      <h2>${icon('eye', 18)} ${t('appearance')}</h2>
      <div class="set-row"><div class="set-label">${t('theme')}</div>
        <div class="seg" id="themeSeg">${[['auto', 'themeAuto'], ['light', 'themeLight'], ['dark', 'themeDark']].map(([k, l]) => `<button class="${d.theme === k ? 'active' : ''}" data-theme="${k}">${t(l)}</button>`).join('')}</div></div>
    </section>

    <section class="card set-section">
      <h2>${icon('download', 18)} ${t('yourData')}</h2>
      <div class="btn-row wrap">
        <button class="btn btn-ghost" id="exportData">${icon('download', 16)} ${t('exportData')}</button>
        <label class="btn btn-ghost">${icon('upload', 16)} ${t('importData')}<input type="file" id="importData" accept="application/json,.json" hidden></label>
        <button class="btn btn-ghost danger-text" id="resetProgress">${t('resetProgress')}</button>
        ${u ? `<button class="btn btn-ghost danger-text" id="deleteAccount">${icon('trash', 16)} ${t('deleteAccount')}</button>` : ''}
      </div>
    </section>

    <details class="card set-section adv">
      <summary><h2>${icon('settings', 18)} ${t('connections')}</h2><span class="muted small">${t('connectionsSub')}</span></summary>
      <div class="set-row col">
        <div class="set-label">Worker URL <span id="workerStatus" class="badge">${workerUrl() ? '…' : t('notConnected')}</span></div>
        <form class="inline-form" id="workerForm"><input class="input" name="w" placeholder="https://tropyglot.yourname.workers.dev" value="${esc(localStorage.getItem('tg.workerUrl') || '')}"><button class="btn btn-ghost btn-sm">${t('saveAndTest')}</button></form>
        <p class="muted small">${CONFIG.WORKER_URL ? t('configuredInFile') + ' ' + esc(CONFIG.WORKER_URL) : t('workerHelp')}</p>
      </div>
      <div class="set-row col">
        <div class="set-label">Supabase <span class="badge">${store.isCloud ? t('connected') : store.cloudError ? t('error') : t('notConnected')}</span></div>
        <form class="form" id="sbForm"><input class="input" name="url" placeholder="https://xxxx.supabase.co" value="${esc(localStorage.getItem('tg.sbUrl') || '')}">
          <input class="input" name="key" placeholder="anon / publishable key" value="${esc(localStorage.getItem('tg.sbKey') || '')}">
          <div><button class="btn btn-ghost btn-sm">${t('saveAndReload')}</button></div></form>
        <p class="muted small">${cloudSettings().url && !localStorage.getItem('tg.sbUrl') ? t('configuredInFile') + ' ' + esc(cloudSettings().url) : t('supabaseHelp')}${store.cloudError ? ' — ' + esc(store.cloudError) : ''}</p>
      </div>
    </details>

    <section class="about muted small center">
      <p>Tropyglot · ${t('aboutLine')}</p>
      <p>${t('privacyLine')}</p>
    </section>
  </div>`;

  const save = () => store.save();
  const uf = $('#unameForm');
  if (uf) uf.onsubmit = async (e) => { e.preventDefault(); try { await store.updateUsername(uf.u.value); toast(t('saved'), { type: 'success' }); rerender(); } catch (err) { toast(errText(err), { type: 'error' }); } };
  const lo = $('#logout'); if (lo) lo.onclick = async () => { await store.logout(); go(''); };
  $('#setNative').onclick = async () => { const c = await pickLanguage({ title: t('translateToTitle'), subtitle: t('translateToSub'), selected: [d.nativeLang] }); if (c) setNative(c); };
  $('#setUi').onclick = async () => {
    const c = await pickLanguage({ title: t('interfaceLanguage'), subtitle: t('interfaceLanguageNote', { list: BUILTIN_UI.map((x) => langName(x)).join(', ') }), selected: [d.uiLang === 'auto' ? d.nativeLang : d.uiLang] });
    if (c) { d.uiLang = c === d.nativeLang ? 'auto' : c; save(); applyUi(); rerender(); }
  };
  $('#setTargets').onclick = async () => { const c = await pickLanguage({ title: t('learningLanguages'), multi: true, selected: d.targetLangs }); if (c) { d.targetLangs = c; save(); rerender(); } };
  view.onclick = (e) => {
    const lv = e.target.closest('[data-level]'); if (lv) { d.level = lv.dataset.level; save(); rerender(); return; }
    const tp = e.target.closest('[data-topic]'); if (tp) { const k = tp.dataset.topic; d.interests = d.interests.includes(k) ? d.interests.filter((x) => x !== k) : [...d.interests, k]; tp.classList.toggle('active'); save(); return; }
    const g = e.target.closest('[data-goal]'); if (g) { d.dailyGoal = +g.dataset.goal; save(); rerender(); return; }
    const th = e.target.closest('[data-theme]'); if (th) { d.theme = th.dataset.theme; save(); applyTheme(); rerender(); }
  };
  $('#autoAdd').onchange = (e) => { d.prefs.autoAddMissed = e.target.checked; save(); };
  $('#ttsRate').onchange = (e) => { d.prefs.ttsRate = +e.target.value; save(); };
  $('#exportData').onclick = () => downloadFile(`tropyglot-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(d, null, 2), 'application/json');
  $('#importData').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { store.importData(JSON.parse(await f.text())); toast(t('imported'), { type: 'success' }); applyUi(); applyTheme(); rerender(); } catch { toast(t('importFailed'), { type: 'error' }); }
  };
  $('#resetProgress').onclick = async () => {
    if (await confirmDialog({ title: t('resetProgress'), message: t('resetConfirm'), confirm: t('resetProgress'), danger: true })) { await store.resetProgress(); toast(t('done')); rerender(); }
  };
  const del = $('#deleteAccount');
  if (del) del.onclick = async () => {
    if (await confirmDialog({ title: t('deleteAccount'), message: t('deleteConfirm'), confirm: t('deleteAccount'), danger: true })) {
      try { await store.deleteAccount(); toast(t('accountDeleted')); go(''); } catch (err) { toast(errText(err), { type: 'error' }); }
    }
  };
  const wf = $('#workerForm');
  const testWorker = async () => {
    const st = $('#workerStatus'); if (!st) return;
    if (!workerUrl()) { st.textContent = t('notConnected'); return; }
    st.textContent = '…';
    const h = await health(true);
    if (!st.isConnected) return;
    st.textContent = h ? `${t('connected')}${h.ai ? ' · AI ✓' : ''}` : t('error');
    st.className = 'badge ' + (h ? 'badge-accent' : 'badge-danger');
  };
  wf.onsubmit = (e) => {
    e.preventDefault();
    const v = wf.w.value.trim();
    if (v) localStorage.setItem('tg.workerUrl', v.replace(/\/+$/, '')); else localStorage.removeItem('tg.workerUrl');
    testWorker();
  };
  testWorker();
  $('#sbForm').onsubmit = (e) => {
    e.preventDefault(); const f = e.target;
    if (f.url.value.trim()) localStorage.setItem('tg.sbUrl', f.url.value.trim()); else localStorage.removeItem('tg.sbUrl');
    if (f.key.value.trim()) localStorage.setItem('tg.sbKey', f.key.value.trim()); else localStorage.removeItem('tg.sbKey');
    location.reload();
  };
}
