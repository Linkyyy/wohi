import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { toHiragana, toRomaji } from 'wanakana';
import pitchTable from '../public/assets/japanese-pitch.json' with { type: 'json' };
import extraReadings from '../data/japanese-readings.json' with { type: 'json' };
import { pitchFor } from '../public/pitch.js';
import { japaneseExample } from './examples.mjs';
import { hasChinese } from '../public/examples.js';
import { conjugate, verbPattern } from '../public/conjugation.js';
import { normalizeQuery } from './dictionary.mjs';

const japaneseKey = value => normalizeQuery(value, 'ja');

function wordsIndexed(item, corpus, metadata) {
  const word = item.word.normalize('NFKC');
  const meanings = item.meanings ?? [{ zh: item.glosses.join('；') }];
  const readings = [...new Set([...(item.readings ?? []), ...meanings.map(item => item.reading).filter(Boolean)])];
  if (!readings.length && Object.hasOwn(extraReadings, word)) readings.push(extraReadings[word]);
  const keys = readings.map(japaneseKey);
  const romaji = item.romaji || (readings[0] ? toRomaji(readings[0]) : '');
  const romanKeys = new Map();
  if (romaji) romanKeys.set(japaneseKey(romaji), { index: 0, score: 2 });
  for (const [i, kana] of readings.entries()) {
    const text = toRomaji(kana);
    if (!text) continue;
    const key = japaneseKey(text);
    const short = key.replace(/ou/g, 'o').replace(/([aeiou])\1/g, '$1');
    // A shortened long vowel (jiin → jin) must not displace a full match.
    if (romanKeys.get(key)?.score !== 2) romanKeys.set(key, { index: i, score: 2 });
    if (!romanKeys.has(short)) romanKeys.set(short, { index: i, score: 3 });
  }
  // The source metadata retains the long-vowel mark even in katakana words.
  const sourceKeys = readings.map((reading, i) => keys[i].includes('ー') || !reading.includes('ー')
    ? keys[i] : toHiragana(reading.normalize('NFKC'), { passRomaji: true, convertLongVowelMark: false }));
  const jlpt = sourceKeys.map(key => metadata && Object.hasOwn(metadata.jlpt, key) ? metadata.jlpt[key] : []);
  const levels = item.levels?.length ? item.levels : [...new Set(jlpt.flat())].sort().reverse();
  const priority = sourceKeys.map((key, i) => {
    const level = Math.max(0, ...jlpt[i].map(level => Number(level[1])));
    // A common reading outranks a rare one even if the latter's spelling is familiar.
    const common = metadata?.common.includes(key);
    const headwordLevel = Number(levels[0]?.[1] || 0);
    return (common ? 100 : 0) + level * 10 + headwordLevel + (i === 0 ? 1 : 0);
  });
  return {
    exact: normalizeQuery(word),
    written: japaneseKey(word),
    readings: keys,
    aliases: (item.aliases ?? []).map(japaneseKey),
    romanKeys,
    priority, jlpt,
    glosses: (item.glosses ?? meanings.map(meaning => meaning.zh)).map(japaneseKey),
    entry: {
      id: 'local:ja:' + normalizeQuery(word),
      word,
      language: 'ja',
      reading: readings.join(' · '),
      readings,
      ...(item.pitchAccents?.length ? { pitchAccents: item.pitchAccents } : {}),
      romaji,
      pos: item.pos ?? '',
      levels,
      meanings,
      examples: item.examples ?? [],
      related: (item.related ?? []).map(value => typeof value === 'string' ? { word: value } : value),
      origin: 'local',
      corpus
    }
  };
}

function indexVerb(stems, row) {
  const keys = row.readings.length ? row.readings : [row.written];
  for (const [index, key] of keys.entries()) {
    if (keys.indexOf(key) !== index) continue;
    const pattern = verbPattern(row.entry, row.entry.readings[index]);
    if (!pattern) continue;
    const prefixes = [row.written, key].map(text => text.slice(0, text.length - pattern.cut));
    for (const stem of new Set(prefixes)) {
      if (!stems.has(stem)) stems.set(stem, []);
      stems.get(stem).push({ row, index });
    }
  }
}

// Only expand verbs whose stem is a prefix of the query. Confirm the whole
// form with the same rules as the UI so similar prefixes never imply a match.
function inflectedMatches(stems, key) {
  const query = /^[a-z']+$/.test(key) ? toHiragana(key) : key;
  const matches = new Map();
  for (let i = 0; i <= query.length; i++) {
    const candidates = stems.get(query.slice(0, i));
    if (!candidates) continue;
    for (const { row, index } of candidates) {
      if (matches.has(row)) continue;
      const forms = conjugate(row.entry, row.entry.readings[index]);
      const form = forms.find(item => item.word === query || item.reading === query ||
        (/[ァ-ヶ]/.test(item.reading) && japaneseKey(item.reading) === query));
      if (form && (form.label !== '辞书形' || form.word !== row.entry.word)) {
        matches.set(row, { index, form, score: form.word === query ? 1 : 2 });
      }
    }
  }
  return matches;
}

function match(row, exact, key, inflected) {
  if (row.exact === exact) return { score: 0 };
  const index = row.readings.indexOf(key);
  if (index >= 0) return { score: 2, index };
  const roman = row.romanKeys.get(key);
  if (roman) return roman;
  if (inflected) return inflected;
  if (row.written === key) return { score: 2 };
  if (row.aliases.includes(key) || row.glosses.includes(key)) return { score: 3 };
  if (row.written.startsWith(key)) return { score: 4 };
  if (key.length < 2) return;
  const prefix = row.readings.findIndex(reading => reading.startsWith(key));
  if (prefix >= 0) return { score: 5, index: prefix };
  for (const [romaji, { index }] of row.romanKeys) {
    if (romaji.startsWith(key)) return { score: 6, index };
  }
  if (row.glosses.some(gloss => gloss.includes(key)) || row.written.includes(key)) return { score: 7 };
}

function matchedEntry({ row, index, form }) {
  const { entry } = row;
  if (index === undefined) return entry;
  const reading = entry.readings[index];
  if (!reading) return form ? { ...entry, inflection: form } : entry;
  const readings = [reading, ...entry.readings.filter(text => text !== reading)];
  const meanings = entry.meanings.toSorted((a, b) => Number(b.reading === reading) - Number(a.reading === reading));
  const sense = meanings[0]?.reading === reading ? meanings[0] : null;
  return {
    ...entry, readings, reading, meanings,
    romaji: index ? toRomaji(reading) : entry.romaji,
    ...(sense ? { pos: sense.pos || entry.pos, levels: row.jlpt.some(items => items.length) ? row.jlpt[index] : entry.levels } : {}),
    ...(form ? { inflection: form } : {})
  };
}

export function loadJapaneseDictionary(custom = []) {
  const featured = JSON.parse(readFileSync(new URL('../data/japanese-featured.json', import.meta.url), 'utf8'));
  const study = JSON.parse(readFileSync(new URL('../data/japanese-study.json', import.meta.url), 'utf8'));
  const compressed = readFileSync(new URL('../data/japanese.json.gz', import.meta.url));
  const data = JSON.parse(gunzipSync(compressed).toString('utf8'));
  const senses = JSON.parse(readFileSync(new URL('../data/japanese-senses.json', import.meta.url), 'utf8'));
  const stems = new Map();
  const rows = [];
  const byWord = new Map();
  function add(item, corpus) {
    const key = normalizeQuery(item.word);
    if (byWord.has(key)) return;
    if (corpus !== 'imported' && Object.hasOwn(senses, item.word)) {
      const meanings = senses[item.word].map(([reading, pos, zh]) => ({ reading, pos, zh }));
      const readings = [...new Set([...meanings.map(item => item.reading), ...(item.readings ?? [])])];
      const pos = [...new Set(meanings.map(item => item.pos))].join(' / ');
      const glosses = [...new Set([...(item.glosses ?? []), ...meanings.map(item => item.zh)])];
      item = { ...item, readings, meanings, pos, glosses };
    }
    const row = wordsIndexed(item, corpus, metadata.get(key));
    indexVerb(stems, row);
    rows.push(row);
    byWord.set(row.exact, row.entry);
  }
  const metadata = new Map(data.map(([word, readings, glosses, parts, relations = [], examples = [], jlpt, common]) => [
    normalizeQuery(word),
    { word, readings, glosses, pos: parts.join(' / '), jlpt, common,
      related: relations.map(([word, type]) => ({ word, type })),
      examples: examples.map(([ja, , id]) => japaneseExample({ ja, source: 'tatoeba', sourceId: id })) }
  ]));
  function addSupplement(item, corpus) {
    const base = metadata.get(normalizeQuery(item.word));
    const note = study[item.word];
    const supplied = (item.examples ?? []).map(example => {
      const translated = japaneseExample(example);
      // Keep unmatched custom originals in the administrator's export.
      return translated.zh ? translated : example;
    });
    const examples = [...(note?.examples ?? []), ...supplied, ...(base?.examples ?? [])];
    const relations = [...(note?.related ?? []), ...(item.related ?? []), ...(base?.related ?? [])].map(value =>
      typeof value === 'string' ? { word: value } : value);
    const typed = new Set(relations.filter(value => value.type).map(value => value.word));
    add({
      ...item,
      pos: item.pos && corpus === 'imported' ? item.pos : base?.pos || item.pos,
      examples: [...new Map(examples.reverse().map(value => [value.ja, value])).values()].reverse().slice(0, 3),
      related: [...new Map(relations.filter(value => value.type || !typed.has(value.word))
        .map(value => [value.word + ':' + (value.type ?? ''), value])).values()].slice(0, 12)
    }, corpus);
  }
  for (const item of custom) addSupplement(item, 'imported');
  for (const item of featured) addSupplement(item, 'ja-featured');
  for (const item of metadata.values()) {
    if (study[item.word]) addSupplement({ ...item, examples: [], related: [] }, 'zh-ja-dict');
    else add(item, 'zh-ja-dict');
  }

  function matches(query) {
    const exact = normalizeQuery(query);
    const key = japaneseKey(query);
    if (!key) return [];
    const inflected = inflectedMatches(stems, key);
    const results = [];
    for (const row of rows) {
      const found = match(row, exact, key, inflected.get(row));
      if (!found) continue;
      const priority = row.priority[found.index] ?? 0;
      results.push({ row, ...found, priority });
    }
    return results.sort((a, b) => a.score - b.score || b.priority - a.priority);
  }

  return {
    count: rows.length,
    exportEntries: () => rows.map(({ entry, aliases, glosses }) => ({
      word: entry.word, readings: entry.readings, romaji: entry.romaji, pos: entry.pos,
      ...(entry.pitchAccents ? { pitchAccents: entry.pitchAccents } : {}),
      meanings: entry.meanings, examples: entry.examples, related: entry.related, levels: entry.levels, aliases, glosses
    })),
    suggest(query) {
      const results = matches(query);
      const entries = results.slice(0, 7).map(matchedEntry).map(entry => ({
        id: entry.id, word: entry.word, reading: entry.reading, pitchAccents: pitchFor(entry, pitchTable), gloss: entry.meanings[0].zh
      }));
      return { entries, total: results.length };
    },
    search(query) {
      const results = matches(query);
      const entries = results.slice(0, 24).map(matchedEntry).map(entry => ({
        ...entry,
        pitchAccents: pitchFor(entry, pitchTable),
        examples: entry.examples.filter(hasChinese),
        related: entry.related.map(item => {
          const other = byWord.get(normalizeQuery(item.word));
          return other ? { ...item, word: other.word, zh: other.meanings[0].zh } : item;
        })
      }));
      return { entries, total: results.length };
    }
  };
}
