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

async function search(url, query) {
  const response = await fetch(`${url}/api/lookup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query })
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
  assert.equal((await search(app.url, 'rare moonlit garden expression zz')).data.status, 'ai_unconfigured');
  assert.equal((await search(app.url, '   ')).status, 400);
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
    const generated = {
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

  failNext = true;
  const secondQuery = 'another unknown expression zz';
  assert.equal((await search(app.url, secondQuery)).status, 502);
  assert.equal((await search(app.url, secondQuery)).data.source, 'ai');
  assert.equal(calls.length, 3);

  await app.close();
  app = await start(createApp({ cachePath, generate: null }));
  const persisted = await search(app.url, query);
  assert.equal(persisted.data.source, 'cache');
  assert.deepEqual(persisted.data.entries, first.data.entries);
  assert.equal((await search(app.url, 'dapple-light expression')).data.source, 'cache');
});
