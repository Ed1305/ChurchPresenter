import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'

const EVENTS = new Set(['live:state', 'settings:changed', 'speech:transcript', 'displays:changed', 'service:changed', 'service:add', 'obs:status'])

const bridge = {
  call: (method: string, ...args: unknown[]) => ipcRenderer.invoke('api', method, args),
  on(event: string, cb: (payload: any) => void): () => void {
    if (!EVENTS.has(event)) throw new Error(`Unknown event ${event}`)
    const h = (_e: IpcRendererEvent, payload: unknown) => cb(payload)
    ipcRenderer.on(event, h)
    return () => ipcRenderer.removeListener(event, h)
  },
  sendAudio: (chunk: ArrayBuffer) => ipcRenderer.send('speech:audio', chunk)
}

contextBridge.exposeInMainWorld('cp', bridge)
export type Bridge = typeof bridge
