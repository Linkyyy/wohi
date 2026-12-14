import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const RESULT_LIMIT = 24;

export function normalizeQuery(text) {
  return text.normalize('NFKC').trim().toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[‐‑–—]/g, '-')
    .replace(/\s+/g, ' ');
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

function matchScore(row, key, inChinese) {
  if (row.word === key) return 0;
  if (row.aliases.includes(key) || row.forms.includes(key)) return 1;
  if (inChinese) {
    if (row.terms.includes(key)) return 2;
    if (row.glosses.some(gloss => gloss.startsWith(key))) return 3;
    if (key.length > 1 && row.glosses.some(gloss => gloss.includes(key))) return 4;
  } else if (key.length > 1 && row.word.startsWith(key)) {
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
  return {
    count: rows.length,
    search(query) {
      const key = normalizeQuery(query);
      if (!key) return { entries: [], total: 0 };
      const inChinese = /\p{Script=Han}/u.test(key);
      const matches = rows
        .map(row => ({ entry: row.entry, score: matchScore(row, key, inChinese) }))
        .filter(({ score }) => Number.isFinite(score))
        .sort((first, second) => first.score - second.score);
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
