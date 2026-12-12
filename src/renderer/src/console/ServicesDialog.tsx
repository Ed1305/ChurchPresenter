import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import type { ServiceSummary } from '@shared/types'
import { call } from '../api'
import { Modal } from '../components/Modal'
import { attempt, useStore } from '../store'

/** S22: open a saved service. */
export function ServicesDialog({ onClose }: { onClose(): void }) {
  const [rows, setRows] = useState<ServiceSummary[] | null>(null)
  const { service, openService } = useStore()
  const load = () => attempt(() => call<ServiceSummary[]>('services.list')).then((r) => r && setRows(r))
  useEffect(() => { load() }, [])
  const open = async (id: string) => {
    if (service.dirty && !confirm('Open another service? Unsaved changes to this one will be lost.')) return
    await attempt(() => openService(id))
    onClose()
  }
  return (
    <Modal small title="Open a service" onClose={onClose}
      footer={<button className="btn" onClick={() => attempt(async () => {
        if (service.dirty && !confirm('Open another service? Unsaved changes to this one will be lost.')) return
        const svc = await call<import('@shared/types').Service | null>('services.importFile')
        if (svc) { useStore.getState().setService(svc, true); onClose() }
      })}>Open a .cpservice file…</button>}>
      {rows?.length === 0 && <div className="empty">No saved services yet. Build one and press Save.</div>}
      <ul className="list">
        {rows?.map((r) => (
          <li key={r.id} className="list-row" tabIndex={0} onClick={() => open(r.id)} onKeyDown={(e) => e.key === 'Enter' && open(r.id)}>
            <div className="grow"><div className="row-title truncate">{r.name}</div>
              <div className="row-sub">{r.itemCount} item{r.itemCount === 1 ? '' : 's'} · saved {new Date(r.updatedAt).toLocaleString()}</div></div>
            <button className="btn icon ghost danger" aria-label={`Delete ${r.name}`}
              onClick={(e) => { e.stopPropagation(); if (confirm(`Delete "${r.name}"?`)) attempt(async () => { await call('services.delete', r.id); load() }) }}><Trash2 /></button>
          </li>
        ))}
      </ul>
    </Modal>
  )
}
