import assert from 'node:assert/strict';
import test from 'node:test';
import { createFavorites, DEFAULT_FOLDER, exampleFavorite, filterSavedEntries } from '../public/favorites.js';
import { renderCandidate, renderEntry, renderSavedCandidate, renderSavedExample, renderSavedRow } from '../public/ui.js';

const apple = { id: 'local:apple', word: 'apple', origin: 'local', meanings: [{ zh: '苹果' }] };
const phrase = { id: 'ai:orchard phrase', word: 'orchard phrase', origin: 'ai', meanings: [{ zh: '果园短语' }] };

test('folder search matches readings, meanings, sentences and source words without changing the order', () => {
  const walk = {
    id: 'local:ja:歩く', word: '歩く', language: 'ja', reading: 'あるく',
    romaji: 'aruku', meanings: [{ zh: '走' }, { zh: '步行' }]
  };
  const sentence = exampleFavorite('ja', { ja: '駅まで歩きます。', zh: '步行到车站。' }, walk);
  const entries = [sentence, apple, walk];
  for (const term of ['あるく', 'アルク', 'ｱﾙｸ', ' AruKu ']) {
    assert.deepEqual(filterSavedEntries(entries, term), [walk]);
  }
  assert.deepEqual(filterSavedEntries(entries, '駅まで'), [sentence]);
  assert.deepEqual(filterSavedEntries(entries, '歩く'), [sentence, walk]);
  assert.deepEqual(filterSavedEntries(entries, '步行'), [sentence, walk]);
  assert.deepEqual(filterSavedEntries(entries, 'APPLE'), [apple]);
  assert.deepEqual(filterSavedEntries(entries, '不匹配'), []);
  assert.deepEqual(filterSavedEntries(entries, '  '), [sentence, apple, walk]);
});

test('desktop favorites use selectable candidates and show sentence details with safe source links', () => {
  const source = { ...apple, word: 'apple & orange' };
  const sentence = exampleFavorite('en', {
    en: 'An <apple> & an orange.', zh: '苹果和橙子。', source: 'wordnet'
  }, source);
  const current = renderSavedCandidate(apple, true);
  assert.match(current, /data-action="select-candidate".*aria-current="true".*aria-controls="entry-region"/s);
  assert.match(current, /data-action="remove-word"/);
  assert.doesNotMatch(current, /href=/);
  assert.match(renderSavedCandidate(sentence, false), /aria-current="false".*播放例句/s);
  const detail = renderSavedExample(sentence, DEFAULT_FOLDER);
  assert.match(detail, /播放例句.*管理收藏.*An &lt;apple&gt; &amp; an orange\..*苹果和橙子。.*apple &amp; orange.*Open English WordNet/s);
  assert.doesNotMatch(detail, /<apple>/);
  assert.match(renderSavedRow(apple, DEFAULT_FOLDER), /href="\/results\?q=apple/);
});

test('candidates show a reading, pitch, level and gloss, and escape imported terms', () => {
  const candidate = renderCandidate({
    id: 'local:ja:接続', language: 'ja', word: '接続', readings: ['せつぞく'],
    pitchAccents: [{ reading: 'せつぞく', positions: [0] }], levels: ['N2'],
    meanings: [{ pos: '名词', zh: '连接；接续。' }]
  }, true);
  assert.match(candidate, /aria-current="true".*接続.*せつぞく ⓪.*N2.*名词.*连接；接续。/s);
  const english = renderCandidate({
    ...apple, word: '<apple>', phonetic: 'ˈæpəl', pos: 'n.', meanings: [{ zh: '苹果 & <fruit>' }]
  }, false);
  assert.match(english, /aria-current="false".*&lt;apple&gt;.*ˈæpəl.*名词.*苹果 &amp; &lt;fruit&gt;/s);
});

test('example bookmarks persist independently from words and are shared across headwords', () => {
  const storage = memoryStorage();
  const library = createFavorites(storage);
  const example = { en: 'Cut the apple.', zh: '把苹果切开。', source: 'wordnet' };
  const sentence = exampleFavorite('en', example, apple);
  const html = renderEntry({ ...apple, examples: [example] }, 'local', false);
  assert.match(html, /data-action="bookmark-example"[^>]+aria-pressed="false"/);
  assert.match(html, /data-action="speak"[^>]+data-speech="Cut the apple\."/);
  assert.equal(sentence.id, exampleFavorite('en', example, { word: 'cut' }).id);
  assert.notEqual(sentence.id, exampleFavorite('ja', { ja: example.en }).id);
  library.save(apple, [DEFAULT_FOLDER]);
  library.save(sentence, [DEFAULT_FOLDER], 'apple');
  const restored = createFavorites(storage);
  const row = renderSavedRow(restored.entry(sentence.id), DEFAULT_FOLDER);
  assert.match(row, /data-kind="example".*q=apple.*Open English WordNet.*Cut the apple\..*把苹果切开。.*播放例句/s);
  restored.removeFromFolder(sentence.id, DEFAULT_FOLDER);
  assert.deepEqual(restored.entries(DEFAULT_FOLDER).map(item => item.id), [apple.id]);
});

test('a saved sentence links back to the selected candidate using the original reading', () => {
  const source = { id: 'local:ja:端', word: '端', lookupQuery: 'はな' };
  const saved = exampleFavorite('ja', { ja: '端からやり直す。', zh: '从头开始。' }, source);
  const row = renderSavedRow(saved, DEFAULT_FOLDER);
  const url = new URL(row.match(/href="([^"]+)"/)[1].replaceAll('&amp;', '&'), 'https://wohi.applicat.cloud');
  assert.equal(url.searchParams.get('q'), 'はな');
  assert.equal(url.searchParams.get('entry'), source.id);
  assert.equal(url.searchParams.get('folder'), DEFAULT_FOLDER);
});

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, data) => values.set(key, data)
  };
}

test('legacy favorites and their original lookup queries load into the default folder', () => {
  const storage = memoryStorage({
    'lexicon.saved.v1': JSON.stringify([{ ...phrase, lookupQuery: '果园表达' }, apple])
  });
  const favorites = createFavorites(storage);
  assert.deepEqual(favorites.entries(DEFAULT_FOLDER).map(entry => entry.id), [phrase.id, apple.id]);
  assert.equal(favorites.entry(phrase.id).lookupQuery, '果园表达');

  const reading = favorites.createFolder('阅读');
  favorites.save(favorites.entry(phrase.id), [DEFAULT_FOLDER, reading], 'orchard phrase');
  const reloaded = createFavorites(storage);
  assert.deepEqual(reloaded.memberships(phrase.id), [DEFAULT_FOLDER, reading]);
  assert.equal(reloaded.entry(phrase.id).lookupQuery, '果园表达');
  assert.equal(reloaded.count(), 2);
});

test('removing or deleting one folder preserves the entries saved in other folders', () => {
  const favorites = createFavorites(memoryStorage());
  const reading = favorites.createFolder('阅读');
  const trips = favorites.createFolder('旅行');
  favorites.save(apple, [reading, trips], 'apple');
  favorites.save(phrase, [trips], '果园表达');

  favorites.removeFromFolder(apple.id, reading);
  assert.deepEqual(favorites.entries(reading), []);
  assert.deepEqual(favorites.memberships(apple.id), [trips]);
  favorites.save(apple, [reading, trips], 'apple');
  favorites.renameFolder(reading, '精读');
  assert.equal(favorites.folder(reading).name, '精读');
  assert.throws(() => favorites.renameFolder(trips, '精读'), /已有同名收藏夹/);

  favorites.deleteFolder(trips);
  assert.deepEqual(favorites.memberships(apple.id), [reading]);
  assert.deepEqual(favorites.memberships(phrase.id), [DEFAULT_FOLDER]);
  assert.equal(favorites.count(), 2);
  favorites.removeFromFolder(apple.id, reading);
  assert.equal(favorites.entry(apple.id), undefined);
});
