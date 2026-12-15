import { mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readSqlite } from './index'
import { parseOpenLp, type OpenLpRows } from '../import/bibles'

const require = createRequire(import.meta.url)

describe('reading an OpenLP Bible file', () => {
  it('reads the three tables without changing the file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'openlp-'))
    const file = join(dir, 'NIV.sqlite')
    const { DatabaseSync } = require('node:sqlite')
    const db = new DatabaseSync(file)
    db.exec(`CREATE TABLE metadata (key VARCHAR(255) PRIMARY KEY, value VARCHAR(255));
      CREATE TABLE book (id INTEGER PRIMARY KEY, book_reference_id INTEGER, testament_reference_id INTEGER, name VARCHAR(50));
      CREATE TABLE verse (id INTEGER PRIMARY KEY, book_id INTEGER, chapter INTEGER, verse INTEGER, text TEXT);
      INSERT INTO metadata VALUES ('name', 'New International Version'), ('copyright', 'Biblica');
      INSERT INTO book VALUES (1, 43, 2, 'John');
      INSERT INTO verse VALUES (1, 1, 3, 16, 'For God so loved the world that he gave his one and only Son');`)
    db.close()
    try {
      const rows = readSqlite(file, {
        meta: 'SELECT key, value FROM metadata',
        books: 'SELECT id, book_reference_id, name FROM book',
        verses: 'SELECT book_id, chapter, verse, text FROM verse'
      }) as unknown as OpenLpRows
      const r = parseOpenLp(rows)
      expect(r.bundle.name).toBe('New International Version')
      expect(r.bundle.books[0].chapters[2][15]).toMatch(/^For God so loved/)
      expect(() => readSqlite(join(dir, 'missing.sqlite'), { a: 'SELECT 1' })).toThrow()
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})
