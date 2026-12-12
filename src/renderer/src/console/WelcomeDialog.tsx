import type { ReactNode } from 'react'
import { BookOpen, Ear, MonitorPlay, Radio } from 'lucide-react'
import { Modal } from '../components/Modal'
import { attempt, useStore } from '../store'

/** S23: first run. Points at the four things worth knowing; nothing is required. */
export function WelcomeDialog({ onClose }: { onClose(): void }) {
  const { setModal, updateSettings, bibles } = useStore()
  const done = () => { attempt(() => updateSettings({ firstRunDone: true })); onClose() }
  const step = (icon: ReactNode, title: string, body: string, action?: { label: string; run(): void }) => (
    <div className="row welcome-step">
      {icon}
      <div className="grow"><div className="row-title">{title}</div><div className="row-sub">{body}</div></div>
      {action && <button className="btn" onClick={action.run}>{action.label}</button>}
    </div>
  )
  return (
    <Modal title="Welcome to ChurchPresenter" onClose={done} footer={<button className="btn primary" onClick={done}>Get started</button>}>
      {step(<MonitorPlay />, 'Pick the projector screen', 'At the top, choose the output screen and press Show output.')}
      {step(<BookOpen />, `Bibles: ${bibles.map((b) => b.abbreviation).join(', ') || 'none yet'}`, 'The King James and the French Darby are included. Add Louis Segond or another Bible from a file.',
        { label: 'Add a Bible', run: () => setModal({ kind: 'bible-import' }) })}
      {step(<Ear />, 'Let it find the verses', 'In the Listen tab, press Start listening during the sermon. The first start downloads the speech model once.')}
      {step(<Radio />, 'Connect OBS and phones', 'OBS & devices shows the address to paste into an OBS Browser Source, plus the stage view and phone remote.',
        { label: 'Show addresses', run: () => { attempt(() => updateSettings({ firstRunDone: true })); setModal({ kind: 'settings', id: 'network' }) } })}
    </Modal>
  )
}
