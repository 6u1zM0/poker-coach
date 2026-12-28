import { content } from '../content/bundle.ts'
import { SET_LENGTH, currentSet } from '../learning/session.ts'
import { useProgress } from '../storage/store.ts'

export function Home({ onStart, onSettings }: { onStart: () => void; onSettings: () => void }) {
  const p = useProgress()
  const set = currentSet(p.answers, p.lecturesRead).length
  const seen = new Set(p.answers.map((a) => a.exerciseId))
  return (
    <main className="home">
      <section className="hello">
        <h1>Poker Coach</h1>
        <p>Ten hands, then a short lecture. Take all the time you need.</p>
        <button className="primary" onClick={onStart}>
          {set === 0 ? 'Start a set' : set >= SET_LENGTH ? 'Read your mini lecture' : `Continue: hand ${set + 1} of ${SET_LENGTH}`}
        </button>
        <button className="quiet" onClick={onSettings}>Settings</button>
      </section>
      <ol className="path" aria-label="Learning path">
        {content.units.map((u) => {
          const all = content.exercises.filter((e) => e.unit === u.id)
          const n = all.filter((e) => seen.has(e.id)).length
          return (
            <li key={u.id} className={all.length ? '' : 'later'}>
              <span className="unit-no">{u.id}</span>
              <span><b>{u.title}</b><small>{u.summary}</small></span>
              <span className="unit-state">{all.length ? `${n} of ${all.length} tried` : 'Coming later'}</span>
            </li>
          )
        })}
      </ol>
    </main>
  )
}
