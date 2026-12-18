import { validPitch } from './pitch.js';
import { DEFAULT_FOLDER, exampleFavorite, favoriteWordKey } from './favorites.js';

const FORMAT = 'wohi-favorites';
const MAX_FILE = 5 * 1024 * 1024;
const MAX_ROWS = 4000;
const HEADERS = ['单词', '语言', '中文释义', '假名', '音标', '收藏夹'];

const columns = {
  word: ['单词', '词条', '词语', '原文', 'word', 'term', 'front', 'expression'],
  kind: ['类型', 'kind'],
  sourceWord: ['来源词', 'sourceword'],
  source: ['例句来源', 'source'],
  sourceId: ['例句编号', 'sourceid'],
  language: ['语言', 'language', 'lang'],
  meaning: ['中文释义', '中文', '释义', '翻译', 'meaning', 'definition', 'translation', 'back', 'zh', 'gloss'],
  reading: ['假名', '读音', 'reading', 'kana'],
  phonetic: ['音标', 'phonetic', 'ipa'],
  folder: ['收藏夹', 'folder', 'deck']
};

function languageOf(value, word, reading, fallback) {
  switch (String(value ?? '').trim().toLowerCase()) {
    case 'en': case 'english': case '英语': case '英文': return 'en';
    case 'ja': case 'jp': case 'japanese': case '日语': case '日文': case '日本語': return 'ja';
    case '': return reading || /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(word) ? 'ja' : fallback;
    default: throw new Error('语言列请填写 en（英语）或 ja（日语）。');
  }
}

function validWord(word) {
  return word && [...word].length <= 80 && /[\p{L}\p{N}]/u.test(word);
}

function savedEntry(raw, fallback) {
  const text = typeof raw?.word === 'string' ? raw.word.trim() : '';
  if (raw?.kind === 'example') {
    const language = languageOf(raw.language, text, '', fallback);
    const zh = raw.meanings?.[0]?.zh ?? raw.zh ?? '';
    if (!text || text.length > 3500 || typeof zh !== 'string' || zh.length > 6000) {
      throw new Error('例句原文须为 1–3500 个字符，译文不能超过 6000 个字符。');
    }
    const sourceField = value => typeof value === 'string' ? value.trim().slice(0, 180) : '';
    return exampleFavorite(language, {
      [language]: text, zh, source: raw.source, sourceId: raw.sourceId
    }, {
      word: sourceField(raw.sourceWord), id: sourceField(raw.sourceEntryId), lookupQuery: sourceField(raw.lookupQuery)
    });
  }
  const word = text.normalize('NFKC');
  const reading = typeof raw?.reading === 'string' ? raw.reading.trim().slice(0, 160) : '';
  const language = languageOf(raw?.language, word, reading, fallback);
  const meanings = (Array.isArray(raw?.meanings) ? raw.meanings : [{ zh: raw?.zh ?? raw?.meaning }])
    .filter(item => typeof item?.zh === 'string' && item.zh.trim())
    .map(item => ({
      zh: item.zh.trim(),
      ...(language === 'ja' && typeof item.reading === 'string' ? { reading: item.reading.slice(0, 160) } : {}),
      ...(typeof item.pos === 'string' ? { pos: item.pos.slice(0, 80) } : {}),
      ...(typeof item[language] === 'string' ? { [language]: item[language].slice(0, 6000) } : {})
    }));
  if (!validWord(word) || !meanings.length || meanings.length > 64 || meanings.some(item => item.zh.length > 6000)) {
    throw new Error('每条收藏须有长度为 1–80 个字符的单词，以及非空的中文释义。');
  }
  const canonical = favoriteWordKey({ word, language });
  const id = typeof raw.id === 'string' && raw.id.length && raw.id.length <= 180 && !raw.id.startsWith('example:')
    ? raw.id : 'local:' + (language === 'ja' ? canonical : canonical.slice(3));
  const levelPattern = language === 'ja' ? /^N[1-5]$/ : /^[ABC][12]$/;
  return {
    id, word, language, meanings, reading,
    ...(language === 'ja' && Array.isArray(raw.pitchAccents)
      ? { pitchAccents: raw.pitchAccents.filter(validPitch).slice(0, 30) } : {}),
    lookupQuery: typeof raw.lookupQuery === 'string' && raw.lookupQuery.trim() ? raw.lookupQuery.slice(0, 180) : word,
    origin: raw.origin === 'ai' ? 'ai' : 'local',
    corpus: typeof raw.corpus === 'string' ? raw.corpus.slice(0, 50) : 'favorites-import',
    phonetic: typeof raw.phonetic === 'string' ? raw.phonetic.slice(0, 160) : '',
    pos: typeof raw.pos === 'string' ? raw.pos.slice(0, 80) : '',
    levels: Array.isArray(raw.levels) ? raw.levels.filter(level => typeof level === 'string' && levelPattern.test(level)).slice(0, 6) : [],
    romaji: typeof raw.romaji === 'string' ? raw.romaji.slice(0, 160) : '',
    readings: Array.isArray(raw.readings) ? raw.readings.filter(item => typeof item === 'string').slice(0, 30) : [],
    english: Array.isArray(raw.english)
      ? raw.english.filter(item => typeof item === 'string' && item.trim()).slice(0, 100).map(item => item.slice(0, 6000)) : [],
    examples: Array.isArray(raw.examples)
      ? raw.examples.filter(item => typeof item?.[language] === 'string' && item[language] && (language === 'en' || (typeof item.zh === 'string' && item.zh) || (typeof item.en === 'string' && item.en)))
        .slice(0, 20).map(item => ({
          [language]: item[language].slice(0, 3500), zh: typeof item.zh === 'string' ? item.zh.slice(0, 3500) : '',
          ...(language === 'ja' && typeof item.en === 'string' ? { en: item.en.slice(0, 3500) } : {}),
          ...(item.source === 'tatoeba' && typeof item.sourceId === 'string' && /^\d{1,20}$/.test(item.sourceId)
            ? { source: 'tatoeba', sourceId: item.sourceId } : {}),
          ...(language === 'en' && item.source === 'wordnet' ? { source: 'wordnet' } : {})
        })) : [],
    related: Array.isArray(raw.related) ? raw.related.filter(item => typeof item?.word === 'string' && item.word)
      .slice(0, 40).map(item => ({ word: item.word.slice(0, 180), zh: typeof item.zh === 'string' ? item.zh.slice(0, 1000) : '', type: typeof item.type === 'string' ? item.type.slice(0, 30) : '' })) : []
  };
}

function folderName(value) {
  const name = value.normalize('NFKC').trim().replace(/\s+/g, ' ');
  if (!name || [...name].length > 32) throw new Error('收藏夹名称须为 1–32 个字符。');
  return name;
}

export function parseFavoriteBackup(raw, fallback) {
  if (raw?.format && (raw.format !== FORMAT || raw.version !== 1)) throw new Error('暂不支持此 JSON 收藏格式。');
  const list = Array.isArray(raw) ? raw : raw?.entries;
  if (!Array.isArray(list) || !list.length || list.length > MAX_ROWS) {
    throw new Error('JSON 需要包含 1–4,000 条收藏。');
  }
  const entries = list.map(item => savedEntry(item, fallback));
  const ids = new Set(entries.map(item => item.id));
  if (ids.size !== entries.length) throw new Error('备份中存在重复的词条编号。');
  const folders = raw.folders ?? [];
  if (!Array.isArray(folders) || folders.length > 200) throw new Error('备份中的收藏夹列表无效。');
  return { entries, folders: folders.map(folder => {
    if (typeof folder?.id !== 'string' || !folder.id || folder.id.length > 80 || typeof folder.name !== 'string'
      || !Array.isArray(folder.entryIds) || !folder.entryIds.every(id => ids.has(id))) {
      throw new Error('备份中的收藏夹或词条编号无效。');
    }
    return { id: folder.id, name: folderName(folder.name), entryIds: [...new Set(folder.entryIds)] };
  }) };
}

function parseRows(rows, fallback) {
  const entries = new Map();
  const folders = new Map();
  const clean = value => String(value ?? '').trim().replace(/^'(?=\s*[=+\-@])/, '').trim();
  const headings = rows[0]?.map(value => clean(value).normalize('NFKC').toLowerCase()) ?? [];
  const recognized = Object.fromEntries(Object.entries(columns).map(([key, aliases]) =>
    [key, headings.findIndex(value => aliases.includes(value))]));
  const hasHeader = recognized.word >= 0 && recognized.meaning >= 0;
  const indices = hasHeader ? recognized : { word: 0, meaning: 1 };
  const records = hasHeader ? rows.slice(1) : rows;
  if (!records.length || records.length > MAX_ROWS) throw new Error('表格须包含 1–4,000 条收藏。');
  for (const [index, row] of records.entries()) {
    const field = key => clean(row[indices[key]]);
    try {
      const entry = savedEntry({
        word: field('word'), language: field('language'), zh: field('meaning'),
        kind: ['例句', 'example'].includes(field('kind')) ? 'example' : 'word',
        sourceWord: field('sourceWord'), source: field('source'), sourceId: field('sourceId'),
        reading: field('reading'), phonetic: field('phonetic')
      }, fallback);
      if (!entries.has(entry.id)) entries.set(entry.id, entry);
      const folder = field('folder');
      if (!folder) continue;
      const name = folderName(folder);
      const key = name.toLowerCase();
      if (!folders.has(key)) {
        const id = name === '默认收藏夹' ? DEFAULT_FOLDER : 'file-folder-' + folders.size;
        folders.set(key, { id, name, entryIds: new Set() });
      }
      folders.get(key).entryIds.add(entry.id);
    } catch (error) {
      throw new Error(`第 ${index + (hasHeader ? 2 : 1)} 行有误。${error.message}`);
    }
  }
  if (folders.size > 200) throw new Error('一次最多导入 200 个收藏夹。');
  return { entries: [...entries.values()], folders: [...folders.values()].map(folder => ({
    ...folder, entryIds: [...folder.entryIds]
  })) };
}

function readText(bytes) {
  const view = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 2));
  if (view[0] === 0xff && view[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (view[0] === 0xfe && view[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('gb18030', { fatal: true }).decode(bytes);
  }
}

export async function readFavoritesFile(file, fallback = 'en') {
  if (!file?.size || file.size > MAX_FILE) throw new Error('请选择大小在 5 MB 以内的收藏文件。');
  const extension = file.name.split('.').pop().toLowerCase();
  const workbookFile = ['xlsx', 'xls'].includes(extension);
  if (!workbookFile && !['csv', 'tsv', 'txt', 'json'].includes(extension)) {
    throw new Error('请选择 Excel、CSV、TSV、TXT 或 JSON 文件。');
  }
  const bytes = await file.arrayBuffer();
  if (extension === 'json') {
    let payload;
    try {
      payload = JSON.parse(readText(bytes));
    } catch {
      throw new Error('无法读取 JSON，请检查文件格式。');
    }
    return parseFavoriteBackup(payload, fallback);
  }

  const { default: XLSX } = await import('./vendor/sheetjs.js');
  const options = { raw: true, sheetRows: MAX_ROWS + 2, sheets: 0 };
  let workbook;
  try {
    if (workbookFile) {
      const magic = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 2));
      if (extension === 'xlsx' ? magic[0] !== 0x50 || magic[1] !== 0x4b : magic[0] !== 0xd0 || magic[1] !== 0xcf) {
        throw new Error('Invalid Excel signature');
      }
      workbook = XLSX.read(bytes, { ...options, type: 'array' });
    } else {
      const decoded = readText(bytes);
      const delimiter = extension === 'tsv' || (extension === 'txt' && decoded.includes('\t')) ? '\t' : ',';
      workbook = XLSX.read(decoded, { ...options, type: 'string', FS: delimiter });
    }
  } catch {
    throw new Error('无法读取表格，请用 Excel 另存为 .xlsx 或 UTF-8 CSV 后再导入。');
  }
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet?.['!ref']) throw new Error('第一个工作表没有可导入的内容。');
  const range = XLSX.utils.decode_range(sheet['!fullref'] ?? sheet['!ref']);
  if (range.e.r - range.s.r > MAX_ROWS || range.e.c - range.s.c >= 64) {
    throw new Error('一次最多导入 4,000 条收藏，表格最多包含 64 列。');
  }
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '', blankrows: false });
  return parseRows(rows, fallback);
}

export function selectFavorites(snapshot, folderId) {
  if (!folderId) return snapshot;
  const folders = snapshot.folders.filter(folder => folder.id === folderId);
  const ids = new Set(folders.flatMap(folder => folder.entryIds));
  return { folders, entries: snapshot.entries.filter(entry => ids.has(entry.id)) };
}

export function favoriteTable(snapshot) {
  const byId = new Map(snapshot.entries.map(entry => [entry.id, entry]));
  const mixed = snapshot.entries.some(entry => entry.kind === 'example');
  const rows = [mixed ? ['原文', ...HEADERS.slice(1), '类型', '来源词', '例句来源', '例句编号'] : HEADERS];
  for (const folder of snapshot.folders) {
    for (const id of folder.entryIds) {
      const entry = byId.get(id);
      if (!entry) continue;
      rows.push([
        entry.word, entry.language === 'ja' ? 'ja' : 'en',
        entry.meanings.map(meaning => meaning.zh).join('；'),
        entry.reading ?? '', entry.phonetic ?? '', folder.name,
        ...(mixed ? [entry.kind === 'example' ? '例句' : '单词', entry.sourceWord ?? '', entry.source ?? '', entry.sourceId ?? ''] : [])
      ]);
    }
  }
  return rows;
}

function delimited(rows, delimiter) {
  const cell = raw => {
    const text = /^[\s\uFEFF]*[=+\-@]/.test(raw) ? "'" + raw : raw;
    return '"' + text.replace(/"/g, '""') + '"';
  };
  return '\uFEFF' + rows.map(row => row.map(cell).join(delimiter)).join('\r\n') + '\r\n';
}

export async function makeFavoritesFile(snapshot, format) {
  if (format === 'json') return new Blob([JSON.stringify({ format: FORMAT, version: 1, ...snapshot }, null, 2)],
    { type: 'application/json' });
  const rows = favoriteTable(snapshot);
  if (format === 'xlsx') {
    const { default: XLSX } = await import('./vendor/sheetjs.js');
    const workbook = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    sheet['!cols'] = [32, 8, 48, 18, 18, 24, 8, 20, 14, 14].slice(0, rows[0].length).map(wch => ({ wch }));
    XLSX.utils.book_append_sheet(workbook, sheet, '收藏');
    return new Blob([XLSX.write(workbook, { type: 'array', bookType: 'xlsx', compression: true })],
      { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  const tsv = format === 'tsv';
  return new Blob([delimited(rows, tsv ? '\t' : ',')],
    { type: tsv ? 'text/tab-separated-values;charset=utf-8' : 'text/csv;charset=utf-8' });
}
