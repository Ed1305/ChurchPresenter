import { useRef } from 'react'

/** Draggable, keyboard-accessible divider between two panes. `onMove` gets the pointer delta in px. */
export function Splitter({ label, onMove, onReset }: { label: string; onMove(dx: number): void; onReset(): void }) {
  const last = useRef<number | null>(null)
  return (
    <div className="splitter" role="separator" aria-orientation="vertical" aria-label={label} tabIndex={0} title="Drag to resize, double-click to reset"
      onPointerDown={(e) => { last.current = e.clientX; e.currentTarget.setPointerCapture(e.pointerId) }}
      onPointerMove={(e) => { if (last.current === null) return; onMove(e.clientX - last.current); last.current = e.clientX }}
      onPointerUp={() => { last.current = null }}
      onDoubleClick={onReset}
      onKeyDown={(e) => { if (e.key === 'ArrowLeft') onMove(-24); if (e.key === 'ArrowRight') onMove(24) }} />
  )
}
