import { LookupError } from './deepseek.mjs';
import { readJson, sendJson } from './http-json.mjs';

export async function serveDictionaryApi(request, response, dictionary, { route, admin, accounts } = {}) {
  let adminRoute = false;
  try {
    const url = new URL(request.url, 'http://localhost');
    const pathname = route ?? url.pathname;
    adminRoute = ['/api/admin-session', '/api/admin-deepseek', '/api/admin-dictionary'].includes(pathname);
    if (adminRoute && admin) return await admin(request, response, pathname);
    if (accounts && ['/api/session', '/api/user-favorites'].includes(pathname)) {
      return await accounts(request, response, pathname);
    }
    if (pathname === '/api/ja') {
      response.setHeader('Access-Control-Allow-Origin', '*');
      response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      if (request.method === 'OPTIONS') return response.writeHead(204).end();
      let words;
      if (request.method === 'GET') words = [url.searchParams.get('word')];
      else if (request.method === 'POST') {
        const body = await readJson(request, 8192);
        words = body?.words ?? [body?.word];
      } else {
        response.setHeader('Allow', 'GET, POST, OPTIONS');
        return sendJson(response, 405, { code: 'method_not_allowed', message: '请使用 GET 或 POST 请求。' });
      }
      if (!Array.isArray(words) || !words.length || words.length > 25) {
        throw new LookupError(400, 'invalid_batch', '每次请输入 1–25 个单词。');
      }
      return sendJson(response, 200, { language: 'ja', results: await dictionary.japanese(words) });
    }
    if (pathname === '/api/info') {
      if (request.method !== 'GET') {
        response.setHeader('Allow', 'GET');
        return sendJson(response, 405, { code: 'method_not_allowed', message: '请使用 GET 请求。' });
      }
      return sendJson(response, 200, { entries: await dictionary.count(url.searchParams.get('lang')) });
    }
    if (pathname === '/api/suggestions') {
      if (request.method !== 'GET') {
        response.setHeader('Allow', 'GET');
        return sendJson(response, 405, { code: 'method_not_allowed', message: '请使用 GET 请求。' });
      }
      return sendJson(response, 200, await dictionary.suggest(url.searchParams.get('q'), url.searchParams.get('lang')));
    }
    if (pathname === '/api/lookup') {
      if (request.method !== 'POST') {
        response.setHeader('Allow', 'POST');
        return sendJson(response, 405, { code: 'method_not_allowed', message: '请使用 POST 请求。' });
      }
      const body = await readJson(request);
      return sendJson(response, 200, await dictionary.lookup(body?.query, body?.lang));
    }
    return sendJson(response, 404, { code: 'not_found', message: '找不到此接口。' });
  } catch (error) {
    if (error instanceof LookupError) {
      return sendJson(response, error.status, { code: error.code, message: error.message });
    }
    console.error('Dictionary request failed', error.code || error.name);
    return sendJson(response, 500, {
      code: 'internal',
      message: adminRoute ? '读取或保存配置失败，请检查后台存储后重试。' : '查询暂时不可用，请稍后重试。'
    });
  }
}
