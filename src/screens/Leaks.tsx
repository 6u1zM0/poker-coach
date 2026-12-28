import { RichText } from '../components/Text.tsx'
import { content } from '../content/bundle.ts'
import { findLeaks } from '../learning/leaks.ts'
import { useProgress } from '../storage/store.ts'

export function Leaks({ onBack, onUnit }: { onBack: () => void; onUnit: (id: number) => void }) {
  const { answers } = useProgress()
  const leaks = findLeaks(content.exercises, answers)
  return (
    <main className="page">
      <button className="quiet back" onClick={onBack}>Back</button>
      <h1>My leaks</h1>
      <p className="intro">{leaks.length
        ? 'Patterns in your recent answers. Each one looks at your last 12 chances at most.'
        : answers.length < 20
          ? 'Nothing to report yet. A pattern shows up here once you have missed the same kind of decision twice.'
          : 'No repeated pattern in your recent answers. Keep going.'}</p>
      {leaks.map((l) => (
        <section key={l.id} className="leak">
          <h2>{l.text}</h2>
          <p className="count">Missed {l.missed} of the last {l.chances} chances{l.improving && '. Your last three were right: this one is improving'}.</p>
          <p><RichText>{l.advice}</RichText></p>
          <button className="quiet" onClick={() => onUnit(l.unit)}>Practise: {content.units.find((u) => u.id === l.unit)?.title}</button>
        </section>
      ))}
    </main>
  )
}
