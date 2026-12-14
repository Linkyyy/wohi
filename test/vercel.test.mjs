import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import handler from '../api/[action].js';
import { createLookup } from '../server/lookup.mjs';
import { openVercelCache } from '../server/vercel-cache.mjs';

test('Vercel function routes serve the dictionary with pre-parsed JSON bodies', async t => {
  const server = createServer(async (request, response) => {
    if (request.method === 'POST') {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      Object.defineProperty(request, 'body', {
        get: () => JSON.parse(Buffer.concat(chunks).toString('utf8'))
      });
    }
    return handler(request, response);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;

  const info = await fetch(`${origin}/api/info`);
  assert.equal(info.status, 200);
  assert.equal((await info.json()).entries, 30009);

  const lookup = await fetch(`${origin}/api/lookup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: '苹果' })
  });
  assert.equal(lookup.status, 200);
  const result = await lookup.json();
  assert.equal(result.source, 'local');
  assert.equal(result.entries[0].word, 'apple');

  const rewritten = await fetch(`${origin}/api/[action]?action=info`);
  assert.equal(rewritten.status, 200);
  assert.equal((await rewritten.json()).entries, 30009);

  const candidates = await fetch(`${origin}/api/[action]?action=suggestions&q=app`);
  assert.equal(candidates.status, 200);
  assert.ok((await candidates.json()).entries.some(entry => entry.word === 'apple'));

  const japanese = await fetch(`${origin}/api/[action]?action=suggestions&q=neko&lang=ja`);
  assert.equal(japanese.status, 200);
  assert.equal((await japanese.json()).entries[0].word, '猫');
});

test('separate Vercel lookup instances share positive and negative results through the cache', async () => {
  const values = new Map();
  const cacheStore = values => ({
    get: async key => values.get(key)?.value ?? null,
    set: async (key, value, options) => values.set(key, { value, ttl: options.ttl })
  });
  const english = cacheStore(values);
  const japanese = cacheStore(new Map());
  const query = 'unknown expression xqwy';
  const noResult = 'nothing matches expression xz';
  const entry = { word: 'a different English term', origin: 'ai' };
  const japaneseEntry = { word: '未知文誌', language: 'ja', origin: 'ai' };
  let calls = 0;
  const producer = createLookup({
    cache: openVercelCache(english, japanese),
    generate: async (term, language) => {
      calls += 1;
      return term === query ? (language === 'ja' ? japaneseEntry : entry) : null;
    }
  });
  const reader = createLookup({ cache: openVercelCache(english, japanese), generate: null });

  assert.equal((await producer.lookup('apple')).source, 'local');
  assert.equal(calls, 0);
  assert.equal((await producer.lookup(query)).source, 'ai');
  const cached = await reader.lookup(query.toUpperCase());
  assert.equal(cached.source, 'cache');
  assert.deepEqual(cached.entries, [entry]);
  assert.equal((await reader.lookup(entry.word)).source, 'cache');
  assert.equal(values.get(query).ttl, 30 * 24 * 60 * 60);
  assert.equal((await reader.lookup(query, 'ja')).status, 'not_found');
  assert.equal((await producer.lookup(query, 'ja')).source, 'ai');
  assert.deepEqual((await reader.lookup(query, 'ja')).entries, [japaneseEntry]);
  assert.deepEqual((await reader.lookup(query)).entries, [entry]);

  assert.equal((await producer.lookup(noResult)).status, 'not_found');
  assert.equal((await reader.lookup(noResult)).source, 'cache');
  assert.equal(values.get(noResult).ttl, 12 * 60 * 60);
  assert.equal(calls, 3);
});
