import assert from 'node:assert/strict';
import test from 'node:test';
import table from '../public/assets/japanese-pitch.json' with { type: 'json' };
import { moras, pitchFor, readingLabel, restorePitch, validPitch } from '../public/pitch.js';
import { clipFor } from '../public/voice.js';
import { renderEntry } from '../public/ui.js';
import { loadJapaneseDictionary } from '../server/japanese-dictionary.mjs';

test('every bundled headword and reading has an accent within its mora count', () => {
  const entries = loadJapaneseDictionary().exportEntries();
  assert.equal(entries.length, 38567);
  assert.equal(Object.keys(table).length, entries.length);
  const counts = {};
  for (const entry of entries) {
    if (entry.levels.includes('N5')) assert.ok(clipFor({ ...entry, language: 'ja' }), entry.word);
    const accents = pitchFor(entry, table);
    assert.ok(accents.length, entry.word);
    assert.deepEqual(accents.map(item => item.reading), entry.readings, entry.word);
    for (const accent of accents) {
      assert.ok(validPitch(accent), entry.word + ' ' + accent.reading);
      counts[accent.source] = (counts[accent.source] ?? 0) + 1;
    }
  }
  assert.deepEqual(counts, { kanjium: 29662, unidic: 3372, openjtalk: 617, estimated: 7741 });
});

test('pitch counts contracted sounds, geminates, nasals and long vowels by mora', () => {
  assert.deepEqual(moras('きょう'), ['きょ', 'う']);
  assert.deepEqual(moras('ｷｬｯﾁｬｰ'), ['キャ', 'ッ', 'チャ', 'ー']);
  assert.deepEqual(moras('でんしゃ'), ['で', 'ん', 'しゃ']);
  assert.ok(validPitch({ reading: 'きょう', positions: [0, 1, 2] }));
  for (const positions of [[3], [-1], [0.5], ['1'], []]) {
    assert.equal(validPitch({ reading: 'きょう', positions }), false);
  }
  assert.equal(validPitch({ reading: 'きょう', phrases: [{ length: 1, position: 0 }] }), false);
});

function entryFor(word, reading) {
  const entry = { language: 'ja', word, reading, meanings: [], examples: [], related: [] };
  return { ...entry, pitchAccents: pitchFor(entry, table) };
}

test('homophones, alternatives and estimated phrases retain distinct diagrams and plain speech text', () => {
  for (const [word, code, label] of [['橋', '②', '尾高型'], ['箸', '①', '头高型'], ['端', '⓪', '平板型']]) {
    const entry = entryFor(word, 'はし');
    assert.equal(readingLabel(entry), 'はし ' + code);
    const html = renderEntry(entry, 'local', false);
    assert.ok(html.includes(label));
    assert.ok(html.includes('pitch-drop') === (word !== '端'));
    assert.match(html, /data-speech="はし"/);
  }
  const train = entryFor('電車', 'でんしゃ');
  assert.equal(readingLabel(train), 'でんしゃ ⓪/①');
  assert.match(renderEntry(train, 'local', false), /平板型.*头高型/s);
  const phrase = entryFor('美辞麗句を連ねる', 'びじれいくをつらねる');
  assert.match(readingLabel(phrase), /①·①·③（推测）/);
  assert.match(renderEntry(phrase, 'local', false), /pitch-break.*仅供参考/s);
});

test('legacy bookmarks recover locally after an offline retry without sending saved words', async t => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async url => {
    requests.push(url);
    if (requests.length === 1) throw new Error('offline');
    return Response.json({ 花: table.花, 刻一刻と: table.刻一刻と });
  });
  const entries = [
    { word: '花', language: 'ja', reading: 'はな' },
    { word: '刻一刻と', language: 'ja', reading: '' },
    { word: 'apple', language: 'en' }
  ];
  assert.equal(await restorePitch(entries), false);
  assert.equal(readingLabel(entries[0]), 'はな');
  assert.equal(await restorePitch(entries), true);
  assert.equal(readingLabel(entries[0]), 'はな ②');
  assert.equal(entries[1].reading, 'こくいっこくと');
  assert.ok(entries[1].pitchAccents.length);
  assert.equal(entries[2].pitchAccents, undefined);
  assert.equal(await restorePitch(entries), false);
  assert.deepEqual(requests, Array(2).fill('/assets/japanese-pitch.json'));
});
