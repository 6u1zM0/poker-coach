import { useEffect, useRef, useState } from 'react'
import { PriceBar } from '../components/PriceBar.tsx'
import { Table } from '../components/Table.tsx'
import { RichText, plainSuits, usePopover } from '../components/Text.tsx'
import { VERDICT_WORD, VerdictIcon } from '../components/Verdict.tsx'
import type { Confidence, Exercise } from '../content/types.ts'
import type { Answer } from '../learning/session.ts'
import { SET_LENGTH } from '../learning/session.ts'
import { update } from '../storage/store.ts'

const CONFIDENCE: Record<Confidence, [string, string]> = {
  computed: ['Computed', 'The verdict was calculated by the app’s poker tools, under these assumptions:'],
  standard: ['Standard strategy', 'Widely accepted strategy. The numbers are calculated, but the verdict was not solved here. Assumptions:'],
  debatable: ['Debatable', 'Good players disagree on this one. Assumptions:'],
}

const describeAnte = (a: NonNullable<Exercise['hand']>['blinds']['ante']) =>
  a.type === 'none' ? 'no ante' : a.type === 'bigBlind' ? `ante ${a.amount} BB, paid by the big blind` : `ante ${a.amount} BB each`

interface Props {
  exercise: Exercise
  /** Exercises finished in this set, and its length. */
  done: number
  length?: number
  onNext: () => void
  onExit: () => void
  /** The placement test records answers without showing them. */
  placement?: boolean
  review?: boolean
  /** For authors: nothing is saved. */
  preview?: boolean
}

export function Practice({ exercise: e, done, length = SET_LENGTH, onNext, onExit, placement, review, preview }: Props) {
  const [choice, setChoice] = useState<number | null>(null)
  const [reason, setReason] = useState<number | null>(null)
  const [answered, setAnswered] = useState(false)
  const [disagree, setDisagree] = useState<'closed' | 'open' | 'saved'>('closed')
  const result = useRef<HTMLDivElement>(null)
  const show = usePopover()
  const { hand } = e
  const picked = choice === null ? null : e.options[choice]
  const why = reason === null ? null : e.reasons[reason]

  function check() {
    if (!picked) return
    const answer: Answer = {
      exerciseId: e.id, at: Date.now(), option: picked.label, verdict: picked.verdict,
      ...(why && { reason: why.label, reasonFits: why.fits }), ...(placement && { placement }),
    }
    if (!preview) update((p) => ({ answers: [...p.answers, answer] }))
    if (placement) return onNext()
    setAnswered(true)
  }
  useEffect(() => { if (answered) result.current?.focus({ preventScroll: true }) }, [answered])

  const place = Math.min(done + (answered ? 0 : 1), length)
  const good = picked?.verdict === 'best' || picked?.verdict === 'acceptable'
  const [confidence, meaning] = CONFIDENCE[e.confidence]

  return (
    <main className="practice">
      <header className="bar">
        <button className="quiet" onClick={onExit}>{placement ? 'Skip the test' : 'Exit'}</button>
        <div className="steps" role="img" aria-label={`Exercise ${place} of ${length}`}>
          {Array.from({ length }, (_, i) => <i key={i} className={i < done ? 'on' : ''} />)}
        </div>
        <span className="steps-word">{review && 'Review, '}{place} of {length}</span>
      </header>

      <section className="scene">
        {hand ? (
          <>
            <p className="facts">
              <b><RichText>{hand.stage === 'bubble' ? 'Bubble' : hand.stage === 'final table' ? 'Final table' : hand.stage === 'cash game' ? 'Cash game' : `${hand.stage[0].toUpperCase()}${hand.stage.slice(1)} stage`}</RichText></b>
              {' '}<RichText>{`Blinds ${hand.blinds.sb} and ${hand.blinds.bb} BB, ${describeAnte(hand.blinds.ante)}${hand.rake ? `, rake ${hand.rake.percent * 100}% up to ${hand.rake.cap} BB` : ''}. You started the hand with ${hand.hero.stackBB} BB.`}</RichText>
            </p>
            <Table hand={hand} />
            <ol className="story" aria-label="Action so far">
              {hand.story.map((line, i) => <li key={i}><RichText>{line}</RichText></li>)}
            </ol>
            {answered && e.maths.heroEquity !== undefined && <PriceBar needed={e.maths.equityNeeded} have={e.maths.heroEquity} />}
          </>
        ) : (
          <div className="talk"><p><RichText>{e.question}</RichText></p></div>
        )}
      </section>

      <section className="panel">
        {!answered || !picked ? (
          <>
            <div className="panel-body">
              <h1>{hand ? <RichText>{e.question}</RichText> : 'Your answer?'}</h1>
              <div className="options" role="group" aria-label="Your play">
                {e.options.map((o, i) => (
                  <button key={o.label} className="option" aria-pressed={choice === i} onClick={() => setChoice(i)}>{o.label}</button>
                ))}
              </div>
              <div className={`why${choice === null ? ' waiting' : ''}`}>
                <h2>Why? <span>Optional</span></h2>
                <div className="chips">
                  {e.reasons.map((r, i) => (
                    <button key={r.label} className="chip" disabled={choice === null} aria-pressed={reason === i} onClick={() => setReason(reason === i ? null : i)}>{r.label}</button>
                  ))}
                </div>
              </div>
            </div>
            <footer><button className="primary" disabled={choice === null} onClick={check}>{placement ? 'Next question' : 'Check answer'}</button></footer>
          </>
        ) : (
          <>
            <div className="panel-body answer" ref={result} tabIndex={-1} aria-live="polite">
              <div className={`verdict ${picked.verdict}`}>
                <VerdictIcon verdict={picked.verdict} />
                <h1>{VERDICT_WORD[picked.verdict]}</h1>
                <span>You chose {picked.label}</span>
              </div>
              <ul className="results">
                {e.options.map((o, i) => i === choice ? null : (
                  <li key={o.label} className={o.verdict}><VerdictIcon verdict={o.verdict} />{o.label}: {VERDICT_WORD[o.verdict].toLowerCase()}</li>
                ))}
              </ul>
              {why && !why.fits && (
                <p className="reason-note"><b>{good ? 'Right play, but check your reason.' : 'About your reason.'}</b> <RichText>{why.note ?? ''}</RichText></p>
              )}
              {why?.fits && good && <p className="reason-ok">And “{why.label.toLowerCase()}” is a good reason.</p>}
              <p><RichText>{e.explanation}</RichText></p>
              <p className="change"><b>What would change the answer</b> <RichText>{e.whatWouldChange}</RichText></p>
              <div className="extras">
                <button className="quiet" onClick={(ev) => show(confidence, (
                  <>{meaning}<ul>{e.assumptions.map((a) => <li key={a}>{plainSuits(a)}</li>)}</ul></>
                ), ev.currentTarget)}>{confidence}</button>
                {disagree === 'closed' && <button className="quiet" onClick={() => setDisagree('open')}>I disagree</button>}
                {disagree === 'saved' && <span className="saved">Saved to your list</span>}
              </div>
            </div>
            <footer><button className="primary" onClick={onNext}>{done >= length ? 'Go to the mini lecture' : 'Next'}</button></footer>
            {disagree === 'open' && (
              <Disagree onClose={() => setDisagree('closed')} onSave={(comment) => {
                update((p) => ({ disagreements: [...p.disagreements, { exerciseId: e.id, at: Date.now(), option: picked.label, comment }] }))
                setDisagree('saved')
              }} />
            )}
          </>
        )}
      </section>
    </main>
  )
}

function Disagree({ onSave, onClose }: { onSave: (comment: string) => void; onClose: () => void }) {
  const [text, setText] = useState('')
  return (
    <form className="disagree" onSubmit={(ev) => { ev.preventDefault(); onSave(text.trim()) }}>
      <label htmlFor="comment">What do you see differently?</label>
      <textarea id="comment" autoFocus rows={5} value={text} onChange={(ev) => setText(ev.target.value)} />
      <div>
        <button type="button" className="quiet" onClick={onClose}>Cancel</button>
        <button className="primary" disabled={!text.trim()}>Save comment</button>
      </div>
    </form>
  )
}
