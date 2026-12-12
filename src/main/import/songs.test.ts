import { describe, expect, it } from 'vitest'
import { parseOpenLyrics, parseSongFile, parseSongSelectText } from './songs'

const OL = `<?xml version="1.0" encoding="UTF-8"?>
<song xmlns="http://openlyrics.info/namespace/2009/song" version="0.8">
  <properties>
    <titles><title>Amazing Grace</title><title>New Britain</title></titles>
    <authors><author>John Newton</author></authors>
    <copyright>Public domain</copyright>
    <ccliNo>22025</ccliNo>
    <verseOrder>v1 v2 c</verseOrder>
    <songbooks><songbook name="Hymns &amp; Songs" entry="48"/></songbooks>
    <themes><theme>Grace</theme></themes>
  </properties>
  <lyrics>
    <verse name="v1"><lines><chord name="G"/>Amazing grace! How sweet the sound<br/>That saved a wretch like me!</lines></verse>
    <verse name="v2"><lines>’Twas grace that taught<br/>my heart to fear</lines></verse>
    <verse name="c"><lines>Chorus line</lines></verse>
  </lyrics>
</song>`

const SS = `Blessed Assurance

Verse 1
Blessed assurance, Jesus is mine
O what a foretaste of glory divine

Chorus
This is my story, this is my song
Praising my Saviour all the day long

Verse 2
Perfect submission, perfect delight

CCLI Song # 22324
Fanny Crosby | Phoebe Palmer Knapp
Public Domain
For use solely with the SongSelect® Terms of Use. All rights reserved.
CCLI License # 1234567`

describe('song importers', () => {
  it('reads OpenLyrics', () => {
    const s = parseOpenLyrics(OL)
    expect(s.title).toBe('Amazing Grace')
    expect(s.alternateTitle).toBe('New Britain')
    expect(s.verses.map((v) => `${v.type}${v.number}`)).toEqual(['V1', 'V2', 'C1'])
    expect(s.verses[0].text).toBe('Amazing grace! How sweet the sound\nThat saved a wretch like me!')
    expect(s.verseOrder).toBe('V1 V2 C1')
    expect(s.songbook).toBe('Hymns & Songs')
    expect(s.songbookEntry).toBe('48')
    expect(s.topics).toEqual(['Grace'])
    expect(s.ccliNumber).toBe('22025')
  })
  it('reads a SongSelect text download', () => {
    const s = parseSongSelectText(SS)
    expect(s.title).toBe('Blessed Assurance')
    expect(s.verses.map((v) => `${v.type}${v.number}`)).toEqual(['V1', 'C1', 'V2'])
    expect(s.ccliNumber).toBe('22324')
    expect(s.authors).toEqual(['Fanny Crosby', 'Phoebe Palmer Knapp'])
    expect(s.verses[2].text).toBe('Perfect submission, perfect delight')
  })
  it('falls back to plain text with the file name as title', () => {
    const s = parseSongFile('Line one\nLine two\n\nRefrain\nChorus words', 'Mon_Chant.txt')
    expect(s.title).toBe('Mon Chant')
    expect(s.verses.map((v) => `${v.type}${v.number}`)).toEqual(['V1', 'C1'])
  })
  it('detects the format', () => {
    expect(parseSongFile(OL, 'x.xml').title).toBe('Amazing Grace')
    expect(parseSongFile(SS, 'x.txt').ccliNumber).toBe('22324')
    expect(() => parseSongFile('<foo/>', 'x.xml')).toThrow()
  })
})
