import assert from 'node:assert/strict';
import test from 'node:test';
import { createFavorites, exampleFavorite } from '../public/favorites.js';
import { makeFavoritesFile, readFavoritesFile, selectFavorites } from '../public/favorites-files.js';
import { practiceQuestions } from '../public/practice.js';

function word(text, language, zh, reading = '') {
  return { id: `local:${language}:${text}`, word: text, language, reading, meanings: [{ zh }] };
}

test('a long saved example survives file transfers, keeps punctuation and stays out of word practice', async () => {
  const term = word('猫', 'ja', '猫', 'ねこ');
  const sentence = exampleFavorite('ja', {
    ja: '「猫、猫！」'.repeat(40), zh: '猫！', source: 'tatoeba', sourceId: '123'
  }, { word: '猫' });
  const entries = [term, sentence];
  const snapshot = { entries, folders: [{ id: 'a', name: '日语', entryIds: entries.map(item => item.id) }] };
  for (const format of ['xlsx', 'csv', 'tsv', 'json']) {
    const blob = await makeFavoritesFile(snapshot, format);
    const imported = await readFavoritesFile(new File([blob], `favorites.${format}`));
    const library = createFavorites(null);
    library.merge(imported);
    assert.deepEqual(library.entry(sentence.id), sentence);
    assert.equal(library.merge(snapshot).added, 0);
  }
  assert.deepEqual(practiceQuestions('cards', entries), [{ entry: term }]);
  assert.deepEqual(practiceQuestions('listen', [term], entries), []);
});

test('random 100 samples unique terms and listening choices stay in the answer language', () => {
  const entries = Array.from({ length: 105 }, (_, index) => word('term-' + index, 'en', '词语'));
  entries.push({ ...entries[0], id: 'old-entry' });
  const random = practiceQuestions('random', entries);
  assert.equal(random.length, 100);
  assert.equal(new Set(random.map(item => item.entry.word)).size, 100);
  assert.equal(practiceQuestions('random', entries.slice(0, 3)).length, 3);

  const cat = word('猫', 'ja', '猫', 'ねこ');
  const dog = word('犬', 'ja', '狗', 'いぬ');
  assert.deepEqual(practiceQuestions('listen', [cat], [...entries, cat]), []);
  const [question] = practiceQuestions('listen', [cat], [...entries, cat, dog]);
  assert.equal(question.entry.word, '猫');
  assert.deepEqual(question.choices.map(choice => choice.word).sort(), ['犬', '猫']);
});

test('Excel, CSV, TSV and JSON exports import again with Chinese, Japanese and folder memberships', async () => {
  const cat = {
    ...word('猫', 'ja', '猫，家养动物', 'ねこ'),
    pitchAccents: [{ reading: 'ねこ', positions: [1], source: 'kanjium' }],
    meanings: [{ reading: 'ねこ', pos: '名词', zh: '猫，家养动物' }],
    examples: [{ ja: '猫が好きです。', zh: '我喜欢猫。' }]
  };
  const english = {
    ...word('=literal', 'en', '字符串 "范例"'),
    examples: [{ en: 'Keep the literal text.', source: 'wordnet' }],
    levels: ['B2'],
    related: [{ word: 'figurative', type: 'antonym' }]
  };
  const snapshot = {
    entries: [cat, english], folders: [
      { id: 'f-ja', name: '日语', entryIds: [cat.id, english.id] },
      { id: 'f-review', name: '复习', entryIds: [cat.id] }
    ]
  };
  for (const format of ['xlsx', 'csv', 'tsv', 'json']) {
    const blob = await makeFavoritesFile(snapshot, format);
    const file = new File([blob], `favorites.${format}`, { type: blob.type });
    const imported = await readFavoritesFile(file);
    const library = createFavorites(null);
    assert.deepEqual(library.merge(imported), { imported: 2, added: 2 });
    assert.deepEqual(library.merge(imported), { imported: 2, added: 0 });
    assert.equal(library.count(), 2);
    assert.equal(library.folders().length, 3);
    const folder = library.folders().find(item => item.name === '日语');
    const terms = library.entries(folder.id);
    assert.equal(terms.find(item => item.word === '猫').reading, 'ねこ');
    assert.equal(terms.find(item => item.word === '=literal').meanings[0].zh, '字符串 "范例"');
    if (format === 'json') {
      assert.deepEqual(terms.find(item => item.word === '猫').examples, cat.examples);
      assert.deepEqual(terms.find(item => item.word === '猫').pitchAccents, cat.pitchAccents);
      assert.deepEqual(terms.find(item => item.word === '猫').meanings, cat.meanings);
      const restored = terms.find(item => item.word === '=literal');
      assert.deepEqual(restored.levels, english.levels);
      assert.equal(restored.examples[0].source, 'wordnet');
      assert.equal(restored.examples[0].en, 'Keep the literal text.');
      assert.equal(restored.related[0].type, 'antonym');
    }
    const review = library.folders().find(item => item.name === '复习');
    assert.deepEqual(selectFavorites(library.snapshot(), review.id).entries.map(item => item.word), ['猫']);
  }
});

test('import into an existing collection preserves local terms and validates before writing', async () => {
  const library = createFavorites(null);
  const folderId = library.createFolder('词汇');
  library.save(word('猫', 'ja', '已保存释义'), [folderId]);
  const data = await readFavoritesFile(new File(['猫\t猫的另一释义\n犬\t狗'], 'sample.txt'), 'ja');
  const plain = await readFavoritesFile(new File(['reading\t阅读\nword\t词语'], 'terms.tsv'));
  assert.deepEqual(plain.entries.map(({ word, language }) => [word, language]), [['reading', 'en'], ['word', 'en']]);
  assert.deepEqual(library.merge(data, folderId), { imported: 2, added: 1 });
  assert.deepEqual(library.entries(folderId).map(item => item.meanings[0].zh), ['已保存释义', '狗']);
  const before = JSON.stringify(library.snapshot());
  assert.throws(() => library.merge({ entries: [word('鳥', 'ja', '鸟')], folders: [
    { id: 'bad', name: '无效', entryIds: ['missing-id'] }
  ] }), /不存在/);
  assert.equal(JSON.stringify(library.snapshot()), before);
});
