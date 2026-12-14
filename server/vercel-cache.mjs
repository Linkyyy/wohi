import { createHash } from 'node:crypto';
import { getCache } from '@vercel/functions';
import { normalizeQuery } from './dictionary.mjs';

const SUCCESS_TTL = 30 * 24 * 60 * 60;
const NOT_FOUND_TTL = 12 * 60 * 60;

export function openVercelCache(store = getCache({
  namespace: 'lexicon-v1',
  keyHashFunction: key => createHash('sha256').update(key).digest('hex')
})) {
  async function read(key) {
    const result = await store.get(key);
    return result?.entry;
  }

  async function write(key, entry) {
    if (entry === null && await read(key)) return;
    const ttl = entry === null ? NOT_FOUND_TTL : SUCCESS_TTL;
    await store.set(key, { entry }, { ttl, name: 'Lexicon lookup' });

    if (entry) {
      const canonicalKey = normalizeQuery(entry.word);
      if (canonicalKey !== key && !(await read(canonicalKey))) {
        await store.set(canonicalKey, { entry }, { ttl, name: 'Lexicon lookup alias' });
      }
    }
  }

  return { read, write };
}
