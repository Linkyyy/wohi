import assert from 'node:assert/strict';
import test from 'node:test';
import { createFavorites, DEFAULT_FOLDER } from '../public/favorites.js';

const apple = { id: 'local:apple', word: 'apple', origin: 'local', meanings: [{ zh: '苹果' }] };
const phrase = { id: 'ai:orchard phrase', word: 'orchard phrase', origin: 'ai', meanings: [{ zh: '果园短语' }] };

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
