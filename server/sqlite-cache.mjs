import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { normalizeQuery } from './dictionary.mjs';

const NEGATIVE_CACHE_MS = 12 * 60 * 60 * 1000;

function lookupStatements(db, table) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ${table} (
      query_key TEXT PRIMARY KEY,
      entry_json TEXT,
      saved_at INTEGER NOT NULL
    ) STRICT;
  `);
  return {
    get: db.prepare(`SELECT entry_json, saved_at FROM ${table} WHERE query_key = ?`),
    put: db.prepare(`
      INSERT INTO ${table} (query_key, entry_json, saved_at) VALUES (?, ?, ?)
      ON CONFLICT (query_key) DO UPDATE SET entry_json = excluded.entry_json, saved_at = excluded.saved_at
      WHERE excluded.entry_json IS NOT NULL OR ${table}.entry_json IS NULL
    `),
    putAlias: db.prepare(`
      INSERT INTO ${table} (query_key, entry_json, saved_at) VALUES (?, ?, ?)
      ON CONFLICT (query_key) DO UPDATE SET entry_json = excluded.entry_json, saved_at = excluded.saved_at
      WHERE ${table}.entry_json IS NULL
    `)
  };
}

export function openSqliteCache(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path, { timeout: 4000 });
  db.exec(readFileSync(new URL('../migrations/0001_wohi.sql', import.meta.url), 'utf8'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS admin_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      value TEXT NOT NULL
    ) STRICT;
  `);
  const lookups = {
    en: lookupStatements(db, 'lookups'),
    ja: lookupStatements(db, 'lookups_ja')
  };
  const readSetting = db.prepare('SELECT value FROM admin_settings WHERE id = 1');
  const writeSetting = db.prepare(`
    INSERT INTO admin_settings (id, value) VALUES (1, ?)
    ON CONFLICT (id) DO UPDATE SET value = excluded.value
  `);
  return {
    query: (sql, params = []) => db.prepare(sql).all(...params),
    settings: {
      name: 'SQLite',
      read: () => readSetting.get()?.value,
      write: value => writeSetting.run(value)
    },
    read(key, language = 'en') {
      const cached = lookups[language].get.get(key);
      if (!cached) return undefined;
      if (cached.entry_json) return JSON.parse(cached.entry_json);
      if (Date.now() - cached.saved_at < NEGATIVE_CACHE_MS) return null;
      return undefined;
    },
    write(key, entry, language = 'en') {
      const { put, putAlias } = lookups[language];
      const json = entry === null ? null : JSON.stringify(entry);
      const savedAt = Date.now();
      put.run(key, json, savedAt);
      if (entry) {
        const canonicalKey = normalizeQuery(entry.word, language);
        if (canonicalKey !== key) putAlias.run(canonicalKey, json, savedAt);
      }
    },
    close() {
      db.close();
    }
  };
}
