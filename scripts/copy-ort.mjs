// Copies the ONNX Runtime WebAssembly files next to the renderer so offline speech
// recognition never needs the internet (only the Whisper model is downloaded, once).
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const src = 'node_modules/onnxruntime-web/dist'
const dst = 'src/renderer/public/ort'
if (!existsSync(src)) { console.warn('[copy-ort] onnxruntime-web not installed; skipping'); process.exit(0) }
mkdirSync(dst, { recursive: true })
let n = 0
for (const f of readdirSync(src)) {
  if (!/^ort-wasm-simd-threaded.*\.(wasm|mjs)$/.test(f)) continue
  const from = join(src, f)
  const to = join(dst, f)
  if (existsSync(to) && statSync(to).size === statSync(from).size) continue
  copyFileSync(from, to)
  n++
}
console.log(`[copy-ort] ${n} file(s) updated in ${dst}`)
