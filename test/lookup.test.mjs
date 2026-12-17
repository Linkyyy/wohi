import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createApp } from '../server/index.mjs';
import { createDeepSeek } from '../server/deepseek.mjs';

async function start(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  };
}

async function search(url, query, lang) {
  const response = await fetch(`${url}/api/lookup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, lang })
  });
  return { status: response.status, data: await response.json() };
}

test('local dictionary supports words, inflections, phrases and Chinese lookup without an API key', async t => {
  const app = await start(createApp({ cachePath: ':memory:', generate: null }));
  t.after(app.close);

  for (const [query, headword] of [
    ['  ＨＥＬＬＯ  ', 'hello'], ['苹果', 'apple'], ['ran into', 'run into'],
    ['break the ice', 'break the ice'], ['oxymoron', 'oxymoron']
  ]) {
    const { status, data } = await search(app.url, query);
    assert.equal(status, 200);
    assert.equal(data.source, 'local');
    assert.equal(data.entries[0].word, headword);
    assert.ok(data.entries[0].meanings[0].zh);
  }
  const happy = (await search(app.url, 'happy')).data.entries[0];
  assert.deepEqual(happy.levels, ['A1']);
  assert.ok(happy.pos.includes('a.') || happy.pos.includes('adj.'));
  assert.ok(happy.examples.some(example => example.zh));
  assert.ok(happy.related.some(item => item.type === 'antonym' && item.word === 'unhappy'));
  const advanced = (await search(app.url, 'inscrutable')).data.entries[0];
  assert.deepEqual(advanced.levels, ['C2']);
  assert.ok(advanced.examples.some(example => example.source === 'wordnet' && example.en && example.zh));
  assert.equal((await search(app.url, 'rare moonlit garden expression zz')).data.status, 'not_found');
  assert.equal((await search(app.url, '   ')).status, 400);
});

test('Japanese lookup and suggestions support kana, romaji and Chinese independently of English', async t => {
  let generated = 0;
  const app = await start(createApp({
    cachePath: ':memory:',
    generate: async () => { generated += 1; return null; }
  }));
  t.after(app.close);

  const info = await fetch(`${app.url}/api/info?lang=ja`);
  assert.equal((await info.json()).entries, 38567);
  for (const [query, word, reading] of [
    ['食べます', '食べる', 'たべる'], ['ねこ', '猫', 'ねこ'], ['ﾈｺ', 'ネコ', 'ネコ'],
    [' ＮＥＫＯ ', '猫', 'ねこ'], ['benkyō', '勉強', 'べんきょう'],
    ['苹果', '林檎', 'りんご'], ['図書館', '図書館', 'としょかん']
  ]) {
    const { status, data } = await search(app.url, query, 'ja');
    assert.equal(status, 200);
    assert.equal(data.source, 'local');
    const [entry] = data.entries;
    assert.equal(entry.word, word);
    assert.equal(entry.language, 'ja');
    assert.match(entry.id, /^local:ja:/);
    assert.ok(entry.reading.includes(reading));
    assert.ok(entry.meanings[0].zh);
  }
  assert.equal((await search(app.url, '苹果')).data.entries[0].word, 'apple');
  const rich = (await search(app.url, '高い', 'ja')).data.entries[0];
  assert.equal(rich.pos, 'い形容词');
  assert.deepEqual(rich.levels, ['N5']);
  assert.ok(rich.related.some(item => item.word === '低い' && item.type === 'antonym'));
  assert.ok(rich.examples.some(item => item.zh?.includes('高')));
  const fuji = rich.examples.find(item => item.source === 'tatoeba');
  assert.equal(fuji.ja, '富士山は日本で一番高い山です。');
  assert.equal(fuji.zh, '富士山是日本最高的山。');
  assert.equal(fuji.sourceId, '84930');
  assert.ok(rich.examples.every(item => item.zh && !item.en));
  const verb = (await search(app.url, '食べる', 'ja')).data.entries[0];
  assert.equal(verb.pos, '一段动词（他动词）');
  assert.deepEqual((await search(app.url, '木漏れ日', 'ja')).data.entries[0].levels, []);

  const candidates = await fetch(`${app.url}/api/suggestions?${new URLSearchParams({ q: 'たべ', lang: 'ja' })}`);
  assert.ok((await candidates.json()).entries.some(entry => entry.word === '食べる' && entry.reading === 'たべる'));
  const miss = await fetch(`${app.url}/api/suggestions?lang=ja&q=unknown+phrase+zxwq`);
  assert.deepEqual(await miss.json(), { entries: [], total: 0 });
  const unsupported = await search(app.url, '猫', 'fr');
  assert.equal(unsupported.status, 400);
  assert.equal(unsupported.data.code, 'invalid_language');
  assert.equal(generated, 0);
});

test('search and favorites pages load directly, and suggestions do not generate AI entries', async t => {
  let generated = 0;
  const app = await start(createApp({
    cachePath: ':memory:',
    generate: async () => { generated += 1; return null; }
  }));
  t.after(app.close);

  for (const path of ['/', '/results?q=apple', '/favorites']) {
    const response = await fetch(app.url + path);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /<main id="app"/);
  }
  for (const [q, word] of [['app', 'apple'], ['苹果', 'apple']]) {
    const response = await fetch(`${app.url}/api/suggestions?${new URLSearchParams({ q })}`);
    assert.equal(response.status, 200);
    const candidates = await response.json();
    assert.ok(candidates.entries.some(entry => entry.word === word));
    assert.ok(candidates.entries.length <= 7);
  }
  const miss = await fetch(`${app.url}/api/suggestions?q=unknown+phrase+zxwq`);
  assert.deepEqual(await miss.json(), { entries: [], total: 0 });
  assert.equal(generated, 0);
  assert.equal((await search(app.url, 'unknown phrase zxwq')).data.status, 'not_found');
  assert.equal(generated, 1);
});

test('DeepSeek runs only for misses, persists successful responses and retries upstream failures', async t => {
  const cacheDir = await mkdtemp(join(tmpdir(), 'lexicon-test-'));
  const cachePath = join(cacheDir, 'cache.sqlite');
  const calls = [];
  let failNext = false;
  const upstream = await start(createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    calls.push({ path: request.url, key: request.headers.authorization, body });
    if (failNext) {
      failNext = false;
      response.writeHead(503).end();
      return;
    }
    const japanese = body.messages[0].content.includes('日汉词典');
    const generated = japanese ? {
      found: true,
      word: '木陰語',
      reading: 'こかげご',
      meanings: [{ pos: '名词', zh: '测试用日语词条。', ja: '試験用の言葉。' }],
      examples: [
        { ja: '試験用の例文です。', zh: '测试用例句。' },
        { ja: '誤訳です。', zh: 'An English translation.' }
      ],
      related: ['木陰']
    } : {
      found: true,
      word: 'dapple-light expression',
      phonetic: 'ˈdæpəl laɪt',
      meanings: [{ pos: 'phrase', zh: '测试词条。', en: 'A test entry.' }],
      examples: [{ en: 'An example for the test.', zh: '测试用例句。' }],
      related: ['light']
    };
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(generated) } }] }));
  }));

  const generate = createDeepSeek({ key: 'test-key', baseUrl: upstream.url, model: 'test-model' });
  let app = await start(createApp({ cachePath, generate }));
  t.after(async () => {
    await app.close();
    await upstream.close();
    await rm(cacheDir, { recursive: true, force: true });
  });

  assert.equal((await search(app.url, 'book')).data.source, 'local');
  assert.equal(calls.length, 0);

  const query = 'new garden expression zz';
  const [first, concurrent] = await Promise.all([search(app.url, query), search(app.url, query)]);
  assert.equal(first.data.source, 'ai');
  assert.equal(concurrent.data.entries[0].word, first.data.entries[0].word);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/chat/completions');
  assert.equal(calls[0].key, 'Bearer test-key');
  assert.equal(calls[0].body.model, 'test-model');
  assert.equal(JSON.parse(calls[0].body.messages[1].content).query, query);
  assert.equal((await search(app.url, `  ${query.toUpperCase()}  `)).data.source, 'cache');

  const japanese = await search(app.url, query, 'ja');
  assert.equal(japanese.data.source, 'ai');
  assert.equal(japanese.data.entries[0].id, 'ai:ja:木陰語');
  assert.equal(japanese.data.entries[0].reading, 'こかげご');
  assert.equal(japanese.data.entries[0].meanings[0].ja, '試験用の言葉。');
  assert.deepEqual(japanese.data.entries[0].examples, [{ ja: '試験用の例文です。', zh: '测试用例句。' }]);
  assert.equal((await search(app.url, query, 'ja')).data.source, 'cache');
  assert.equal((await search(app.url, query)).data.entries[0].word, first.data.entries[0].word);

  failNext = true;
  const secondQuery = 'another unknown expression zz';
  assert.equal((await search(app.url, secondQuery)).status, 502);
  assert.equal((await search(app.url, secondQuery)).data.source, 'ai');
  assert.equal(calls.length, 4);

  await app.close();
  app = await start(createApp({ cachePath, generate: null }));
  const persisted = await search(app.url, query);
  assert.equal(persisted.data.source, 'cache');
  assert.deepEqual(persisted.data.entries, first.data.entries);
  assert.equal((await search(app.url, 'dapple-light expression')).data.source, 'cache');
  assert.deepEqual((await search(app.url, query, 'ja')).data.entries, japanese.data.entries);
  assert.equal((await search(app.url, '木陰語', 'ja')).data.source, 'cache');
});
