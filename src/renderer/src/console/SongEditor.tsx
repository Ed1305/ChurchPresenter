import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ClipboardPaste, Plus, Scissors, Trash2 } from 'lucide-react'
import { checkVerseOrder, parseLyricsBlock, SPLIT_MARK, verseLabel, VERSE_TYPES } from '@shared/slides'
import { VERSE_TYPE_LABEL, type Song, type SongInput, type SongVerse, type VerseType } from '@shared/types'
import { call } from '../api'
import { Modal } from '../components/Modal'
import { attempt, useStore } from '../store'

const blank = (): SongInput => ({ title: '', alternateTitle: '', verses: [{ type: 'V', number: 1, text: '' }], verseOrder: '', authors: [], copyright: '', ccliNumber: '', comments: '', themeId: null, topics: [], songbook: '', songbookEntry: '' })

/** S03 + S04: create or edit a song. */
export function SongEditor({ id, onClose }: { id?: string; onClose(): void }) {
  const themes = useStore((s) => s.themes)
  const toast = useStore((s) => s.toast)
  const [song, setSong] = useState<SongInput>(blank)
  const [authors, setAuthors] = useState('')
  const [topics, setTopics] = useState('')
  const [tracks, setTracks] = useState<{ id: string; name: string; path: string }[]>([])
  useEffect(() => { call<{ id: string; name: string; path: string }[]>('media.list', 'audio').then(setTracks).catch(() => {}) }, [])
  const [paste, setPaste] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    attempt(() => call<Song>('songs.get', id)).then((s) => { if (s) { setSong(s); setAuthors(s.authors.join(', ')); setTopics(s.topics.join(', ')) } })
  }, [id])

  const check = useMemo(() => checkVerseOrder(song.verses, song.verseOrder), [song.verses, song.verseOrder])
  const set = (patch: Partial<SongInput>) => setSong((s) => ({ ...s, ...patch }))
  const setVerse = (i: number, patch: Partial<SongVerse>) => set({ verses: song.verses.map((v, j) => (j === i ? { ...v, ...patch } : v)) })
  const nextNumber = (type: VerseType) => Math.max(0, ...song.verses.filter((v) => v.type === type).map((v) => v.number)) + 1
  const move = (i: number, d: -1 | 1) => {
    const v = [...song.verses]
    const [x] = v.splice(i, 1)
    v.splice(i + d, 0, x)
    set({ verses: v })
  }
  const dupLabels = new Set(song.verses.map(verseLabel).filter((l, i, a) => a.indexOf(l) !== i))

  async function save() {
    setError(null)
    if (dupLabels.size) { setError(`Two verses share the label ${[...dupLabels][0]}. Change one of the numbers.`); return }
    setSaving(true)
    try {
      const list = (x: string) => x.split(/[,;]/).map((a) => a.trim()).filter(Boolean)
      await call('songs.save', { ...song, authors: list(authors), topics: list(topics) })
      toast(`Saved “${song.title.trim()}”`, 'success')
      onClose()
    } catch (e) { setError((e as Error).message) } finally { setSaving(false) }
  }

  return (
    <Modal title={id ? 'Edit song' : 'New song'} onClose={onClose}
      footer={<>
        {error && <span className="field-error grow" role="alert">{error}</span>}
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save song'}</button>
      </>}>
      <div className="grid2">
        <label className="field"><span>Title (text in &lt;angle brackets&gt; is not shown on screen)</span>
          <input className="input" value={song.title} maxLength={200} onChange={(e) => set({ title: e.target.value })} /></label>
        <label className="field"><span>Other title (also found by search)</span>
          <input className="input" value={song.alternateTitle} onChange={(e) => set({ alternateTitle: e.target.value })} /></label>
        <label className="field"><span>Authors, separated by commas</span>
          <input className="input" value={authors} onChange={(e) => setAuthors(e.target.value)} /></label>
        <label className="field"><span>Theme</span>
          <select className="select" value={song.themeId ?? ''} onChange={(e) => set({ themeId: e.target.value || null })}>
            <option value="">Use the service or default theme</option>
            {themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select></label>
      </div>

      <div className="row">
        <strong className="grow">Lyrics</strong>
        <button className="btn" onClick={() => setPaste(song.verses.map((v) => `[${verseLabel(v)}]\n${v.text}`).join('\n\n'))}><ClipboardPaste /> Edit all as text</button>
        <button className="btn" onClick={() => set({ verses: [...song.verses, { type: 'V', number: nextNumber('V'), text: '' }] })}><Plus /> Verse</button>
        <button className="btn" onClick={() => set({ verses: [...song.verses, { type: 'C', number: nextNumber('C'), text: '' }] })}><Plus /> Chorus</button>
      </div>

      {paste !== null && (
        <div className="col">
          <span className="muted">Chords can go in square brackets before a word, like [G]Amazing [C]grace. Only the band's chord view shows them. Paste or type the whole song. Leave a blank line between verses. Start a verse with a line like [C1], Chorus or Refrain to set its type.</span>
          <textarea className="textarea" rows={14} value={paste} onChange={(e) => setPaste(e.target.value)} aria-label="All lyrics" />
          <div className="row">
            <button className="btn primary" onClick={() => { const v = parseLyricsBlock(paste); if (v.length) set({ verses: v }); setPaste(null) }}>Use this text</button>
            <button className="btn" onClick={() => setPaste(null)}>Cancel</button>
          </div>
        </div>
      )}

      {paste === null && song.verses.map((v, i) => (
        <div key={i} className="col" style={{ gap: 'var(--space-2)' }}>
          <div className="row">
            <select className="select" aria-label={`Type of part ${i + 1}`} value={v.type} onChange={(e) => setVerse(i, { type: e.target.value as VerseType, number: nextNumber(e.target.value as VerseType) })}>
              {VERSE_TYPES.map((t) => <option key={t} value={t}>{VERSE_TYPE_LABEL[t]}</option>)}
            </select>
            <input className="input num-input" type="number" min={1} aria-label={`Number of part ${i + 1}`} value={v.number} onChange={(e) => setVerse(i, { number: Math.max(1, Number(e.target.value) || 1) })} />
            <span className={`chip${dupLabels.has(verseLabel(v)) ? ' live' : ''}`}>{verseLabel(v)}</span>
            <span className="grow" />
            <button className="btn icon ghost" aria-label="Insert a split point" title={`Insert a split point (${SPLIT_MARK}) for long verses`} onClick={() => setVerse(i, { text: `${v.text.trimEnd()}\n${SPLIT_MARK}\n` })}><Scissors /></button>
            <button className="btn icon ghost" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp /></button>
            <button className="btn icon ghost" aria-label="Move down" disabled={i === song.verses.length - 1} onClick={() => move(i, 1)}><ArrowDown /></button>
            <button className="btn icon ghost danger" aria-label={`Delete ${verseLabel(v)}`} disabled={song.verses.length === 1} onClick={() => set({ verses: song.verses.filter((_, j) => j !== i) })}><Trash2 /></button>
          </div>
          <textarea className="textarea" rows={Math.min(8, Math.max(3, v.text.split('\n').length + 1))} spellCheck aria-label={`Words of ${verseLabel(v)}`} value={v.text} onChange={(e) => setVerse(i, { text: e.target.value })} />
        </div>
      ))}

      <label className="field"><span>Order (for example V1 C1 V2 C1). Leave empty to use the order above.</span>
        <input className="input mono" value={song.verseOrder} onChange={(e) => set({ verseOrder: e.target.value })} aria-invalid={check.errors.length > 0} /></label>
      {check.errors.map((e) => <div key={e} className="field-error">{e}</div>)}
      {!check.errors.length && song.verseOrder.trim() && check.unused.length > 0 && <div className="field-warn">Not in the order, so never shown: {check.unused.join(', ')}</div>}

      <div className="grid2">
        <label className="field"><span>Copyright</span>
          <div className="row"><input className="input grow" value={song.copyright} onChange={(e) => set({ copyright: e.target.value })} />
            <button className="btn" aria-label="Insert copyright symbol" onClick={() => set({ copyright: `© ${song.copyright}`.trim() })}>©</button></div></label>
        <label className="field"><span>CCLI song number</span>
          <input className="input" value={song.ccliNumber} onChange={(e) => set({ ccliNumber: e.target.value })} /></label>
        <label className="field"><span>Topics, separated by commas (e.g. Easter, Worship)</span>
          <input className="input" value={topics} onChange={(e) => setTopics(e.target.value)} /></label>
        <label className="field"><span>Songbook and number</span>
          <div className="row"><input className="input grow" placeholder="Songbook" value={song.songbook ?? ''} onChange={(e) => set({ songbook: e.target.value })} />
            <input className="input num-input" placeholder="No." aria-label="Number in songbook" value={song.songbookEntry ?? ''} onChange={(e) => set({ songbookEntry: e.target.value })} /></div></label>
      </div>
      <label className="field"><span>Backing track (plays when the song goes live; add audio under Slides ▸ Audio/video)</span>
        <select className="select" value={song.audioPath ?? ''} onChange={(e) => set({ audioPath: e.target.value || null })}>
          <option value="">None</option>
          {tracks.map((t) => <option key={t.id} value={t.path}>{t.name}</option>)}
        </select></label>
      <label className="field"><span>Notes (not shown on screen)</span>
        <textarea className="textarea" rows={2} value={song.comments} onChange={(e) => set({ comments: e.target.value })} /></label>
    </Modal>
  )
}
