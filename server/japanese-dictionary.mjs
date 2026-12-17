import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { toRomaji } from 'wanakana';
import { japaneseExample } from './examples.mjs';
import { hasChinese } from '../public/examples.js';
import { normalizeQuery } from './dictionary.mjs';

const japaneseKey = value => normalizeQuery(value, 'ja');

function wordsIndexed(item, corpus) {
  const word = item.word.normalize('NFKC');
  const readings = item.readings ?? [];
  const meanings = item.meanings ?? [{ zh: item.glosses.join('；') }];
  const romaji = item.romaji || (readings[0] ? toRomaji(readings[0]) : '');
  const romanKeys = new Set();
  for (const text of [romaji, ...readings.map(reading => toRomaji(reading))]) {
    if (!text) continue;
    const key = japaneseKey(text);
    romanKeys.add(key);
    romanKeys.add(key.replace(/ou/g, 'o').replace(/([aeiou])\1/g, '$1'));
  }
  const glosses = (item.glosses ?? meanings.map(meaning => meaning.zh)).map(japaneseKey);
  return {
    exact: normalizeQuery(word),
    written: japaneseKey(word),
    readings: readings.map(japaneseKey),
    aliases: (item.aliases ?? []).map(japaneseKey),
    romanKeys: [...romanKeys],
    glosses,
    entry: {
      id: 'local:ja:' + normalizeQuery(word),
      word,
      language: 'ja',
      reading: readings.join(' · '),
      readings,
      romaji,
      pos: item.pos ?? '',
      levels: item.levels ?? [],
      meanings,
      examples: item.examples ?? [],
      related: (item.related ?? []).map(value => typeof value === 'string' ? { word: value } : value),
      origin: 'local',
      corpus
    }
  };
}

function matchScore(row, exact, key) {
  if (row.exact === exact) return 0;
  if (row.written === key || row.readings.includes(key) || row.romanKeys.includes(key)) return 1;
  if (row.aliases.includes(key) || row.glosses.includes(key)) return 2;
  if (row.written.startsWith(key)) return 3;
  if (key.length < 2) return Infinity;
  if (row.readings.some(reading => reading.startsWith(key))) return 4;
  if (row.romanKeys.some(romaji => romaji.startsWith(key))) return 5;
  if (row.glosses.some(gloss => gloss.includes(key)) || row.written.includes(key)) return 6;
  return Infinity;
}

export function loadJapaneseDictionary(custom = []) {
  const featured = JSON.parse(readFileSync(new URL('../data/japanese-featured.json', import.meta.url), 'utf8'));
  const study = JSON.parse(readFileSync(new URL('../data/japanese-study.json', import.meta.url), 'utf8'));
  const compressed = readFileSync(new URL('../data/japanese.json.gz', import.meta.url));
  const data = JSON.parse(gunzipSync(compressed).toString('utf8'));
  const rows = [];
  const byWord = new Map();
  function add(item, corpus) {
    const row = wordsIndexed(item, corpus);
    if (byWord.has(row.exact)) return;
    rows.push(row);
    byWord.set(row.exact, row.entry);
  }
  const metadata = new Map(data.map(([word, readings, glosses, parts, relations = [], examples = [], levels = []]) => [
    normalizeQuery(word),
    { word, readings, glosses, pos: parts.join(' / '), levels,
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
      levels: item.levels?.length ? item.levels : base?.levels,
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
    const results = [];
    for (const row of rows) {
      const score = matchScore(row, exact, key);
      if (Number.isFinite(score)) results.push({ entry: row.entry, score });
    }
    return results.sort((a, b) => a.score - b.score);
  }

  return {
    count: rows.length,
    exportEntries: () => rows.map(({ entry, aliases, glosses }) => ({
      word: entry.word, readings: entry.readings, romaji: entry.romaji, pos: entry.pos,
      meanings: entry.meanings, examples: entry.examples, related: entry.related, levels: entry.levels, aliases, glosses
    })),
    suggest(query) {
      const results = matches(query);
      const entries = results.slice(0, 7).map(({ entry }) => ({
        id: entry.id, word: entry.word, reading: entry.reading, gloss: entry.meanings[0].zh
      }));
      return { entries, total: results.length };
    },
    search(query) {
      const results = matches(query);
      const entries = results.slice(0, 24).map(({ entry }) => ({
        ...entry,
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
