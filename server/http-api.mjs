import { LookupError } from './deepseek.mjs';

const BODY_LIMIT = 2048;

export function sendJson(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

async function readJson(request) {
  if (request.headers['content-type']?.split(';')[0]?.trim() !== 'application/json') {
    throw new LookupError(415, 'invalid_type', '请求格式应为 JSON。');
  }
  const tooLarge = () => new LookupError(413, 'body_limit', '查询内容过长。');
  if (Number(request.headers['content-length']) > BODY_LIMIT) throw tooLarge();
  if ('body' in request) {
    let body;
    try {
      body = request.body;
    } catch {
      throw new LookupError(400, 'invalid_json', '无法读取查询内容。');
    }
    if (Buffer.byteLength(JSON.stringify(body) ?? '') > BODY_LIMIT) throw tooLarge();
    return body;
  }

  const parts = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > BODY_LIMIT) throw tooLarge();
    parts.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString('utf8'));
  } catch {
    throw new LookupError(400, 'invalid_json', '无法读取查询内容。');
  }
}

export async function serveDictionaryApi(request, response, dictionary, route) {
  try {
    const url = new URL(request.url, 'http://localhost');
    const pathname = route ?? url.pathname;
    if (pathname === '/api/info') {
      if (request.method !== 'GET') {
        response.setHeader('Allow', 'GET');
        return sendJson(response, 405, { code: 'method_not_allowed', message: '请使用 GET 请求。' });
      }
      return sendJson(response, 200, { entries: dictionary.count, aiConfigured: dictionary.aiConfigured });
    }
    if (pathname === '/api/suggestions') {
      if (request.method !== 'GET') {
        response.setHeader('Allow', 'GET');
        return sendJson(response, 405, { code: 'method_not_allowed', message: '请使用 GET 请求。' });
      }
      return sendJson(response, 200, dictionary.suggest(url.searchParams.get('q')));
    }
    if (pathname === '/api/lookup') {
      if (request.method !== 'POST') {
        response.setHeader('Allow', 'POST');
        return sendJson(response, 405, { code: 'method_not_allowed', message: '请使用 POST 请求。' });
      }
      const body = await readJson(request);
      return sendJson(response, 200, await dictionary.lookup(body?.query));
    }
    return sendJson(response, 404, { code: 'not_found', message: '找不到此接口。' });
  } catch (error) {
    if (error instanceof LookupError) {
      return sendJson(response, error.status, { code: error.code, message: error.message });
    }
    console.error('Dictionary request failed', error.code || error.name);
    return sendJson(response, 500, { code: 'internal', message: '查询暂时不可用，请稍后重试。' });
  }
}
