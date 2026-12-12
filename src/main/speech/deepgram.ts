// Cloud speech engine (optional): streams 16 kHz PCM to Deepgram's live API and relays
// transcripts. Uses the church's own API key; nothing is sent unless the operator picks
// the cloud engine and presses Start.
import WebSocket from 'ws'

export interface TranscriptEvent { text: string; final: boolean; language?: 'en' | 'fr'; error?: string; status?: 'open' | 'closed' }

export class DeepgramStream {
  private ws: WebSocket | null = null
  private keepAlive: NodeJS.Timeout | null = null

  constructor(private key: string, private onEvent: (e: TranscriptEvent) => void) {}

  start(language: 'auto' | 'en' | 'fr'): void {
    this.stop()
    const params = new URLSearchParams({
      model: 'nova-3',
      language: language === 'auto' ? 'multi' : language,
      encoding: 'linear16', sample_rate: '16000', channels: '1',
      interim_results: 'true', smart_format: 'true', punctuate: 'true', endpointing: '300'
    })
    const ws = new WebSocket(`wss://api.deepgram.com/v1/listen?${params}`, { headers: { Authorization: `Token ${this.key}` } })
    this.ws = ws
    ws.on('open', () => {
      this.onEvent({ text: '', final: false, status: 'open' })
      this.keepAlive = setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'KeepAlive' })) }, 8000)
    })
    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString())
        if (msg.type !== 'Results') return
        const alt = msg.channel?.alternatives?.[0]
        const text: string = alt?.transcript ?? ''
        if (!text) return
        const lang = (alt?.languages?.[0] ?? msg.metadata?.language ?? '') as string
        this.onEvent({ text, final: !!msg.is_final, language: lang.startsWith('fr') ? 'fr' : lang.startsWith('en') ? 'en' : undefined })
      } catch { /* ignore malformed frames */ }
    })
    ws.on('unexpected-response', (_req, res) => {
      this.onEvent({ text: '', final: false, error: res.statusCode === 401 ? 'Deepgram rejected the API key.' : `Deepgram refused the connection (HTTP ${res.statusCode}).` })
    })
    ws.on('error', (err) => this.onEvent({ text: '', final: false, error: `Cloud speech error: ${err.message}` }))
    ws.on('close', () => { this.clearKeepAlive(); this.onEvent({ text: '', final: false, status: 'closed' }) })
  }

  send(pcm16: ArrayBuffer): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(Buffer.from(pcm16))
  }

  stop(): void {
    this.clearKeepAlive()
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ type: 'CloseStream' }))
        this.ws.close()
      } catch { /* already closed */ }
    }
    this.ws = null
  }

  private clearKeepAlive(): void {
    if (this.keepAlive) clearInterval(this.keepAlive)
    this.keepAlive = null
  }
}
