// Types for the bridge the preload exposes as window.cp (renderer side).
export {}
declare global {
  interface Window {
    cp: {
      call(method: string, ...args: unknown[]): Promise<{ ok: true; data: any } | { ok: false; error: string; examples?: string[] }>
      on(event: 'live:state' | 'settings:changed' | 'speech:transcript' | 'displays:changed' | 'service:changed' | 'service:add' | 'obs:status', cb: (payload: any) => void): () => void
      sendAudio(chunk: ArrayBuffer): void
    }
  }
}
