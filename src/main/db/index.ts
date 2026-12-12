// SQLite access. Prefers better-sqlite3; falls back to Node's built-in node:sqlite if the
// native module failed to load (e.g. ABI mismatch after an Electron upgrade), so the app
// still starts on Sunday morning.
import { createRequire } from 'node:module'
import { MIGRATIONS } from './migrations'

const require = createRequire(import.meta.url)

export type Param = string | number | null | bigint | Uint8Array
export interface Stmt {
  run(...params: Param[]): { changes: number }
  get<T = Record<string, unknown>>(...params: Param[]): T | undefined
  all<T = Record<string, unknown>>(...params: Param[]): T[]
}
export interface Db {
  driver: 'better-sqlite3' | 'node:sqlite'
  prepare(sql: string): Stmt
  exec(sql: string): void
  tx<T>(fn: () => T): T
  close(): void
}

export function openDb(file: string): Db {
  let db: Db
  try {
    const Better = require('better-sqlite3')
    const raw = new Better(file)
    const cache = new Map<string, any>()
    db = {
      driver: 'better-sqlite3',
      prepare(sql) {
        let s = cache.get(sql)
        if (!s) { s = raw.prepare(sql); cache.set(sql, s) }
        return {
          run: (...p) => s.run(...p),
          get: (...p) => s.get(...p),
          all: (...p) => s.all(...p)
        }
      },
      exec: (sql) => raw.exec(sql),
      tx: (fn) => raw.transaction(fn)(),
      close: () => raw.close()
    }
  } catch (err) {
    console.warn('[db] better-sqlite3 unavailable, using node:sqlite:', (err as Error).message)
    const { DatabaseSync } = require('node:sqlite')
    const raw = new DatabaseSync(file)
    const cache = new Map<string, any>()
    let depth = 0
    db = {
      driver: 'node:sqlite',
      prepare(sql) {
        let s = cache.get(sql)
        if (!s) { s = raw.prepare(sql); cache.set(sql, s) }
        return {
          run: (...p) => { const r = s.run(...p); return { changes: Number(r.changes) } },
          get: (...p) => s.get(...p),
          all: (...p) => s.all(...p)
        }
      },
      exec: (sql) => raw.exec(sql),
      tx(fn) {
        if (depth > 0) return fn()
        depth++
        raw.exec('BEGIN')
        try { const r = fn(); raw.exec('COMMIT'); return r } catch (e) { raw.exec('ROLLBACK'); throw e } finally { depth-- }
      },
      close: () => raw.close()
    }
  }
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA synchronous = NORMAL;')
  migrate(db)
  return db
}

function migrate(db: Db): void {
  const row = db.prepare('PRAGMA user_version').get<{ user_version: number }>()
  let version = row?.user_version ?? 0
  for (; version < MIGRATIONS.length; version++) {
    db.tx(() => {
      db.exec(MIGRATIONS[version])
      db.exec(`PRAGMA user_version = ${version + 1}`)
    })
  }
}

export const now = () => new Date().toISOString()
export const uid = () => crypto.randomUUID()
