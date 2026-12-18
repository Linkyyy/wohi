import { randomUUID } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { validPitch } from '../public/pitch.js';
import { LookupError } from './deepseek.mjs';
import { normalizeQuery } from './dictionary.mjs';
import { readJson } from './http-json.mjs';

const PART_SIZE = 250_000;
const PART_COUNT = 16;
export const UPLOAD_LIMIT = PART_SIZE * PART_COUNT + 1024;
const MAX_EXPANDED = 50 * 1024 * 1024;
const invalid = message => new LookupError(400, 'invalid_wordpack', message);
const sourceLinks = {
  en: 'https://github.com/Linkyyy/woji/blob/main/data/SOURCES-English.md',
  ja: 'https://github.com/Linkyyy/woji/blob/main/data/SOURCES-Japanese.md'
};

function string(value, length) {
  if (typeof value !== 'string' || value.length > length) throw invalid('词条字段格式无效或过长。');
  return value.trim();
}

function list(value, trim, count = 100) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > count) throw invalid('词条列表格式无效或项目过多。');
  return value.map(trim);
}

function cleanEntry(item, language) {
  const word = string(item?.word, 160).normalize('NFKC');
  if (!/[\p{L}\p{N}]/u.test(word)) throw invalid('词条缺少有效的词头。');
  const meanings = list(item.meanings, value => {
    const zh = string(value?.zh, 6000);
    if (!zh) throw invalid('词条缺少中文释义。');
    const original = value[language] === undefined ? {} : { [language]: string(value[language], 6000) };
    const reading = language === 'ja' && value.reading ? { reading: string(value.reading, 160) } : {};
    return { zh, ...original, ...reading, ...(value.pos ? { pos: string(value.pos, 100) } : {}) };
  });
  if (!meanings.length) throw invalid('词条缺少中文释义。');
  const optional = {
    aliases: list(item.aliases, text => string(text, 160)),
    levels: list(item.levels, level => string(level, 2), 6).filter(level =>
      (language === 'ja' ? /^N[1-5]$/ : /^[ABC][12]$/).test(level)),
    related: list(item.related, value => typeof value === 'object' && value
      ? { word: string(value.word, 160), type: string(value.type ?? '', 30) } : string(value, 160)),
    examples: list(item.examples, value => ({
      [language]: string(value?.[language], 3500), zh: string(value?.zh ?? '', 3500),
      ...(language === 'ja' && value?.en ? { en: string(value.en, 3500) } : {}),
      ...(language === 'ja' && value?.source === 'tatoeba' && /^\d+$/.test(value.sourceId)
        ? { source: 'tatoeba', sourceId: string(value.sourceId, 20) } : {}),
      ...(language === 'en' && value?.source === 'wordnet' ? { source: 'wordnet' } : {})
    }))
  };
  if (language === 'ja') {
    const readings = list(item.readings, text => string(text, 160));
    const pitchAccents = list(item.pitchAccents, accent => {
      if (!validPitch(accent) || !accent.positions) throw invalid('音调数字必须在零与读音的总拍数之间。');
      if (!readings.includes(accent.reading)) readings.push(accent.reading);
      return { reading: accent.reading, positions: accent.positions, source: 'imported' };
    });
    return {
      word, meanings, ...optional, readings,
      ...(pitchAccents.length ? { pitchAccents } : {}),
      glosses: item.glosses?.length ? list(item.glosses, text => string(text, 6000)) : meanings.map(value => value.zh),
      romaji: string(item.romaji ?? '', 300), pos: string(item.pos ?? '', 300)
    };
  }
  return {
    word, meanings, ...optional, phonetic: string(item.phonetic ?? '', 300),
    english: list(item.english, text => string(text, 6000)),
    forms: list(item.forms, text => string(text, 160))
  };
}

export function makeWordpack(language, entries) {
  return gzipSync(JSON.stringify({ version: 1, language, source: sourceLinks[language], entries }));
}

function unpack(encoded) {
  try {
    return JSON.parse(gunzipSync(Buffer.from(encoded, 'base64'), { maxOutputLength: MAX_EXPANDED }));
  } catch {
    throw invalid('无法读取词库文件，请上传 Wohi 格式的 JSON 或 JSON.GZ。');
  }
}

export function openWordpacks(db) {
  async function read(language, known) {
    const [stamp] = await db('SELECT revision FROM wohi_dictionary_parts WHERE language = ? AND part = 0', [language]);
    if (!stamp) return { revision: '', entries: [] };
    if (stamp.revision === known) return null;
    const rows = await db('SELECT revision, contents FROM wohi_dictionary_parts WHERE language = ? ORDER BY part', [language]);
    return { revision: rows[0].revision, entries: unpack(rows.map(row => row.contents).join('')).entries };
  }

  async function merge(language, imported) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const current = await read(language);
      const merged = new Map(current.entries.map(entry => [normalizeQuery(entry.word), entry]));
      for (const entry of imported) merged.set(normalizeQuery(entry.word), entry);
      const entries = [...merged.values()];
      const gzip = makeWordpack(language, entries);
      const encoded = gzip.toString('base64');
      if (encoded.length > PART_COUNT * PART_SIZE || entries.length > 65_000) {
        throw new LookupError(413, 'wordpack_limit', '合并后的自定义词库超过容量上限。');
      }
      const parts = Array.from({ length: PART_COUNT }, (_, part) =>
        encoded.slice(part * PART_SIZE, (part + 1) * PART_SIZE));
      const revision = randomUUID();
      const rows = await db(`
        WITH parts(part, contents) AS (VALUES ${parts.map((_, index) => `(${index}, ?)`).join(', ')})
        INSERT INTO wohi_dictionary_parts (language, part, revision, contents)
        SELECT ?, part, ?, contents FROM parts
        WHERE COALESCE((SELECT revision FROM wohi_dictionary_parts WHERE language = ? AND part = 0), '') = ?
        ON CONFLICT(language, part) DO UPDATE SET revision = excluded.revision, contents = excluded.contents
        RETURNING part
      `, [...parts, language, revision, language, current.revision]);
      if (rows.length) return { revision, entries };
    }
    throw new LookupError(409, 'wordpack_conflict', '其他管理员正在导入词库，请重试。');
  }

  return { read, merge };
}

export async function readWordpack(request) {
  const { encoded } = await readJson(request, UPLOAD_LIMIT) ?? {};
  if (typeof encoded !== 'string' || !encoded || encoded.length > PART_COUNT * PART_SIZE) {
    throw invalid('请选择小于 3 MB 的压缩词库文件。');
  }
  const file = unpack(encoded);
  if (file?.version !== 1 || !['ja', 'en'].includes(file.language)
    || !Array.isArray(file.entries) || !file.entries.length || file.entries.length > 65_000) {
    throw invalid('词库文件须包含版本 1、语言 en 或 ja，以及最多 65,000 条词条。');
  }
  return { language: file.language, entries: file.entries.map(entry => cleanEntry(entry, file.language)) };
}
