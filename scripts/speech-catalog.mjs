import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { speechKey } from '../public/speech-key.js';
import { conjugate } from '../public/conjugation.js';
import { loadDictionary } from '../server/dictionary.mjs';
import { loadJapaneseDictionary } from '../server/japanese-dictionary.mjs';

const json = file => JSON.parse(readFileSync(new URL('../data/' + file + '.json', import.meta.url)));
const rows = file => JSON.parse(gunzipSync(readFileSync(new URL('../data/' + file + '.json.gz', import.meta.url))));

export function buildCatalog(language) {
  const ja = language === 'ja';
  const entries = (ja ? loadJapaneseDictionary() : loadDictionary()).exportEntries();
  const sentences = new Set();
  const texts = new Set();
  const aliases = new Map();
  // Bare kanji may have no pronunciation in Open JTalk. Older saved
  // entries can lack kana, so also register the default dictionary reading.
  if (ja) aliases.set('ヶ', 'ケ');
  for (const entry of entries) {
    texts.add(entry.word);
    if (ja && entry.readings[0] !== entry.word) aliases.set(entry.word, entry.readings[0]);
    for (const reading of entry.readings ?? []) {
      texts.add(reading);
      for (const form of conjugate(entry, reading)) texts.add(form.reading);
    }
    for (const example of entry.examples) sentences.add(example[language]);
  }
  // Supplementary examples can be merged at lookup time or kept in older bookmarks.
  for (const note of Object.values(json(ja ? 'japanese-study' : 'english-study'))) {
    for (const example of note.examples ?? []) sentences.add(example[language]);
  }
  for (const row of rows(ja ? 'japanese' : 'english-study')) {
    for (const example of row[ja ? 5 : 2]) sentences.add(ja ? example[0] : example);
  }
  const catalog = new Map();
  for (const text of [...texts, ...sentences]) {
    const key = speechKey(text);
    if (catalog.has(key) && catalog.get(key) !== text) throw new Error('Audio ID collision: ' + text);
    catalog.set(key, text);
  }
  console.log(language, entries.length, 'entries,', sentences.size, 'sentences,', catalog.size, 'speech IDs');
  // Only approved dictionary content can be synthesized by the public endpoints.
  const records = Array.from(catalog.values(), text => aliases.has(text) ? [text, aliases.get(text)] : text);
  writeFileSync(`.voice-models/${language}/catalog.json.gz`, gzipSync(JSON.stringify(records)));
}
