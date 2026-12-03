// Writing systems: characters, readings and meanings for the script trainer.
// Item: { c: character, r: answer (reading/name), alt: [accepted alternatives], n: meaning/note, say: text for speech, ex: example }

const parse = (str) => str.trim().split(/\s+/).map((tok) => {
  const [c, rest] = tok.split(':');
  const [r, ...alt] = rest.split('|');
  return { c, r, alt };
});

/* ---------------- Japanese kana ---------------- */
const KANA = [
  ['vowels', 'Vowels', 'あ:a い:i う:u え:e お:o'],
  ['k', 'K', 'か:ka き:ki く:ku け:ke こ:ko'],
  ['s', 'S', 'さ:sa し:shi|si す:su せ:se そ:so'],
  ['t', 'T', 'た:ta ち:chi|ti つ:tsu|tu て:te と:to'],
  ['n', 'N', 'な:na に:ni ぬ:nu ね:ne の:no'],
  ['h', 'H', 'は:ha ひ:hi ふ:fu|hu へ:he ほ:ho'],
  ['m', 'M', 'ま:ma み:mi む:mu め:me も:mo'],
  ['y', 'Y', 'や:ya ゆ:yu よ:yo'],
  ['r', 'R', 'ら:ra り:ri る:ru れ:re ろ:ro'],
  ['w', 'W + n', 'わ:wa を:wo|o ん:n|nn'],
  ['dakuten', 'G Z D B P', 'が:ga ぎ:gi ぐ:gu げ:ge ご:go ざ:za じ:ji|zi ず:zu ぜ:ze ぞ:zo だ:da ぢ:ji|di づ:zu|du で:de ど:do ば:ba び:bi ぶ:bu べ:be ぼ:bo ぱ:pa ぴ:pi ぷ:pu ぺ:pe ぽ:po'],
  ['combo', 'Combinations', 'きゃ:kya きゅ:kyu きょ:kyo しゃ:sha|sya しゅ:shu|syu しょ:sho|syo ちゃ:cha|tya ちゅ:chu|tyu ちょ:cho|tyo にゃ:nya にゅ:nyu にょ:nyo ひゃ:hya ひゅ:hyu ひょ:hyo みゃ:mya みゅ:myu みょ:myo りゃ:rya りゅ:ryu りょ:ryo ぎゃ:gya ぎゅ:gyu ぎょ:gyo じゃ:ja|jya|zya じゅ:ju|jyu|zyu じょ:jo|jyo|zyo びゃ:bya びゅ:byu びょ:byo ぴゃ:pya ぴゅ:pyu ぴょ:pyo'],
];
const toKatakana = (s) => s.replace(/[ぁ-ゖ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 0x60));
const kanaGroups = (kata) => KANA.map(([id, name, str]) => ({
  id, name, items: parse(kata ? toKatakana(str) : str).map((it) => ({ ...it, say: it.c })),
}));

/* ---------------- Kanji (JLPT N5) ---------------- */
// [kanji, meaning, on'yomi, kun'yomi, example]
const KANJI = [
  ['numbers', 'Numbers', [
    ['一', 'one', 'イチ・イツ', 'ひと(つ)', '一つ ひとつ'], ['二', 'two', 'ニ', 'ふた(つ)', '二つ ふたつ'], ['三', 'three', 'サン', 'みっ(つ)', '三つ みっつ'],
    ['四', 'four', 'シ', 'よん・よ(つ)', '四つ よっつ'], ['五', 'five', 'ゴ', 'いつ(つ)', '五つ いつつ'], ['六', 'six', 'ロク', 'むっ(つ)', '六つ むっつ'],
    ['七', 'seven', 'シチ', 'なな(つ)', '七つ ななつ'], ['八', 'eight', 'ハチ', 'やっ(つ)', '八つ やっつ'], ['九', 'nine', 'キュウ・ク', 'ここの(つ)', '九つ ここのつ'],
    ['十', 'ten', 'ジュウ', 'とお', '十 とお'], ['百', 'hundred', 'ヒャク', '', '百円 ひゃくえん'], ['千', 'thousand', 'セン', 'ち', '千円 せんえん'],
    ['万', 'ten thousand', 'マン・バン', '', '一万 いちまん'], ['円', 'yen; circle', 'エン', 'まる(い)', '百円 ひゃくえん'],
  ]],
  ['time', 'Time & days', [
    ['日', 'day; sun', 'ニチ・ジツ', 'ひ・か', '日曜日 にちようび'], ['月', 'month; moon', 'ゲツ・ガツ', 'つき', '月曜日 げつようび'],
    ['火', 'fire', 'カ', 'ひ', '火曜日 かようび'], ['水', 'water', 'スイ', 'みず', '水 みず'], ['木', 'tree; wood', 'モク・ボク', 'き', '木 き'],
    ['金', 'gold; money', 'キン・コン', 'かね', 'お金 おかね'], ['土', 'earth; soil', 'ド・ト', 'つち', '土曜日 どようび'], ['曜', 'weekday', 'ヨウ', '', '曜日 ようび'],
    ['年', 'year', 'ネン', 'とし', '今年 ことし'], ['時', 'time; hour', 'ジ', 'とき', '時間 じかん'], ['分', 'minute; part', 'フン・ブン', 'わ(かる)', '分かる わかる'],
    ['半', 'half', 'ハン', 'なか(ば)', '半分 はんぶん'], ['今', 'now', 'コン', 'いま', '今日 きょう'], ['午', 'noon', 'ゴ', '', '午前 ごぜん'],
    ['毎', 'every', 'マイ', '', '毎日 まいにち'], ['週', 'week', 'シュウ', '', '毎週 まいしゅう'], ['間', 'interval; between', 'カン', 'あいだ・ま', '時間 じかん'],
    ['前', 'before; front', 'ゼン', 'まえ', '名前 なまえ'], ['後', 'after; behind', 'ゴ・コウ', 'うし(ろ)・あと', '午後 ごご'],
  ]],
  ['people', 'People & body', [
    ['人', 'person', 'ジン・ニン', 'ひと', '日本人 にほんじん'], ['子', 'child', 'シ・ス', 'こ', '子供 こども'], ['女', 'woman', 'ジョ', 'おんな', '女の人 おんなのひと'],
    ['男', 'man', 'ダン・ナン', 'おとこ', '男の人 おとこのひと'], ['父', 'father', 'フ', 'ちち', 'お父さん おとうさん'], ['母', 'mother', 'ボ', 'はは', 'お母さん おかあさん'],
    ['友', 'friend', 'ユウ', 'とも', '友達 ともだち'], ['先', 'ahead; previous', 'セン', 'さき', '先生 せんせい'], ['生', 'life; birth', 'セイ・ショウ', 'い(きる)・う(まれる)', '学生 がくせい'],
    ['名', 'name', 'メイ・ミョウ', 'な', '名前 なまえ'], ['口', 'mouth', 'コウ', 'くち', '入口 いりぐち'], ['目', 'eye', 'モク', 'め', '目 め'],
    ['耳', 'ear', 'ジ', 'みみ', '耳 みみ'], ['手', 'hand', 'シュ', 'て', '手 て'], ['足', 'foot; leg', 'ソク', 'あし', '足 あし'], ['気', 'spirit; air', 'キ・ケ', '', '元気 げんき'],
  ]],
  ['nature', 'Nature & places', [
    ['山', 'mountain', 'サン', 'やま', '富士山 ふじさん'], ['川', 'river', 'セン', 'かわ', '川 かわ'], ['田', 'rice field', 'デン', 'た', '田中 たなか'],
    ['天', 'heaven; sky', 'テン', 'あめ', '天気 てんき'], ['雨', 'rain', 'ウ', 'あめ', '雨 あめ'], ['花', 'flower', 'カ', 'はな', '花 はな'],
    ['空', 'sky; empty', 'クウ', 'そら・あ(く)', '空 そら'], ['国', 'country', 'コク', 'くに', '外国 がいこく'], ['外', 'outside', 'ガイ', 'そと', '外 そと'],
    ['東', 'east', 'トウ', 'ひがし', '東京 とうきょう'], ['西', 'west', 'セイ・サイ', 'にし', '西 にし'], ['南', 'south', 'ナン', 'みなみ', '南 みなみ'],
    ['北', 'north', 'ホク', 'きた', '北 きた'], ['駅', 'station', 'エキ', '', '駅 えき'], ['道', 'road; way', 'ドウ', 'みち', '道 みち'],
    ['学', 'study; learning', 'ガク', 'まな(ぶ)', '学校 がっこう'], ['校', 'school', 'コウ', '', '学校 がっこう'], ['会', 'meet', 'カイ', 'あ(う)', '会社 かいしゃ'],
    ['社', 'company; shrine', 'シャ', 'やしろ', '会社 かいしゃ'], ['電', 'electricity', 'デン', '', '電車 でんしゃ'], ['車', 'car; vehicle', 'シャ', 'くるま', '車 くるま'],
    ['本', 'book; origin', 'ホン', 'もと', '日本 にほん'],
  ]],
  ['describe', 'Describing words', [
    ['大', 'big', 'ダイ・タイ', 'おお(きい)', '大きい おおきい'], ['小', 'small', 'ショウ', 'ちい(さい)・こ', '小さい ちいさい'], ['中', 'middle; inside', 'チュウ', 'なか', '中国 ちゅうごく'],
    ['上', 'up; above', 'ジョウ', 'うえ・あ(がる)', '上 うえ'], ['下', 'down; below', 'カ・ゲ', 'した・さ(がる)', '下 した'], ['左', 'left', 'サ', 'ひだり', '左 ひだり'],
    ['右', 'right', 'ウ・ユウ', 'みぎ', '右 みぎ'], ['白', 'white', 'ハク', 'しろ', '白い しろい'], ['赤', 'red', 'セキ', 'あか', '赤い あかい'], ['青', 'blue', 'セイ', 'あお', '青い あおい'],
    ['高', 'tall; expensive', 'コウ', 'たか(い)', '高い たかい'], ['安', 'cheap; safe', 'アン', 'やす(い)', '安い やすい'], ['新', 'new', 'シン', 'あたら(しい)', '新しい あたらしい'],
    ['古', 'old', 'コ', 'ふる(い)', '古い ふるい'], ['長', 'long', 'チョウ', 'なが(い)', '長い ながい'], ['多', 'many', 'タ', 'おお(い)', '多い おおい'],
    ['少', 'few; a little', 'ショウ', 'すく(ない)・すこ(し)', '少し すこし'], ['何', 'what', 'カ', 'なに・なん', '何 なに'],
  ]],
  ['verbs', 'Action words', [
    ['言', 'say', 'ゲン・ゴン', 'い(う)', '言う いう'], ['話', 'talk; story', 'ワ', 'はな(す)・はなし', '話す はなす'], ['語', 'language; word', 'ゴ', 'かた(る)', '日本語 にほんご'],
    ['読', 'read', 'ドク', 'よ(む)', '読む よむ'], ['書', 'write', 'ショ', 'か(く)', '書く かく'], ['見', 'see; look', 'ケン', 'み(る)', '見る みる'],
    ['聞', 'hear; ask', 'ブン', 'き(く)', '聞く きく'], ['食', 'eat; food', 'ショク', 'た(べる)', '食べる たべる'], ['飲', 'drink', 'イン', 'の(む)', '飲む のむ'],
    ['行', 'go', 'コウ・ギョウ', 'い(く)', '行く いく'], ['来', 'come', 'ライ', 'く(る)', '来る くる'], ['出', 'exit; go out', 'シュツ', 'で(る)・だ(す)', '出口 でぐち'],
    ['入', 'enter', 'ニュウ', 'はい(る)・い(れる)', '入る はいる'], ['休', 'rest', 'キュウ', 'やす(む)', '休み やすみ'], ['買', 'buy', 'バイ', 'か(う)', '買う かう'],
  ]],
];
const kanjiGroups = () => KANJI.map(([id, name, list]) => ({
  id, name,
  items: list.map(([c, n, on, kun, ex]) => ({ c, r: n, n, on, kun, ex, say: (ex || '').split(' ')[0] || c, alt: [] })),
}));

/* ---------------- Korean Hangul ---------------- */
const hangulGroups = () => [
  { id: 'cons', name: 'Basic consonants', items: [['ㄱ', 'g', '가', 'k'], ['ㄴ', 'n', '나'], ['ㄷ', 'd', '다', 't'], ['ㄹ', 'r', '라', 'l'], ['ㅁ', 'm', '마'], ['ㅂ', 'b', '바', 'p'], ['ㅅ', 's', '사'], ['ㅇ', 'ng', '아'], ['ㅈ', 'j', '자'], ['ㅊ', 'ch', '차'], ['ㅋ', 'k', '카'], ['ㅌ', 't', '타'], ['ㅍ', 'p', '파'], ['ㅎ', 'h', '하']] },
  { id: 'vowels', name: 'Basic vowels', items: [['ㅏ', 'a', '아'], ['ㅑ', 'ya', '야'], ['ㅓ', 'eo', '어'], ['ㅕ', 'yeo', '여'], ['ㅗ', 'o', '오'], ['ㅛ', 'yo', '요'], ['ㅜ', 'u', '우'], ['ㅠ', 'yu', '유'], ['ㅡ', 'eu', '으'], ['ㅣ', 'i', '이']] },
  { id: 'double', name: 'Double consonants', items: [['ㄲ', 'kk', '까'], ['ㄸ', 'tt', '따'], ['ㅃ', 'pp', '빠'], ['ㅆ', 'ss', '싸'], ['ㅉ', 'jj', '짜']] },
  { id: 'compound', name: 'Compound vowels', items: [['ㅐ', 'ae', '애'], ['ㅒ', 'yae', '얘'], ['ㅔ', 'e', '에'], ['ㅖ', 'ye', '예'], ['ㅘ', 'wa', '와'], ['ㅙ', 'wae', '왜'], ['ㅚ', 'oe', '외'], ['ㅝ', 'wo', '워'], ['ㅞ', 'we', '웨'], ['ㅟ', 'wi', '위'], ['ㅢ', 'ui', '의']] },
  { id: 'syllables', name: 'Syllables', items: [['가', 'ga', '가', 'ka'], ['나', 'na'], ['다', 'da', '다', 'ta'], ['라', 'ra', '라', 'la'], ['마', 'ma'], ['바', 'ba', '바', 'pa'], ['사', 'sa'], ['아', 'a'], ['자', 'ja'], ['하', 'ha'], ['고', 'go', '고', 'ko'], ['노', 'no'], ['두', 'du'], ['미', 'mi'], ['서', 'seo'], ['한', 'han'], ['국', 'guk', '국', 'kuk'], ['말', 'mal'], ['밥', 'bap'], ['물', 'mul'], ['김', 'gim', '김', 'kim'], ['강', 'gang']] },
].map((g) => ({ ...g, items: g.items.map(([c, r, say, alt]) => ({ c, r, say: say || c, alt: alt ? [alt] : [] })) }));

/* ---------------- Cyrillic ---------------- */
const cyr = (str) => parse(str).map((it) => ({ ...it, c: it.c, say: it.c.slice(-1) }));
const cyrillicGroups = () => [
  { id: 'easy', name: 'Look familiar', items: cyr('Аа:a Кк:k Мм:m Оо:o Тт:t') },
  { id: 'false', name: 'False friends', items: cyr('Вв:v Ее:ye|e Нн:n Рр:r Сс:s Уу:u Хх:kh|h') },
  { id: 'new1', name: 'New letters 1', items: cyr('Бб:b Гг:g Дд:d Жж:zh Зз:z Ии:i Йй:y|j Лл:l Пп:p Фф:f') },
  { id: 'new2', name: 'New letters 2', items: cyr('Цц:ts Чч:ch Шш:sh Щщ:shch|sch Ыы:y|i Ээ:e Юю:yu|ju Яя:ya|ja Ёё:yo|jo') },
  { id: 'signs', name: 'Signs', items: [{ c: 'Ъъ', r: 'hard sign', alt: [], say: 'ъ' }, { c: 'Ьь', r: 'soft sign', alt: [], say: 'ь' }] },
  { id: 'uk', name: 'Ukrainian extras', items: cyr('Ґґ:g Єє:ye|je Іі:i Її:yi|ji') },
];

/* ---------------- Greek ---------------- */
const greekGroups = () => {
  const L = [['Αα', 'a', 'alpha'], ['Ββ', 'v', 'beta'], ['Γγ', 'g', 'gamma', ['y', 'gh']], ['Δδ', 'd', 'delta', ['dh', 'th']], ['Εε', 'e', 'epsilon'], ['Ζζ', 'z', 'zeta'],
    ['Ηη', 'i', 'eta', ['ee']], ['Θθ', 'th', 'theta'], ['Ιι', 'i', 'iota'], ['Κκ', 'k', 'kappa'], ['Λλ', 'l', 'lambda'], ['Μμ', 'm', 'mu'], ['Νν', 'n', 'nu'], ['Ξξ', 'x', 'xi', ['ks']],
    ['Οο', 'o', 'omicron'], ['Ππ', 'p', 'pi'], ['Ρρ', 'r', 'rho'], ['Σσς', 's', 'sigma'], ['Ττ', 't', 'tau'], ['Υυ', 'y', 'upsilon', ['i']], ['Φφ', 'f', 'phi', ['ph']],
    ['Χχ', 'ch', 'chi', ['kh', 'h']], ['Ψψ', 'ps', 'psi'], ['Ωω', 'o', 'omega']];
  const items = L.map(([c, r, n, alt]) => ({ c, r: n, alt: [r, ...(alt || [])], n: `“${r}”`, say: c.slice(1, 2) }));
  return [{ id: 'a', name: 'Α – Μ', items: items.slice(0, 12) }, { id: 'b', name: 'Ν – Ω', items: items.slice(12) }];
};

/* ---------------- Arabic ---------------- */
const arabicGroups = () => {
  const L = [['ا', 'alif', 'a / ā'], ['ب', 'bāʾ', 'b'], ['ت', 'tāʾ', 't'], ['ث', 'thāʾ', 'th'], ['ج', 'jīm', 'j'], ['ح', 'ḥāʾ', 'ḥ (strong h)'], ['خ', 'khāʾ', 'kh'],
    ['د', 'dāl', 'd'], ['ذ', 'dhāl', 'dh'], ['ر', 'rāʾ', 'r'], ['ز', 'zāy', 'z'], ['س', 'sīn', 's'], ['ش', 'shīn', 'sh'], ['ص', 'ṣād', 'ṣ (heavy s)'],
    ['ض', 'ḍād', 'ḍ (heavy d)'], ['ط', 'ṭāʾ', 'ṭ (heavy t)'], ['ظ', 'ẓāʾ', 'ẓ (heavy dh)'], ['ع', 'ʿayn', 'ʿ (throat sound)'], ['غ', 'ghayn', 'gh'], ['ف', 'fāʾ', 'f'],
    ['ق', 'qāf', 'q'], ['ك', 'kāf', 'k'], ['ل', 'lām', 'l'], ['م', 'mīm', 'm'], ['ن', 'nūn', 'n'], ['ه', 'hāʾ', 'h'], ['و', 'wāw', 'w / ū'], ['ي', 'yāʾ', 'y / ī']];
  const items = L.map(([c, r, n]) => ({ c, r, n, alt: [], say: c }));
  return [
    { id: 'a', name: 'ا – خ', items: items.slice(0, 7) }, { id: 'b', name: 'د – ض', items: items.slice(7, 15) },
    { id: 'c', name: 'ط – ي', items: items.slice(15) },
    { id: 'fa', name: 'Persian / Urdu extras', items: [{ c: 'پ', r: 'pe', n: 'p', alt: [], say: 'پ' }, { c: 'چ', r: 'che', n: 'ch', alt: [], say: 'چ' }, { c: 'ژ', r: 'zhe', n: 'zh', alt: [], say: 'ژ' }, { c: 'گ', r: 'gāf', n: 'g', alt: [], say: 'گ' }] },
  ];
};

/* ---------------- Hebrew ---------------- */
const hebrewGroups = () => {
  const L = [['א', 'alef', 'silent / glottal stop'], ['ב', 'bet', 'b / v'], ['ג', 'gimel', 'g'], ['ד', 'dalet', 'd'], ['ה', 'he', 'h'], ['ו', 'vav', 'v / o / u'],
    ['ז', 'zayin', 'z'], ['ח', 'chet', 'ch (as in Bach)'], ['ט', 'tet', 't'], ['י', 'yod', 'y'], ['כ', 'kaf', 'k / kh'], ['ל', 'lamed', 'l'], ['מ', 'mem', 'm'],
    ['נ', 'nun', 'n'], ['ס', 'samekh', 's'], ['ע', 'ayin', 'silent'], ['פ', 'pe', 'p / f'], ['צ', 'tsadi', 'ts'], ['ק', 'qof', 'k'], ['ר', 'resh', 'r'],
    ['ש', 'shin', 'sh / s'], ['ת', 'tav', 't']];
  const items = L.map(([c, r, n]) => ({ c, r, n, alt: [], say: c }));
  return [
    { id: 'a', name: 'א – י', items: items.slice(0, 10) }, { id: 'b', name: 'כ – ת', items: items.slice(10) },
    { id: 'final', name: 'Final forms', items: [['ך', 'final kaf', 'kh'], ['ם', 'final mem', 'm'], ['ן', 'final nun', 'n'], ['ף', 'final pe', 'f'], ['ץ', 'final tsadi', 'ts']].map(([c, r, n]) => ({ c, r, n, alt: [], say: c })) },
  ];
};

/* ---------------- Thai consonants ---------------- */
const thaiGroups = () => {
  const L = [['ก', 'ko kai', 'k'], ['ข', 'kho khai', 'kh'], ['ฃ', 'kho khuat', 'kh'], ['ค', 'kho khwai', 'kh'], ['ฅ', 'kho khon', 'kh'], ['ฆ', 'kho rakhang', 'kh'],
    ['ง', 'ngo ngu', 'ng'], ['จ', 'cho chan', 'ch'], ['ฉ', 'cho ching', 'ch'], ['ช', 'cho chang', 'ch'], ['ซ', 'so so', 's'], ['ฌ', 'cho choe', 'ch'],
    ['ญ', 'yo ying', 'y'], ['ฎ', 'do chada', 'd'], ['ฏ', 'to patak', 't'], ['ฐ', 'tho than', 'th'], ['ฑ', 'tho montho', 'th'], ['ฒ', 'tho phuthao', 'th'],
    ['ณ', 'no nen', 'n'], ['ด', 'do dek', 'd'], ['ต', 'to tao', 't'], ['ถ', 'tho thung', 'th'], ['ท', 'tho thahan', 'th'], ['ธ', 'tho thong', 'th'],
    ['น', 'no nu', 'n'], ['บ', 'bo baimai', 'b'], ['ป', 'po pla', 'p'], ['ผ', 'pho phueng', 'ph'], ['ฝ', 'fo fa', 'f'], ['พ', 'pho phan', 'ph'],
    ['ฟ', 'fo fan', 'f'], ['ภ', 'pho samphao', 'ph'], ['ม', 'mo ma', 'm'], ['ย', 'yo yak', 'y'], ['ร', 'ro ruea', 'r'], ['ล', 'lo ling', 'l'],
    ['ว', 'wo waen', 'w'], ['ศ', 'so sala', 's'], ['ษ', 'so ruesi', 's'], ['ส', 'so suea', 's'], ['ห', 'ho hip', 'h'], ['ฬ', 'lo chula', 'l'],
    ['อ', 'o ang', 'silent / glottal'], ['ฮ', 'ho nokhuk', 'h']];
  const items = L.map(([c, r, n]) => ({ c, r, n: `sound: ${n}`, alt: [], say: c }));
  return [{ id: 'a', name: 'ก – ญ', items: items.slice(0, 13) }, { id: 'b', name: 'ฎ – น', items: items.slice(13, 25) }, { id: 'c', name: 'บ – ฮ', items: items.slice(25) }];
};

/* ---------------- Devanagari (Hindi) ---------------- */
const devanagariGroups = () => [
  { id: 'vowels', name: 'Vowels', items: parse('अ:a आ:ā|aa इ:i ई:ī|ii|ee उ:u ऊ:ū|uu|oo ऋ:ṛ|ri ए:e ऐ:ai ओ:o औ:au') },
  { id: 'k', name: 'क – ङ', items: parse('क:ka ख:kha ग:ga घ:gha ङ:ṅa|nga') },
  { id: 'c', name: 'च – ञ', items: parse('च:ca|cha छ:cha|chha ज:ja झ:jha ञ:ña|nya') },
  { id: 't1', name: 'ट – ण', items: parse('ट:ṭa|ta ठ:ṭha|tha ड:ḍa|da ढ:ḍha|dha ण:ṇa|na') },
  { id: 't2', name: 'त – न', items: parse('त:ta थ:tha द:da ध:dha न:na') },
  { id: 'p', name: 'प – म', items: parse('प:pa फ:pha|fa ब:ba भ:bha म:ma') },
  { id: 'y', name: 'य – ह', items: parse('य:ya र:ra ल:la व:va|wa श:śa|sha ष:ṣa|sha स:sa ह:ha') },
].map((g) => ({ ...g, items: g.items.map((it) => ({ ...it, say: it.c })) }));

/* ---------------- Georgian ---------------- */
const georgianGroups = () => {
  const items = parse("ა:a ბ:b გ:g დ:d ე:e ვ:v ზ:z თ:t ი:i კ:k' ლ:l მ:m ნ:n ო:o პ:p' ჟ:zh რ:r ს:s ტ:t' უ:u ფ:p ქ:k ღ:gh ყ:q' შ:sh ჩ:ch ც:ts ძ:dz წ:ts' ჭ:ch' ხ:kh ჯ:j ჰ:h")
    .map((it) => ({ ...it, say: it.c }));
  return [{ id: 'a', name: 'ა – ნ', items: items.slice(0, 13) }, { id: 'b', name: 'ო – ჰ', items: items.slice(13) }];
};

/* ---------------- Chinese characters ---------------- */
const HANZI = [
  ['basics', 'Basics', [['我', 'wǒ', 'I; me'], ['你', 'nǐ', 'you'], ['他', 'tā', 'he; him'], ['她', 'tā', 'she; her'], ['们', 'men', 'plural marker'], ['是', 'shì', 'to be'],
    ['不', 'bù', 'not'], ['好', 'hǎo', 'good'], ['人', 'rén', 'person'], ['大', 'dà', 'big'], ['小', 'xiǎo', 'small'], ['中', 'zhōng', 'middle'], ['国', 'guó', 'country'],
    ['的', 'de', 'possessive particle'], ['了', 'le', 'completed action'], ['有', 'yǒu', 'to have'], ['在', 'zài', 'at; in'], ['这', 'zhè', 'this'], ['那', 'nà', 'that']]],
  ['questions', 'Questions', [['什', 'shén', 'what (in 什么)'], ['么', 'me', 'suffix (in 什么)'], ['吗', 'ma', 'question particle'], ['呢', 'ne', 'particle'], ['谁', 'shéi', 'who'], ['哪', 'nǎ', 'which']]],
  ['numbers', 'Numbers', [['一', 'yī', 'one'], ['二', 'èr', 'two'], ['三', 'sān', 'three'], ['四', 'sì', 'four'], ['五', 'wǔ', 'five'], ['六', 'liù', 'six'],
    ['七', 'qī', 'seven'], ['八', 'bā', 'eight'], ['九', 'jiǔ', 'nine'], ['十', 'shí', 'ten']]],
  ['life', 'Daily life', [['日', 'rì', 'day; sun'], ['月', 'yuè', 'month; moon'], ['年', 'nián', 'year'], ['天', 'tiān', 'day; sky'], ['水', 'shuǐ', 'water'], ['火', 'huǒ', 'fire'],
    ['山', 'shān', 'mountain'], ['口', 'kǒu', 'mouth'], ['手', 'shǒu', 'hand'], ['家', 'jiā', 'home; family'], ['钱', 'qián', 'money'], ['时', 'shí', 'time'], ['今', 'jīn', 'today; now']]],
  ['verbs', 'Verbs', [['爱', 'ài', 'to love'], ['吃', 'chī', 'to eat'], ['喝', 'hē', 'to drink'], ['看', 'kàn', 'to look; watch'], ['听', 'tīng', 'to listen'], ['说', 'shuō', 'to speak'],
    ['去', 'qù', 'to go'], ['来', 'lái', 'to come'], ['学', 'xué', 'to study'], ['谢', 'xiè', 'to thank'], ['见', 'jiàn', 'to see'], ['多', 'duō', 'many'], ['少', 'shǎo', 'few'],
    ['老', 'lǎo', 'old'], ['师', 'shī', 'teacher'], ['朋', 'péng', 'friend (in 朋友)'], ['友', 'yǒu', 'friend'], ['再', 'zài', 'again']]],
];
const stripTones = (s) => s.normalize('NFD').replace(/\p{M}/gu, '');
const hanziGroups = () => HANZI.map(([id, name, list]) => ({ id, name, items: list.map(([c, py, n]) => ({ c, r: n, n, py, alt: [], say: c, pinyin: py, pyPlain: stripTones(py) })) }));

/* ---------------- Registry ---------------- */
export const SCRIPTS = {
  hiragana: { id: 'hiragana', name: 'Hiragana', native: 'ひらがな', lang: 'ja', typing: true, desc: 'The basic Japanese syllable alphabet, used for grammar and native words.', groups: kanaGroups(false) },
  katakana: { id: 'katakana', name: 'Katakana', native: 'カタカナ', lang: 'ja', typing: true, desc: 'Japanese alphabet for foreign words, names and emphasis.', groups: [...kanaGroups(true), { id: 'ext', name: 'Foreign sounds', items: parse('ファ:fa フィ:fi フェ:fe フォ:fo ティ:ti ディ:di チェ:che シェ:she ジェ:je ウィ:wi ウェ:we ヴ:vu').map((it) => ({ ...it, say: it.c })) }] },
  kanji: { id: 'kanji', name: 'Kanji', native: '漢字', lang: 'ja', typing: false, meaning: true, desc: 'About 100 essential beginner kanji (JLPT N5), with readings and examples.', groups: kanjiGroups() },
  hangul: { id: 'hangul', name: 'Hangul', native: '한글', lang: 'ko', typing: true, desc: 'The Korean alphabet: letters combine into syllable blocks.', groups: hangulGroups() },
  cyrillic: { id: 'cyrillic', name: 'Cyrillic', native: 'Кириллица', lang: 'ru', typing: true, desc: 'Used for Russian, Ukrainian, Bulgarian, Serbian and more.', groups: cyrillicGroups() },
  greek: { id: 'greek', name: 'Greek', native: 'Ελληνικά', lang: 'el', typing: true, desc: 'The Greek alphabet with modern pronunciation.', groups: greekGroups() },
  arabic: { id: 'arabic', name: 'Arabic', native: 'العربية', lang: 'ar', typing: false, rtl: true, desc: 'Written right to left. Letters change shape when joined; these are the stand-alone forms.', groups: arabicGroups() },
  hebrew: { id: 'hebrew', name: 'Hebrew', native: 'עברית', lang: 'he', typing: false, rtl: true, desc: 'Written right to left. Vowels are usually not written.', groups: hebrewGroups() },
  thai: { id: 'thai', name: 'Thai', native: 'ไทย', lang: 'th', typing: false, desc: 'The 44 Thai consonants with their names.', groups: thaiGroups() },
  devanagari: { id: 'devanagari', name: 'Devanagari', native: 'देवनागरी', lang: 'hi', typing: true, desc: 'Used for Hindi, Marathi, Nepali and Sanskrit.', groups: devanagariGroups() },
  georgian: { id: 'georgian', name: 'Georgian', native: 'ქართული', lang: 'ka', typing: true, desc: 'The 33 letters of the Georgian Mkhedruli alphabet.', groups: georgianGroups() },
  hanzi: { id: 'hanzi', name: 'Chinese characters', native: '汉字', lang: 'zh-CN', typing: false, meaning: true, pinyin: true, desc: 'Essential simplified characters with pinyin.', groups: hanziGroups() },
};

export const SCRIPT_FOR_LANG = {
  ja: ['hiragana', 'katakana', 'kanji'], ko: ['hangul'], 'zh-CN': ['hanzi'], 'zh-TW': ['hanzi'],
  ru: ['cyrillic'], uk: ['cyrillic'], bg: ['cyrillic'], sr: ['cyrillic'], mk: ['cyrillic'], be: ['cyrillic'], kk: ['cyrillic'], ky: ['cyrillic'], mn: ['cyrillic'], tg: ['cyrillic'],
  el: ['greek'], ar: ['arabic'], fa: ['arabic'], ur: ['arabic'], ps: ['arabic'], he: ['hebrew'], yi: ['hebrew'], th: ['thai'],
  hi: ['devanagari'], mr: ['devanagari'], ne: ['devanagari'], ka: ['georgian'],
};

export const allItems = (script) => script.groups.flatMap((g) => g.items);
