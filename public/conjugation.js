// 未然形、连用形、假定形、意志形词干、て形、た形
const godan = {
  う: ['わ', 'い', 'え', 'お', 'って', 'った'],
  く: ['か', 'き', 'け', 'こ', 'いて', 'いた'],
  ぐ: ['が', 'ぎ', 'げ', 'ご', 'いで', 'いだ'],
  す: ['さ', 'し', 'せ', 'そ', 'して', 'した'],
  つ: ['た', 'ち', 'て', 'と', 'って', 'った'],
  ぬ: ['な', 'に', 'ね', 'の', 'んで', 'んだ'],
  ぶ: ['ば', 'び', 'べ', 'ぼ', 'んで', 'んだ'],
  む: ['ま', 'み', 'め', 'も', 'んで', 'んだ'],
  る: ['ら', 'り', 'れ', 'ろ', 'って', 'った']
};

// Both the search index and the entry view must use the class of this reading.
export function verbPattern(entry, reading = entry.readings?.[0]) {
  const { word } = entry;
  const pos = entry.meanings?.find(item => item.reading === reading)?.pos || entry.pos || '';
  const kana = reading || word;
  if (/カ[变変]/.test(pos) && /[来く]る$/.test(word)) return { type: 'kuru', cut: 2 };
  if (pos.includes('一段') && word.endsWith('る')) return { type: 'ichidan', cut: 1 };
  if (pos.includes('五段') && godan[word.at(-1)] && kana.endsWith(word.at(-1))) {
    const iku = /[行逝往いゆ]く$/.test(word) && /[いゆ]く$/.test(kana);
    return { type: 'godan', cut: kana === 'ある' ? 2 : 1, iku };
  }
  if (/サ[变変]/.test(pos)) return { type: 'suru', cut: word.endsWith('する') ? 2 : 0 };
  return null;
}

function bases(text, kana, pattern) {
  const prefix = text.slice(0, text.length - pattern.cut);
  if (pattern.type === 'suru') {
    return {
      dictionary: prefix + 'する', stem: prefix + 'し', negative: prefix + 'しない',
      te: prefix + 'して', past: prefix + 'した', conditional: prefix + 'すれば',
      volitional: prefix + 'しよう', imperative: prefix + 'しろ', potential: prefix + 'できる',
      passive: prefix + 'される', causative: prefix + 'させる'
    };
  }
  if (pattern.type === 'kuru') {
    const written = text.endsWith('来る');
    const ki = prefix + (written ? '来' : 'き');
    const ko = prefix + (written ? '来' : 'こ');
    return {
      dictionary: text, stem: ki, negative: ko + 'ない', te: ki + 'て', past: ki + 'た',
      conditional: text.slice(0, -1) + 'れば', volitional: ko + 'よう', imperative: ko + 'い',
      potential: ko + 'られる', passive: ko + 'られる', causative: ko + 'させる'
    };
  }
  if (pattern.type === 'ichidan') {
    return {
      dictionary: text, stem: prefix, negative: prefix + 'ない', te: prefix + 'て', past: prefix + 'た',
      conditional: prefix + 'れば', volitional: prefix + 'よう', imperative: prefix + (kana === 'くれる' ? '' : 'ろ'),
      potential: prefix + 'られる', passive: prefix + 'られる', causative: prefix + 'させる'
    };
  }

  const root = text.slice(0, -1);
  const [a, i, e, o, te, past] = godan[text.at(-1)];
  const onbin = pattern.iku ? root.replace(/ゆ$/, 'い') : root;
  const honorific = /(?:くださる|なさる|いらっしゃる|おっしゃる|ござる)$/.test(kana);
  const uOnbin = ['とう', 'こう'].includes(kana);
  return {
    dictionary: text, stem: root + i, polite: root + (honorific ? 'い' : i),
    negative: kana === 'ある' ? 'ない' : root + a + 'ない',
    te: onbin + (pattern.iku ? 'って' : uOnbin ? 'うて' : te),
    past: onbin + (pattern.iku ? 'った' : uOnbin ? 'うた' : past),
    conditional: root + e + 'ば', volitional: root + o + 'う',
    imperative: root + (honorific ? 'い' : e), potential: root + e + 'る',
    passive: root + a + 'れる', causative: root + a + 'せる'
  };
}

function forms(base) {
  const { dictionary, stem, polite = stem, negative, te, past, potential, passive, causative } = base;
  return {
    辞书形: dictionary, 'ます形': polite + 'ます', 'て形': te, 'た形': past,
    'ない形': negative, 过去否定: negative.slice(0, -1) + 'かった',
    礼貌过去: polite + 'ました', 礼貌否定: polite + 'ません', 礼貌过去否定: polite + 'ませんでした',
    进行形: te + 'いる', 礼貌进行: te + 'います', 过去进行: te + 'いた',
    礼貌过去进行: te + 'いました', 进行否定: te + 'いない',
    请求形: te + 'ください', 希望形: stem + 'たい',
    可能形: potential, 被动形: passive, 使役形: causative, 使役被动形: causative.slice(0, -1) + 'られる',
    'ば形': base.conditional, 'たら形': past + 'ら', 意志形: base.volitional,
    礼貌意志: polite + 'ましょう', 命令形: base.imperative, 禁止形: dictionary + 'な'
  };
}

export function conjugate(entry, reading = entry.readings?.[0] || entry.word) {
  const pattern = verbPattern(entry, reading);
  if (!pattern) return [];
  const written = forms(bases(entry.word, reading, pattern));
  const kana = forms(bases(reading, reading, pattern));
  return Object.entries(written).map(([label, word]) => ({ label, word, reading: kana[label] }));
}
