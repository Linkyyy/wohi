import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { restoreExamples } from '../public/examples.js';
import { renderEntry } from '../public/ui.js';
import { englishExample, japaneseExample } from '../server/examples.mjs';

function readRows(name) {
  return JSON.parse(gunzipSync(readFileSync(new URL(`../data/${name}.json.gz`, import.meta.url))));
}

test('every bundled example has a Chinese translation keyed by the original sentence', () => {
  const japanese = readRows('japanese').flatMap(row => row[5]);
  const english = readRows('english-study').flatMap(row => row[2]);
  assert.ok(japanese.length >= 19504 && english.length >= 10371);
  for (const [ja, en] of japanese) {
    const example = japaneseExample({ ja, en });
    assert.equal(example.ja, ja);
    assert.equal(example.en, undefined);
    assert.match(example.zh, /\p{Script=Han}/u, ja);
  }
  for (const en of english) {
    const example = englishExample({ en });
    assert.equal(example.en, en);
    assert.match(example.zh, /\p{Script=Han}/u, en);
  }
});

test('old saved examples never render English as a Japanese translation', () => {
  const original = { ja: '昼食を食べよう。', en: "Let's eat lunch.", sourceId: '126378', source: 'tatoeba' };
  const render = example => renderEntry({
    language: 'ja', word: '食べる', meanings: [{ zh: '吃' }], examples: [example]
  }, 'saved', true);
  assert.doesNotMatch(render(original), /eat lunch/);
  assert.doesNotMatch(render({ ...original, zh: original.en }), /eat lunch/);
  assert.match(render(japaneseExample(original)), /我们吃午饭吧。/);
  assert.equal(japaneseExample({ ...original, zh: '咱们吃午饭吧。' }).zh, '咱们吃午饭吧。');
  assert.ok(original.en);
});

test('saved translations recover after an offline read and reuse one table per language', async t => {
  const original = [{ ja: '昼食を食べよう。', en: "Let's eat lunch." }];
  const calls = [];
  t.mock.method(globalThis, 'fetch', async url => {
    calls.push(url);
    if (calls.length === 1) throw new TypeError('offline');
    return Response.json({ '昼食を食べよう。': '我们吃午饭吧。' });
  });
  assert.equal(await restoreExamples(original, 'ja'), original);
  const restored = await restoreExamples(original, 'ja');
  assert.deepEqual(restored, [{ ja: '昼食を食べよう。', zh: '我们吃午饭吧。' }]);
  assert.deepEqual(await restoreExamples(original, 'ja'), restored);
  assert.deepEqual(calls, ['/assets/tatoeba-zh.json', '/assets/tatoeba-zh.json']);
  assert.ok(original[0].en);
});
