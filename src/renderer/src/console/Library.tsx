import { useState } from 'react'
import { BookOpen, Ear, Music, StickyNote } from 'lucide-react'
import { LibrarySongs } from './LibrarySongs'
import { LibraryBible } from './LibraryBible'
import { LibraryCustom } from './LibraryCustom'
import { DetectPanel } from './DetectPanel'
import { detectEngine } from '../detect/engine'

type Tab = 'songs' | 'bible' | 'custom' | 'listen'
const TABS: { id: Tab; label: string; icon: typeof Music }[] = [
  { id: 'songs', label: 'Songs', icon: Music },
  { id: 'bible', label: 'Bible', icon: BookOpen },
  { id: 'custom', label: 'Slides', icon: StickyNote },
  { id: 'listen', label: 'Listen', icon: Ear }
]

export function Library() {
  const [tab, setTab] = useState<Tab>('songs')
  const fresh = detectEngine.useUnseen()
  return (
    <section className="pane" aria-label="Library">
      <div className="tabs" role="tablist" aria-label="Library"
        onKeyDown={(e) => {
          if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
          const i = TABS.findIndex((t) => t.id === tab)
          const n = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length]
          setTab(n.id)
          document.getElementById(`tab-${n.id}`)?.focus()
        }}>
        {TABS.map((t) => (
          <button key={t.id} id={`tab-${t.id}`} className="tab" role="tab" aria-selected={tab === t.id} aria-controls={`panel-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1} onClick={() => { setTab(t.id); if (t.id === 'listen') detectEngine.markSeen() }}>
            <t.icon /> {t.label}{t.id === 'listen' && fresh > 0 && tab !== 'listen' ? <span className="chip listening">{fresh}</span> : null}
          </button>
        ))}
      </div>
      <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`} className="col grow" style={{ gap: 0 }}>
        {tab === 'songs' && <LibrarySongs />}
        {tab === 'bible' && <LibraryBible />}
        {tab === 'custom' && <LibraryCustom />}
        {tab === 'listen' && <DetectPanel />}
      </div>
    </section>
  )
}
