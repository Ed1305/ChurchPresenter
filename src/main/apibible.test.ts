import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ApiBibleClient, apiBiblePassageId, apiBiblePassageUrl, parseBibleList } from './apibible'
import { createApi, type AppHooks } from './ipc'
import { openDb } from './db/index'
import { createRepos } from './db/repos'
import { seed } from './db/seed'
import { apiBibleAppId, apiBibleIdOf, apiBibleInfo, type ApiBibleChoice } from '@shared/online-bibles'
import type { VerseRange } from '@shared/types'

// Mocked answers only: these tests never contact API.Bible, use a real key or real Bible text.
const content = (text: string, copyright = 'Placeholder copyright notice.') => ({ data: { content: text, copyright }, meta: { fumsToken: 'x' } })
const listing = {
  data: [
    { id: 'fr1', name: 'Bible en français', abbreviation: 'bfr', language: { id: 'fra' } },
    { id: 'en2', name: 'Zeta English', abbreviationLocal: 'zet', language: { id: 'eng' } },
    { id: 'en1', name: 'Alpha English', nameLocal: 'Alpha English Local', abbreviation: 'alp', language: { id: 'eng' } },
    { id: 'sw1', name: 'Biblia', abbreviation: 'swb', language: { id: 'swh' } }
  ]
}

describe('API.Bible addresses and answers', () => {
  it('names passages the way API.Bible does', () => {
    expect(apiBiblePassageId({ book: 43, chapter: 3, verseFrom: 16 })).toBe('JHN.3.16')
    expect(apiBiblePassageId({ book: 43, chapter: 3, verseFrom: 16, verseTo: 18 })).toBe('JHN.3.16-JHN.3.18')
    expect(apiBiblePassageId({ book: 19, chapter: 23 })).toBe('PSA.23')
    expect(apiBiblePassageId({ book: 1, chapter: 1, verseFrom: 1 })).toBe('GEN.1.1')
    expect(apiBiblePassageId({ book: 66, chapter: 22, verseFrom: 21 })).toBe('REV.22.21')
  })

  it('asks for plain text with verse numbers and without notes', () => {
    const u = new URL(apiBiblePassageUrl('abc', { book: 43, chapter: 3, verseFrom: 16, verseTo: 18 }))
    expect(u.origin + u.pathname).toBe('https://rest.api.bible/v1/bibles/abc/passages/JHN.3.16-JHN.3.18')
    expect(u.searchParams.get('content-type')).toBe('text')
    expect(u.searchParams.get('include-verse-numbers')).toBe('true')
    expect(u.searchParams.get('include-notes')).toBe('false')
    expect(new URL(apiBiblePassageUrl('abc', { book: 19, chapter: 23 })).pathname).toBe('/v1/bibles/abc/chapters/PSA.23')
  })

  it('lists English first, then French, then the rest', () => {
    const l = parseBibleList(listing)
    expect(l.map((b) => b.bibleId)).toEqual(['en1', 'en2', 'fr1', 'sw1'])
    expect(l[0]).toEqual({ bibleId: 'en1', name: 'Alpha English Local', abbreviation: 'ALP', language: 'en' })
    expect(l[2].language).toBe('fr')
    expect(l[3].language).toBe('other')
    expect(parseBibleList({})).toEqual([])
  })

  it('gives every chosen Bible its own id in the app', () => {
    const c: ApiBibleChoice = { bibleId: 'en1', name: 'Alpha', abbreviation: 'ALP', language: 'en' }
    expect(apiBibleInfo(c).id).toBe(apiBibleAppId('en1'))
    expect(apiBibleIdOf(apiBibleAppId('en1'))).toBe('en1')
    expect(apiBibleIdOf('online:esv')).toBeNull()
  })
})

describe('API.Bible client', () => {
  const ref = { book: 43, chapter: 3, verseFrom: 16, verseTo: 17 }

  it('sends the key, splits the verses, keeps the copyright, and caches', async () => {
    const calls: string[] = []
    const keys: (string | undefined)[] = []
    let key = 'k1'
    const c = new ApiBibleClient(() => key, async (url, init) => {
      calls.push(url)
      keys.push(init?.headers?.['api-key'])
      return { ok: true, status: 200, json: async () => content('  [16] First placeholder. [17] Second placeholder.  ') }
    })
    const p = await c.passage('en1', ref)
    expect(p.verses.map((v) => [v.verse, v.text])).toEqual([[16, 'First placeholder.'], [17, 'Second placeholder.']])
    expect(p.copyright).toBe('Placeholder copyright notice.')
    await c.passage('en1', ref)
    expect(calls.length).toBe(1)
    expect(keys[0]).toBe('k1')
    await c.passage('en2', ref) // another Bible is another passage
    expect(calls.length).toBe(2)
    key = 'k2' // a new key starts with an empty cache
    await c.passage('en1', ref)
    expect(calls.length).toBe(3)
  })

  it('lists the Bibles the key can read', async () => {
    const c = new ApiBibleClient(() => 'k', async (url) => {
      expect(url).toBe('https://rest.api.bible/v1/bibles')
      return { ok: true, status: 200, json: async () => listing }
    })
    expect((await c.bibles()).length).toBe(4)
  })

  it('explains each refusal plainly', async () => {
    const failing = (status: number) => new ApiBibleClient(() => 'k', async () => ({ ok: false, status, json: async () => ({}) }))
    await expect(failing(401).passage('en1', ref)).rejects.toThrow(/refused the key/)
    await expect(failing(403).passage('en1', ref)).rejects.toThrow(/not allowed.*approve/)
    await expect(failing(404).passage('en1', ref)).rejects.toThrow(/does not have that passage/)
    await expect(failing(429).passage('en1', ref)).rejects.toThrow(/too many requests/)
    const offline = new ApiBibleClient(() => 'k', async () => { throw new Error('ENOTFOUND') })
    await expect(offline.passage('en1', ref)).rejects.toThrow(/could not be reached/)
    await expect(new ApiBibleClient(() => null).passage('en1', ref)).rejects.toThrow(/No API.Bible key/)
  })

  it('refuses an answer with no verses', async () => {
    const c = new ApiBibleClient(() => 'k', async () => ({ ok: true, status: 200, json: async () => content('') }))
    await expect(c.passage('en1', ref)).rejects.toThrow(/no verses/)
  })
})

describe('API.Bible in the Bible lookup', () => {
  const EN: ApiBibleChoice = { bibleId: 'en1', name: 'Alpha English', abbreviation: 'ALP', language: 'en' }
  const FR: ApiBibleChoice = { bibleId: 'fr1', name: 'Bible française', abbreviation: 'BFR', language: 'fr' }
  let fail = false
  const repos = createRepos(openDb(':memory:'))
  seed(repos, join(__dirname, '../../resources/bibles'), () => {})
  const hooks = {
    broadcast() {}, extra: {},
    online: {
      list: () => [EN, FR].map(apiBibleInfo),
      async passage(id: string, r: any) {
        if (fail) throw new Error('API.Bible could not be reached (no internet?).')
        return { verses: [{ book: r.book, chapter: r.chapter, verse: r.verseFrom ?? 1, text: `Placeholder from ${apiBibleIdOf(id)}.` }], copyright: `Notice for ${apiBibleIdOf(id)}.` }
      }
    }
  } as unknown as AppHooks
  const { call } = createApi(repos, {} as any, hooks)
  const lookup = async (...a: unknown[]) => {
    const r = await call('bibles.lookup', a)
    if (!r.ok) throw new Error(r.error)
    return r.data as VerseRange
  }

  it('lists the chosen Bibles and shows their text with their own copyright', async () => {
    fail = false
    const ids = ((await call('bibles.list', [])) as any).data.map((b: any) => b.id)
    expect(ids).toContain(apiBibleAppId('en1'))
    const r = await lookup(apiBibleAppId('en1'), 'John 3:16', null)
    expect(r.bible.id).toBe(apiBibleAppId('en1'))
    expect(r.verses[0].text).toBe('Placeholder from en1.')
    expect(r.bible.copyright).toBe('Notice for en1.')
    expect(r.notice).toBeUndefined()
  })

  it('falls back to an installed Bible of the same language without internet', async () => {
    fail = true
    const en = await lookup(apiBibleAppId('en1'), 'John 3:16', null)
    expect(en.bible.language).toBe('en')
    expect(en.notice).toMatch(/could not be reached.*Showing .+ instead/)
    const fr = await lookup(apiBibleAppId('fr1'), 'Jean 3:16', null)
    expect(fr.bible.language).toBe('fr')
    expect(fr.verses[0].text.length).toBeGreaterThan(10)
  })
})
