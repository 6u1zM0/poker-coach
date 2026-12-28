import { content } from '../content/bundle.ts'
import { streak, totalXp } from '../learning/progress.ts'
import { SET_LENGTH, currentSet, currentUnit, dueNow, mastery } from '../learning/session.ts'
import { useProgress } from '../storage/store.ts'

export type Page = 'leaks' | 'library' | 'glossary' | 'settings'

export function Home({ onStart, onUnit, onPage }: { onStart: () => void; onUnit: (id: number) => void; onPage: (p: Page) => void }) {
  const p = useProgress()
  const now = Date.now()
  const set = currentSet(p.answers, p.lecturesRead).length
  const levels = mastery(content.exercises, p.answers)
  const current = currentUnit(content.units, content.exercises, p.answers, p.focusUnit)
  const s = streak([...p.answers, ...p.lecturesRead].map((x) => x.at), now)
  const due = dueNow(p.answers, now).length
  return (
    <main className="home">
      <section className="hello">
        <h1>Poker Coach</h1>
        <p>Ten hands, then a short lecture. Take all the time you need.</p>
        <button className="primary" onClick={onStart}>
          {set === 0 ? 'Start a set' : set >= SET_LENGTH ? 'Read your mini lecture' : `Continue: hand ${set + 1} of ${SET_LENGTH}`}
        </button>
        <dl className="stats">
          <div><dt>Streak</dt><dd>{s.days} {s.days === 1 ? 'day' : 'days'}</dd></div>
          <div><dt>XP</dt><dd>{totalXp(p.answers, p.lecturesRead)}</dd></div>
          <div><dt>To review</dt><dd>{due}</dd></div>
        </dl>
        {s.days > 0 && !s.today && <p className="hint">Practise today to extend your streak. One missed day a week is free.</p>}
        <nav>
          {([['leaks', 'My leaks'], ['library', 'Library'], ['glossary', 'Glossary'], ['settings', 'Settings']] as const).map(([id, label]) => (
            <button key={id} className="quiet" onClick={() => onPage(id)}>{label}</button>
          ))}
        </nav>
      </section>
      <ol className="path" aria-label="Learning path">
        {content.units.map((u) => {
          const m = levels.get(u.id)
          if (!m) return null
          const pct = Math.round(m.share * 100)
          return (
            <li key={u.id}>
              <button className={`unit${u.id === current ? ' now' : ''}`} onClick={() => onUnit(u.id)}>
                <span className="unit-no">{u.id}</span>
                <span className="unit-main">
                  <b>{u.title}</b><small>{u.summary}</small>
                  <span className="meter" aria-hidden="true"><i style={{ width: `${pct}%` }} /></span>
                </span>
                <span className="unit-state">
                  {m.done ? 'Mastered' : u.id === current ? 'Current unit' : `Level ${m.level} of 3`}<br />{pct}%
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </main>
  )
}
