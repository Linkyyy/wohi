import { createHash } from 'node:crypto';
import { getCache } from '@vercel/functions';
import { normalizeQuery } from './dictionary.mjs';

const SUCCESS_TTL = 30 * 24 * 60 * 60;
const NOT_FOUND_TTL = 12 * 60 * 60;

function runtimeCache(namespace) {
  return getCache({ namespace, keyHashFunction: key => createHash('sha256').update(key).digest('hex') });
}

export function openVercelCache(english = runtimeCache('lexicon-v1'), japanese = runtimeCache('woji-ja-v1')) {
  const stores = { en: english, ja: japanese };
  async function read(key, language = 'en') {
    const result = await stores[language].get(key);
    return result?.entry;
  }

  async function write(key, entry, language = 'en') {
    const store = stores[language];
    if (entry === null && await read(key, language)) return;
    const ttl = entry === null ? NOT_FOUND_TTL : SUCCESS_TTL;
    await store.set(key, { entry }, { ttl, name: 'woji lookup' });

    if (entry) {
      const canonicalKey = normalizeQuery(entry.word, language);
      if (canonicalKey !== key && !(await read(canonicalKey, language))) {
        await store.set(canonicalKey, { entry }, { ttl, name: 'woji lookup alias' });
      }
    }
  }

  return { read, write };
}
