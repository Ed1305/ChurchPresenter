import { useState } from 'react'
import { FileDown, Printer } from 'lucide-react'
import { stripTags } from '@shared/tags'
import type { Service } from '@shared/types'
import { call } from '../api'
import { Modal } from '../components/Modal'
import { attempt, useStore } from '../store'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Builds a plain, printable run sheet. Colours here are print colours, not app tokens. */
function runSheet(svc: Service, o: { words: boolean; notes: boolean; footer: boolean }): string {
  const items = svc.items.map((it, i) => `
    <section>
      <h2><span>${i + 1}.</span> ${esc(it.title)}</h2>
      ${o.notes && it.notes ? `<p class="note">${esc(it.notes)}</p>` : ''}
      ${o.words ? it.payload.slides.filter((s) => !s.image && !s.media).map((s) => `<div class="slide"><b>${esc(s.label)}</b><pre>${esc(stripTags(s.text))}</pre></div>`).join('') : ''}
      ${o.footer && it.payload.footer.length ? `<p class="foot">${esc(it.payload.footer.join(' · '))}</p>` : ''}
    </section>`).join('')
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(svc.name)}</title><style>
    body{font-family:"Segoe UI",Arial,sans-serif;color:#111;margin:24px;font-size:12pt}
    h1{font-size:20pt;margin:0 0 4px} .date{color:#555;margin:0 0 18px}
    section{break-inside:avoid;border-top:1px solid #ccc;padding:10px 0}
    h2{font-size:14pt;margin:0 0 6px} h2 span{color:#888;margin-right:6px}
    .note{background:#fff7d6;padding:6px 8px;margin:4px 0} .foot{color:#666;font-size:9pt}
    .slide{display:grid;grid-template-columns:48px 1fr;gap:8px;margin:4px 0} pre{font-family:inherit;white-space:pre-wrap;margin:0}
  </style></head><body><h1>${esc(svc.name)}</h1><p class="date">${svc.serviceDate ? esc(new Date(svc.serviceDate).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })) : ''}</p>${items}</body></html>`
}

/** S25: print the order of service. */
export function PrintDialog({ onClose }: { onClose(): void }) {
  const service = useStore((s) => s.service)
  const [o, setO] = useState({ words: false, notes: true, footer: false })
  const go = (mode: 'print' | 'pdf') => attempt(async () => { await call('print.html', runSheet(service, o), mode, service.name); onClose() })
  return (
    <Modal small title="Print the order of service" onClose={onClose}
      footer={<><button className="btn" onClick={() => go('pdf')}><FileDown /> Save as PDF</button><button className="btn primary" onClick={() => go('print')}><Printer /> Print…</button></>}>
      <label className="row"><input type="checkbox" checked={o.notes} onChange={(e) => setO({ ...o, notes: e.target.checked })} /> Include notes</label>
      <label className="row"><input type="checkbox" checked={o.words} onChange={(e) => setO({ ...o, words: e.target.checked })} /> Include all the words (song lyrics, verses)</label>
      <label className="row"><input type="checkbox" checked={o.footer} onChange={(e) => setO({ ...o, footer: e.target.checked })} /> Include authors and copyright</label>
    </Modal>
  )
}
