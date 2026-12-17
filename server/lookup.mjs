import { englishExample, japaneseExample } from './examples.mjs';
import { hasChinese } from '../public/examples.js';
import { loadDictionary, normalizeQuery } from './dictionary.mjs';
import { LookupError } from './deepseek.mjs';
import { loadJapaneseDictionary } from './japanese-dictionary.mjs';

function aiResult(entry, source) {
  if (entry?.examples) {
    const translate = entry.language === 'ja' ? japaneseExample : englishExample;
    entry = { ...entry, examples: entry.examples.map(translate).filter(hasChinese) };
  }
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
  wordpacks,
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

  function load(language, entries) {
    return language === 'ja' ? loadJapaneseDictionary(entries) : loadDictionary(entries);
  }

  async function dictionary(language, fresh = false) {
    let state = dictionaries.get(language);
    if (!state) {
      state = { checked: 0 };
      dictionaries.set(language, state);
    }
    if (wordpacks && (fresh || Date.now() - state.checked > 20_000)) {
      state.refresh ??= wordpacks.read(language, state.revision).then(pack => {
        if (pack) {
          if (state.revision !== pack.revision) state.index = load(language, pack.entries);
          state.revision = pack.revision;
        }
        state.checked = Date.now();
      }).finally(() => { state.refresh = null; });
      try {
        await state.refresh;
      } catch (error) {
        state.checked = Date.now() - 15_000;
        if (fresh) throw error;
      }
    }
    return state.index ??= load(language);
  }

  async function lookup(input, selectedLanguage) {
    const language = validateLanguage(selectedLanguage);
    const query = validateQuery(input);
    const local = (await dictionary(language)).search(query);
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
    count: async selectedLanguage => (await dictionary(validateLanguage(selectedLanguage))).count,
    suggest: async (input, selectedLanguage) =>
      (await dictionary(validateLanguage(selectedLanguage))).suggest(validateQuery(input)),
    lookup,
    async japanese(words) {
      const queries = words.map(validateQuery);
      const index = await dictionary('ja');
      return Promise.all(queries.map(async query => {
        const local = index.search(query);
        const result = local.entries.length
          ? { ...local, status: 'ok', source: 'local' }
          : aiResult(await cache.read(normalizeQuery(query, 'ja'), 'ja'), null);
        if (result.source === null && result.entries.length) result.source = 'cache';
        const entries = result.entries.slice(0, 5).map(entry => {
          const pos = entry.pos || [...new Set(entry.meanings.map(m => m.pos).filter(Boolean))].join(' / ');
          return {
            ...entry, pos,
            meanings: entry.meanings.map(meaning => ({ ...meaning, pos: meaning.pos || pos }))
          };
        });
        return { query, ...result, pos: entries[0]?.pos ?? '', entries };
      }));
    },
    exportEntries: async language => (await dictionary(validateLanguage(language), true)).exportEntries(),
    async importEntries(language, entries) {
      if (!wordpacks) throw new LookupError(503, 'd1_disabled', '请先配置 Cloudflare D1 后再导入。');
      const pack = await wordpacks.merge(language, entries);
      dictionaries.set(language, { revision: pack.revision, checked: Date.now(), index: load(language, pack.entries) });
      return { language, imported: entries.length, customEntries: pack.entries.length };
    }
  };
}
