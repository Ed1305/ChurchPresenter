/// <reference lib="webworker" />
// Offline speech engine: Whisper (multilingual) running in this worker through
// transformers.js / ONNX Runtime (WebGPU when available, otherwise WebAssembly).
// The model is downloaded once from the Hugging Face hub and cached on disk.
import { env, pipeline } from '@huggingface/transformers'

type In =
  | { type: 'load'; model: 'base' | 'small'; ortBase: string }
  | { type: 'transcribe'; id: number; audio: Float32Array; language: 'en' | 'fr' | null }

let asr: any = null
let loading: Promise<void> | null = null

const post = (m: unknown) => (self as unknown as Worker).postMessage(m)

async function load(model: 'base' | 'small', ortBase: string) {
  env.allowLocalModels = false
  env.useBrowserCache = true
  const wasm = (env.backends as any).onnx?.wasm
  if (wasm) {
    wasm.wasmPaths = ortBase
    wasm.numThreads = typeof SharedArrayBuffer !== 'undefined' ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1)) : 1
  }
  const hasGpu = !!(navigator as any).gpu && !!(await (navigator as any).gpu.requestAdapter().catch(() => null))
  const device = hasGpu ? 'webgpu' : 'wasm'
  const files = new Map<string, number>()
  asr = await pipeline('automatic-speech-recognition', `onnx-community/whisper-${model}`, {
    device,
    dtype: hasGpu ? { encoder_model: 'fp32', decoder_model_merged: 'q4' } : 'q8',
    progress_callback: (p: any) => {
      if (p.status === 'progress' && p.file) {
        files.set(p.file, p.progress ?? 0)
        const avg = [...files.values()].reduce((a, b) => a + b, 0) / files.size
        post({ type: 'progress', progress: Math.round(avg) })
      }
    }
  } as any)
  // warm up so the first real phrase is not slow
  await asr(new Float32Array(16000), { language: 'english', task: 'transcribe' })
  post({ type: 'ready', device })
}

self.onmessage = async (e: MessageEvent<In>) => {
  const m = e.data
  try {
    if (m.type === 'load') {
      loading ??= load(m.model, m.ortBase)
      await loading
    } else if (m.type === 'transcribe') {
      if (!asr) { post({ type: 'result', id: m.id, texts: [] }); return }
      // Whisper here never guesses the language: with none given it writes everything as English,
      // which garbles French. So "English + French" listens to each window once in each language,
      // French first (the preacher), then English (the translator).
      const langs: ('fr' | 'en')[] = m.language ? [m.language] : ['fr', 'en']
      const texts: { text: string; language: 'fr' | 'en' }[] = []
      for (const lang of langs) {
        const out = await asr(m.audio, { task: 'transcribe', language: lang === 'fr' ? 'french' : 'english', return_timestamps: false })
        const text = String((Array.isArray(out) ? out[0]?.text : out?.text) ?? '').trim()
        if (text) texts.push({ text, language: lang })
      }
      post({ type: 'result', id: m.id, texts })
    }
  } catch (err) {
    loading = null
    post({ type: 'error', message: (err as Error).message || String(err) })
  }
}
