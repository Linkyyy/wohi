import { loadDictionary, normalizeQuery } from './dictionary.mjs';
import { LookupError } from './deepseek.mjs';

function aiResult(entry, source) {
  const entries = entry ? [entry] : [];
  return { entries, total: entries.length, status: entry ? 'ok' : 'not_found', source };
}

function validateQuery(input) {
  const query = typeof input === 'string' ? input.trim() : '';
  if (!query || [...query].length > 80 || !/[\p{L}\p{N}]/u.test(query)) {
    throw new LookupError(400, 'invalid_query', '请输入 1–80 个字符的词语。');
  }
  return query;
}

export function createLookup({
  cache,
  generate,
  resolveGenerate = () => generate,
  requestsPerMinute = Number(process.env.DEEPSEEK_MAX_REQUESTS_PER_MINUTE || 12)
}) {
  if (!Number.isInteger(requestsPerMinute) || requestsPerMinute < 1) {
    throw new Error('DEEPSEEK_MAX_REQUESTS_PER_MINUTE must be a positive integer');
  }
  const dictionary = loadDictionary();
  const pending = new Map();
  let requests = [];

  async function lookup(input) {
    const query = validateQuery(input);
    const local = dictionary.search(query);
    if (local.entries.length) return { ...local, source: 'local', status: 'ok' };

    const key = normalizeQuery(query);
    const cached = await cache.read(key);
    if (cached !== undefined) return aiResult(cached, 'cache');
    if (pending.has(key)) return pending.get(key);

    if (pending.size >= 3) {
      throw new LookupError(429, 'ai_busy', '词条生成请求过多，请稍后再试。');
    }
    const job = Promise.resolve()
      .then(async () => {
        const generateEntry = await resolveGenerate();
        if (!generateEntry) return aiResult(null, null);
        const now = Date.now();
        requests = requests.filter(time => now - time < 60000);
        if (requests.length >= requestsPerMinute) {
          throw new LookupError(429, 'ai_busy', '词条生成请求过多，请稍后再试。');
        }
        requests.push(now);
        const entry = await generateEntry(query);
        await cache.write(key, entry);
        return aiResult(entry, 'ai');
      })
      .finally(() => pending.delete(key));
    pending.set(key, job);
    return job;
  }

  return {
    count: dictionary.count,
    suggest: input => dictionary.suggest(validateQuery(input)),
    lookup
  };
}
