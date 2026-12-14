import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createDeepSeek } from './deepseek.mjs';
import { sendJson, serveDictionaryApi } from './http-api.mjs';
import { createLookup } from './lookup.mjs';
import { openSqliteCache } from './sqlite-cache.mjs';

const DEFAULT_CACHE = fileURLToPath(new URL('../.runtime/lexicon.sqlite', import.meta.url));
const PAGE = ['index.html', 'text/html; charset=utf-8'];
const ASSETS = new Map([
  ['/', PAGE],
  ['/results', PAGE],
  ['/favorites', PAGE],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/theme.js', ['theme.js', 'text/javascript; charset=utf-8']],
  ['/ui.js', ['ui.js', 'text/javascript; charset=utf-8']],
  ['/search-box.js', ['search-box.js', 'text/javascript; charset=utf-8']],
  ['/favorites.js', ['favorites.js', 'text/javascript; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/assets/forest-light.webp', ['assets/forest-light.webp', 'image/webp']],
  ['/assets/instrument-serif.woff2', ['assets/instrument-serif.woff2', 'font/woff2']],
  ['/favicon.ico', ['favicon.ico', 'image/x-icon']]
]);

export function createApp({
  cachePath = process.env.CACHE_PATH || DEFAULT_CACHE,
  generate = createDeepSeek()
} = {}) {
  const cache = openSqliteCache(cachePath);
  const dictionary = createLookup({ cache, generate });
  const server = createServer({ requestTimeout: 35000, headersTimeout: 10000 }, async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'same-origin');
    response.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'");
    try {
      const pathname = new URL(request.url, 'http://localhost').pathname.replace(/\/$/, '') || '/';
      if (pathname.startsWith('/api/')) return serveDictionaryApi(request, response, dictionary);
      if (['GET', 'HEAD'].includes(request.method) && ASSETS.has(pathname)) {
        const [file, contentType] = ASSETS.get(pathname);
        const contents = await readFile(new URL(`../public/${file}`, import.meta.url));
        response.writeHead(200, {
          'Content-Type': contentType,
          'Content-Length': contents.length,
          'Cache-Control': pathname.startsWith('/assets/') ? 'public, max-age=3600' : 'no-cache'
        });
        return response.end(request.method === 'HEAD' ? undefined : contents);
      }
      return sendJson(response, 404, { code: 'not_found', message: '找不到此页面。' });
    } catch (error) {
      if (error.code === 'ENOENT') return sendJson(response, 404, { code: 'not_found', message: '找不到此文件。' });
      console.error('Dictionary request failed', error.code || error.name);
      return sendJson(response, 500, { code: 'internal', message: '查询暂时不可用，请稍后重试。' });
    }
  });
  server.on('close', cache.close);
  return server;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
  const host = process.env.HOST || '0.0.0.0';
  createApp().listen(port, host, () => console.log(`woji is listening on ${host}:${port}`));
}
