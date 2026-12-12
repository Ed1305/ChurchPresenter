import { useState } from 'react'
import { ArrowDown, ArrowUp, BookOpen, ChevronsDown, ChevronsUp, FilePlus2, FolderOpen, ListOrdered, Music, Play, Save, StickyNote, StickyNote as NoteIcon, Trash2 } from 'lucide-react'
import type { ItemKind, ServiceItem } from '@shared/types'
import { call } from '../api'
import { attempt, useStore } from '../store'

const ICON: Record<ItemKind, typeof Music> = { song: Music, bible: BookOpen, custom: StickyNote, image: StickyNote, media: StickyNote }

/** S01h service manager: the order of worship. */
export function ServicePanel() {
  const { service, selectedItemId, live, themes, selectItem, moveItem, removeItem, saveService, newService, setModal, setService, updateItem } = useStore()
  const [drag, setDrag] = useState<{ id: string; over: number } | null>(null)
  const idx = service.items.findIndex((i) => i.id === selectedItemId)
  const sel = idx >= 0 ? service.items[idx] : null

  const goLive = (it: ServiceItem) => attempt(() => call('live.goLive', it, 0))
  const preview = (it: ServiceItem) => attempt(() => call('live.preview', it, 0))

  const askNew = () => {
    if (service.dirty && !confirm('Start a new service? Unsaved changes to this one will be lost.')) return
    newService()
  }

  return (
    <section className="pane" aria-label="Service">
      <div className="pane-head">
        <span className="pane-title">Service</span>
        <input className="input grow" aria-label="Service name" value={service.name} onChange={(e) => setService({ ...service, name: e.target.value })} />
        {service.dirty && <span className="badge" title="Unsaved changes">Unsaved</span>}
      </div>
      <div className="toolbar">
        <button className="btn icon" aria-label="New service" title="New service" onClick={askNew}><FilePlus2 /></button>
        <button className="btn icon" aria-label="Open a saved service" title="Open" onClick={() => setModal({ kind: 'services' })}><FolderOpen /></button>
        <button className="btn icon" aria-label="Save service" title="Save (Ctrl+S)" onClick={() => attempt(saveService)}><Save /></button>
        <span className="grow" />
        <button className="btn icon" aria-label="Move to top" title="Move to top" disabled={idx <= 0} onClick={() => sel && moveItem(sel.id, 0)}><ChevronsUp /></button>
        <button className="btn icon" aria-label="Move up" title="Move up" disabled={idx <= 0} onClick={() => sel && moveItem(sel.id, idx - 1)}><ArrowUp /></button>
        <button className="btn icon" aria-label="Move down" title="Move down" disabled={idx < 0 || idx >= service.items.length - 1} onClick={() => sel && moveItem(sel.id, idx + 1)}><ArrowDown /></button>
        <button className="btn icon" aria-label="Move to bottom" title="Move to bottom" disabled={idx < 0 || idx >= service.items.length - 1} onClick={() => sel && moveItem(sel.id, service.items.length)}><ChevronsDown /></button>
        <button className="btn icon danger" aria-label="Remove from service" title="Remove (Delete)" disabled={!sel} onClick={() => sel && removeItem(sel.id)}><Trash2 /></button>
      </div>
      <div className="toolbar">
        <label className="row grow" style={{ gap: 'var(--space-3)' }}>
          <span className="muted">Theme</span>
          <select className="select grow" value={service.themeId ?? ''} onChange={(e) => setService({ ...service, themeId: e.target.value || null })}
            title="Used when the theme level is Service (Settings)">
            <option value="">Default</option>
            {themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
      </div>
      <div className="pane-body"
        onKeyDown={(e) => {
          if (!sel || (e.target as HTMLElement).tagName === 'INPUT') return
          if (e.key === 'Delete') { e.preventDefault(); removeItem(sel.id) }
          if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); goLive(sel) }
        }}>
        {service.items.length === 0 && (
          <div className="empty"><ListOrdered /><span>Add songs, scripture and slides with the + buttons in the library.</span></div>
        )}
        <ul className="list" role="listbox" aria-label="Service items">
          {service.items.map((it, i) => {
            const Icon = ICON[it.kind]
            const isLive = live?.serviceItemId === it.id
            const isPrev = live?.preview.item?.id === it.id
            return (
              <li key={it.id} draggable tabIndex={0} role="option" aria-selected={it.id === selectedItemId}
                className={`list-row${isLive ? ' is-live' : isPrev ? ' is-preview' : ''}${drag && drag.over === i && drag.id !== it.id ? ' drop-before' : ''}`}
                onClick={() => { selectItem(it.id); preview(it) }}
                onDoubleClick={() => goLive(it)}
                onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; setDrag({ id: it.id, over: i }) }}
                onDragOver={(e) => { e.preventDefault(); if (drag && drag.over !== i) setDrag({ ...drag, over: i }) }}
                onDrop={(e) => { e.preventDefault(); if (drag) { const from = service.items.findIndex((x) => x.id === drag.id); moveItem(drag.id, from < i ? i - 1 : i) } setDrag(null) }}
                onDragEnd={() => setDrag(null)}
                title={it.notes || undefined}>
                <Icon size={16} className="muted" aria-hidden />
                <div className="grow">
                  <div className="row-title truncate" title={it.title}>{it.title}</div>
                  <div className="row-sub">{it.payload.slides.length} slide{it.payload.slides.length === 1 ? '' : 's'}{it.notes ? ' · note' : ''}{it.themeId ? ` · ${themes.find((t) => t.id === it.themeId)?.name ?? 'theme'}` : ''}</div>
                </div>
                {isLive && <span className="chip live">LIVE</span>}
                <div className="row-actions">
                  <button className="btn icon ghost" aria-label={`Note for ${it.title}`} title="Add a note"
                    onClick={(e) => { e.stopPropagation(); setModal({ kind: 'note', id: it.id }) }}><NoteIcon /></button>
                  <button className="btn icon ghost" aria-label={`Show ${it.title} live`} title="Go live" onClick={(e) => { e.stopPropagation(); goLive(it) }}><Play /></button>
                </div>
              </li>
            )
          })}
        </ul>
      </div>
      {sel && (
        <div className="toolbar">
          <label className="row grow" style={{ gap: 'var(--space-3)' }}>
            <span className="muted">Item theme</span>
            <select className="select grow" value={sel.themeId ?? ''} onChange={(e) => updateItem(sel.id, { themeId: e.target.value || null })}>
              <option value="">Automatic</option>
              {themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
        </div>
      )}
    </section>
  )
}
