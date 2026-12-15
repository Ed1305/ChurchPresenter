import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { EsvClient, esvQuery, esvUrl, parseEsvPassage, ESV_CACHE_MAX_VERSES } from './esv'
import { createApi, type AppHooks } from './ipc'
import { openDb } from './db/index'
import { createRepos } from './db/repos'
import { seed } from './db/seed'
import { ESV_ID, ESV_INFO } from '@shared/online-bibles'
import type { VerseRange, VerseText } from '@shared/types'

// Placeholder wording only: these tests never contact Crossway or use real ESV text.
const answer = (first: number, last: number, text: string) => ({ parsed: [[first, last]], passages: [text] })
const okFetch = (body: unknown, calls: string[] = []) => async (url: string) => {
  calls.push(url)
  return { ok: true, status: 200, json: async () => body }
}

describe('ESV API client', () => {
  it('asks for the passage by English name, without headings or footnotes', () => {
    expect(esvQuery({ book: 43, chapter: 3, verseFrom: 16, verseTo: 18 })).toBe('John 3:16-18')
    expect(esvQuery({ book: 19, chapter: 23 })).toBe('Psalms 23')
    expect(esvQuery({ book: 62, chapter: 4, verseFrom: 8 })).toBe('1 John 4:8')
    const u = new URL(esvUrl({ book: 43, chapter: 3, verseFrom: 16 }))
    expect(u.origin + u.pathname).toBe('https://api.esv.org/v3/passage/text/')
    expect(u.searchParams.get('include-headings')).toBe('false')
    expect(u.searchParams.get('include-footnotes')).toBe('false')
    expect(u.searchParams.get('include-verse-numbers')).toBe('true')
  })

  it('splits the text into verses', () => {
    const v = parseEsvPassage(answer(43003016, 43003017, '\n  [16] Verse sixteen words,\n    more words. [17] Verse seventeen.\n'), { book: 43, chapter: 3, verseFrom: 16, verseTo: 17 })
    expect(v).toEqual([
      { book: 43, chapter: 3, verse: 16, text: 'Verse sixteen words, more words.' },
      { book: 43, chapter: 3, verse: 17, text: 'Verse seventeen.' }
    ])
  })

  it('refuses a passage the service understood as something else', () => {
    expect(parseEsvPassage(answer(44003016, 44003016, '[16] Other book.'), { book: 43, chapter: 3, verseFrom: 16 })).toEqual([])
    expect(parseEsvPassage({ parsed: [], passages: [] }, { book: 43, chapter: 3, verseFrom: 16 })).toEqual([])
  })

  it('sends the key, caches the passage, and forgets it when the key changes', async () => {
    let key = 'k1'
    const calls: string[] = []
    const seen: (string | undefined)[] = []
    const c = new EsvClient(() => key, async (url, init) => {
      calls.push(url)
      seen.push(init?.headers?.Authorization)
      return { ok: true, status: 200, json: async () => answer(43003016, 43003016, '[16] Placeholder.') }
    })
    const ref = { book: 43, chapter: 3, verseFrom: 16 }
    await c.passage(ref)
    await c.passage(ref)
    expect(calls.length).toBe(1)
    expect(seen[0]).toBe('Token k1')
    key = 'k2'
    await c.passage(ref)
    expect(calls.length).toBe(2)
  })

  it('never keeps more than 500 verses', async () => {
    const c = new EsvClient(() => 'k', async (url) => {
      const q = new URL(url).searchParams.get('q')!
      const ch = Number(/ (\d+)$/.exec(q)![1])
      const verses = Array.from({ length: 150 }, (_, i) => `[${i + 1}] v${i + 1}.`).join(' ')
      return { ok: true, status: 200, json: async () => answer(19000001 + ch * 1000, 19000150 + ch * 1000, verses) }
    })
    for (const ch of [119, 118, 117, 116, 115]) await c.passage({ book: 19, chapter: ch })
    expect(c.cacheSize).toBeLessThanOrEqual(ESV_CACHE_MAX_VERSES)
  })

  it('explains a refused key, a missing key and no internet', async () => {
    const ref = { book: 43, chapter: 3, verseFrom: 16 }
    await expect(new EsvClient(() => null, okFetch({})).passage(ref)).rejects.toThrow(/No ESV key/)
    await expect(new EsvClient(() => 'k', async () => ({ ok: false, status: 401, json: async () => ({}) })).passage(ref)).rejects.toThrow(/refused the key/)
    await expect(new EsvClient(() => 'k', async () => { throw new Error('ENOTFOUND') }).passage(ref)).rejects.toThrow(/could not be reached/)
  })
})

describe('ESV in the Bible lookup', () => {
  // one seeded database for the whole block (installing the Bibles takes a few seconds)
  let passage: (ref: any) => Promise<VerseText[]> = async () => []
  const repos = createRepos(openDb(':memory:'))
  seed(repos, join(__dirname, '../../resources/bibles'), () => {})
  const hooks = {
    broadcast() {}, extra: {},
    online: { list: () => [ESV_INFO], passage: async (_id: string, ref: any) => ({ verses: await passage(ref) }) }
  } as unknown as AppHooks
  const { call } = createApi(repos, {} as any, hooks)
  const lookup = async (...a: unknown[]) => {
    const r = await call('bibles.lookup', a)
    if (!r.ok) throw new Error(r.error)
    return r.data as VerseRange
  }
  const setup = (fn: typeof passage) => { passage = fn; return { repos, call, lookup } }

  it('lists the ESV and shows it under the French, with its notice in the footer data', async () => {
    const { repos, call, lookup } = setup(async (ref) => [{ book: ref.book, chapter: ref.chapter, verse: 16, text: 'ESV placeholder.' }])
    const list = await call('bibles.list', [])
    expect((list as any).data.map((b: any) => b.abbreviation)).toContain('ESV')
    const lsg = repos.settings.get().detect.bibleFr!
    const r = await lookup(ESV_ID, 'John 3:16', lsg)
    expect(r.bible.abbreviation).toBe('LSG') // French on top
    expect(r.second?.bible.id).toBe(ESV_ID)
    expect(r.second?.verses[0].text).toBe('ESV placeholder.')
    expect(r.second?.bible.copyright).toMatch(/Crossway/)
    expect(r.notice).toBeUndefined()
  })

  it('shows the installed ASV, and says so, when the ESV cannot be reached', async () => {
    const { lookup } = setup(async () => { throw new Error('The ESV service could not be reached (no internet?).') })
    const r = await lookup(ESV_ID, 'John 3:16', null)
    expect(r.bible.abbreviation).toBe('ASV')
    expect(r.verses[0].text).toMatch(/only begotten Son/)
    expect(r.notice).toMatch(/could not be reached.*Showing ASV instead/)
  })

  it('uses the installed Bible for verse counts and word search', async () => {
    const { call } = setup(async () => [])
    expect((await call('bibles.verseCount', [ESV_ID, 43, 3]) as any).data).toBe(36)
    expect((await call('bibles.delete', [ESV_ID]) as any).ok).toBe(false)
  })
})
