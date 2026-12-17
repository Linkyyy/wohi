import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { toHiragana } from 'wanakana';
import { englishExample } from './examples.mjs';

const irregular = new Map(Object.entries(JSON.parse(
  readFileSync(new URL('../data/english-irregular.json', import.meta.url), 'utf8')
)));
const RESULT_LIMIT = 24;
const SUGGESTION_LIMIT = 7;

export function normalizeQuery(text, language = 'en') {
  const value = text.normalize('NFKC').trim().toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[‐‑–—]/g, '-')
    .replace(/\s+/g, ' ');
  return language === 'ja'
    ? toHiragana(value, { passRomaji: true }).replace(/([a-z])\p{Mark}+/g, '$1')
      .replace(/[āâēêīîōôūû]/g, vowel => vowel.normalize('NFD')[0])
    : value;
}

function index(item, corpus) {
  const word = normalizeQuery(item.word);
  const forms = [...new Set([...(item.forms ?? []), ...(irregular.get(word) ?? [])].map(normalizeQuery))];
  const aliases = (item.aliases ?? []).map(normalizeQuery);
  const glosses = item.meanings.map(meaning => normalizeQuery(meaning.zh));
  const terms = glosses.flatMap(gloss => gloss.split(/[，、；。;(),]/).map(term => term.trim()));
  const pos = [...new Set(item.meanings.map(meaning => meaning.pos).filter(Boolean))].join(' / ');
  return {
    word, forms, aliases, glosses, terms,
    // Some ECDICT headwords start with an inflection pointer (e.g. “is”).
    inflectionReference: /^[a-z]+的(?:单数第一人称|现在式第三人称|过去式|过去分词|现在分词|复数)(?:和过去分词)?$/.test(glosses[0]),
    entry: {
      id: 'local:' + word,
      language: 'en',
      word: item.word,
      phonetic: item.phonetic,
      pos,
      levels: item.levels ?? [],
      meanings: item.meanings,
      english: item.english ?? [],
      examples: (item.examples ?? []).map(englishExample),
      related: (item.related ?? []).map(value => typeof value === 'string' ? { word: value } : value),
      origin: 'local',
      corpus
    }
  };
}

function matchScore(row, key, inChinese, minPrefixLength) {
  if (row.word === key) return row.inflectionReference ? 2 : 0;
  if (row.aliases.includes(key) || row.forms.includes(key)) return 1;
  if (inChinese) {
    if (row.terms.includes(key)) return 3;
    if (row.glosses.some(gloss => gloss.startsWith(key))) return 4;
    if (key.length > 1 && row.glosses.some(gloss => gloss.includes(key))) return 5;
  } else if (key.length >= minPrefixLength && row.word.startsWith(key)) {
    return 3;
  }
  return Infinity;
}

export function loadDictionary(custom = []) {
  const featured = JSON.parse(readFileSync(new URL('../data/featured.json', import.meta.url), 'utf8'));
  const compressed = readFileSync(new URL('../data/ecdict.json.gz', import.meta.url));
  const ecdict = JSON.parse(gunzipSync(compressed).toString('utf8'));
  const study = JSON.parse(readFileSync(new URL('../data/english-study.json', import.meta.url), 'utf8'));
  const supplemental = readFileSync(new URL('../data/english-study.json.gz', import.meta.url));
  const metadata = new Map(JSON.parse(gunzipSync(supplemental).toString('utf8')).map(([word, pos, examples, related, levels]) => [
    word, { pos, examples: examples.map(en => englishExample({ en, source: 'wordnet' })),
      related: related.map(([word, type]) => ({ word, type })), levels }
  ]));
  const rows = [];
  const byWord = new Map();
  function add(item, corpus) {
    const row = index(item, corpus);
    if (byWord.has(row.word)) return;
    rows.push(row);
    byWord.set(row.word, row.entry);
  }
  for (const item of custom) add(item, 'imported');
  for (const item of featured) add(item, 'featured');
  for (const [word, phonetic, meanings, english, forms] of ecdict) {
    const key = normalizeQuery(word);
    if (byWord.has(key)) continue;
    add({
      word,
      phonetic,
      meanings: meanings.map(([pos, zh]) => ({ pos, zh })),
      english,
      forms
    }, 'ecdict');
  }

  function findMatches(query, minPrefixLength = 2) {
    const key = normalizeQuery(query);
    if (!key) return [];
    const inChinese = /\p{Script=Han}/u.test(key);
    const matches = [];
    for (const row of rows) {
      const score = matchScore(row, key, inChinese, minPrefixLength);
      if (Number.isFinite(score)) matches.push({ entry: row.entry, score });
    }
    return matches.sort((first, second) => first.score - second.score);
  }

  function enrich(entry) {
    const base = metadata.get(entry.word.normalize('NFKC').trim().replace(/\s+/g, ' '));
    const authored = Object.hasOwn(study, entry.word) ? study[entry.word] : null;
    const parts = entry.pos.split(' / ').filter(Boolean);
    for (const part of base?.pos ?? []) {
      if (part === 'v.' && parts.some(value => ['vt.', 'vi.', 'v.i.', 'v.t.', 'phr. v.'].includes(value))) continue;
      if (part === 'adj.' && parts.includes('a.')) continue;
      if (!parts.includes(part)) parts.push(part);
    }
    const unique = (items, key) => {
      const used = new Set();
      return items.filter(item => {
        const value = key(item);
        if (used.has(value)) return false;
        used.add(value);
        return true;
      });
    };
    const examples = unique([...entry.examples, ...(authored?.examples ?? []), ...(base?.examples ?? [])],
      item => item.en.trim().toLowerCase().replace(/[.!?]+$/, ''));
    const links = [...entry.related, ...(authored?.related ?? []), ...(base?.related ?? [])];
    const typed = new Set(links.filter(item => item.type).map(item => normalizeQuery(item.word)));
    const related = unique(links.filter(item => item.type || !typed.has(normalizeQuery(item.word))),
      item => normalizeQuery(item.word) + ':' + (item.type ?? ''));
    return {
      ...entry,
      pos: parts.join(' / '),
      levels: entry.levels.length ? entry.levels : base?.levels ?? [],
      examples: examples.slice(0, 4),
      related: related.slice(0, 14).map(item => {
        const other = byWord.get(normalizeQuery(item.word));
        return other ? { ...item, word: other.word, zh: item.zh ?? other.meanings[0].zh } : item;
      })
    };
  }

  return {
    count: rows.length,
    exportEntries: () => rows.map(({ entry, forms, aliases }) => ({
      word: entry.word, phonetic: entry.phonetic, meanings: entry.meanings,
      english: entry.english, examples: entry.examples, related: entry.related, levels: entry.levels, forms, aliases
    })),
    suggest(query) {
      const matches = findMatches(query, 1);
      const entries = matches.slice(0, SUGGESTION_LIMIT).map(({ entry }) => ({
        id: entry.id,
        word: entry.word,
        phonetic: entry.phonetic,
        gloss: entry.meanings[0].zh
      }));
      return { entries, total: matches.length };
    },
    search(query) {
      const matches = findMatches(query);
      const entries = matches.slice(0, RESULT_LIMIT).map(({ entry }) => enrich(entry));
      return { entries, total: matches.length };
    }
  };
}
