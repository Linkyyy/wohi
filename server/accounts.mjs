import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { createFavorites, exampleId } from '../public/favorites.js';
import { LookupError } from './deepseek.mjs';
import { readJson, sameOrigin, sendJson } from './http-json.mjs';

const derive = promisify(scrypt);
const COOKIE = 'wohi_session';
const SESSION_SECONDS = 30 * 24 * 60 * 60;
const LIBRARY_LIMIT = 750 * 1024;
const hash = value => createHash('sha256').update(value).digest('hex');
const invalid = () => new LookupError(400, 'invalid_library', '收藏夹数据无效。');
const isText = (value, length) => typeof value === 'string' && value.length > 0 && value.length <= length;
const hasStrings = (value, max, length) =>
  Array.isArray(value) && value.length <= max && value.every(item => isText(item, length));

function validateEntry(entry) {
  const language = entry?.language ?? 'en';
  if (!['en', 'ja'].includes(language) || !isText(entry?.id, 180) || !Array.isArray(entry.meanings)
    || !entry.meanings.every(meaning => isText(meaning?.zh, 6000))) throw invalid();
  if (entry.kind === 'example') {
    if (!isText(entry.word, 3500) || !entry.word.trim() || entry.id !== exampleId(language, entry.word)
      || entry.meanings.length > 1
      || (entry.sourceWord !== undefined && !isText(entry.sourceWord, 180))
      || (entry.sourceEntryId !== undefined && !isText(entry.sourceEntryId, 180))) throw invalid();
    return entry;
  }
  if (!isText(entry.word, 180) || entry.id.startsWith('example:') || !entry.meanings.length || entry.meanings.length > 64
    || (entry.english !== undefined && !hasStrings(entry.english, 100, 6000))
    || (entry.examples !== undefined && (!Array.isArray(entry.examples)
      || !entry.examples.every(item => isText(item?.[language], 3500) && (language === 'en' || isText(item.zh, 3500) || isText(item.en, 3500)))))
    || (entry.related !== undefined && (!Array.isArray(entry.related)
      || !entry.related.every(item => isText(item?.word, 180))))) throw invalid();
  return entry;
}

function validateImport(guest) {
  if (!Array.isArray(guest?.entries) || !Array.isArray(guest.folders) || guest.folders.length > 200) throw invalid();
  for (const entry of guest.entries) validateEntry(entry);
  for (const folder of guest.folders) {
    if (!isText(folder?.name, 64) || !isText(folder.id, 80) || !hasStrings(folder.entryIds, 4000, 180)) throw invalid();
  }
  return guest;
}

function updateLibrary(current, body) {
  const library = createFavorites(null, undefined, current);
  const { operation, id, name, entry, folders, query, folderId, guest } = body ?? {};
  let value;
  try {
    switch (operation) {
      case 'createFolder': value = library.createFolder(name); break;
      case 'renameFolder': library.renameFolder(id, name); break;
      case 'deleteFolder': library.deleteFolder(id); break;
      case 'removeFromFolder': library.removeFromFolder(id, folderId); break;
      case 'save':
        if (!hasStrings(folders, 200, 80) || (query && !isText(query, 180))) throw invalid();
        library.save(validateEntry(entry), folders, query);
        break;
      case 'merge':
        if (folderId && !isText(folderId, 80)) throw invalid();
        value = library.merge(validateImport(guest), folderId);
        break;
      default: throw invalid();
    }
  } catch (error) {
    if (error instanceof LookupError) throw error;
    if (error instanceof TypeError) throw invalid();
    throw new LookupError(400, 'invalid_library', error.message);
  }
  const snapshot = library.snapshot();
  const json = JSON.stringify(snapshot);
  if (snapshot.folders.length > 200 || Buffer.byteLength(json) > LIBRARY_LIMIT) {
    throw new LookupError(413, 'library_limit', '收藏夹已达到同步容量上限。');
  }
  return { value, snapshot, json };
}

export function createAccounts(db, { secure = Boolean(process.env.VERCEL) } = {}) {
  const enabled = Boolean(db);
  const now = () => Math.floor(Date.now() / 1000);
  function cookie(request, response, token, age) {
    const https = secure || request.socket?.encrypted;
    response.setHeader('Set-Cookie', `${COOKIE}=${token}; Max-Age=${age}; HttpOnly; Path=/api; SameSite=Strict${https ? '; Secure' : ''}`);
  }

  async function session(request) {
    const token = request.headers.cookie?.match(/(?:^|;\s*)wohi_session=([a-f0-9]{64})(?:;|$)/)?.[1];
    if (!token || !db) return null;
    const tokenHash = hash(token);
    const [row] = await db(
      'SELECT username FROM wohi_sessions WHERE token_hash = ? AND expires > ?', [tokenHash, now()]
    );
    return row ? { ...row, tokenHash } : null;
  }

  async function throttle(key, limit) {
    const window = Math.floor(now() / 60);
    const [row] = await db(`
      INSERT INTO wohi_login_limits VALUES (?, 1, ?)
      ON CONFLICT(username) DO UPDATE SET
        attempts = CASE WHEN window = excluded.window THEN attempts + 1 ELSE 1 END,
        window = excluded.window
      RETURNING attempts
    `, [key, window]);
    if (row.attempts > limit) throw new LookupError(429, 'login_limit', '请求过多，请稍后重试。');
  }

  async function login(request, response) {
    const body = await readJson(request);
    const username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
    const { password, mode } = body ?? {};
    if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username) || !isText(password, 128)
      || password.length < 10 || !['register', 'login'].includes(mode)) {
      throw new LookupError(400, 'invalid_account', '用户名须为 3–32 位英文字母、数字、点、连字符或下划线，密码须为 10–128 字符。');
    }
    const ip = (secure && request.headers['x-vercel-forwarded-for']) || request.socket.remoteAddress || 'unknown';
    await throttle('ip:' + hash(ip), 30);
    if (mode === 'register') {
      const salt = randomBytes(16).toString('hex');
      const digest = await derive(password, salt, 64);
      const [created] = await db(`
        INSERT INTO wohi_users (username, password_hash) VALUES (?, ?)
        ON CONFLICT DO NOTHING RETURNING username
      `, [username, salt + ':' + digest.toString('hex')]);
      if (!created) throw new LookupError(409, 'username_taken', '该用户名已注册。');
    } else {
      await throttle(username, 8);
      const [user] = await db('SELECT password_hash FROM wohi_users WHERE username = ?', [username]);
      const [salt, stored] = (user?.password_hash ?? '0:').split(':');
      const actual = await derive(password, salt, 64);
      const expected = Buffer.from(stored, 'hex');
      if (expected.length !== actual.length || !timingSafeEqual(actual, expected)) {
        throw new LookupError(401, 'login_failed', '用户名或密码错误。');
      }
    }

    const existing = await session(request);
    if (existing) await db('DELETE FROM wohi_sessions WHERE token_hash = ?', [existing.tokenHash]);
    const token = randomBytes(32).toString('hex');
    await db('INSERT INTO wohi_sessions VALUES (?, ?, ?)', [hash(token), username, now() + SESSION_SECONDS]);
    cookie(request, response, token, SESSION_SECONDS);
    return sendJson(response, 200, { available: true, username });
  }

  return async (request, response, route) => {
    if (request.method !== 'GET' && !sameOrigin(request)) {
      throw new LookupError(403, 'invalid_origin', '请求来源无效。');
    }
    if (route === '/api/session' && request.method === 'GET') {
      return sendJson(response, 200, { available: enabled, username: (await session(request))?.username ?? null });
    }
    if (!enabled) throw new LookupError(503, 'd1_disabled', '账号同步尚未配置 Cloudflare D1。');
    if (route === '/api/session' && request.method === 'POST') return login(request, response);
    const active = await session(request);
    if (route === '/api/session' && request.method === 'DELETE') {
      if (active) await db('DELETE FROM wohi_sessions WHERE token_hash = ?', [active.tokenHash]);
      cookie(request, response, '', 0);
      return sendJson(response, 200, { available: true, username: null });
    }
    if (!active) throw new LookupError(401, 'not_signed_in', '请先登录账号。');
    if (route === '/api/user-favorites' && ['GET', 'POST'].includes(request.method)) {
      const body = request.method === 'POST' ? await readJson(request, LIBRARY_LIMIT) : null;
      if (request.method === 'POST' && body?.username !== active.username) {
        throw new LookupError(409, 'account_changed', '登录账号已切换，请确认账号后重试。');
      }
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const [row] = await db('SELECT library, version FROM wohi_users WHERE username = ?', [active.username]);
        const current = JSON.parse(row.library);
        if (request.method === 'GET') {
          return sendJson(response, 200, { username: active.username, library: createFavorites(null, undefined, current).snapshot(), version: row.version });
        }
        const next = updateLibrary(current, body);
        const [updated] = await db(`
          UPDATE wohi_users SET library = ?, version = version + 1
          WHERE username = ? AND version = ? RETURNING version
        `, [next.json, active.username, row.version]);
        if (updated) return sendJson(response, 200, { username: active.username, library: next.snapshot, version: updated.version, value: next.value });
      }
      throw new LookupError(409, 'sync_conflict', '收藏夹正在另一台设备更新，请重试。');
    }
    response.setHeader('Allow', route === '/api/session' ? 'GET, POST, DELETE' : 'GET, POST');
    return sendJson(response, 405, { message: '请求方法不受支持。' });
  };
}
