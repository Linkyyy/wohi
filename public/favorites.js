export const FAVORITES_KEY = 'lexicon.favorites.v2';
export const DEFAULT_FOLDER = 'default';
const LEGACY_KEY = 'lexicon.saved.v1';

function defaultFolder() {
  return { id: DEFAULT_FOLDER, name: '默认收藏夹', entryIds: [] };
}

function isEntry(entry) {
  return typeof entry?.id === 'string' && typeof entry.word === 'string' && Array.isArray(entry.meanings);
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

  return {
    refresh,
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
      const id = 'f-' + Array.from(crypto.getRandomValues(new Uint32Array(3)), part => part.toString(36)).join('-');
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
