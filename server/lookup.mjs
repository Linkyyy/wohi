import { loadDictionary, normalizeQuery } from './dictionary.mjs';
import { LookupError } from './deepseek.mjs';
import { loadJapaneseDictionary } from './japanese-dictionary.mjs';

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

function validateLanguage(value) {
  if (value === null || value === undefined || value === 'en') return 'en';
  if (value === 'ja') return value;
  throw new LookupError(400, 'invalid_language', '请选择英语或日语词库。');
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
  const dictionaries = new Map();
  const pending = new Map();
  let requests = [];

  function dictionary(language) {
    if (!dictionaries.has(language)) {
      dictionaries.set(language, language === 'ja' ? loadJapaneseDictionary() : loadDictionary());
    }
    return dictionaries.get(language);
  }

  async function lookup(input, selectedLanguage) {
    const language = validateLanguage(selectedLanguage);
    const query = validateQuery(input);
    const local = dictionary(language).search(query);
    if (local.entries.length) return { ...local, source: 'local', status: 'ok' };

    const key = normalizeQuery(query, language);
    const pendingKey = language + ':' + key;
    const cached = await cache.read(key, language);
    if (cached !== undefined) return aiResult(cached, 'cache');
    if (pending.has(pendingKey)) return pending.get(pendingKey);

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
        const entry = await generateEntry(query, language);
        await cache.write(key, entry, language);
        return aiResult(entry, 'ai');
      })
      .finally(() => pending.delete(pendingKey));
    pending.set(pendingKey, job);
    return job;
  }

  return {
    count: selectedLanguage => dictionary(validateLanguage(selectedLanguage)).count,
    suggest: (input, selectedLanguage) => dictionary(validateLanguage(selectedLanguage)).suggest(validateQuery(input)),
    lookup
  };
}
