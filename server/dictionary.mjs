import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { toHiragana } from 'wanakana';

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
  const forms = (item.forms ?? []).map(normalizeQuery);
  const aliases = (item.aliases ?? []).map(normalizeQuery);
  const glosses = item.meanings.map(meaning => normalizeQuery(meaning.zh));
  const terms = glosses.flatMap(gloss => gloss.split(/[，、；。;(),]/).map(term => term.trim()));
  const pos = [...new Set(item.meanings.map(meaning => meaning.pos).filter(Boolean))].join(' / ');
  return {
    word, forms, aliases, glosses, terms,
    entry: {
      id: 'local:' + word,
      language: 'en',
      word: item.word,
      phonetic: item.phonetic,
      pos,
      meanings: item.meanings,
      english: item.english ?? [],
      examples: item.examples ?? [],
      related: item.related ?? [],
      origin: 'local',
      corpus
    }
  };
}

function matchScore(row, key, inChinese, minPrefixLength) {
  if (row.word === key) return 0;
  if (row.aliases.includes(key) || row.forms.includes(key)) return 1;
  if (inChinese) {
    if (row.terms.includes(key)) return 2;
    if (row.glosses.some(gloss => gloss.startsWith(key))) return 3;
    if (key.length > 1 && row.glosses.some(gloss => gloss.includes(key))) return 4;
  } else if (key.length >= minPrefixLength && row.word.startsWith(key)) {
    return 2;
  }
  return Infinity;
}

export function loadDictionary() {
  const featured = JSON.parse(readFileSync(new URL('../data/featured.json', import.meta.url), 'utf8'));
  const compressed = readFileSync(new URL('../data/ecdict.json.gz', import.meta.url));
  const ecdict = JSON.parse(gunzipSync(compressed).toString('utf8'));
  const rows = featured.map(item => index(item, 'featured'));
  const byWord = new Map(rows.map(row => [row.word, row.entry]));
  for (const [word, phonetic, meanings, english, forms] of ecdict) {
    const key = normalizeQuery(word);
    if (byWord.has(key)) continue;
    const row = index({
      word,
      phonetic,
      meanings: meanings.map(([pos, zh]) => ({ pos, zh })),
      english,
      forms
    }, 'ecdict');
    rows.push(row);
    byWord.set(key, row.entry);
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

  return {
    count: rows.length,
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
      const entries = matches.slice(0, RESULT_LIMIT).map(({ entry }) => ({
        ...entry,
        related: entry.related.map(word => {
          const other = byWord.get(normalizeQuery(word));
          return other ? { word: other.word, zh: other.meanings[0].zh } : { word };
        })
      }));
      return { entries, total: matches.length };
    }
  };
}
