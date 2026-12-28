import { useRef, useState } from 'react'
import { Card } from '../components/Card.tsx'
import { content } from '../content/bundle.ts'
import { exportProgress, parseBackup, saveFile } from '../storage/backup.ts'
import { update, useProgress, type Progress } from '../storage/store.ts'

export function Settings({ onBack }: { onBack: () => void }) {
  const p = useProgress()
  const input = useRef<HTMLInputElement>(null)
  const [found, setFound] = useState<Progress | null>(null)
  const [message, setMessage] = useState('')

  const read = async (file?: File) => {
    setFound(null)
    setMessage('')
    if (!file) return
    try { setFound(parseBackup(await file.text())) } catch (e) { setMessage((e as Error).message) }
    if (input.current) input.current.value = ''
  }
  const saveDisagreements = () => saveFile('poker-coach-disagreements.json', JSON.stringify(
    p.disagreements.map((d) => ({ ...d, date: new Date(d.at).toISOString(), exercise: content.exercises.find((e) => e.id === d.exerciseId) })), null, 2))

  return (
    <main className="page settings">
      <button className="quiet back" onClick={onBack}>Back</button>
      <h1>Settings</h1>
      <section>
        <label className="toggle">
          <span><b>Four-colour deck</b><small>Each suit has its own colour. Turn it off for red and black.</small></span>
          <input type="checkbox" role="switch" checked={p.settings.fourColour} onChange={(e) => update((s) => ({ settings: { ...s.settings, fourColour: e.target.checked } }))} />
        </label>
        <div className="deck-preview">{['As', 'Kh', 'Qd', 'Jc'].map((c) => <Card key={c} card={c} />)}</div>
      </section>
      <section>
        <h2>Backup</h2>
        <p>Your progress is stored only on this device. {p.lastBackup ? `Last export: ${new Date(p.lastBackup).toLocaleDateString('en', { dateStyle: 'long' })}.` : 'You have not exported it yet.'}</p>
        <div className="row">
          <button className="quiet" onClick={() => exportProgress(p)}>Export progress</button>
          <button className="quiet" onClick={() => input.current?.click()}>Import progress</button>
          <input ref={input} type="file" accept="application/json,.json" hidden onChange={(e) => read(e.target.files?.[0])} />
        </div>
        {found && (
          <div className="confirm" role="alert">
            <p>This backup has {found.answers.length} answers and {found.lecturesRead.length} lectures. It replaces the {p.answers.length} answers on this device.</p>
            <div className="row">
              <button className="primary" onClick={() => { update(() => found); setFound(null); setMessage('Progress imported.') }}>Replace my progress</button>
              <button className="quiet" onClick={() => setFound(null)}>Cancel</button>
            </div>
          </div>
        )}
        {message && <p role="status">{message}</p>}
      </section>
      <section>
        <h2>Answers you disagree with</h2>
        <p>{p.disagreements.length === 0 ? 'None yet. After an answer, tap “I disagree” to save it here.' : `${p.disagreements.length} saved. Export the list and send it to Claude for review.`}</p>
        {p.disagreements.length > 0 && <button className="quiet" onClick={saveDisagreements}>Export the list</button>}
      </section>
      <section>
        <h2>Fair play</h2>
        <p>This is a study tool. Close it before you play online: most sites forbid outside help during a game.</p>
      </section>
    </main>
  )
}
