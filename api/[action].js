import { createAdmin } from '../server/admin.mjs';
import { createAccounts } from '../server/accounts.mjs';
import { openD1 } from '../server/d1.mjs';
import { serveDictionaryApi } from '../server/http-api.mjs';
import { createLookup } from '../server/lookup.mjs';
import { createProviderSettings, openRedisSettings } from '../server/provider-settings.mjs';
import { openVercelCache } from '../server/vercel-cache.mjs';
import { openWordpacks } from '../server/wordpacks.mjs';

const settings = createProviderSettings({ store: openRedisSettings() });
const db = openD1();
const dictionary = createLookup({
  cache: openVercelCache(), wordpacks: db && openWordpacks(db), resolveGenerate: settings.resolveGenerate
});
const admin = createAdmin(settings, { dictionary });
const accounts = createAccounts(db);

export default function handler(request, response) {
  const url = new URL(request.url, 'http://localhost');
  const pathname = url.pathname.replace(/\/$/, '');
  // The Vercel router may pass the rewritten path for a dynamic function.
  const action = url.searchParams.get('action');
  const route = pathname === '/api/[action]' && action ? `/api/${action}` : pathname;
  return serveDictionaryApi(request, response, dictionary, { route, admin, accounts });
}
