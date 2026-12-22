import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkFile, checkSize, mediaLimit, MAX_BYTES, PICTURE_EXTS } from './files'

const dir = mkdtempSync(join(tmpdir(), 'cp-files-'))
const file = (name: string, bytes: number) => { const p = join(dir, name); writeFileSync(p, Buffer.alloc(bytes)); return p }

describe('checkFile', () => {
  it('accepts a small file of an expected type', () => {
    expect(() => checkFile(file('ok.PNG', 10), { exts: PICTURE_EXTS, maxBytes: 100 })).not.toThrow()
  })
  it('refuses another type, a file that is too big, and a folder', () => {
    expect(() => checkFile(file('run.exe', 10), { exts: PICTURE_EXTS, maxBytes: 100 })).toThrow(/not a type of file/)
    expect(() => checkFile(file('big.jpg', 200), { exts: PICTURE_EXTS, maxBytes: 100 })).toThrow(/too big/)
    const sub = join(dir, 'folder.png'); mkdirSync(sub)
    expect(() => checkFile(sub, { exts: PICTURE_EXTS, maxBytes: 100 })).toThrow(/could not be opened/)
    expect(() => checkFile(join(dir, 'missing.png'), { maxBytes: 100 })).toThrow(/could not be opened/)
  })
})

describe('limits', () => {
  it('gives each media type its own limit', () => {
    expect(mediaLimit('a.jpg')).toBe(MAX_BYTES.picture)
    expect(mediaLimit('a.mp3')).toBe(MAX_BYTES.audio)
    expect(mediaLimit('a.MKV')).toBe(MAX_BYTES.video)
    expect(mediaLimit('a.html')).toBe(null)
  })
  it('names the limit in the message', () => {
    expect(() => checkSize(60 * 1024 * 1024, MAX_BYTES.picture, 'x.jpg')).toThrow('“x.jpg” is too big (60 MB). Files like this can be up to 50 MB.')
  })
})
