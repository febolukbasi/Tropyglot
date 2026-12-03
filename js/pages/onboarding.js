// First-visit welcome: native language → languages to learn → level, goal & interests.
import { store } from '../store.js';
import { t } from '../i18n.js';
import { $, $$, icon, openModal, langListHTML, LOGO } from '../ui.js';
import { setNative, rerender } from '../shell.js';
import { TOPICS } from './discover.js';

export function maybeOnboard() {
  const d = store.data;
  if (d.onboarded) return;
  let step = 0;
  const sel = new Set(d.targetLangs);
  const m = openModal({ className: 'onboard', dismissible: false, content: '<div id="ob"></div>' });
  const unsub = store.on('uilang', () => draw());
  const box = $('#ob', m.body);

  function finish() {
    d.onboarded = true;
    d.targetLangs = [...sel];
    store.save();
    unsub();
    m.close();
    rerender();
  }

  function draw() {
    if (!box.isConnected) return;
    const dots = `<div class="ob-dots">${[0, 1, 2].map((i) => `<span class="${i === step ? 'on' : ''}"></span>`).join('')}</div>`;
    if (step === 0) {
      box.innerHTML = `<div class="ob-head">${LOGO}<h2>${t('obWelcome')}</h2><p class="muted">${t('obSpeak')}</p></div>
        <label class="search-field">${icon('search', 16)}<input type="search" id="obSearch" placeholder="${t('searchLanguages')}"></label>
        <div class="picker-list" id="obList">${langListHTML([d.nativeLang])}</div>
        <div class="ob-foot">${dots}<button class="btn btn-primary" data-next>${t('next')} ${icon('chevronRight', 16)}</button></div>`;
      const list = $('#obList', box); const s = $('#obSearch', box);
      s.oninput = () => { list.innerHTML = langListHTML([d.nativeLang], s.value); };
      list.onclick = (e) => { const b = e.target.closest('.picker-item'); if (!b) return; setNative(b.dataset.code); $$('.picker-item', list).forEach((x) => x.classList.toggle('selected', x === b)); };
    } else if (step === 1) {
      box.innerHTML = `<div class="ob-head"><div class="big-emoji">🎯</div><h2>${t('obLearn')}</h2><p class="muted">${t('obLearnSub')}</p></div>
        <label class="search-field">${icon('search', 16)}<input type="search" id="obSearch" placeholder="${t('searchLanguages')}"></label>
        <div class="picker-list" id="obList">${langListHTML([...sel])}</div>
        <div class="ob-foot">${dots}<div class="btn-row"><button class="btn btn-ghost" data-back>${t('back')}</button><button class="btn btn-primary" data-next>${t('next')} ${icon('chevronRight', 16)}</button></div></div>`;
      const list = $('#obList', box); const s = $('#obSearch', box);
      s.oninput = () => { list.innerHTML = langListHTML([...sel], s.value); };
      list.onclick = (e) => { const b = e.target.closest('.picker-item'); if (!b) return; const c = b.dataset.code; sel.has(c) ? sel.delete(c) : sel.add(c); b.classList.toggle('selected'); };
    } else {
      const goals = [[20, 'goalCasual'], [50, 'goalRegular'], [100, 'goalSerious'], [200, 'goalIntense']];
      box.innerHTML = `<div class="ob-head"><div class="big-emoji">🌴</div><h2>${t('obLevel')}</h2></div>
        <div class="seg full" id="obLevel">${['beginner', 'intermediate', 'advanced'].map((l) => `<button class="${d.level === l ? 'active' : ''}" data-level="${l}">${t('level_' + l)}</button>`).join('')}</div>
        <h3 class="ob-sub">${t('dailyGoal')}</h3>
        <div class="goal-grid">${goals.map(([n, k]) => `<button class="goal ${d.dailyGoal === n ? 'active' : ''}" data-goal="${n}"><strong>${t(k)}</strong><span class="muted small">${n} XP</span></button>`).join('')}</div>
        <h3 class="ob-sub">${t('interests')}</h3>
        <div class="chips">${TOPICS.map((tp) => `<button class="chip ${d.interests.includes(tp) ? 'active' : ''}" data-topic="${tp}">${t('topic_' + tp)}</button>`).join('')}</div>
        <div class="ob-foot">${dots}<div class="btn-row"><button class="btn btn-ghost" data-back>${t('back')}</button><button class="btn btn-primary" data-finish>${t('letsGo')} 🚀</button></div></div>`;
    }
  }

  box.addEventListener('click', (e) => {
    if (e.target.closest('[data-next]')) { step++; draw(); return; }
    if (e.target.closest('[data-back]')) { step--; draw(); return; }
    if (e.target.closest('[data-finish]')) { finish(); return; }
    const lv = e.target.closest('[data-level]'); if (lv) { d.level = lv.dataset.level; draw(); return; }
    const g = e.target.closest('[data-goal]'); if (g) { d.dailyGoal = +g.dataset.goal; draw(); return; }
    const tp = e.target.closest('[data-topic]'); if (tp) { const k = tp.dataset.topic; d.interests = d.interests.includes(k) ? d.interests.filter((x) => x !== k) : [...d.interests, k]; draw(); }
  });
  draw();
  const skip = document.createElement('button');
  skip.className = 'link-btn ob-skip'; skip.textContent = '✕';
  skip.setAttribute('aria-label', t('skip'));
  skip.onclick = finish;
  $('.modal', m.el).appendChild(skip);
}

