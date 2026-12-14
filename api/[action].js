import { createDeepSeek } from '../server/deepseek.mjs';
import { serveDictionaryApi } from '../server/http-api.mjs';
import { createLookup } from '../server/lookup.mjs';
import { openVercelCache } from '../server/vercel-cache.mjs';

const dictionary = createLookup({ cache: openVercelCache(), generate: createDeepSeek() });

export default function handler(request, response) {
  const url = new URL(request.url, 'http://localhost');
  const pathname = url.pathname.replace(/\/$/, '');
  // The Vercel router may pass the rewritten path for a dynamic function.
  const action = url.searchParams.get('action');
  const route = pathname === '/api/[action]' && action ? `/api/${action}` : pathname;
  return serveDictionaryApi(request, response, dictionary, route);
}
