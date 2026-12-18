import { hasChinese } from './examples.js';
import { speechKey } from './speech-key.js';

export const FAVORITES_KEY = 'lexicon.favorites.v2';
export const DEFAULT_FOLDER = 'default';
const LEGACY_KEY = 'lexicon.saved.v1';

function defaultFolder() {
  return { id: DEFAULT_FOLDER, name: '默认收藏夹', entryIds: [] };
}

function isEntry(entry) {
  return typeof entry?.id === 'string' && typeof entry.word === 'string' && Array.isArray(entry.meanings);
}

// The same sentence may occur under multiple headwords. Keep the original
// punctuation and spelling so the saved text also matches the voice catalog.
export function exampleId(language, text) {
  return `example:${language}:${speechKey(text.trim())}`;
}

export function exampleFavorite(language, example, source = {}) {
  const word = example[language].trim();
  return {
    id: exampleId(language, word), kind: 'example', language, word,
    meanings: hasChinese(example) ? [{ zh: example.zh }] : [],
    ...(source.word ? { sourceWord: source.word } : {}),
    ...(source.id ? { sourceEntryId: source.id } : {}),
    ...(source.lookupQuery ? { lookupQuery: source.lookupQuery } : {}),
    ...(example.source === 'tatoeba' && /^\d{1,20}$/.test(example.sourceId ?? '')
      ? { source: 'tatoeba', sourceId: String(example.sourceId) } : {}),
    ...(example.source === 'wordnet' ? { source: 'wordnet' } : {})
  };
}

export function favoriteWordKey(entry) {
  if (entry.kind === 'example') return exampleId(entry.language, entry.word);
  const word = entry.word.normalize('NFKC').trim().toLowerCase()
    .replace(/[‘’]/g, "'").replace(/[‐‑–—]/g, '-').replace(/\s+/g, ' ');
  return (entry.language === 'ja' ? 'ja:' : 'en:') + word;
}

// Filter the saved snapshots locally, including kana in either script.
export function filterSavedEntries(entries, query) {
  const normalize = text => text.normalize('NFKC').toLowerCase()
    .replace(/[ァ-ヶ]/g, kana => String.fromCharCode(kana.charCodeAt(0) - 0x60));
  const term = normalize(query.trim());
  if (!term) return entries;
  return entries.filter(entry => [
    entry.word, entry.reading, ...(entry.readings ?? []), entry.romaji, entry.sourceWord,
    ...entry.meanings.map(meaning => meaning.zh)
  ].some(text => typeof text === 'string' && normalize(text).includes(term)));
}

function newFolderId() {
  return 'f-' + Array.from(crypto.getRandomValues(new Uint32Array(3)), part => part.toString(36)).join('-');
}

function readJson(storage, key) {
  try {
    return JSON.parse(storage?.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function load(storage) {
  return decode(readJson(storage, FAVORITES_KEY), readJson(storage, LEGACY_KEY));
}

function decode(current, legacy) {
  if (Array.isArray(current?.folders) && Array.isArray(current.entries)) {
    const entries = new Map(current.entries.filter(isEntry).map(entry => [entry.id, entry]));
    const folders = current.folders
      .filter(folder => typeof folder?.id === 'string' && typeof folder.name === 'string' && Array.isArray(folder.entryIds))
      .map(folder => ({ ...folder, entryIds: [...new Set(folder.entryIds)].filter(id => entries.has(id)) }));
    let fallback = folders.find(folder => folder.id === DEFAULT_FOLDER);
    if (!fallback) {
      fallback = defaultFolder();
      folders.unshift(fallback);
    }
    const organized = new Set(folders.flatMap(folder => folder.entryIds));
    for (const id of entries.keys()) {
      if (!organized.has(id)) fallback.entryIds.push(id);
    }
    return { folders, entries };
  }
  const entries = new Map((Array.isArray(legacy) ? legacy.filter(isEntry) : []).map(entry => [entry.id, entry]));
  const fallback = defaultFolder();
  fallback.entryIds = [...entries.keys()];
  return { folders: [fallback], entries };
}

export function createFavorites(storage, onStorageError = () => {}, initial) {
  let library = initial ? decode(initial) : load(storage);
  let persistent = Boolean(storage);

  function refresh() {
    if (persistent) library = load(storage);
  }

  function store() {
    if (!persistent) {
      onStorageError();
      return;
    }
    try {
      storage.setItem(FAVORITES_KEY, JSON.stringify({
        folders: library.folders,
        entries: [...library.entries.values()]
      }));
    } catch {
      persistent = false;
      onStorageError();
    }
  }

  function folder(id) {
    return library.folders.find(item => item.id === id);
  }

  function validateName(raw, ownId) {
    const name = raw.normalize('NFKC').trim().replace(/\s+/g, ' ');
    if (!name || [...name].length > 32) throw new Error('请输入 1–32 个字符的收藏夹名称。');
    if (library.folders.some(item => item.id !== ownId && item.name.toLowerCase() === name.toLowerCase())) {
      throw new Error('已有同名收藏夹。');
    }
    return name;
  }

  function setMembership(entry, folderIds, query) {
    const selected = new Set(folderIds);
    if ([...selected].some(id => !folder(id))) throw new Error('收藏夹已更新，请重新选择。');
    for (const item of library.folders) {
      const contains = item.entryIds.includes(entry.id);
      if (selected.has(item.id) && !contains) item.entryIds.unshift(entry.id);
      if (!selected.has(item.id) && contains) item.entryIds = item.entryIds.filter(id => id !== entry.id);
    }
    if (selected.size) {
      library.entries.set(entry.id, { ...entry, lookupQuery: entry.lookupQuery || query || entry.word });
    } else {
      library.entries.delete(entry.id);
    }
    store();
  }

  function memberships(id) {
    return library.folders.filter(item => item.entryIds.includes(id)).map(item => item.id);
  }

  function merge(snapshot, targetId) {
    refresh();
    const folders = library.folders.map(item => ({ ...item, entryIds: [...item.entryIds] }));
    const entries = new Map(library.entries);
    const byWord = new Map([...entries.values()].map(entry => [favoriteWordKey(entry), entry.id]));
    const mapped = new Map();
    const target = targetId ? folders.find(item => item.id === targetId) : null;
    if (targetId && !target) throw new Error('目标收藏夹已更新，请重新选择。');
    for (const entry of snapshot.entries) {
      const key = favoriteWordKey(entry);
      let id = byWord.get(key);
      if (!id) {
        id = entries.has(entry.id) ? 'import:' + newFolderId() : entry.id;
        entries.set(id, { ...entry, id });
        byWord.set(key, id);
      }
      mapped.set(entry.id, id);
    }
    const added = entries.size - library.entries.size;

    function place(folder, ids) {
      folder.entryIds = [...new Set([...ids, ...folder.entryIds])];
    }

    if (target) {
      place(target, mapped.values());
    } else {
      const assigned = new Set();
      for (const source of snapshot.folders) {
        const name = source.name.normalize('NFKC').trim().replace(/\s+/g, ' ');
        if (!name || [...name].length > 32) throw new Error('文件中的收藏夹名称须为 1–32 个字符。');
        let destination = folders.find(item => item.id === source.id)
          ?? folders.find(item => item.name.toLowerCase() === name.toLowerCase());
        if (!destination) {
          destination = { id: newFolderId(), name, entryIds: [] };
          folders.push(destination);
        }
        const ids = source.entryIds.map(id => {
          if (!mapped.has(id)) throw new Error('文件的收藏夹包含不存在的词条。');
          assigned.add(id);
          return mapped.get(id);
        });
        place(destination, ids);
      }
      const unassigned = [...mapped].filter(([id]) => !assigned.has(id)).map(([, id]) => id);
      place(folders.find(item => item.id === DEFAULT_FOLDER), unassigned);
    }
    library = { folders, entries };
    store();
    return { added, imported: new Set(mapped.values()).size };
  }

  return {
    refresh,
    merge,
    snapshot: () => ({ folders: library.folders, entries: [...library.entries.values()] }),
    folders: () => library.folders,
    folder,
    entries: id => (folder(id)?.entryIds ?? []).map(entryId => library.entries.get(entryId)).filter(Boolean),
    entry: id => library.entries.get(id),
    count: () => library.entries.size,
    memberships,
    createFolder(raw) {
      refresh();
      const name = validateName(raw);
      const id = newFolderId();
      library.folders.push({ id, name, entryIds: [] });
      store();
      return id;
    },
    renameFolder(id, raw) {
      refresh();
      const item = folder(id);
      if (!item) throw new Error('找不到这个收藏夹。');
      item.name = validateName(raw, id);
      store();
    },
    deleteFolder(id) {
      refresh();
      const item = folder(id);
      if (!item || id === DEFAULT_FOLDER) return;
      library.folders = library.folders.filter(candidate => candidate.id !== id);
      const organized = new Set(library.folders.flatMap(candidate => candidate.entryIds));
      const moved = item.entryIds.filter(entryId => !organized.has(entryId));
      folder(DEFAULT_FOLDER).entryIds.unshift(...moved);
      store();
    },
    save(entry, folderIds, query) {
      refresh();
      setMembership(entry, folderIds, query);
    },
    removeFromFolder(entryId, folderId) {
      refresh();
      const entry = library.entries.get(entryId);
      if (entry) setMembership(entry, memberships(entryId).filter(id => id !== folderId), entry.lookupQuery);
    }
  };
}
