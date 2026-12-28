import { useState } from 'react'
import { RichText } from '../components/Text.tsx'
import { VerdictIcon } from '../components/Verdict.tsx'
import type { Lecture } from '../content/types.ts'

export function LectureScreen({ lecture, onDone }: { lecture: Lecture; onDone: () => void }) {
  const [choice, setChoice] = useState<number | null>(null)
  const { check } = lecture
  const right = choice !== null && check.options[choice].correct
  return (
    <main className="lecture">
      <article>
        <p className="eyebrow">Mini lecture</p>
        <h1>{lecture.title}</h1>
        {lecture.blocks.map((b, i) => (
          <div key={i} className={`block ${b.type}`}>
            {b.type === 'example' && <h2>Worked example</h2>}
            {b.type === 'takeaway' && <h2>Remember this</h2>}
            <p><RichText>{b.text}</RichText></p>
          </div>
        ))}
        <section className="lecture-check">
          <h2>One question</h2>
          <p><RichText>{check.question}</RichText></p>
          <div className="options">
            {check.options.map((o, i) => (
              <button key={o.label} className="option" disabled={choice !== null} aria-pressed={choice === i} onClick={() => setChoice(i)}>
                {choice !== null && (o.correct || i === choice) && <VerdictIcon verdict={o.correct ? 'best' : 'mistake'} />}
                {o.label}
              </button>
            ))}
          </div>
          {choice !== null && (
            <div aria-live="polite">
              <p><b>{right ? 'Correct.' : 'Not quite.'}</b> <RichText>{check.explanation}</RichText></p>
              <button className="primary" onClick={onDone}>Finish this set</button>
            </div>
          )}
        </section>
      </article>
    </main>
  )
}
