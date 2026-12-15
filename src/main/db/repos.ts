// Data layer. The only code that touches SQL. Electron-free so it can be unit-tested.
import { BOOKS, bookName } from '@shared/books'
import { checkVerseOrder } from '@shared/slides'
import { BUILTIN_THEMES, DEFAULT_THEME } from '@shared/theme'
import { formatRef, type ScriptureRef } from '@shared/verse-detect/parse'
import { normalizeDetectMode, type DetectionHistoryRow } from '@shared/verse-detect/approval'
import type {
  SongSearchField,
  BibleInfo, CustomSlideSet, Detection, Service, ServiceItem, ServiceSummary, Settings, ShownHistoryRow, Song, SongInput,
  SongSummary, Theme, ThemeData, VerseRange, VerseText
} from '@shared/types'
import { Db, now, uid } from './index'

/** How many passages the Bible tab's "Read" list keeps. */
const SHOWN_HISTORY_MAX = 500

export class UserError extends Error {
  constructor(message: string, public examples?: string[]) { super(message) }
}

export const DEFAULT_SETTINGS: Settings = {
  globalThemeId: null,
  themeLevel: 'song',
  displayId: null,
  unblankOnGoLive: true,
  wrap: 'stop',
  bibleLayout: 'verse-per-slide',
  showVerseNumbers: true,
  defaultBibleId: null,
  secondBibleId: null,
  dualLanguage: true,
  scriptureThemeId: null,
  pictureFit: 'whole',
  themeDefaultsVersion: 0,
  bundledInstalled: [],
  bibleDefaultsVersion: 0,
  esvKeySet: false,
  apiBible: { keySet: false, chosen: [] },
  ccliLicence: '',
  lan: { enabled: true, port: 4316, pin: '' },
  obs: { themeId: null, transparent: true, switchOnLive: false, host: '127.0.0.1', port: 4455, scene: '', switchFor: 'bible', passwordSet: false },
  alert: { color: '#ffffff', background: '#b3261e', size: 44, seconds: 12, position: 'bottom', scroll: false },
  mediaAutoplay: true,
  firstRunDone: false,
  customTags: [],
  detect: {
    engine: 'local', model: 'base', language: 'auto', mode: 'auto-preview', threshold: 0.7,
    bibleEn: null, bibleFr: null, micDeviceId: null, micBoost: 1, cleanNoise: false, deepgramKeySet: false
  }
}

/** FTS5 query from free text: every word must match (prefix), quotes escaped. */
function ftsQuery(q: string, columns?: string[], any = false): string | null {
  const words = q.normalize('NFC').split(/[^\p{L}\p{N}']+/u).filter((w) => w.length > 0)
  if (!words.length) return null
  const body = words.map((w) => `"${w.replace(/"/g, '""')}"*`).join(any ? ' OR ' : ' ')
  return columns ? `{${columns.join(' ')}} : (${body})` : body
}

export interface BibleBundle {
  name: string; abbreviation: string; language: 'en' | 'fr' | 'other'; copyright: string
  books: { ref: number; name: string; chapters: string[][] }[]
}

export function createRepos(db: Db) {
  // ---------------- settings ----------------
  const settings = {
    get(): Settings {
      const rows = db.prepare('SELECT key, value FROM settings').all<{ key: string; value: string }>()
      const s: any = structuredClone(DEFAULT_SETTINGS)
      for (const r of rows) {
        const v = JSON.parse(r.value)
        s[r.key] = v && typeof v === 'object' && !Array.isArray(v) && s[r.key] && typeof s[r.key] === 'object' ? { ...s[r.key], ...v } : v
      }
      // a saved "auto-live" (removed) becomes "auto-preview": detection never goes live by itself
      s.detect.mode = normalizeDetectMode(s.detect.mode)
      return s
    },
    set(patch: Partial<Settings>): Settings {
      const cur = settings.get() as any
      db.tx(() => {
        for (const [k, v] of Object.entries(patch)) {
          const merged = v && typeof v === 'object' && !Array.isArray(v) && cur[k] && typeof cur[k] === 'object' ? { ...cur[k], ...v } : v
          db.prepare('INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, JSON.stringify(merged))
        }
      })
      return settings.get()
    }
  }

  // ---------------- themes ----------------
  const rowToTheme = (r: any): Theme => ({ id: r.id, name: r.name, data: { ...DEFAULT_THEME, ...JSON.parse(r.data) }, isBuiltin: !!r.is_builtin })
  const themes = {
    list: (): Theme[] => db.prepare('SELECT * FROM themes ORDER BY name COLLATE NOCASE').all().map(rowToTheme),
    get: (id: string | null): Theme | null => {
      if (!id) return null
      const r = db.prepare('SELECT * FROM themes WHERE id = ?').get(id)
      return r ? rowToTheme(r) : null
    },
    save(t: { id?: string; name: string; data: ThemeData }): Theme {
      const name = t.name.trim()
      if (!name) throw new UserError('Give the theme a name.')
      const clash = db.prepare('SELECT id FROM themes WHERE name = ? COLLATE NOCASE AND id != ?').get<{ id: string }>(name, t.id ?? '')
      if (clash) throw new UserError(`A theme called "${name}" already exists.`)
      const id = t.id ?? uid()
      const ts = now()
      db.prepare(`INSERT INTO themes(id, name, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET name = excluded.name, data = excluded.data, updated_at = excluded.updated_at`).run(id, name, JSON.stringify(t.data), ts, ts)
      return themes.get(id)!
    },
    delete(id: string): void {
      if (settings.get().globalThemeId === id) throw new UserError('This is the default theme. Choose another default before deleting it.')
      db.prepare('DELETE FROM themes WHERE id = ?').run(id)
    },
    ensureBuiltins(): void {
      const count = db.prepare('SELECT COUNT(*) AS n FROM themes').get<{ n: number }>()!.n
      if (count > 0) return
      const ts = now()
      let firstId: string | null = null
      db.tx(() => {
        for (const t of BUILTIN_THEMES) {
          const id = uid()
          firstId ??= id
          db.prepare('INSERT INTO themes(id, name, data, is_builtin, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)').run(id, t.name, JSON.stringify(t.data), ts, ts)
        }
      })
      if (!settings.get().globalThemeId) settings.set({ globalThemeId: firstId })
    }
  }

  // ---------------- songs ----------------
  const songAuthors = (songId: string): string[] =>
    db.prepare('SELECT a.display_name AS n FROM song_authors sa JOIN authors a ON a.id = sa.author_id WHERE sa.song_id = ? ORDER BY sa.position')
      .all<{ n: string }>(songId).map((r) => r.n)

  const rowToSong = (r: any): Song => ({
    id: r.id, title: r.title, alternateTitle: r.alternate_title, verses: JSON.parse(r.verses), verseOrder: r.verse_order,
    authors: songAuthors(r.id), copyright: r.copyright, ccliNumber: r.ccli_number, comments: r.comments,
    themeId: r.theme_id, createdAt: r.created_at, updatedAt: r.updated_at, audioPath: r.audio_path ?? null,
    topics: db.prepare('SELECT t.name AS n FROM song_topics st JOIN topics t ON t.id = st.topic_id WHERE st.song_id = ? ORDER BY t.name').all<{ n: string }>(r.id).map((x) => x.n),
    ...(() => {
      const b = db.prepare('SELECT b.name, sb.entry FROM song_songbooks sb JOIN songbooks b ON b.id = sb.songbook_id WHERE sb.song_id = ? LIMIT 1').get<{ name: string; entry: string }>(r.id)
      return { songbook: b?.name ?? '', songbookEntry: b?.entry ?? '' }
    })()
  })

  const toSummary = (r: any): SongSummary => {
    const verses = JSON.parse(r.verses) as { text: string }[]
    return { id: r.id, title: r.title, alternateTitle: r.alternate_title, authors: songAuthors(r.id).join(', '), firstLine: (verses[0]?.text ?? '').split('\n')[0] }
  }

  const songs = {
    get(id: string): Song {
      const r = db.prepare('SELECT * FROM songs WHERE id = ?').get(id)
      if (!r) throw new UserError('That song no longer exists.')
      return rowToSong(r)
    },
    search(q: string, field: SongSearchField = 'all', limit = 300): SongSummary[] {
      const like = `%${q.trim().replace(/[%_\\]/g, '\\$&')}%`
      if (q.trim()) {
        const byJoin: Partial<Record<SongSearchField, string>> = {
          topic: "SELECT DISTINCT s.* FROM songs s JOIN song_topics st ON st.song_id = s.id JOIN topics t ON t.id = st.topic_id WHERE t.name LIKE ? ESCAPE '\\'",
          songbook: "SELECT DISTINCT s.* FROM songs s JOIN song_songbooks sb ON sb.song_id = s.id JOIN songbooks b ON b.id = sb.songbook_id WHERE (b.name || ' ' || sb.entry) LIKE ? ESCAPE '\\'",
          copyright: "SELECT * FROM songs WHERE copyright LIKE ? ESCAPE '\\'",
          ccli: "SELECT * FROM songs WHERE ccli_number LIKE ? ESCAPE '\\'",
          theme: "SELECT s.* FROM songs s JOIN themes t ON t.id = s.theme_id WHERE t.name LIKE ? ESCAPE '\\'"
        }
        const sql = byJoin[field]
        if (sql) return db.prepare(`${sql} ORDER BY title COLLATE NOCASE LIMIT ?`).all(like, limit).map(toSummary)
      }
      const cols = field === 'title' ? ['title', 'alternate_title'] : field === 'lyrics' ? ['lyrics'] : field === 'author' ? ['authors'] : undefined
      const fq = ftsQuery(q, cols)
      if (!fq) return db.prepare('SELECT * FROM songs ORDER BY title COLLATE NOCASE LIMIT ?').all(limit).map(toSummary)
      return db.prepare(`SELECT s.* FROM songs_fts f JOIN songs s ON s.id = f.song_id WHERE songs_fts MATCH ? ORDER BY bm25(songs_fts, 0, 10, 8, 1, 3) LIMIT ?`)
        .all(fq, limit).map(toSummary)
    },
    save(input: SongInput): Song {
      const title = input.title.trim()
      if (!title) throw new UserError('Every song needs a title.')
      if (!input.verses.length || input.verses.every((v) => !v.text.trim())) throw new UserError('Add at least one verse with words in it.')
      const check = checkVerseOrder(input.verses, input.verseOrder)
      if (check.errors.length) throw new UserError(check.errors[0])
      const id = input.id ?? uid()
      const ts = now()
      db.tx(() => {
        db.prepare(`INSERT INTO songs(id, title, alternate_title, verses, verse_order, copyright, ccli_number, comments, theme_id, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET title=excluded.title, alternate_title=excluded.alternate_title, verses=excluded.verses,
            verse_order=excluded.verse_order, copyright=excluded.copyright, ccli_number=excluded.ccli_number,
            comments=excluded.comments, theme_id=excluded.theme_id, updated_at=excluded.updated_at`)
          .run(id, title, input.alternateTitle.trim(), JSON.stringify(input.verses), input.verseOrder.trim(), input.copyright.trim(),
            input.ccliNumber.trim(), input.comments, input.themeId, ts, ts)
        db.prepare('DELETE FROM song_authors WHERE song_id = ?').run(id)
        input.authors.map((a) => a.trim()).filter(Boolean).forEach((name, i) => {
          let a = db.prepare('SELECT id FROM authors WHERE display_name = ? COLLATE NOCASE').get<{ id: string }>(name)
          if (!a) { a = { id: uid() }; db.prepare('INSERT INTO authors(id, display_name) VALUES (?, ?)').run(a.id, name) }
          db.prepare('INSERT OR IGNORE INTO song_authors(song_id, author_id, position) VALUES (?, ?, ?)').run(id, a.id, i)
        })
        db.prepare('UPDATE songs SET audio_path = ? WHERE id = ?').run(input.audioPath ?? null, id)
        db.prepare('DELETE FROM song_topics WHERE song_id = ?').run(id)
        for (const name of new Set((input.topics ?? []).map((t) => t.trim()).filter(Boolean))) {
          let t = db.prepare('SELECT id FROM topics WHERE name = ? COLLATE NOCASE').get<{ id: string }>(name)
          if (!t) { t = { id: uid() }; db.prepare('INSERT INTO topics(id, name) VALUES (?, ?)').run(t.id, name) }
          db.prepare('INSERT OR IGNORE INTO song_topics(song_id, topic_id) VALUES (?, ?)').run(id, t.id)
        }
        db.prepare('DELETE FROM song_songbooks WHERE song_id = ?').run(id)
        const bookName = (input.songbook ?? '').trim()
        if (bookName) {
          let b = db.prepare('SELECT id FROM songbooks WHERE name = ? COLLATE NOCASE').get<{ id: string }>(bookName)
          if (!b) { b = { id: uid() }; db.prepare('INSERT INTO songbooks(id, name) VALUES (?, ?)').run(b.id, bookName) }
          db.prepare('INSERT INTO song_songbooks(song_id, songbook_id, entry) VALUES (?, ?, ?)').run(id, b.id, (input.songbookEntry ?? '').trim())
        }
        db.prepare('DELETE FROM songs_fts WHERE song_id = ?').run(id)
        db.prepare('INSERT INTO songs_fts(song_id, title, alternate_title, lyrics, authors) VALUES (?, ?, ?, ?, ?)')
          .run(id, title, input.alternateTitle, input.verses.map((v) => v.text).join('\n'), input.authors.join(' '))
      })
      return songs.get(id)
    },
    delete(ids: string[]): void {
      db.tx(() => ids.forEach((id) => {
        db.prepare('DELETE FROM songs WHERE id = ?').run(id)
        db.prepare('DELETE FROM songs_fts WHERE song_id = ?').run(id)
      }))
    },
    clone(id: string): Song {
      const s = songs.get(id)
      return songs.save({ ...s, id: undefined, title: `${s.title} <copy>` })
    },
    count: (): number => db.prepare('SELECT COUNT(*) AS n FROM songs').get<{ n: number }>()!.n,
    exists: (title: string): boolean => !!db.prepare('SELECT 1 FROM songs WHERE title = ? COLLATE NOCASE').get(title.trim()),
    /** authors / topics / songbooks with how many songs use each (S05) */
    maint(kind: 'author' | 'topic' | 'songbook') {
      const q = {
        author: 'SELECT a.id, a.display_name AS name, COUNT(sa.song_id) AS uses FROM authors a LEFT JOIN song_authors sa ON sa.author_id = a.id GROUP BY a.id ORDER BY name COLLATE NOCASE',
        topic: 'SELECT t.id, t.name, COUNT(st.song_id) AS uses FROM topics t LEFT JOIN song_topics st ON st.topic_id = t.id GROUP BY t.id ORDER BY name COLLATE NOCASE',
        songbook: 'SELECT b.id, b.name, COUNT(sb.song_id) AS uses FROM songbooks b LEFT JOIN song_songbooks sb ON sb.songbook_id = b.id GROUP BY b.id ORDER BY name COLLATE NOCASE'
      }[kind]
      return db.prepare(q).all<{ id: string; name: string; uses: number }>().map((r) => ({ ...r, uses: Number(r.uses) }))
    },
    maintRename(kind: 'author' | 'topic' | 'songbook', id: string, name: string): void {
      const n = name.trim()
      if (!n) throw new UserError('The name cannot be empty.')
      const [table, col] = kind === 'author' ? ['authors', 'display_name'] : kind === 'topic' ? ['topics', 'name'] : ['songbooks', 'name']
      if (db.prepare(`SELECT 1 FROM ${table} WHERE ${col} = ? COLLATE NOCASE AND id != ?`).get(n, id)) throw new UserError(`"${n}" already exists.`)
      db.tx(() => {
        db.prepare(`UPDATE ${table} SET ${col} = ? WHERE id = ?`).run(n, id)
        if (kind === 'author') {
          // keep author search in step
          for (const r of db.prepare('SELECT song_id FROM song_authors WHERE author_id = ?').all<{ song_id: string }>(id)) {
            const names = songAuthors(r.song_id).join(' ')
            db.prepare('UPDATE songs_fts SET authors = ? WHERE song_id = ?').run(names, r.song_id)
          }
        }
      })
    },
    maintDelete(kind: 'author' | 'topic' | 'songbook', id: string): void {
      const [table, link, col] = kind === 'author' ? ['authors', 'song_authors', 'author_id'] : kind === 'topic' ? ['topics', 'song_topics', 'topic_id'] : ['songbooks', 'song_songbooks', 'songbook_id']
      const n = db.prepare(`SELECT COUNT(*) AS n FROM ${link} WHERE ${col} = ?`).get<{ n: number }>(id)!.n
      if (Number(n) > 0) throw new UserError(`It is still used by ${n} song${Number(n) === 1 ? '' : 's'}. Remove it from those songs first.`)
      db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id)
    },
    names: () => ({
      authors: db.prepare('SELECT display_name AS n FROM authors ORDER BY n COLLATE NOCASE').all<{ n: string }>().map((r) => r.n),
      topics: db.prepare('SELECT name AS n FROM topics ORDER BY n COLLATE NOCASE').all<{ n: string }>().map((r) => r.n),
      songbooks: db.prepare('SELECT name AS n FROM songbooks ORDER BY n COLLATE NOCASE').all<{ n: string }>().map((r) => r.n)
    }),
    logUsage(songId: string, title: string): void {
      db.prepare('INSERT INTO song_usage(id, song_id, title, used_at) VALUES (?, ?, ?, ?)').run(uid(), songId, title, now())
    }
  }

  // ---------------- bibles ----------------
  const rowToBible = (r: any): BibleInfo => ({ id: r.id, name: r.name, abbreviation: r.abbreviation, language: r.language, copyright: r.copyright })
  const bibles = {
    list: (): BibleInfo[] => db.prepare('SELECT * FROM bibles ORDER BY name COLLATE NOCASE').all().map(rowToBible),
    get(id: string): BibleInfo {
      const r = db.prepare('SELECT * FROM bibles WHERE id = ?').get(id)
      if (!r) throw new UserError('That Bible is not installed.')
      return rowToBible(r)
    },
    importBundle(b: BibleBundle, onProgress?: (pct: number) => void): BibleInfo {
      const exists = db.prepare('SELECT id FROM bibles WHERE name = ? COLLATE NOCASE').get(b.name)
      if (exists) throw new UserError(`A Bible called "${b.name}" is already installed.`)
      if (!b.books?.length) throw new UserError('No books were found in that file.')
      const id = uid()
      db.tx(() => {
        db.prepare('INSERT INTO bibles(id, name, abbreviation, language, copyright, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(id, b.name, b.abbreviation, b.language, b.copyright, now())
        const insBook = db.prepare('INSERT INTO bible_books(bible_id, book_ref, name, chapters) VALUES (?, ?, ?, ?)')
        const insVerse = db.prepare('INSERT OR REPLACE INTO bible_verses(bible_id, book_ref, chapter, verse, text) VALUES (?, ?, ?, ?, ?)')
        const insFts = db.prepare('INSERT INTO bible_fts(text, bible_id, book_ref, chapter, verse) VALUES (?, ?, ?, ?, ?)')
        b.books.forEach((book, bi) => {
          if (book.ref < 1 || book.ref > 66) return
          insBook.run(id, book.ref, book.name || bookName(book.ref, b.language), book.chapters.length)
          book.chapters.forEach((verses, ci) => verses.forEach((text, vi) => {
            if (!text) return
            insVerse.run(id, book.ref, ci + 1, vi + 1, text)
            insFts.run(text, id, book.ref, ci + 1, vi + 1)
          }))
          onProgress?.(Math.round(((bi + 1) / b.books.length) * 100))
        })
      })
      return bibles.get(id)
    },
    delete(id: string): void {
      db.tx(() => {
        db.prepare('DELETE FROM bible_fts WHERE bible_id = ?').run(id)
        db.prepare('DELETE FROM bibles WHERE id = ?').run(id)
      })
    },
    update(id: string, meta: { name: string; abbreviation: string; language: 'en' | 'fr' | 'other'; copyright: string }): BibleInfo {
      const name = meta.name.trim()
      if (!name || !meta.abbreviation.trim()) throw new UserError('The Bible needs a name and a short name.')
      if (db.prepare('SELECT 1 FROM bibles WHERE name = ? COLLATE NOCASE AND id != ?').get(name, id)) throw new UserError(`A Bible called "${name}" is already installed.`)
      db.prepare('UPDATE bibles SET name = ?, abbreviation = ?, language = ?, copyright = ? WHERE id = ?').run(name, meta.abbreviation.trim().toUpperCase(), meta.language, meta.copyright.trim(), id)
      return bibles.get(id)
    },
    verseCount: (id: string, book: number, chapter: number): number =>
      db.prepare('SELECT MAX(verse) AS n FROM bible_verses WHERE bible_id = ? AND book_ref = ? AND chapter = ?').get<{ n: number | null }>(id, book, chapter)?.n ?? 0,
    /** Verses for a reference; whole chapter when no verse given. Throws a friendly error if out of range. */
    lookup(id: string, ref: ScriptureRef, secondId?: string | null): VerseRange {
      const bible = bibles.get(id)
      const max = bibles.verseCount(id, ref.book, ref.chapter)
      if (!max) throw new UserError(`${bookName(ref.book, bible.language)} ${ref.chapter} is not in ${bible.abbreviation}.`)
      const from = ref.verseFrom ?? 1
      const to = Math.min(ref.verseTo ?? (ref.verseFrom ?? max), max)
      if (from > max) throw new UserError(`${bookName(ref.book, bible.language)} ${ref.chapter} only has ${max} verses.`)
      const fetch = (bid: string) => db.prepare('SELECT book_ref AS book, chapter, verse, text FROM bible_verses WHERE bible_id = ? AND book_ref = ? AND chapter = ? AND verse BETWEEN ? AND ? ORDER BY verse')
        .all<VerseText>(bid, ref.book, ref.chapter, from, to)
      const fixed: ScriptureRef = { ...ref, verseFrom: from, verseTo: to !== from ? to : undefined }
      const range: VerseRange = { bible, ref: fixed, label: formatRef(fixed, bible.language), verses: fetch(id) }
      if (secondId && secondId !== id) {
        try { range.second = { bible: bibles.get(secondId), verses: fetch(secondId) } } catch { /* second Bible removed: show single */ }
      }
      return range
    },
    searchText(id: string, q: string, mode: 'all' | 'any' = 'all', limit = 200): { ref: ScriptureRef; label: string; text: string }[] {
      const fq = ftsQuery(q, ['text'], mode === 'any')
      if (!fq) return []
      const bible = bibles.get(id)
      return db.prepare('SELECT text, book_ref, chapter, verse FROM bible_fts WHERE bible_fts MATCH ? AND bible_id = ? ORDER BY book_ref, chapter, verse LIMIT ?')
        .all<any>(fq, id, limit)
        .map((r) => {
          const ref = { book: Number(r.book_ref), chapter: Number(r.chapter), verseFrom: Number(r.verse) }
          return { ref, label: formatRef(ref, bible.language), text: r.text }
        })
    },
    chapterCount: (id: string, book: number): number =>
      db.prepare('SELECT chapters FROM bible_books WHERE bible_id = ? AND book_ref = ?').get<{ chapters: number }>(id, book)?.chapters ?? BOOKS[book - 1]?.chapters ?? 0
  }

  // ---------------- custom slides ----------------
  const rowToCustom = (r: any): CustomSlideSet => ({ id: r.id, title: r.title, slides: JSON.parse(r.slides), credits: r.credits, themeId: r.theme_id })
  const custom = {
    list: (q = ''): CustomSlideSet[] =>
      db.prepare("SELECT * FROM custom_slides WHERE title LIKE ? ESCAPE '\\' ORDER BY title COLLATE NOCASE").all(`%${q.replace(/[%_\\]/g, '\\$&')}%`).map(rowToCustom),
    get(id: string): CustomSlideSet {
      const r = db.prepare('SELECT * FROM custom_slides WHERE id = ?').get(id)
      if (!r) throw new UserError('Those slides no longer exist.')
      return rowToCustom(r)
    },
    save(c: Omit<CustomSlideSet, 'id'> & { id?: string }): CustomSlideSet {
      if (!c.title.trim()) throw new UserError('Give the slides a title.')
      const slides = c.slides.map((s) => s.trim()).filter(Boolean)
      if (!slides.length) throw new UserError('Add at least one slide.')
      const id = c.id ?? uid()
      const ts = now()
      db.prepare(`INSERT INTO custom_slides(id, title, slides, credits, theme_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET title=excluded.title, slides=excluded.slides, credits=excluded.credits, theme_id=excluded.theme_id, updated_at=excluded.updated_at`)
        .run(id, c.title.trim(), JSON.stringify(slides), c.credits.trim(), c.themeId, ts, ts)
      return custom.get(id)
    },
    delete: (ids: string[]) => db.tx(() => ids.forEach((id) => db.prepare('DELETE FROM custom_slides WHERE id = ?').run(id)))
  }

  // ---------------- services ----------------
  const services = {
    list: (): ServiceSummary[] =>
      db.prepare(`SELECT s.id, s.name, s.service_date, s.updated_at, (SELECT COUNT(*) FROM service_items i WHERE i.service_id = s.id) AS n
        FROM services s ORDER BY s.updated_at DESC LIMIT 100`).all<any>()
        .map((r) => ({ id: r.id, name: r.name, serviceDate: r.service_date, updatedAt: r.updated_at, itemCount: Number(r.n) })),
    get(id: string): Service {
      const s = db.prepare('SELECT * FROM services WHERE id = ?').get<any>(id)
      if (!s) throw new UserError('That service no longer exists.')
      const items = db.prepare('SELECT * FROM service_items WHERE service_id = ? ORDER BY position').all<any>(id).map((r): ServiceItem => ({
        id: r.id, kind: r.kind, refId: r.ref_id, title: r.title, notes: r.notes, themeId: r.theme_id, payload: JSON.parse(r.payload)
      }))
      return { id: s.id, name: s.name, serviceDate: s.service_date, themeId: s.theme_id, items }
    },
    save(svc: Service): Service {
      const name = svc.name.trim() || 'Untitled service'
      const ts = now()
      db.tx(() => {
        db.prepare(`INSERT INTO services(id, name, service_date, theme_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET name=excluded.name, service_date=excluded.service_date, theme_id=excluded.theme_id, updated_at=excluded.updated_at`)
          .run(svc.id, name, svc.serviceDate, svc.themeId, ts, ts)
        db.prepare('DELETE FROM service_items WHERE service_id = ?').run(svc.id)
        const ins = db.prepare('INSERT INTO service_items(id, service_id, position, kind, ref_id, title, notes, theme_id, payload) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        svc.items.forEach((it, i) => ins.run(it.id, svc.id, i, it.kind, it.refId, it.title, it.notes, it.themeId, JSON.stringify(it.payload)))
      })
      return services.get(svc.id)
    },
    delete: (id: string) => db.prepare('DELETE FROM services WHERE id = ?').run(id)
  }

  // ---------------- alerts & detections ----------------
  const alerts = {
    list: () => db.prepare('SELECT id, text FROM saved_alerts ORDER BY created_at').all<{ id: string; text: string }>(),
    save: (text: string) => {
      if (!text.trim()) throw new UserError('Type the alert first.')
      const id = uid()
      db.prepare('INSERT INTO saved_alerts(id, text, created_at) VALUES (?, ?, ?)').run(id, text.trim(), now())
      return { id, text: text.trim() }
    },
    delete: (id: string) => db.prepare('DELETE FROM saved_alerts WHERE id = ?').run(id)
  }
  const detections = {
    log(d: Detection, serviceId: string | null): void {
      db.prepare(`INSERT OR IGNORE INTO detections(id, service_id, spoken_text, language, book_ref, chapter, verse_from, verse_to, confidence, detected_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(d.id, serviceId, d.phrase, d.language, d.book, d.chapter, d.verseFrom ?? null, d.verseTo ?? null, d.confidence, new Date(d.at).toISOString())
    },
    setAction: (id: string, action: 'previewed' | 'live' | 'added' | 'dismissed') =>
      db.prepare('UPDATE detections SET action = ? WHERE id = ?').run(action, id),
    /** Newest first, for the history panel. */
    recent(limit = 100): DetectionHistoryRow[] {
      const n = Math.max(1, Math.min(500, Math.floor(Number(limit) || 100)))
      return db.prepare(`SELECT id, service_id AS serviceId, spoken_text AS phrase, language, book_ref AS book, chapter,
          verse_from AS verseFrom, verse_to AS verseTo, confidence, action, detected_at AS detectedAt
        FROM detections ORDER BY detected_at DESC, rowid DESC LIMIT ?`)
        .all<DetectionHistoryRow & { verseFrom: number | null; verseTo: number | null }>(n)
        .map(({ verseFrom, verseTo, ...r }) => ({
          ...r, book: Number(r.book), chapter: Number(r.chapter), confidence: Number(r.confidence),
          ...(verseFrom != null ? { verseFrom: Number(verseFrom) } : {}), ...(verseTo != null ? { verseTo: Number(verseTo) } : {})
        }))
    }
  }

  // ---------------- scripture that went live (read again later) ----------------
  const shown = {
    /** Records a Bible passage that went live. The same passage read again moves to the top. */
    log(item: ServiceItem, at: Date = new Date()): void {
      if (item.kind !== 'bible' || !item.payload.slides.length) return
      // online text (ESV) is not kept: Crossway allows only a small cache. Keep the reference
      // and read the passage again when it is shown again.
      const kept: ServiceItem = item.payload.online ? { ...item, payload: { ...item.payload, slides: [] } } : item
      db.tx(() => {
        db.prepare('DELETE FROM shown_history WHERE title = ?').run(item.title)
        db.prepare('INSERT INTO shown_history(id, title, item, shown_at) VALUES (?, ?, ?, ?)').run(uid(), item.title, JSON.stringify(kept), at.toISOString())
        // keep the newest SHOWN_HISTORY_MAX
        db.prepare('DELETE FROM shown_history WHERE id NOT IN (SELECT id FROM shown_history ORDER BY shown_at DESC, rowid DESC LIMIT ?)').run(SHOWN_HISTORY_MAX)
      })
    },
    /** Newest first. */
    recent(limit = 200): ShownHistoryRow[] {
      const n = Math.max(1, Math.min(SHOWN_HISTORY_MAX, Math.floor(Number(limit) || 200)))
      return db.prepare('SELECT id, title, item, shown_at AS shownAt FROM shown_history ORDER BY shown_at DESC, rowid DESC LIMIT ?')
        .all<{ id: string; title: string; item: string; shownAt: string }>(n)
        .map((r) => ({ id: r.id, title: r.title, shownAt: r.shownAt, item: JSON.parse(r.item) as ServiceItem }))
    },
    remove: (id: string) => db.prepare('DELETE FROM shown_history WHERE id = ?').run(id),
    clear: () => db.prepare('DELETE FROM shown_history').run()
  }

  // ---------------- media (pictures for now) ----------------
  interface MediaRow { id: string; kind: 'image' | 'audio' | 'video'; name: string; path: string; group: string }
  const media = {
    list: (kind: MediaRow['kind']): MediaRow[] =>
      db.prepare('SELECT id, kind, name, path, group_name AS "group" FROM media WHERE kind = ? ORDER BY group_name COLLATE NOCASE, name COLLATE NOCASE').all<MediaRow>(kind),
    add(rows: Omit<MediaRow, 'id'>[]): void {
      const ts = now()
      db.tx(() => rows.forEach((r) => db.prepare('INSERT INTO media(id, kind, name, path, group_name, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(uid(), r.kind, r.name, r.path, r.group.trim(), ts)))
    },
    delete: (ids: string[]) => db.tx(() => ids.forEach((id) => db.prepare('DELETE FROM media WHERE id = ?').run(id))),
    setGroup: (ids: string[], group: string) => db.tx(() => ids.forEach((id) => db.prepare('UPDATE media SET group_name = ? WHERE id = ?').run(group.trim(), id)))
  }

  // ---------------- song usage (CCLI reporting) ----------------
  const usage = {
    report: (from: string, to: string) =>
      db.prepare(`SELECT u.title, COUNT(*) AS times, MAX(u.used_at) AS last, s.ccli_number AS ccli, s.copyright
        FROM song_usage u LEFT JOIN songs s ON s.id = u.song_id
        WHERE u.used_at >= ? AND u.used_at < ? GROUP BY u.title ORDER BY times DESC, u.title`)
        .all<{ title: string; times: number; last: string; ccli: string | null; copyright: string | null }>(from, to)
        .map((r) => ({ ...r, times: Number(r.times) })),
    clearBefore: (before: string) => db.prepare('DELETE FROM song_usage WHERE used_at < ?').run(before).changes
  }

  return { settings, themes, songs, bibles, custom, services, alerts, detections, shown, media, usage }
}

export type Repos = ReturnType<typeof createRepos>
