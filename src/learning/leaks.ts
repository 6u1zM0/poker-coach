import type { Exercise } from '../content/types.ts'
import { isGood, type Answer } from './session.ts'

const SEAT: Record<string, string> = { BTN: 'button', SB: 'small blind', CO: 'cutoff', HJ: 'hijack', MP: 'middle position', UTG: 'UTG', 'UTG+1': 'UTG+1' }

interface Spot { e: Exercise; best: string; raiser?: string; preflop: boolean; unopened: boolean; facingAllIn: boolean; heroBB: number }

function describe(e: Exercise): Spot | null {
  const { hand } = e
  const best = e.options.find((o) => o.verdict === 'best')?.move
  if (!hand || !best) return null
  const others = hand.players.filter((p) => p.seat !== hand.hero.position && !p.folded)
  const top = others.filter((p) => p.bet > 1).sort((a, b) => b.bet - a.bet)[0]
  const preflop = hand.board.length === 0
  return {
    e, best, preflop, raiser: preflop ? top?.seat : undefined,
    unopened: preflop && !top, facingAllIn: others.some((p) => p.allIn && p.bet > 0), heroBB: hand.hero.stackBB,
  }
}

interface Pattern {
  id: string
  unit: number
  /** Does this exercise test the habit? */
  applies: (s: Spot) => boolean
  /** Does this move show the leak? */
  shows: (move: string) => boolean
  text: (s: Spot[]) => string
  advice: string
}

const passive = (m: string) => m === 'fold'
const PATTERNS: Pattern[] = [
  {
    id: 'bb-overfold', unit: 3, advice: 'Work out the price before you look at your cards. A small raise needs very little equity.',
    applies: (s) => s.e.hand!.hero.position === 'BB' && !!s.raiser && !s.facingAllIn && s.best !== 'fold', shows: passive,
    text: (missed) => {
      const seats = missed.map((s) => s.raiser!)
      const top = seats.reduce((a, b) => (seats.filter((x) => x === b).length > seats.filter((x) => x === a).length ? b : a))
      const same = seats.filter((x) => x === top).length > seats.length / 2
      return `You fold the big blind too often${same ? ` against ${SEAT[top] ?? top} raises` : ' when the price is good'}`
    },
  },
  {
    id: 'bubble-loose', unit: 10, advice: 'When prize money is close, calling needs clearly more equity than the pot odds say.',
    applies: (s) => !!s.e.hand!.payouts && s.facingAllIn && s.best === 'fold', shows: (m) => m !== 'fold',
    text: () => 'You call all-ins too loosely when prize money is at stake',
  },
  {
    id: 'allin-loose', unit: 5, advice: 'Compare the price with your equity against the range they really push, not against any two cards.',
    applies: (s) => !s.e.hand!.payouts && s.preflop && s.facingAllIn && s.best === 'fold', shows: (m) => m !== 'fold',
    text: () => 'You call all-ins too loosely before the flop',
  },
  {
    id: 'allin-tight', unit: 5, advice: 'Short stacks push many hands. Ask what they push from that seat before you give them credit.',
    applies: (s) => s.preflop && s.facingAllIn && s.best !== 'fold', shows: passive,
    text: () => 'You give players who go all-in too much credit',
  },
  {
    id: 'push-tight', unit: 4, advice: 'Count the players still to act. With few of them left, folds make up for weak cards.',
    applies: (s) => s.unopened && s.heroBB <= 15 && s.best === 'allin', shows: passive,
    text: () => 'You fold too many hands that should go all-in with a short stack',
  },
  {
    id: 'push-loose', unit: 4, advice: 'From early seats, or near the bubble, wait for a hand that does well when called.',
    applies: (s) => s.unopened && s.heroBB <= 15 && s.best === 'fold', shows: (m) => m === 'allin',
    text: () => 'You go all-in too often with a short stack',
  },
  {
    id: 'open-loose', unit: 1, advice: 'The earlier your seat, the stronger your hand must be.',
    applies: (s) => s.unopened && s.heroBB > 15 && s.best === 'fold', shows: (m) => m !== 'fold',
    text: () => 'You enter too many pots from early seats',
  },
  {
    id: 'open-tight', unit: 1, advice: 'In late position, raise more hands: few players are left to stop you.',
    applies: (s) => s.unopened && s.heroBB > 15 && s.best === 'raise', shows: passive,
    text: () => 'You fold hands that are good enough to raise first',
  },
  {
    id: 'three-bet-shy', unit: 6, advice: 'With a hand that wants a bigger pot, re-raise instead of waiting.',
    applies: (s) => !!s.raiser && !s.facingAllIn && (s.best === 'raise' || s.best === 'allin'), shows: (m) => m === 'call' || m === 'fold',
    text: () => 'You miss good moments to re-raise',
  },
  {
    id: 'raise-respect', unit: 6, advice: 'Some raises deserve a fold. Look at the seat, the size and what is left behind.',
    applies: (s) => !!s.raiser && !s.facingAllIn && s.best === 'fold', shows: (m) => m !== 'fold',
    text: () => 'You continue with hands that are too weak against a raise',
  },
  {
    id: 'postflop-loose', unit: 8, advice: 'Ask which worse hands would bet like this. If you find none, let it go.',
    applies: (s) => !s.preflop && s.best === 'fold', shows: (m) => m !== 'fold',
    text: () => 'You call too much after the flop',
  },
  {
    id: 'postflop-tight', unit: 2, advice: 'Compare the price with your outs, or with the bluffs they can have.',
    applies: (s) => !s.preflop && ['call', 'raise', 'allin'].includes(s.best) && s.e.options.some((o) => o.move === 'fold'), shows: passive,
    text: () => 'You give up too easily after the flop',
  },
  {
    id: 'bet-shy', unit: 7, advice: 'When worse hands can call, or better ones can fold, betting beats checking.',
    applies: (s) => !s.preflop && s.best === 'bet', shows: (m) => m === 'check',
    text: () => 'You check when a bet would earn more',
  },
  {
    id: 'bet-loose', unit: 7, advice: 'Before you bet, name the worse hands that call or the better hands that fold.',
    applies: (s) => !s.preflop && s.best === 'check', shows: (m) => m === 'bet' || m === 'allin',
    text: () => 'You bet when checking is better',
  },
]

export interface Leak { id: string; unit: number; text: string; advice: string; missed: number; chances: number; improving: boolean }

/** Looks at the last 12 chances for each habit, and reports it from two misses and 30%. */
export function findLeaks(exercises: readonly Exercise[], answers: readonly Answer[]): Leak[] {
  const spots = new Map(exercises.map((e) => [e.id, describe(e)]))
  const leaks: Leak[] = []
  for (const p of PATTERNS) {
    const chances = answers.flatMap((a) => {
      const s = spots.get(a.exerciseId)
      if (!s || !p.applies(s)) return []
      const move = s.e.options.find((o) => o.label === a.option)?.move
      return [{ s, missed: !isGood(a.verdict) && !!move && p.shows(move) }]
    }).slice(-12)
    const missed = chances.filter((c) => c.missed)
    if (missed.length < 2 || missed.length / chances.length < 0.3) continue
    leaks.push({
      id: p.id, unit: p.unit, text: p.text(missed.map((c) => c.s)), advice: p.advice,
      missed: missed.length, chances: chances.length, improving: chances.length >= 5 && chances.slice(-3).every((c) => !c.missed),
    })
  }
  const reasons = answers.filter((a) => a.reason && isGood(a.verdict)).slice(-12)
  const wrong = reasons.filter((a) => a.reasonFits === false)
  if (wrong.length >= 3 && wrong.length / reasons.length >= 0.3) leaks.push({
    id: 'wrong-reason', unit: 2, text: 'You often find the right play for the wrong reason',
    advice: 'Name the price or the fold equity first, then choose. The reason is what you can reuse in the next hand.',
    missed: wrong.length, chances: reasons.length, improving: reasons.slice(-3).every((a) => a.reasonFits),
  })
  return leaks.sort((a, b) => Number(a.improving) - Number(b.improving) || b.missed / b.chances - a.missed / a.chances)
}
