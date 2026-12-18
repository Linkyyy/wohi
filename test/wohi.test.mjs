import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { toHiragana } from 'wanakana';
import { exampleFavorite } from '../public/favorites.js';
import { openD1 } from '../server/d1.mjs';
import { createApp } from '../server/index.mjs';
import { makeWordpack } from '../server/wordpacks.mjs';

async function start(t, options) {
  const server = createApp({ cachePath: ':memory:', generate: null, ...options });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

function post(origin, path, body, cookie) {
  return fetch(origin + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body)
  });
}

function cookie(response) {
  return response.headers.get('set-cookie')?.split(';')[0];
}

test('D1 account sessions isolate users and synchronize concurrent folder edits across devices', async t => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../migrations/0001_wohi.sql', import.meta.url), 'utf8'));
  t.after(() => sqlite.close());
  const db = openD1({
    account: 'a'.repeat(32), database: '11111111-1111-1111-1111-111111111111', token: 'test-token',
    request: async (url, options) => {
      assert.match(url, /^https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\/.+\/query$/);
      assert.equal(options.headers.Authorization, 'Bearer test-token');
      const { sql, params } = JSON.parse(options.body);
      const results = sqlite.prepare(sql).all(...params);
      return Response.json({ success: true, result: [{ success: true, results }] });
    }
  });
  const first = await start(t, { db });
  const second = await start(t, { db });
  const password = 'example-password';
  const registration = await post(first, '/api/session', { mode: 'register', username: 'reader', password });
  assert.equal(registration.status, 200);
  const firstCookie = cookie(registration);
  assert.match(registration.headers.get('set-cookie'), /HttpOnly; .*SameSite=Strict/);
  const login = await post(second, '/api/session', { mode: 'login', username: 'Reader', password });
  assert.equal(login.status, 200);
  const secondCookie = cookie(login);
  assert.notEqual(firstCookie, secondCookie);

  const folder = async (origin, session, name) =>
    post(origin, '/api/user-favorites', { username: 'reader', operation: 'createFolder', name }, session).then(response => response.json());
  const [a, b] = await Promise.all([folder(first, firstCookie, '日语'), folder(second, secondCookie, '英语')]);
  assert.ok(a.value && b.value);
  await post(first, '/api/user-favorites', {
    username: 'reader', operation: 'save', folders: [a.value], query: 'neko',
    entry: { id: 'local:ja:猫', language: 'ja', word: '猫', reading: 'ねこ', meanings: [{ zh: '猫' }] }
  }, firstCookie).then(response => assert.equal(response.status, 200));
  const synced = await fetch(second + '/api/user-favorites', { headers: { Cookie: secondCookie } }).then(response => response.json());
  assert.deepEqual(synced.library.folders.map(item => item.name).sort(), ['日语', '英语', '默认收藏夹']);
  assert.equal(synced.library.entries[0].lookupQuery, 'neko');

  const sentence = exampleFavorite('ja', { ja: '猫が窓辺で寝ています。'.repeat(20), zh: '猫正在窗边睡觉。' }, { word: '猫' });
  const save = entry => post(second, '/api/user-favorites', {
    username: 'reader', operation: 'save', folders: [a.value], query: 'neko', entry
  }, secondCookie);
  assert.equal((await save(sentence)).status, 200);
  assert.equal((await save({ ...sentence, id: 'local:ja:猫' })).status, 400);
  assert.equal((await save({ ...sentence, kind: 'word' })).status, 400);
  const updated = await fetch(first + '/api/user-favorites', { headers: { Cookie: firstCookie } }).then(response => response.json());
  assert.deepEqual(updated.library.folders.find(folder => folder.id === a.value).entryIds, [sentence.id, 'local:ja:猫']);
  assert.deepEqual(updated.library.entries.find(entry => entry.id === sentence.id), { ...sentence, lookupQuery: 'neko' });

  const other = await post(first, '/api/session', { mode: 'register', username: 'other-user', password });
  const stale = await post(first, '/api/user-favorites', {
    username: 'reader', operation: 'createFolder', name: '旧账号里的文件夹'
  }, cookie(other));
  assert.equal(stale.status, 409);
  const isolated = await fetch(first + '/api/user-favorites', { headers: { Cookie: cookie(other) } }).then(response => response.json());
  assert.deepEqual(isolated.library.entries, []);
  assert.equal((await post(first, '/api/session', { mode: 'login', username: 'reader', password: 'incorrect-password' })).status, 401);
  assert.equal((await fetch(first + '/api/admin-dictionary', { headers: { Cookie: firstCookie } })).status, 401);
  await fetch(first + '/api/session', { method: 'DELETE', headers: { Cookie: firstCookie } });
  assert.equal((await fetch(first + '/api/user-favorites', { headers: { Cookie: firstCookie } })).status, 401);
  assert.equal((await fetch(first + '/api/user-favorites', { headers: { Cookie: secondCookie } })).status, 200);
});

test('an administrator can round-trip a dictionary; public API serves ordered single and batch lookups', async t => {
  const adminPassword = 'test-admin-password';
  const origin = await start(t, { adminPassword });
  const path = '/api/admin-dictionary';
  const pack = makeWordpack('ja', [{
    pitchAccents: [{ reading: 'ねこ', positions: [1] }],
    word: '猫', readings: ['ねこ'], meanings: [{ zh: '猫的测试释义' }],
    examples: [
      { ja: 'あなたのサイトは、猫に興味のある人達にとって魅力的です。', en: 'Your site appeals to people who are interested in cats.', source: 'tatoeba', sourceId: '233527' },
      { ja: '猫です。', zh: '这是猫。', en: 'A cat.' }
    ]
  }]);
  const encoded = pack.toString('base64');
  assert.equal((await post(origin, path, { encoded })).status, 401);
  const admin = cookie(await post(origin, '/api/admin-session', { password: adminPassword }));
  const importResponse = await post(origin, path, { encoded }, admin);
  assert.equal(importResponse.status, 200);
  assert.equal((await importResponse.json()).imported, 1);
  const exported = await fetch(origin + path + '?lang=ja', { headers: { Cookie: admin } });
  assert.equal(exported.headers.get('content-type'), 'application/gzip');
  const file = await exported.arrayBuffer();
  const data = JSON.parse(gunzipSync(Buffer.from(file)));
  assert.equal(data.entries.length, 38567);
  assert.equal(data.entries[0].meanings[0].zh, '猫的测试释义');
  const exportedByWord = new Map(data.entries.map(entry => [entry.word, entry]));
  const source = JSON.parse(gunzipSync(readFileSync(new URL('../data/japanese.json.gz', import.meta.url))));
  for (const [word, , , , , , , common] of source) {
    if (!common.length) continue;
    const entry = exportedByWord.get(word);
    const readings = entry.readings.map(value => toHiragana(value.normalize('NFKC'), {
      passRomaji: true, convertLongVowelMark: false
    }));
    for (const kana of common) assert.ok(readings.includes(kana), word + ' / ' + kana);
  }
  const examples = data.entries.flatMap(entry => entry.examples);
  assert.ok(examples.length >= 19504);
  assert.ok(examples.every(item => item.ja && /\p{Script=Han}/u.test(item.zh) && !item.en));
  const roundTrip = await post(origin, path, { encoded: Buffer.from(file).toString('base64') }, admin);
  assert.equal(roundTrip.status, 200, await roundTrip.clone().text());

  const restoredBatch = await post(origin, '/api/ja', { words: ['食べました', '走った', '書いて', '人', 'はな'] });
  const restoredEntries = (await restoredBatch.json()).results.map(result => result.entries[0]);
  assert.deepEqual(restoredEntries.map(entry => entry.word), ['食べる', '走る', '書く', '人', '花']);
  assert.equal(restoredEntries[0].inflection.reading, 'たべました');
  assert.deepEqual(restoredEntries[3].meanings.map(item => item.reading), ['ひと', 'じん', 'にん']);
  assert.equal(restoredEntries[3].meanings[2].pos, '量词');
  assert.deepEqual(restoredEntries[3].pitchAccents.map(item => item.positions), [[0], [1], [1]]);
  assert.deepEqual(restoredEntries[4].pitchAccents[0].positions, [2]);
  assert.deepEqual(restoredEntries[0].pitchAccents[0], { reading: 'たべる', positions: [2], source: 'kanjium' });

  const preflight = await fetch(origin + '/api/ja', { method: 'OPTIONS', headers: { Origin: 'https://example.org' } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), '*');
  const single = await fetch(origin + '/api/ja?' + new URLSearchParams({ word: '猫' })).then(response => response.json());
  assert.equal(single.results[0].entries[0].meanings[0].zh, '猫的测试释义');
  assert.deepEqual(single.results[0].entries[0].pitchAccents, [{ reading: 'ねこ', positions: [1], source: 'imported' }]);
  assert.equal(single.results[0].pos, '名词');
  const restored = single.results[0].entries[0].examples;
  const legacy = restored.find(item => item.sourceId === '233527');
  const custom = restored.find(item => item.ja === '猫です。');
  assert.equal(legacy.zh, '你的网站对喜欢猫的人很有吸引力。');
  assert.equal(legacy.en, undefined);
  assert.deepEqual(custom, { ja: '猫です。', zh: '这是猫。' });
  assert.equal(single.results[0].entries[0].meanings[0].pos, '名词');
  const batch = await post(origin, '/api/ja', { words: ['neko', '食べる', 'unknown phrase zxwq', 'neko'] });
  const results = (await batch.json()).results;
  assert.equal(results[0].pos, '名词');
  assert.ok(results[1].entries[0].examples.some(item => item.zh === '我们吃午饭吧。'));
  assert.ok(results.flatMap(row => row.entries).every(entry =>
    entry.examples.every(item => item.ja && item.zh && !item.en)));
  assert.match(results[1].entries[0].meanings[0].pos, /动词/);
  assert.equal(results[2].pos, '');
  assert.deepEqual(results.map(row => row.query), ['neko', '食べる', 'unknown phrase zxwq', 'neko']);
  assert.deepEqual(results.map(row => row.status), ['ok', 'ok', 'not_found', 'ok']);
  assert.equal((await post(origin, '/api/ja', { words: Array(26).fill('猫') })).status, 400);
});
