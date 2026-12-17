// Old word packs and saved entries may have an English gloss instead of zh.
export function hasChinese(example) {
  return typeof example?.zh === 'string' && /\p{Script=Han}/u.test(example.zh);
}

export function withChinese(example, language, translations) {
  const original = example[language];
  const zh = hasChinese(example) ? example.zh
    : Object.hasOwn(translations, original) ? translations[original] : '';
  const result = { ...example, zh };
  if (language === 'ja') delete result.en;
  return result;
}

const tables = new Map();

// Only older saved entries need the client-side table. Never send saved words.
export async function restoreExamples(examples, language) {
  if (!tables.has(language)) {
    const file = language === 'ja' ? 'tatoeba' : 'wordnet';
    const request = fetch(`/assets/${file}-zh.json`).then(response => {
      if (!response.ok) throw new Error('例句译文暂时不可用。');
      return response.json();
    });
    tables.set(language, request);
  }
  const request = tables.get(language);
  try {
    const translations = await request;
    return examples.map(example => withChinese(example, language, translations));
  } catch {
    if (tables.get(language) === request) tables.delete(language);
    return examples;
  }
}
