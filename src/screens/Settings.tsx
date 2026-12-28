import { useState } from 'react'
import { Card } from '../components/Card.tsx'
import { content } from '../content/bundle.ts'
import { update, useProgress } from '../storage/store.ts'

export function Settings({ onBack }: { onBack: () => void }) {
  const p = useProgress()
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no')
  const copy = async () => {
    const list = p.disagreements.map((d) => ({ ...d, date: new Date(d.at).toISOString(), exercise: content.exercises.find((e) => e.id === d.exerciseId) }))
    try { await navigator.clipboard.writeText(JSON.stringify(list, null, 2)); setCopied('yes') } catch { setCopied('failed') }
  }
  return (
    <main className="settings">
      <button className="quiet" onClick={onBack}>Back</button>
      <h1>Settings</h1>
      <section>
        <label className="toggle">
          <span><b>Four-colour deck</b><small>Each suit has its own colour. Turn it off for red and black.</small></span>
          <input type="checkbox" role="switch" checked={p.settings.fourColour} onChange={(e) => update((s) => ({ settings: { ...s.settings, fourColour: e.target.checked } }))} />
        </label>
        <div className="deck-preview">{['As', 'Kh', 'Qd', 'Jc'].map((c) => <Card key={c} card={c} />)}</div>
      </section>
      <section>
        <b>Answers you disagree with</b>
        <p>{p.disagreements.length === 0 ? 'None yet. After an answer, tap “I disagree” to save it here.' : `${p.disagreements.length} saved. Copy the list and paste it into your chat with Claude.`}</p>
        {p.disagreements.length > 0 && <button className="quiet" onClick={copy}>{copied === 'yes' ? 'Copied' : 'Copy the list'}</button>}
        {copied === 'failed' && <p>The list could not be copied. Allow clipboard access and try again.</p>}
      </section>
      <section>
        <b>Fair play</b>
        <p>This is a study tool. Close it before you play online: most sites forbid any outside help during a game.</p>
      </section>
    </main>
  )
}
