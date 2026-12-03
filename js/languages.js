// Languages supported for translation. [code, English name, native name]
const RAW = [
  ['af', 'Afrikaans', 'Afrikaans'], ['sq', 'Albanian', 'Shqip'], ['am', 'Amharic', 'አማርኛ'],
  ['ar', 'Arabic', 'العربية'], ['hy', 'Armenian', 'Հայերեն'], ['az', 'Azerbaijani', 'Azərbaycanca'],
  ['eu', 'Basque', 'Euskara'], ['be', 'Belarusian', 'Беларуская'], ['bn', 'Bengali', 'বাংলা'],
  ['bs', 'Bosnian', 'Bosanski'], ['bg', 'Bulgarian', 'Български'], ['my', 'Burmese', 'မြန်မာ'],
  ['ca', 'Catalan', 'Català'], ['zh-CN', 'Chinese (Simplified)', '中文（简体）'],
  ['zh-TW', 'Chinese (Traditional)', '中文（繁體）'], ['hr', 'Croatian', 'Hrvatski'],
  ['cs', 'Czech', 'Čeština'], ['da', 'Danish', 'Dansk'], ['nl', 'Dutch', 'Nederlands'],
  ['en', 'English', 'English'], ['eo', 'Esperanto', 'Esperanto'], ['et', 'Estonian', 'Eesti'],
  ['tl', 'Filipino', 'Filipino'], ['fi', 'Finnish', 'Suomi'], ['fr', 'French', 'Français'],
  ['gl', 'Galician', 'Galego'], ['ka', 'Georgian', 'ქართული'], ['de', 'German', 'Deutsch'],
  ['el', 'Greek', 'Ελληνικά'], ['gu', 'Gujarati', 'ગુજરાતી'], ['ht', 'Haitian Creole', 'Kreyòl ayisyen'],
  ['ha', 'Hausa', 'Hausa'], ['he', 'Hebrew', 'עברית'], ['hi', 'Hindi', 'हिन्दी'],
  ['hu', 'Hungarian', 'Magyar'], ['is', 'Icelandic', 'Íslenska'], ['ig', 'Igbo', 'Igbo'],
  ['id', 'Indonesian', 'Bahasa Indonesia'], ['ga', 'Irish', 'Gaeilge'], ['it', 'Italian', 'Italiano'],
  ['ja', 'Japanese', '日本語'], ['jv', 'Javanese', 'Basa Jawa'], ['kn', 'Kannada', 'ಕನ್ನಡ'],
  ['kk', 'Kazakh', 'Қазақ тілі'], ['km', 'Khmer', 'ខ្មែរ'], ['ko', 'Korean', '한국어'],
  ['ku', 'Kurdish', 'Kurdî'], ['ky', 'Kyrgyz', 'Кыргызча'], ['lo', 'Lao', 'ລາວ'],
  ['la', 'Latin', 'Latina'], ['lv', 'Latvian', 'Latviešu'], ['lt', 'Lithuanian', 'Lietuvių'],
  ['lb', 'Luxembourgish', 'Lëtzebuergesch'], ['mk', 'Macedonian', 'Македонски'], ['mg', 'Malagasy', 'Malagasy'],
  ['ms', 'Malay', 'Bahasa Melayu'], ['ml', 'Malayalam', 'മലയാളം'], ['mt', 'Maltese', 'Malti'],
  ['mi', 'Maori', 'Māori'], ['mr', 'Marathi', 'मराठी'], ['mn', 'Mongolian', 'Монгол'],
  ['ne', 'Nepali', 'नेपाली'], ['no', 'Norwegian', 'Norsk'], ['ps', 'Pashto', 'پښتو'],
  ['fa', 'Persian', 'فارسی'], ['pl', 'Polish', 'Polski'], ['pt', 'Portuguese', 'Português'],
  ['pa', 'Punjabi', 'ਪੰਜਾਬੀ'], ['ro', 'Romanian', 'Română'], ['ru', 'Russian', 'Русский'],
  ['sr', 'Serbian', 'Српски'], ['si', 'Sinhala', 'සිංහල'], ['sk', 'Slovak', 'Slovenčina'],
  ['sl', 'Slovenian', 'Slovenščina'], ['so', 'Somali', 'Soomaali'], ['es', 'Spanish', 'Español'],
  ['su', 'Sundanese', 'Basa Sunda'], ['sw', 'Swahili', 'Kiswahili'], ['sv', 'Swedish', 'Svenska'],
  ['tg', 'Tajik', 'Тоҷикӣ'], ['ta', 'Tamil', 'தமிழ்'], ['te', 'Telugu', 'తెలుగు'],
  ['th', 'Thai', 'ไทย'], ['tr', 'Turkish', 'Türkçe'], ['uk', 'Ukrainian', 'Українська'],
  ['ur', 'Urdu', 'اردو'], ['uz', 'Uzbek', 'Oʻzbek'], ['vi', 'Vietnamese', 'Tiếng Việt'],
  ['cy', 'Welsh', 'Cymraeg'], ['xh', 'Xhosa', 'isiXhosa'], ['yi', 'Yiddish', 'ייִדיש'],
  ['yo', 'Yoruba', 'Yorùbá'], ['zu', 'Zulu', 'isiZulu'],
];

export const LANGUAGES = RAW.map(([code, name, native]) => ({ code, name, native }));
const BY_CODE = new Map(LANGUAGES.map((l) => [l.code, l]));

export const RTL = new Set(['ar', 'he', 'fa', 'ur', 'ps', 'yi']);
const NO_SPACE = new Set(['ja', 'zh-CN', 'zh-TW', 'th', 'lo', 'km', 'my']);

const SPECIAL = {
  iw: 'he', jw: 'jv', fil: 'tl', nb: 'no', nn: 'no', zh: 'zh-CN', 'zh-hans': 'zh-CN', 'zh-cn': 'zh-CN',
  'zh-sg': 'zh-CN', 'zh-hant': 'zh-TW', 'zh-tw': 'zh-TW', 'zh-hk': 'zh-TW', 'zh-mo': 'zh-TW', ckb: 'ku', kmr: 'ku',
};

/** Turn any language tag (YouTube, browser, etc.) into one of our codes. */
export function normalizeLang(code) {
  if (!code) return '';
  const lower = String(code).trim().replace(/_/g, '-').toLowerCase();
  if (SPECIAL[lower]) return SPECIAL[lower];
  if (lower.startsWith('zh-hans')) return 'zh-CN';
  if (lower.startsWith('zh-hant')) return 'zh-TW';
  const base = lower.split('-')[0];
  if (SPECIAL[base]) return SPECIAL[base];
  return base;
}

export function getLang(code) {
  const c = normalizeLang(code);
  return BY_CODE.get(c) || { code: c, name: c ? c.toUpperCase() : '?', native: c ? c.toUpperCase() : '?' };
}

export const isKnownLang = (code) => BY_CODE.has(normalizeLang(code));
export const isRTL = (code) => RTL.has(normalizeLang(code));
export const usesSpaces = (code) => !NO_SPACE.has(normalizeLang(code));

let displayNames = null;
let displayLang = null;
const DN_MAP = { 'zh-CN': 'zh-Hans', 'zh-TW': 'zh-Hant', tl: 'fil' };

/** Name of a language written in the interface language (e.g. "İspanyolca" for a Turkish UI). */
export function langName(code, ui = document.documentElement.lang || 'en') {
  const l = getLang(code);
  try {
    if (!displayNames || displayLang !== ui) {
      displayNames = new Intl.DisplayNames([ui, 'en'], { type: 'language' });
      displayLang = ui;
    }
    const n = displayNames.of(DN_MAP[l.code] || l.code);
    if (n && n.toLowerCase() !== l.code.toLowerCase()) {
      return n.charAt(0).toLocaleUpperCase(ui) + n.slice(1);
    }
  } catch { /* ignore */ }
  return l.name;
}

/** BCP-47 tag for speech synthesis. */
export function speechLang(code) {
  const c = normalizeLang(code);
  const map = { 'zh-CN': 'zh-CN', 'zh-TW': 'zh-TW', he: 'he-IL', tl: 'fil-PH', no: 'nb-NO' };
  return map[c] || c;
}
