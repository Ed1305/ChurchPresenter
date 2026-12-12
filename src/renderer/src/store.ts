import { create } from 'zustand'
import type { BibleInfo, Detection, LiveState, Service, ServiceItem, Settings, Theme } from '@shared/types'
import { call } from './api'
import { setCustomTags } from '@shared/tags'

// every settings update also refreshes the custom formatting tags
useStoreSubscribe()

export interface Toast { id: number; text: string; kind: 'info' | 'error' | 'success' }
export interface DetectionCard extends Detection { text: string; label: string; bibleId: string; secondId?: string | null; status: 'new' | 'previewed' | 'live' | 'added' | 'dismissed' }

const newService = (): Service => ({
  id: crypto.randomUUID(),
  name: `Service ${new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`,
  serviceDate: new Date().toISOString().slice(0, 10), themeId: null, items: [], dirty: false
})

interface State {
  settings: Settings | null
  live: LiveState | null
  bibles: BibleInfo[]
  themes: Theme[]
  service: Service
  selectedItemId: string | null
  toasts: Toast[]
  detections: DetectionCard[]
  modal: { kind: 'song' | 'custom' | 'alert' | 'settings' | 'services' | 'note' | 'bible-import' | 'theme' | 'maint' | 'print' | 'welcome' | 'bible-edit'; id?: string } | null

  toast(text: string, kind?: Toast['kind']): void
  setModal(m: State['modal']): void
  loadAll(): Promise<void>
  updateSettings(patch: Partial<Settings>): Promise<void>
  setService(svc: Service, dirty?: boolean): void
  addItem(item: ServiceItem, afterSelected?: boolean, at?: number): void
  updateItem(id: string, patch: Partial<ServiceItem>): void
  removeItem(id: string): void
  moveItem(id: string, to: number): void
  selectItem(id: string | null): void
  saveService(): Promise<void>
  openService(id: string): Promise<void>
  newService(): void
  pushDetection(d: DetectionCard): void
  setDetectionStatus(id: string, status: DetectionCard['status']): void
  clearDetections(): void
}

let toastId = 0

export const useStore = create<State>((set, get) => ({
  settings: null,
  live: null,
  bibles: [],
  themes: [],
  service: newService(),
  selectedItemId: null,
  toasts: [],
  detections: [],
  modal: null,

  toast(text, kind = 'info') {
    const id = ++toastId
    set((s) => ({ toasts: [...s.toasts, { id, text, kind }] }))
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), kind === 'error' ? 6000 : 3500)
  },
  setModal: (modal) => set({ modal }),

  async loadAll() {
    const [settings, live, bibles, themes] = await Promise.all([
      call<Settings>('settings.get'), call<LiveState>('live.state'), call<BibleInfo[]>('bibles.list'), call<Theme[]>('themes.list')
    ])
    set({ settings, live, bibles, themes })
  },
  async updateSettings(patch) {
    const settings = await call<Settings>('settings.set', patch)
    set({ settings })
  },

  setService(svc, dirty = true) {
    set({ service: { ...svc, dirty } })
    call('live.setService', { items: svc.items, themeId: svc.themeId }).catch(() => {})
  },
  addItem(item, afterSelected = false, at) {
    const { service, selectedItemId } = get()
    const items = [...service.items]
    const idx = afterSelected && selectedItemId ? items.findIndex((i) => i.id === selectedItemId) : -1
    if (at !== undefined) items.splice(Math.max(0, Math.min(at, items.length)), 0, item)
    else if (idx >= 0) items.splice(idx + 1, 0, item)
    else items.push(item)
    get().setService({ ...service, items })
    set({ selectedItemId: item.id })
  },
  updateItem(id, patch) {
    const { service } = get()
    get().setService({ ...service, items: service.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) })
  },
  removeItem(id) {
    const { service, selectedItemId } = get()
    const idx = service.items.findIndex((i) => i.id === id)
    const items = service.items.filter((i) => i.id !== id)
    get().setService({ ...service, items })
    if (selectedItemId === id) set({ selectedItemId: items[Math.min(idx, items.length - 1)]?.id ?? null })
  },
  moveItem(id, to) {
    const { service } = get()
    const items = [...service.items]
    const from = items.findIndex((i) => i.id === id)
    if (from < 0) return
    const [it] = items.splice(from, 1)
    items.splice(Math.max(0, Math.min(to, items.length)), 0, it)
    get().setService({ ...service, items })
  },
  selectItem: (id) => set({ selectedItemId: id }),

  async saveService() {
    const saved = await call<Service>('services.save', get().service)
    set({ service: { ...saved, dirty: false } })
    get().toast('Service saved', 'success')
  },
  async openService(id) {
    const svc = await call<Service>('services.get', id)
    get().setService(svc, false)
    set({ selectedItemId: svc.items[0]?.id ?? null })
  },
  newService() {
    get().setService(newService(), false)
    set({ selectedItemId: null })
  },

  pushDetection(d) {
    set((s) => {
      let list = s.detections
      if (d.supersedes) list = list.map((x) => (x.id === d.supersedes && x.status === 'new' ? { ...x, status: 'dismissed' as const } : x))
      return { detections: [d, ...list].slice(0, 50) }
    })
  },
  setDetectionStatus(id, status) {
    set((s) => ({ detections: s.detections.map((d) => (d.id === id ? { ...d, status } : d)) }))
  },
  clearDetections: () => set({ detections: [] })
}))

function useStoreSubscribe() {
  queueMicrotask(() => useStore.subscribe((st, prev) => { if (st.settings !== prev.settings) setCustomTags(st.settings?.customTags) }))
}

/** Wraps an async action and shows its error as a toast. */
export async function attempt<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn()
  } catch (e) {
    useStore.getState().toast((e as Error).message, 'error')
    return undefined
  }
}
