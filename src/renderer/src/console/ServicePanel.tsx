import { Fragment, useState } from 'react'
import { ArrowDown, ArrowUp, BookOpen, ChevronDown, ChevronRight, ChevronsDown, ChevronsUp, Download, FilePlus2, FolderOpen, ListOrdered, Printer, Music, Play, Save, StickyNote, StickyNote as NoteIcon, Trash2 } from 'lucide-react'
import type { ItemKind, ServiceItem } from '@shared/types'
import { call } from '../api'
import { attempt, useStore } from '../store'
import { DRAG_TYPE, itemFromDrag, type DragPayload } from './actions'
import { stripTags } from '@shared/tags'

const ICON: Record<ItemKind, typeof Music> = { song: Music, bible: BookOpen, custom: StickyNote, image: StickyNote, media: StickyNote }

/** S01h service manager: the order of worship. */
export function ServicePanel() {
  const { service, selectedItemId, live, themes, selectItem, moveItem, removeItem, saveService, newService, setModal, setService, updateItem } = useStore()
  const [drag, setDrag] = useState<{ id: string; over: number } | null>(null)
  const [over, setOver] = useState<number | null>(null) // drop position for library drags
  const [open, setOpen] = useState<Set<string>>(new Set())
  const toggle = (id: string) => setOpen((o) => { const n = new Set(o); n.has(id) ? n.delete(id) : n.add(id); return n })

  /** a library row dropped on the service: build the item and insert it at that position */
  const dropFromLibrary = (e: React.DragEvent, at: number) => {
    const raw = e.dataTransfer.getData(DRAG_TYPE)
    setOver(null)
    if (!raw) return false
    e.preventDefault()
    attempt(async () => useStore.getState().addItem(await itemFromDrag(JSON.parse(raw) as DragPayload), false, at))
    return true
  }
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
        <button className="btn icon" aria-label="Save as a file" title="Save as a file to share or back up" disabled={!service.items.length}
          onClick={() => attempt(async () => { const p = await call<string | null>('services.exportFile', service); if (p) useStore.getState().toast('Service file saved', 'success') })}><Download /></button>
        <button className="btn icon" aria-label="Print the order of service" title="Print or save as PDF" disabled={!service.items.length} onClick={() => setModal({ kind: 'print' })}><Printer /></button>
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
        onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_TYPE)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; if (over === null) setOver(service.items.length) } }}
        onDragLeave={(e) => { if (e.currentTarget === e.target) setOver(null) }}
        onDrop={(e) => dropFromLibrary(e, service.items.length)}
        onKeyDown={(e) => {
          if (!sel || (e.target as HTMLElement).tagName === 'INPUT') return
          if (e.key === 'Delete') { e.preventDefault(); removeItem(sel.id) }
          if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); goLive(sel) }
        }}>
        {service.items.length === 0 && (
          <div className="empty"><ListOrdered /><span>Add songs, scripture and slides with the + buttons in the library, or drag them here.</span></div>
        )}
        <ul className="list" role="listbox" aria-label="Service items">
          {service.items.map((it, i) => {
            const Icon = ICON[it.kind]
            const isLive = live?.serviceItemId === it.id
            const isPrev = live?.preview.item?.id === it.id
            return (
              <Fragment key={it.id}>
              <li draggable tabIndex={0} role="option" aria-selected={it.id === selectedItemId}
                className={`list-row${isLive ? ' is-live' : isPrev ? ' is-preview' : ''}${(drag && drag.over === i && drag.id !== it.id) || over === i ? ' drop-before' : ''}`}
                onClick={() => { selectItem(it.id); preview(it) }}
                onDoubleClick={() => goLive(it)}
                onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; setDrag({ id: it.id, over: i }) }}
                onDragOver={(e) => {
                  e.preventDefault()
                  if (e.dataTransfer.types.includes(DRAG_TYPE)) { e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; if (over !== i) setOver(i); return }
                  if (drag && drag.over !== i) setDrag({ ...drag, over: i })
                }}
                onDrop={(e) => {
                  e.stopPropagation()
                  if (dropFromLibrary(e, i)) return
                  e.preventDefault()
                  if (drag) { const from = service.items.findIndex((x) => x.id === drag.id); moveItem(drag.id, from < i ? i - 1 : i) }
                  setDrag(null)
                }}
                onDragEnd={() => setDrag(null)}
                title={it.notes || undefined}>
                <button className="btn icon ghost" aria-label={open.has(it.id) ? `Hide slides of ${it.title}` : `Show slides of ${it.title}`} aria-expanded={open.has(it.id)}
                  onClick={(e) => { e.stopPropagation(); toggle(it.id) }} onDoubleClick={(e) => e.stopPropagation()}>{open.has(it.id) ? <ChevronDown /> : <ChevronRight />}</button>
                <Icon size={16} className="muted" aria-hidden />
                <div className="grow">
                  <div className="row-title truncate" title={it.title}>{it.title}</div>
                  <div className="row-sub">{it.payload.slides.length} slide{it.payload.slides.length === 1 ? '' : 's'}{it.notes ? ' · note' : ''}{it.themeId ? ` · ${themes.find((t) => t.id === it.themeId)?.name ?? 'theme'}` : ''}</div>
                </div>
                {isLive && <span className="chip live">LIVE</span>}
                <div className="row-actions">
                  <button className="btn icon ghost" aria-label={`Details for ${it.title}`} title="Rename or add a note"
                    onClick={(e) => { e.stopPropagation(); setModal({ kind: 'note', id: it.id }) }}><NoteIcon /></button>
                  <button className="btn icon ghost" aria-label={`Show ${it.title} live`} title="Go live" onClick={(e) => { e.stopPropagation(); goLive(it) }}><Play /></button>
                </div>
              </li>
              {open.has(it.id) && it.payload.slides.map((sl, si) => (
                <li key={`${it.id}-${si}`} className={`list-row sub-row${isLive && live?.live.slide === si ? ' is-live' : ''}`} tabIndex={0}
                  onClick={() => attempt(() => call('live.preview', it, si))} onDoubleClick={() => attempt(() => call('live.goLive', it, si))}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); attempt(() => call('live.goLive', it, si)) } }}
                  title="Double-click to show this slide live">
                  <span className="chip">{sl.label.length > 8 ? sl.label.split(' ').pop() : sl.label}</span>
                  <span className="truncate row-sub">{stripTags(sl.text).split('\n')[0]}</span>
                </li>
              ))}
              </Fragment>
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
