import { clipFor, spokenText } from './voice.js';
import { moras, pitchCode, pitchNumber, readingLabel, validPitch } from './pitch.js';
import { conjugate, verbPattern } from './conjugation.js';
import { hasChinese } from './examples.js';

const icons = {
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.2 4.2"/>',
  'arrow-right': '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  'arrow-left': '<path d="M20 12H5m6 6-6-6 6-6"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14.5h18M10 9v11"/>',
  bookmark: '<path d="M6 5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16l-6-4-6 4z"/>',
  star: '<path d="m12 2.8 2.9 5.9 6.5.95-4.7 4.6 1.1 6.5L12 17.7l-5.8 3.05 1.1-6.5-4.7-4.6 6.5-.95z"/>',
  settings: '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.5" fill="var(--surface)"/><circle cx="15" cy="17" r="2.5" fill="var(--surface)"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  user: '<circle cx="12" cy="8" r="3.3"/><path d="M5 20v-1.6a4.6 4.6 0 0 1 4.6-4.6h4.8a4.6 4.6 0 0 1 4.6 4.6V20"/>',
  cards: '<rect x="7" y="6" width="13" height="15" rx="2"/><path d="M4 17V5a2 2 0 0 1 2-2h11M10.5 12h6m-6 3h4"/>',
  shuffle: '<path d="M3 6h2c6 0 8 12 14 12h2m-3-3 3 3-3 3M3 18h2c6 0 8-12 14-12h2m-3-3 3 3-3 3"/>',
  headphones: '<path d="M4 14v-2a8 8 0 0 1 16 0v2M4 14h2a2 2 0 0 1 2 2v3H6a2 2 0 0 1-2-2zm16 0h-2a2 2 0 0 0-2 2v3h2a2 2 0 0 0 2-2z"/>',
  upload: '<path d="M12 16V4m-4 4 4-4 4 4M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
  download: '<path d="M12 4v12m-4-4 4 4 4-4M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
  database: '<ellipse cx="12" cy="5" rx="7" ry="3"/><path d="M5 5v7c0 1.7 3.1 3 7 3s7-1.3 7-3V5M5 12v7c0 1.7 3.1 3 7 3s7-1.3 7-3v-7"/>',
  history: '<path d="M4 11a8 8 0 1 1 2 6m-2-6V5m0 6h6m2-4v5l3 2"/>',
  book: '<path d="M5 4h12a2 2 0 0 1 2 2v14H7a3 3 0 0 1-3-3V5a1 1 0 0 1 1-1Zm-1 13a3 3 0 0 1 3-3h12M8 8h7"/>',
  speaker: '<path d="M4 9v6h4l5 4V5L8 9Zm12 0a4 4 0 0 1 0 6m2-9a8 8 0 0 1 0 12"/>',
  link: '<path d="M10 13.5a3.75 3.75 0 0 0 5.3 0l3.7-3.7a3.75 3.75 0 0 0-5.3-5.3l-1.5 1.5m1.8 4.5a3.75 3.75 0 0 0-5.3 0L5 14.2a3.75 3.75 0 0 0 5.3 5.3l1.5-1.5"/>',
  sparkles: '<path d="M12 2c0 5.6 3.4 9 9 9-5.6 0-9 3.4-9 9 0-5.6-3.4-9-9-5.6 0-9-3.4-9-9Zm7 14v5m-2.5-2.5h5"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  plus: '<path d="M12 5v14m-7-7h14"/>',
  minus: '<path d="M5 12h14"/>',
  edit: '<path d="m14.5 5.5 4 4M5 19l4.5-1 10-10a2.8 2.8 0 0 0-4-4l-10 10z"/>',
  trash: '<path d="M4 7h16m-10-3h4m4 3-1 13H7L6 7m4 4v5m4-5v5"/>'
};

const posLabels = {
  'n.': '名词', 'v.': '动词', 'vi.': '不及物动词', 'v.i.': '不及物动词', 'vt.': '及物动词', 'v.t.': '及物动词', 'adj.': '形容词', 'a.': '形容词',
  'adv.': '副词', 'interj.': '感叹词', 'prep.': '介词', 'pron.': '代词',
  'art.': '冠词', 'det.': '限定词', 'num.': '数词', 'aux.': '助动词', 'modal': '情态动词',
  'int.': '感叹词', 'abbr.': '缩写',
  'conj.': '连词', 'phrase': '短语', 'phr. v.': '动词短语', 'idiom': '习语'
};

export const DICTIONARIES = {
  en: {
    label: '英语', heading: '英汉词典', hint: '查询英语单词、短语与中文释义。',
    input: '查询英语单词、短语或中文', placeholder: '输入要查的词语', voice: 'en-US',
    samples: ['serendipity', 'break the ice', '苹果'],
    source: 'https://github.com/Linkyyy/woji/blob/main/data/SOURCES-English.md'
  },
  ja: {
    label: '日语', heading: '日汉词典', hint: '支持日语汉字、假名、罗马字和中文反查。',
    input: '查询日语汉字、假名、罗马字或中文', placeholder: '输入日语或中文', voice: 'ja-JP',
    samples: ['木漏れ日', 'ありがとう', '猫'],
    source: 'https://github.com/Linkyyy/woji/blob/main/data/SOURCES-Japanese.md'
  }
};

export function dictionaryLanguage(value) {
  return value === 'ja' ? 'ja' : 'en';
}

export function homePath(language) {
  return `/?${new URLSearchParams({ lang: language })}`;
}

export function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] ?? ''}</svg>`;
}

const htmlEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => htmlEntities[character]);
}

export function resultPath(query, { entryId, folderId, language = 'en' } = {}) {
  const params = new URLSearchParams({ q: query });
  if (language === 'ja') params.set('lang', language);
  if (entryId) params.set('entry', entryId);
  if (folderId) params.set('folder', folderId);
  return `/results?${params}`;
}

export function iconButton(action, label, name, attrs = '') {
  return `<button class="icon-button" type="button" data-action="${action}" aria-label="${label}" title="${label}" ${attrs}>${icon(name)}</button>`;
}

function sourceLabel(entry, source) {
  if (entry.origin === 'local') {
    const name = { ecdict: 'ECDICT 词库', 'zh-ja-dict': 'zh-ja-dict 与 JMdict', imported: '管理员导入', 'favorites-import': '收藏文件导入' }[entry.corpus] ?? '内置双语词条';
    return `<span class="entry-badge" title="${name}">${icon('database')}本地词库</span>`;
  }
  return `<span class="entry-badge entry-badge-ai">${icon('sparkles')}${source === 'cache' ? 'AI 缓存' : 'AI 补充'}</span>`;
}

export function bookmarkLabel(saved) {
  return `${icon('bookmark')}<span>${saved ? '已收藏' : '收藏'}</span>`;
}

export function bookmarkButton(saved) {
  return `<button class="bookmark-button" type="button" data-action="bookmark" aria-pressed="${saved}"
    aria-label="${saved ? '管理收藏' : '收藏词条'}">${bookmarkLabel(saved)}</button>`;
}

function partOfSpeech(tag) {
  return Object.hasOwn(posLabels, tag) ? posLabels[tag] : tag;
}

function candidateButton(entry, current) {
  const language = dictionaryLanguage(entry.language);
  const sentence = entry.kind === 'example';
  const reading = language === 'ja' ? readingLabel(entry, entry.readings?.[0])
    : entry.phonetic ? `/${entry.phonetic}/` : '';
  const sense = entry.meanings[0];
  const pos = sentence ? '例句' : partOfSpeech(sense?.pos || String(entry.pos ?? '').split(' / ')[0]);
  const level = entry.levels?.[0];
  return `<button type="button" class="candidate" data-action="select-candidate"
    data-id="${escapeHtml(entry.id)}" aria-current="${current}" aria-controls="entry-region">
    ${icon(sentence ? 'star' : 'book')}
    <span class="candidate-body">
      <span class="candidate-title">
        <strong lang="${language}">${escapeHtml(entry.word)}</strong>
        ${reading ? `<span class="candidate-reading" lang="${language}">${escapeHtml(reading)}</span>` : ''}
        ${level ? `<span class="candidate-level">${escapeHtml(level)}</span>` : ''}
      </span>
      <span class="candidate-gloss">${pos ? `<span>[${escapeHtml(pos)}]</span> ` : ''}${escapeHtml(sense?.zh)}</span>
    </span>
    ${icon('chevron')}
  </button>`;
}

export function renderCandidate(entry, current) {
  return `<li>${candidateButton(entry, current)}</li>`;
}

function playJapanese(entry, reading) {
  const text = escapeHtml(reading);
  const clip = clipFor(entry, reading);
  const attrs = `data-language="ja" data-speech="${text}"`;
  return iconButton('speak', '朗读 ' + text, 'speaker', clip ? `${attrs} data-clip="${clip}"` : attrs);
}

function particleExample(entry, accents) {
  const accent = accents.find(item => item.reading === spokenText(entry) && item.positions);
  if (!accent) return '';
  const reading = accent.reading + 'が';
  const clip = clipFor(entry, accent.reading, true);
  if (!clip) return '';
  return `<div class="particle-example"><span>加「が」听音调</span>
    ${pitchPattern(moras(reading), accent.positions[0])}
    ${iconButton('speak', '朗读 ' + escapeHtml(entry.word) + 'が', 'speaker',
      `data-language="ja" data-clip="${clip}" data-speech="${escapeHtml(reading)}"`)}</div>`;
}

function verbReadings(entry) {
  const readings = [entry.readings?.[0] || entry.word, ...entry.meanings.map(item => item.reading).filter(Boolean)];
  return [...new Set(readings)].filter(reading => verbPattern(entry, reading));
}

function verbButton(entry) {
  if (!verbReadings(entry).length) return '';
  const match = entry.inflection;
  return `<div class="conjugations">
    <button class="forms-toggle" type="button" data-action="verb-forms" aria-haspopup="dialog" aria-controls="verb-dialog">${icon('table')}变型</button>
    ${match ? `<span class="form-match"><strong lang="ja">${escapeHtml(match.word)}</strong> · ${escapeHtml(match.label)}</span>` : ''}
  </div>`;
}

export function renderVerbDialog(entry) {
  const readings = verbReadings(entry);
  return `<header class="dialog-header">
    <div class="verb-title">
      <h2 id="verb-heading"><span lang="ja">${escapeHtml(entry.word)}</span>动词变形</h2>
      ${readings.length > 1 ? `<label class="candidate-picker">读音
        <span class="select-wrap"><select id="verb-reading" lang="ja">${readings.map(reading =>
          `<option>${escapeHtml(reading)}</option>`).join('')}</select>${icon('down')}</span>
      </label>` : ''}
    </div>
    <form method="dialog"><button class="icon-button" type="submit" aria-label="关闭变形表" autofocus>${icon('close')}</button></form>
  </header>
  <p class="verb-error" role="status"></p>
  <div class="forms-scroll" tabindex="0" role="region" aria-label="变形列表">
    ${readings.map((reading, index) => `<dl class="form-list"${index ? ' hidden' : ''}>
      ${conjugate(entry, reading).map(form => `<div${form.reading === entry.inflection?.reading ? ' class="matched-form"' : ''}>
        <dt>${form.label}</dt>
        <dd lang="ja"><span>${escapeHtml(form.word)}${form.word !== form.reading ? `<small>${escapeHtml(form.reading)}</small>` : ''}</span>
          ${playJapanese(entry, form.reading)}</dd>
      </div>`).join('')}
    </dl>`).join('')}
  </div>`;
}

function pitchPattern(beats, drop) {
  const highStart = drop === 1 ? 0 : 1;
  const highEnd = drop || beats.length;
  const part = (start, end) => escapeHtml(beats.slice(start, end).join(''));
  const high = `<span class="pitch-high${drop ? ' pitch-drop' : ''}">${part(highStart, highEnd)}</span>`;
  return `<span class="pitch-kana" lang="ja">${part(0, highStart)}${high}${part(highEnd)}</span>`;
}

function pitchType(position, length) {
  if (position === 0) return '平板型';
  if (position === 1) return '头高型';
  return position === length ? '尾高型' : '中高型';
}

function pitchDiagram(accent, variant = 0) {
  const beats = moras(accent.reading);
  if (accent.positions) return pitchPattern(beats, accent.positions[variant]);
  let start = 0;
  return accent.phrases.map(({ length, position }) => {
    const chunk = beats.slice(start, start + length);
    start += length;
    return pitchPattern(chunk, position);
  }).join('<span class="pitch-break"> / </span>');
}

function pronunciation(entry) {
  if (!entry.reading) return '';
  const accents = Array.isArray(entry.pitchAccents) ? entry.pitchAccents.filter(validPitch) : [];
  if (!accents.length) return `<span lang="ja">${escapeHtml(entry.reading)}</span>`;
  const summary = entry.reading.split(' · ').map(reading => {
    const accent = accents.find(item => item.reading === reading);
    if (!accent) return `<span lang="ja">${escapeHtml(reading)}</span>`;
    const type = accents.length === 1 && accent.positions?.length === 1
      ? pitchType(accent.positions[0], moras(reading).length) : '';
    return `<span class="pitch-item">${pitchDiagram(accent)} <span class="pitch-number">${pitchCode(accent)}</span>${type ? `<span class="pitch-type">${type}</span>` : ''}</span>`;
  }).join(' · ');
  const sources = { kanjium: 'Kanjium · Uros O.', unidic: 'UniDic', openjtalk: 'Open JTalk', estimated: '推测', imported: '导入' };
  return `<details class="pitch-panel">
    <summary>${summary}${icon('down')}<span class="visually-hidden">查看东京式音调说明</span></summary>
    <div class="pitch-help">
      <strong>东京式音调</strong>
      ${accents.map(accent => {
        const source = Object.hasOwn(sources, accent.source) ? sources[accent.source] : '';
        const patterns = accent.positions?.map((position, i) =>
          `${pitchDiagram(accent, i)} ${pitchNumber(position)} ${pitchType(position, moras(accent.reading).length)}`) ??
          [`${pitchDiagram(accent)} ${accent.phrases.map(part => pitchNumber(part.position)).join('·')}`];
        const play = accents.length > 1 ? playJapanese(entry, accent.reading) : '';
        return patterns.map((pattern, index) => `<div class="pitch-row"><span>${pattern}</span>${index ? '' : play}<small>${source}</small></div>`).join('');
      }).join('')}
      ${particleExample(entry, accents)}
      <p>横线表示高音，竖线表示音高下降。数字表示第几拍后下降，⓪ 表示没有下降。拗音如「きょ」算一拍，「っ」「ん」「ー」各算一拍。</p>
      ${accents.some(a => a.phrases) ? '<p>斜线分隔音调短语，各段分别计拍。</p>' : ''}
      ${accents.some(a => a.source === 'estimated') ? '<p>推测音调由程序估算，仅供参考。</p>' : ''}
    </div>
  </details>`;
}

function entryMeanings(entry, language) {
  return `<section class="entry-section" aria-labelledby="meaning-heading">
    <h2 id="meaning-heading">释义</h2>
    <ol class="meaning-list">${entry.meanings.map(meaning => `<li class="meaning">
      ${language === 'ja' && meaning.reading ? `<div class="sense-reading" lang="ja">${escapeHtml(readingLabel(entry, meaning.reading))}${playJapanese(entry, meaning.reading)}</div>` : ''}
      <div class="meaning-zh">${meaning.pos ? `<span class="pos-tag">${escapeHtml(partOfSpeech(meaning.pos))}</span>` : ''}<span>${escapeHtml(meaning.zh)}</span></div>
      ${meaning[language] ? `<p class="meaning-original" lang="${language}">${escapeHtml(meaning[language])}</p>` : ''}
    </li>`).join('')}</ol>
  </section>`;
}

function entryEnglish(entry) {
  if (!entry.english?.length) return '';
  return `<section class="entry-section" aria-labelledby="english-heading">
    <h2 id="english-heading">英文释义</h2>
    <ol class="english-list" lang="en">${entry.english.map(line => `<li>${escapeHtml(line)}</li>`).join('')}</ol>
  </section>`;
}

function exampleSource(example) {
  if (example.source === 'tatoeba' && /^\d{1,20}$/.test(example.sourceId ?? '')) {
    return `<a class="example-source" href="https://tatoeba.org/en/sentences/show/${example.sourceId}" target="_blank" rel="noopener noreferrer">Tatoeba</a>`;
  }
  return example.source === 'wordnet'
    ? '<a class="example-source" href="https://github.com/Linkyyy/woji/blob/main/data/SOURCES-English.md" target="_blank" rel="noopener noreferrer">Open English WordNet</a>' : '';
}

function playExample(text, language) {
  return iconButton('speak', '播放例句', 'speaker', `data-language="${language}" data-speech="${escapeHtml(text)}"`);
}

function exampleWordLink(entry, folderId) {
  if (!entry.sourceWord) return '';
  const query = entry.sourceEntryId && entry.lookupQuery || entry.sourceWord;
  const path = resultPath(query, { entryId: entry.sourceEntryId, folderId, language: dictionaryLanguage(entry.language) });
  return `<a class="example-word" data-nav href="${escapeHtml(path)}" lang="${dictionaryLanguage(entry.language)}">${escapeHtml(entry.sourceWord)}${icon('arrow-right')}</a>`;
}

export function renderSavedExample(entry, folderId) {
  const language = dictionaryLanguage(entry.language);
  const translation = entry.meanings[0]?.zh;
  return `<article class="entry-card sentence-card" aria-labelledby="entry-heading">
    <header class="entry-header">
      <div class="entry-top">
        <span class="entry-badge">${DICTIONARIES[language].label}例句</span>
        <div class="entry-actions">${playExample(entry.word, language)}${bookmarkButton(true)}</div>
      </div>
      <h1 id="entry-heading" class="sentence-heading" tabindex="-1" lang="${language}">${escapeHtml(entry.word)}</h1>
    </header>
    <div class="entry-content">
      ${translation ? `<section class="entry-section"><h2>中文翻译</h2>
        <p class="meaning meaning-zh">${escapeHtml(translation)}</p></section>` : ''}
      ${entry.sourceWord ? `<section class="entry-section"><h2>来源词</h2>${exampleWordLink(entry, folderId)}</section>` : ''}
      <div class="sentence-credits">${exampleSource(entry)}${language === 'ja' ? '<small class="voice-credit">VOICEVOX Nemo</small>' : ''}</div>
    </div>
  </article>`;
}

function removeSavedButton(entry) {
  return iconButton('remove-word', '从此收藏夹移除', 'minus', `data-id="${escapeHtml(entry.id)}"`);
}

export function renderSavedCandidate(entry, current) {
  const sentence = entry.kind === 'example';
  return `<li class="saved-row" data-kind="${sentence ? 'example' : 'word'}">
    ${candidateButton(entry, current)}
    ${sentence ? playExample(entry.word, dictionaryLanguage(entry.language)) : ''}${removeSavedButton(entry)}
  </li>`;
}

export function renderSavedRow(entry, folderId) {
  const language = dictionaryLanguage(entry.language);
  const remove = removeSavedButton(entry);
  if (entry.kind === 'example') {
    return `<li class="saved-row" data-kind="example">
      <div class="saved-example">
        <div class="example-meta"><span>例句</span>${exampleWordLink(entry, folderId)}${exampleSource(entry)}</div>
        <p class="example-original" lang="${language}">${escapeHtml(entry.word)}</p>
        ${entry.meanings[0]?.zh ? `<p class="example-zh">${escapeHtml(entry.meanings[0].zh)}</p>` : ''}
      </div>
      ${playExample(entry.word, language)}${remove}
    </li>`;
  }
  const path = resultPath(entry.lookupQuery || entry.word, { entryId: entry.id, folderId, language });
  return `<li class="saved-row" data-kind="word">
    <a data-nav href="${escapeHtml(path)}">
      <p class="saved-word"><strong lang="${language}">${escapeHtml(entry.word)}</strong>
        ${entry.reading ? `<span lang="ja">${escapeHtml(readingLabel(entry))}</span>` : ''}
        ${entry.phonetic ? `<span>/${escapeHtml(entry.phonetic)}/</span>` : ''}
      </p>
      <p class="saved-gloss">${escapeHtml(entry.meanings[0]?.zh)}</p>
    </a>
    ${remove}
  </li>`;
}

function entryExamples(entry, language) {
  if (!entry.examples?.length) return '';
  const bilingual = entry.examples.some(hasChinese);
  return `<section class="entry-section" aria-labelledby="examples-heading">
    <h2 id="examples-heading">${bilingual ? '双语例句' : '例句'}</h2>
    <ol class="example-list">${entry.examples.map((example, index) => `<li class="example">
      ${iconButton('bookmark-example', '收藏例句', 'star', `data-index="${index}" aria-pressed="false"`)}
      <div class="example-text"><p class="example-original" lang="${language}">${escapeHtml(example[language])}</p>
        ${hasChinese(example) ? `<p class="example-zh" lang="zh-CN">${escapeHtml(example.zh)}</p>` : ''}
        ${exampleSource(example)}
      </div>
      ${playExample(example[language], language)}
    </li>`).join('')}</ol>
  </section>`;
}

function entryRelated(entry, language) {
  if (!entry.related?.length) return '';
  const labels = { antonym: '反义词', variant: '异体写法', synonym: '近义词', collocation: '常见搭配', see_also: '参照词' };
  const groups = new Map();
  for (const item of entry.related) {
    const label = Object.hasOwn(labels, item.type) ? labels[item.type] : language === 'ja' ? '其他关联' : '';
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(item);
  }
  return `<section class="entry-section" aria-labelledby="related-heading">
    <h2 id="related-heading">关联词</h2>
    ${[...groups].map(([label, items]) => `<div class="relation-group">
      ${label ? `<h3>${label}</h3>` : ''}
      <div class="word-chips">${items.map(item => `<a class="chip" data-nav href="${escapeHtml(resultPath(item.word, { language }))}" lang="${language}" title="${escapeHtml(item.zh)}">${escapeHtml(item.word)}${icon('arrow-right')}</a>`).join('')}</div>
    </div>`).join('')}
  </section>`;
}

export function renderEntry(entry, source, saved) {
  const language = dictionaryLanguage(entry.language);
  const pos = String(entry.pos ?? '').split(' / ').filter(Boolean).map(partOfSpeech);
  const longWord = entry.word.split(/[\s-]+/).some(part => part.length >= 15);
  const spoken = spokenText(entry);
  const japanese = language === 'ja';
  const pattern = japanese ? /^N[1-5]$/ : /^[ABC][12]$/;
  const levels = Array.isArray(entry.levels) ? entry.levels.filter(value => typeof value === 'string' && pattern.test(value)) : [];
  return `<article class="entry-card" aria-labelledby="entry-heading">
    <header class="entry-header">
      <div class="entry-top">
        <h1 id="entry-heading" class="headword${longWord ? ' headword-long' : ''}" tabindex="-1" lang="${language}">${escapeHtml(entry.word)}</h1>
        <div class="entry-actions">
          ${bookmarkButton(saved)}
          ${iconButton('share', '复制词条链接', 'link')}
        </div>
      </div>
      <div class="pronunciation">
        ${japanese ? pronunciation(entry) : ''}
        ${entry.romaji ? `<span class="romaji">${escapeHtml(entry.romaji)}</span>` : ''}
        ${entry.phonetic ? `<span>/${escapeHtml(entry.phonetic)}/</span>` : ''}
        ${japanese ? playJapanese(entry, spoken) : iconButton('speak', '播放发音', 'speaker', `data-language="${language}" data-speech="${escapeHtml(spoken)}"`)}
      </div>
      <div class="entry-meta">
        ${[...new Set(pos)].map(label =>
          `<span class="entry-badge part-of-speech">${escapeHtml(label)}</span>`).join('')}
        ${levels.length ? `<span class="entry-badge" title="${japanese ? '日语能力考试备考词汇分级参考' : '来自 CEFR-J 和 Octanove 学习词表，按词头汇总'}">${japanese ? 'JLPT' : 'CEFR'} ${levels.join(' / ')} 参考</span>` : ''}
        ${sourceLabel(entry, source)}
      </div>
      ${japanese ? verbButton(entry) : ''}
    </header>
    <div class="entry-content">
      ${entryMeanings(entry, language)}
      ${entryEnglish(entry)}
      ${entryExamples(entry, language)}
      ${entryRelated(entry, language)}
      ${japanese ? '<small class="voice-credit">VOICEVOX Nemo</small>' : ''}
      ${entry.origin === 'ai' ? '<p class="ai-note">AI 生成内容可能有误，建议结合上下文核对。</p>' : ''}
    </div>
  </article>`;
}
