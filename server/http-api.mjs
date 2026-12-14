import { LookupError } from './deepseek.mjs';
import { readJson, sendJson } from './http-json.mjs';

export async function serveDictionaryApi(request, response, dictionary, { route, admin } = {}) {
  let adminRoute = false;
  try {
    const url = new URL(request.url, 'http://localhost');
    const pathname = route ?? url.pathname;
    adminRoute = pathname === '/api/admin-session' || pathname === '/api/admin-deepseek';
    if (adminRoute && admin) return await admin(request, response, pathname);
    if (pathname === '/api/info') {
      if (request.method !== 'GET') {
        response.setHeader('Allow', 'GET');
        return sendJson(response, 405, { code: 'method_not_allowed', message: '请使用 GET 请求。' });
      }
      return sendJson(response, 200, { entries: dictionary.count(url.searchParams.get('lang')) });
    }
    if (pathname === '/api/suggestions') {
      if (request.method !== 'GET') {
        response.setHeader('Allow', 'GET');
        return sendJson(response, 405, { code: 'method_not_allowed', message: '请使用 GET 请求。' });
      }
      return sendJson(response, 200, dictionary.suggest(url.searchParams.get('q'), url.searchParams.get('lang')));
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
