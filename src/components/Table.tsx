import type { CSSProperties } from 'react'
import type { Exercise } from '../content/types.ts'
import { Card } from './Card.tsx'
import { Term } from './Text.tsx'

const bb = (x: number) => String(Number(x.toFixed(2)))
/** Small antes leave stacks like 44.675; one decimal is plenty to read. */
const stack = (x: number) => String(Number(x.toFixed(1)))

/** The table seen from above: you sit at the bottom, and play moves clockwise. */
export function Table({ hand }: { hand: NonNullable<Exercise['hand']> }) {
  const { players, hero, board } = hand
  const n = players.length
  const start = players.findIndex((p) => p.seat === hero.position)
  const bets = players.reduce((t, p) => t + p.bet, 0)
  return (
    <div className="table" role="group" aria-label="Poker table">
      <div className="felt" />
      <div className="centre">
        <div className="pot"><span>{hand.capped ? 'You can win' : 'Pot'}</span> <b>{bb(hand.pot)} BB</b></div>
        {board.length > 0 && <div className="board">{board.map((c) => <Card key={c} card={c} />)}</div>}
        {board.length > 0 && bets > 0 && <div className="pot-note">bets included</div>}
      </div>
      {players.map((p, i) => {
        const angle = ((90 + (((i - start + n) % n) * 360) / n) * Math.PI) / 180
        const style = { '--x': Math.cos(angle).toFixed(4), '--y': Math.sin(angle).toFixed(4) } as CSSProperties
        const you = p.seat === hero.position
        // Seats at the height of the board: their chips go below it.
        const side = Math.abs(Math.sin(angle) - 0.15) < 0.45
        // Seats just above it: their chips go beside the board.
        const high = Math.abs(Math.sin(angle) + 0.5) < 0.15
        return (
          <div key={p.seat} style={style}>
            <div className={`seat${you ? ' you' : ''}${p.folded ? ' folded' : ''}`}>
              {you && <div className="hole">{hero.cards.map((c) => <Card key={c} card={c} />)}</div>}
              {!you && !p.folded && <div className="backs" aria-hidden="true"><i /><i /></div>}
              <div className="plate">
                <span className="seat-name">
                  <Term word={p.seat}>{p.seat}</Term>{you && <em> You</em>}
                </span>
                <span className="seat-stack">{p.folded ? `Folded, ${stack(p.behind)}` : p.allIn ? 'All-in' : `${stack(p.behind)} BB`}</span>
                {p.seat === 'BTN' && <span className="dealer" title="Dealer button">D</span>}
              </div>
            </div>
            {p.bet > 0 && <div className={`bet${you ? ' bet-you' : side ? ' bet-side' : high ? ' bet-high' : ''}`}><i aria-hidden="true" />{bb(p.bet)}</div>}
          </div>
        )
      })}
    </div>
  )
}
