// A small in-memory cache for passages read from an online Bible service. Publishers allow only
// a little text to be kept (Crossway: at most 500 verses), so it holds at most `max` verses,
// drops the oldest first, and is never written to disk.
import type { VerseText } from '@shared/types'

export const ONLINE_CACHE_MAX_VERSES = 500

export class PassageCache<T extends { verses: VerseText[] }> {
  private map = new Map<string, T>()
  private count = 0
  constructor(private max = ONLINE_CACHE_MAX_VERSES) {}

  get size(): number { return this.count }
  clear(): void { this.map.clear(); this.count = 0 }

  get(key: string): T | undefined {
    const hit = this.map.get(key)
    if (hit) { this.map.delete(key); this.map.set(key, hit) } // most recently used last
    return hit
  }

  set(key: string, value: T): void {
    if (value.verses.length > this.max) return
    const old = this.map.get(key)
    if (old) { this.map.delete(key); this.count -= old.verses.length }
    this.map.set(key, value)
    this.count += value.verses.length
    for (const [k, v] of this.map) {
      if (this.count <= this.max) break
      this.map.delete(k)
      this.count -= v.verses.length
    }
  }
}
