import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createApp } from '../server/index.mjs';
import { createProviderSettings, openRedisSettings } from '../server/provider-settings.mjs';

async function start(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise(resolve => server.close(resolve))
  };
}

function json(method, data, headers = {}) {
  return {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(data)
  };
}

test('only a logged-in administrator can change DeepSeek settings and later lookups use the saved key', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'woji-admin-test-'));
  const cachePath = join(directory, 'settings.sqlite');
  const configuredKey = 'sample-key-for-local-testing';
  const password = 'sample-password-for-local-testing';
  const upstreamRequests = [];
  const upstream = await start(createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    upstreamRequests.push({
      authorization: request.headers.authorization,
      model: JSON.parse(Buffer.concat(chunks)).model
    });
    const content = JSON.stringify({
      found: true, word: 'sample word', meanings: [{ zh: '示例', en: 'An example.' }]
    });
    response.end(JSON.stringify({ choices: [{ message: { content } }] }));
  }));

  const boot = () => start(createApp({
    cachePath,
    adminPassword: password,
    providerOptions: { environmentKey: '', baseUrl: upstream.url }
  }));
  let app = await boot();
  t.after(async () => {
    await app.close();
    await upstream.close();
    await rm(directory, { recursive: true, force: true });
  });

  const providerPath = '/api/admin-deepseek';
  const loginPath = '/api/admin-session';
  const index = await (await fetch(app.url + '/')).text();
  assert.doesNotMatch(index, /DeepSeek|href="\/admin"/i);
  const info = await (await fetch(app.url + '/api/info')).json();
  assert.deepEqual(info, { entries: 30009 });
  assert.equal((await fetch(app.url + providerPath)).status, 401);
  const denied = await fetch(app.url + providerPath, json('PUT', { apiKey: configuredKey, model: 'deepseek-chat' }));
  assert.equal(denied.status, 401);
  assert.equal((await fetch(app.url + loginPath, json('POST', { password: 'wrong' }))).status, 401);

  const login = await fetch(app.url + loginPath, json('POST', { password }));
  assert.equal(login.status, 200);
  const cookieHeader = login.headers.get('set-cookie');
  assert.match(cookieHeader, /HttpOnly; SameSite=Strict/);
  const cookie = cookieHeader.split(';')[0];
  const saved = await fetch(app.url + providerPath, json('PUT', { apiKey: configuredKey, model: 'deepseek-chat' }, { cookie }));
  assert.equal(saved.status, 200);
  assert.deepEqual(await saved.json(), { configured: true, model: 'deepseek-chat', writable: true, storage: 'SQLite' });

  const db = new DatabaseSync(cachePath, { readOnly: true });
  const { value } = db.prepare('SELECT value FROM admin_settings').get();
  db.close();
  assert.ok(value && !value.includes(configuredKey));

  await app.close();
  app = await boot();
  const state = await fetch(app.url + providerPath, { headers: { cookie } });
  const status = await state.text();
  assert.equal(state.status, 200);
  assert.doesNotMatch(status, new RegExp(configuredKey));
  const generated = await fetch(app.url + '/api/lookup', json('POST', { query: 'an unknown test expression qzxw' }));
  assert.equal((await generated.json()).source, 'ai');
  assert.deepEqual(upstreamRequests, [{ authorization: `Bearer ${configuredKey}`, model: 'deepseek-chat' }]);

  const disabled = await fetch(app.url + providerPath, { method: 'DELETE', headers: { cookie } });
  assert.equal((await disabled.json()).configured, false);
  const miss = await fetch(app.url + '/api/lookup', json('POST', { query: 'another expression qzxw' }));
  assert.equal((await miss.json()).status, 'not_found');
  assert.equal(upstreamRequests.length, 1);
});

test('the Redis adapter persists encrypted settings across hosted instances', async () => {
  const stored = new Map();
  const options = {
    url: 'https://redis.example.test',
    token: 'mock-rest-token',
    request: async (_url, { body }) => {
      const [action, key, value] = JSON.parse(body);
      if (action === 'SET') stored.set(key, value);
      return Response.json({ result: action === 'GET' ? stored.get(key) ?? null : 'OK' });
    }
  };
  const key = 'sample-hosted-provider-key';
  const provider = () => createProviderSettings({
    store: openRedisSettings(options), secret: 'hosted-test-encryption-secret', environmentKey: ''
  });
  await provider().update({ apiKey: key, model: 'deepseek-chat' });
  assert.equal(stored.size, 1);
  assert.ok(![...stored.values()][0].includes(key));
  const status = await provider().status();
  assert.deepEqual(status, { configured: true, model: 'deepseek-chat', writable: true, storage: 'Redis' });
});
