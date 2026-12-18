import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { clips } from '../public/ja-voice.js';
import { createAdmin } from './admin.mjs';
import { createAccounts } from './accounts.mjs';
import { openD1 } from './d1.mjs';
import { serveDictionaryApi } from './http-api.mjs';
import { sendJson } from './http-json.mjs';
import { createLookup } from './lookup.mjs';
import { createProviderSettings } from './provider-settings.mjs';
import { openSqliteCache } from './sqlite-cache.mjs';
import { openWordpacks } from './wordpacks.mjs';

const DEFAULT_CACHE = fileURLToPath(new URL('../.runtime/lexicon.sqlite', import.meta.url));
const PAGE = ['index.html', 'text/html; charset=utf-8'];
const ASSETS = new Map([
  ['/', PAGE],
  ['/results', PAGE],
  ['/favorites', PAGE],
  ['/admin', ['admin.html', 'text/html; charset=utf-8']],
  ['/admin.js', ['admin.js', 'text/javascript; charset=utf-8']],
  ['/admin.css', ['admin.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/theme.js', ['theme.js', 'text/javascript; charset=utf-8']],
  ['/voice.js', ['voice.js', 'text/javascript; charset=utf-8']],
  ['/ja-voice.js', ['ja-voice.js', 'text/javascript; charset=utf-8']],
  ['/pitch.js', ['pitch.js', 'text/javascript; charset=utf-8']],
  ['/assets/japanese-pitch.json', ['assets/japanese-pitch.json', 'application/json; charset=utf-8']],
  ['/examples.js', ['examples.js', 'text/javascript; charset=utf-8']],
  ['/conjugation.js', ['conjugation.js', 'text/javascript; charset=utf-8']],
  ['/assets/tatoeba-zh.json', ['assets/tatoeba-zh.json', 'application/json; charset=utf-8']],
  ['/assets/wordnet-zh.json', ['assets/wordnet-zh.json', 'application/json; charset=utf-8']],
  ['/ui.js', ['ui.js', 'text/javascript; charset=utf-8']],
  ['/search-box.js', ['search-box.js', 'text/javascript; charset=utf-8']],
  ['/favorites.js', ['favorites.js', 'text/javascript; charset=utf-8']],
  ['/favorites-files.js', ['favorites-files.js', 'text/javascript; charset=utf-8']],
  ['/favorites-transfer.js', ['favorites-transfer.js', 'text/javascript; charset=utf-8']],
  ['/practice.js', ['practice.js', 'text/javascript; charset=utf-8']],
  ['/vendor/sheetjs.js', ['vendor/sheetjs.js', 'text/javascript; charset=utf-8']],
  ['/vendor/LICENSE-SheetJS.txt', ['vendor/LICENSE-SheetJS.txt', 'text/plain; charset=utf-8']],
  ['/account.js', ['account.js', 'text/javascript; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/assets/forest-light.webp', ['assets/forest-light.webp', 'image/webp']],
  ['/assets/source-serif-4.woff2', ['assets/source-serif-4.woff2', 'font/woff2']],
  ['/favicon.ico', ['favicon.ico', 'image/x-icon']]
]);

for (const id of Object.values(clips)) {
  const file = `assets/ja-voice/${id}.mp3`;
  ASSETS.set('/' + file, [file, 'audio/mpeg']);
}

// Mobile media players may probe the first bytes before requesting the file.
function sendAudio(request, response, contents) {
  response.setHeader('Content-Type', 'audio/mpeg');
  response.setHeader('Accept-Ranges', 'bytes');
  response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  const size = contents.length;
  const range = request.method === 'GET' && /^bytes=(\d*)-(\d*)$/.exec(request.headers.range);
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
    if (start > end) {
      response.writeHead(416, { 'Content-Range': `bytes */${size}` });
      return response.end();
    }
    response.statusCode = 206;
    response.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
    contents = contents.subarray(start, end + 1);
  }
  response.setHeader('Content-Length', contents.length);
  response.end(request.method === 'HEAD' ? undefined : contents);
}

export function createApp({
  cachePath = process.env.CACHE_PATH || DEFAULT_CACHE,
  generate,
  db,
  adminPassword = process.env.WOJI_ADMIN_PASSWORD,
  providerOptions = {}
} = {}) {
  const cache = openSqliteCache(cachePath);
  const database = db ?? openD1() ?? cache.query;
  const settings = createProviderSettings({
    store: cache.settings,
    secret: process.env.WOJI_CONFIG_SECRET || adminPassword,
    ...providerOptions
  });
  const dictionary = createLookup({
    cache, wordpacks: openWordpacks(database),
    resolveGenerate: generate === undefined ? settings.resolveGenerate : () => generate
  });
  const admin = createAdmin(settings, { password: adminPassword, dictionary });
  const accounts = createAccounts(database);
  const server = createServer({ requestTimeout: 35000, headersTimeout: 10000 }, async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'same-origin');
    response.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'");
    try {
      const pathname = new URL(request.url, 'http://localhost').pathname.replace(/\/$/, '') || '/';
      if (pathname === '/admin') {
        response.setHeader('X-Frame-Options', 'DENY');
        response.setHeader('X-Robots-Tag', 'noindex, nofollow');
      }
      if (pathname.startsWith('/api/')) return serveDictionaryApi(request, response, dictionary, { route: pathname, admin, accounts });
      if (['GET', 'HEAD'].includes(request.method) && ASSETS.has(pathname)) {
        const [file, contentType] = ASSETS.get(pathname);
        const contents = await readFile(new URL(`../public/${file}`, import.meta.url));
        if (contentType === 'audio/mpeg') return sendAudio(request, response, contents);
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
  createApp().listen(port, host, () => console.log(`Wohi is listening on ${host}:${port}`));
}
