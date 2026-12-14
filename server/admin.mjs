import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { LookupError } from './deepseek.mjs';
import { readJson, sameOrigin, sendJson } from './http-json.mjs';
import { makeWordpack, readWordpack } from './wordpacks.mjs';

const COOKIE = 'woji_admin_session';
const SESSION_AGE = 8 * 60 * 60;
const LOGIN_WINDOW = 60_000;
const hash = value => createHash('sha256').update(value).digest();

export function createAdmin(settings, { password = process.env.WOJI_ADMIN_PASSWORD, secure = Boolean(process.env.VERCEL), dictionary } = {}) {
  const passwordHash = password ? hash(password) : null;
  const signingKey = password ? createHmac('sha256', password).update('woji-admin-cookie-v1').digest() : null;
  let failures = [];

  function sign(payload) {
    return createHmac('sha256', signingKey).update(payload).digest();
  }

  function authenticated(request) {
    if (!signingKey) return false;
    const cookie = request.headers.cookie?.split(';').map(part => part.trim())
      .find(part => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
    if (!cookie || !/^\d+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+$/.test(cookie)) return false;
    const [expires, nonce, signature] = cookie.split('.');
    if (Number(expires) <= Date.now()) return false;
    const actual = Buffer.from(signature, 'base64url');
    const expected = sign(`${expires}.${nonce}`);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }

  function setCookie(request, response, value, age) {
    const https = secure || request.socket?.encrypted || request.headers['x-forwarded-proto'] === 'https';
    response.setHeader('Set-Cookie', `${COOKIE}=${value}; Max-Age=${age}; Path=/api; HttpOnly; SameSite=Strict${https ? '; Secure' : ''}`);
  }

  function unauthorized(response) {
    return sendJson(response, 401, { message: '请先登录管理后台。' });
  }

  return async function handleAdmin(request, response, route) {
    if (request.method !== 'GET' && !sameOrigin(request)) {
      return sendJson(response, 403, { message: '请求来源无效。' });
    }
    if (route === '/api/admin-session') {
      if (request.method === 'GET') {
        return sendJson(response, 200, { authenticated: authenticated(request), available: Boolean(passwordHash) });
      }
      if (request.method === 'DELETE') {
        setCookie(request, response, '', 0);
        return sendJson(response, 200, { authenticated: false });
      }
      if (request.method === 'POST') {
        if (!passwordHash) return sendJson(response, 503, { message: '请先在服务端设置 WOJI_ADMIN_PASSWORD。' });
        const now = Date.now();
        failures = failures.filter(at => now - at < LOGIN_WINDOW);
        if (failures.length >= 12) return sendJson(response, 429, { message: '登录尝试过多，请稍后再试。' });
        const body = await readJson(request);
        if (typeof body?.password !== 'string' || !timingSafeEqual(hash(body.password), passwordHash)) {
          failures.push(now);
          return sendJson(response, 401, { message: '后台密码不正确。' });
        }
        failures = [];
        const payload = `${now + SESSION_AGE * 1000}.${randomBytes(18).toString('base64url')}`;
        setCookie(request, response, `${payload}.${sign(payload).toString('base64url')}`, SESSION_AGE);
        return sendJson(response, 200, { authenticated: true });
      }
      response.setHeader('Allow', 'GET, POST, DELETE');
    } else if (route === '/api/admin-dictionary') {
      if (!authenticated(request)) return unauthorized(response);
      if (request.method === 'GET') {
        const language = new URL(request.url, 'http://localhost').searchParams.get('lang') ?? 'en';
        const entries = await dictionary.exportEntries(language);
        response.writeHead(200, {
          'Content-Type': 'application/gzip',
          'Content-Disposition': `attachment; filename="wohi-${language}.json.gz"`,
          'Cache-Control': 'no-store'
        });
        return response.end(makeWordpack(language, entries));
      }
      if (request.method === 'POST') {
        const { language, entries } = await readWordpack(request);
        return sendJson(response, 200, await dictionary.importEntries(language, entries));
      }
      response.setHeader('Allow', 'GET, POST');
    } else {
      if (!authenticated(request)) return unauthorized(response);
      if (request.method === 'GET') return sendJson(response, 200, await settings.status());
      if (request.method === 'PUT') {
        const body = await readJson(request);
        return sendJson(response, 200, await settings.update(body));
      }
      if (request.method === 'DELETE') return sendJson(response, 200, await settings.disable());
      response.setHeader('Allow', 'GET, PUT, DELETE');
    }
    return sendJson(response, 405, { message: '请求方法不受支持。' });
  };
}
