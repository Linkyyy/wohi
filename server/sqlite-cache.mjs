import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { normalizeQuery } from './dictionary.mjs';

const NEGATIVE_CACHE_MS = 12 * 60 * 60 * 1000;

export function openSqliteCache(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path, { timeout: 4000 });
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS lookups (
      query_key TEXT PRIMARY KEY,
      entry_json TEXT,
      saved_at INTEGER NOT NULL
    ) STRICT;
  `);
  const get = db.prepare('SELECT entry_json, saved_at FROM lookups WHERE query_key = ?');
  const put = db.prepare(`
    INSERT INTO lookups (query_key, entry_json, saved_at) VALUES (?, ?, ?)
    ON CONFLICT (query_key) DO UPDATE SET entry_json = excluded.entry_json, saved_at = excluded.saved_at
    WHERE excluded.entry_json IS NOT NULL OR lookups.entry_json IS NULL
  `);
  const putAlias = db.prepare(`
    INSERT INTO lookups (query_key, entry_json, saved_at) VALUES (?, ?, ?)
    ON CONFLICT (query_key) DO UPDATE SET entry_json = excluded.entry_json, saved_at = excluded.saved_at
    WHERE lookups.entry_json IS NULL
  `);
  return {
    read(key) {
      const cached = get.get(key);
      if (!cached) return undefined;
      if (cached.entry_json) return JSON.parse(cached.entry_json);
      if (Date.now() - cached.saved_at < NEGATIVE_CACHE_MS) return null;
      return undefined;
    },
    write(key, entry) {
      const json = entry === null ? null : JSON.stringify(entry);
      const savedAt = Date.now();
      put.run(key, json, savedAt);
      if (entry) {
        const canonicalKey = normalizeQuery(entry.word);
        if (canonicalKey !== key) putAlias.run(canonicalKey, json, savedAt);
      }
    },
    close() {
      db.close();
    }
  };
}
