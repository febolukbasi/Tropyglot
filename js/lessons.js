// Pasted transcripts and sample lesson picker.
import { store, ls, uid } from './store.js';
import { t } from './i18n.js';
import { $, esc, icon, toast, go, openModal, pickLanguage } from './ui.js';
import { langName } from './languages.js';
import { parseTranscriptText, extractVideoId } from './transcript.js';
import { SAMPLES } from './samples.js';

export function loadPasted(id) { return ls.get('tg.paste.' + id); }

function savePasted(lesson) {
  const id = uid().slice(0, 12);
  const idx = ls.get('tg.paste.idx', []);
  idx.push(id);
  while (idx.length > 30) ls.del('tg.paste.' + idx.shift());
  ls.set('tg.paste.idx', idx);
  ls.set('tg.paste.' + id, lesson);
  return id;
}

export function openPasteDialog({ videoId = '', title = '', lang = '' } = {}) {
  let srcLang = lang || store.data.targetLangs[0] || 'en';
  const m = openModal({
    title: t('pasteTitle'), wide: true,
    content: `<form class="form" id="pasteForm">
      <p class="muted small">${t('pasteIntro')}</p>
      <div class="form-row two">
        <label class="field"><span>${t('videoLinkOptional')}</span><input class="input" name="url" value="${videoId ? 'https://youtu.be/' + esc(videoId) : ''}" placeholder="https://youtube.com/watch?v=…"></label>
        <label class="field"><span>${t('titleOptional')}</span><input class="input" name="title" value="${esc(title)}" maxlength="120"></label>
      </div>
      <div class="field"><span>${t('transcriptLanguage')}</span><button type="button" class="select-btn" id="pasteLang">${esc(langName(srcLang))} ${icon('chevron', 14)}</button></div>
      <label class="field"><span>${t('transcriptText')}</span><textarea class="input" name="text" rows="9" placeholder="${t('pastePlaceholderText')}" required></textarea></label>
      <div class="paste-file"><label class="btn btn-ghost btn-sm">${icon('upload', 16)} ${t('uploadSubtitleFile')}<input type="file" accept=".srt,.vtt,.txt,text/plain" hidden></label><span class="muted small">.srt · .vtt · .txt</span></div>
      <details class="howto"><summary>${icon('help', 16)} ${t('howCopyTitle')}</summary><ol><li>${t('howCopy1')}</li><li>${t('howCopy2')}</li><li>${t('howCopy3')}</li><li>${t('howCopy4')}</li></ol></details>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-close>${t('cancel')}</button><button class="btn btn-primary" type="submit">${t('startLearning')}</button></div>
    </form>`,
  });
  const form = $('#pasteForm', m.body);
  $('#pasteLang', m.body).onclick = async () => {
    const c = await pickLanguage({ title: t('transcriptLanguage'), selected: [srcLang] });
    if (c) { srcLang = c; $('#pasteLang', m.body).innerHTML = `${esc(langName(c))} ${icon('chevron', 14)}`; }
  };
  $('input[type=file]', m.body).onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    if (f.size > 2_000_000) return toast(t('fileTooBig'), { type: 'error' });
    form.text.value = await f.text();
    if (!form.title.value) form.title.value = f.name.replace(/\.[^.]+$/, '');
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const lines = parseTranscriptText(form.text.value, srcLang).slice(0, 3000);
    if (lines.length < 1) return toast(t('pasteEmpty'), { type: 'error' });
    const vid = extractVideoId(form.url.value) || null;
    const id = savePasted({ videoId: vid, title: form.title.value.trim() || lines[0].text.slice(0, 60), lang: srcLang, lines, created: Date.now() });
    m.close();
    go('study?paste=' + id);
  };
}

export function openSamplePicker() {
  const targets = store.data.targetLangs;
  const list = Object.values(SAMPLES).sort((a, b) => (targets.includes(b.lang) - targets.includes(a.lang)));
  const m = openModal({
    title: t('chooseSample'),
    content: `<p class="muted small">${t('sampleIntro')}</p><div class="sample-list">${list.map((s) => `
      <button class="sample-item" data-lang="${s.lang}"><span class="si-lang">${esc(langName(s.lang))}</span><span class="si-title" lang="${s.lang}">${esc(s.title)}</span><span class="badge">${esc(s.level)}</span></button>`).join('')}</div>`,
  });
  m.body.addEventListener('click', (e) => {
    const b = e.target.closest('.sample-item'); if (!b) return;
    m.close(); go('study?sample=' + b.dataset.lang);
  });
}
