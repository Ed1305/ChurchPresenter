import { useEffect, useState } from 'react'

/** Current time, refreshed every `ms` (0 = never). */
export function useNow(ms: number): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!ms) { setNow(Date.now()); return }
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}
