import { useState } from 'react'
import { Modal } from '../components/Modal'
import { useStore } from '../store'

/** S10: note on a service item (shown as a tooltip and on the stage view). */
export function NoteDialog({ id, onClose }: { id: string; onClose(): void }) {
  const item = useStore((s) => s.service.items.find((i) => i.id === id))
  const updateItem = useStore((s) => s.updateItem)
  const [text, setText] = useState(item?.notes ?? '')
  if (!item) return null
  return (
    <Modal small title={`Note: ${item.title}`} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={() => { updateItem(id, { notes: text.trim() }); onClose() }}>Save note</button></>}>
      <textarea className="textarea" rows={4} value={text} aria-label="Note" onChange={(e) => setText(e.target.value)} placeholder="For example: worship leader repeats the chorus twice" />
    </Modal>
  )
}
