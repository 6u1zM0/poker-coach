import { content } from '../content/bundle.ts'
import { isGood } from '../learning/session.ts'
import { useProgress } from '../storage/store.ts'

export function Welcome({ onTest, onSkip }: { onTest: () => void; onSkip: () => void }) {
  return (
    <main className="welcome">
      <h1>Welcome to Poker Coach</h1>
      <p>Start with {content.placement.length} questions, so the exercises fit your level. You will not see the answers during the test. Anything you miss comes back later with an explanation.</p>
      <p>You can also skip it and start from the first unit.</p>
      <div>
        <button className="primary" onClick={onTest}>Take the test</button>
        <button className="quiet" onClick={onSkip}>Skip</button>
      </div>
    </main>
  )
}

export function PlacementResult({ onDone }: { onDone: () => void }) {
  const answers = useProgress().answers.filter((a) => a.placement)
  const units = (good: boolean) => content.units.filter((u) => answers.some((a) => isGood(a.verdict) === good && content.exercises.find((e) => e.id === a.exerciseId)?.unit === u.id))
  const solid = units(true), work = units(false)
  return (
    <main className="welcome">
      <h1>{answers.filter((a) => isGood(a.verdict)).length} of {answers.length} good answers</h1>
      {solid.length > 0 && <section><h2>You start one level higher in</h2><ul>{solid.map((u) => <li key={u.id}>{u.title}</li>)}</ul></section>}
      {work.length > 0 && <section><h2>These get extra practice</h2><ul>{work.map((u) => <li key={u.id}>{u.title}</li>)}</ul></section>}
      <div><button className="primary" onClick={onDone}>Go to the learning path</button></div>
    </main>
  )
}
