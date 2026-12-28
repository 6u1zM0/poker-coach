import type { Exercise } from '../content/types.ts'

const SUITS = ['s', 'h', 'd', 'c']
const SIGNS = '♠♥♦♣'
const WORDS = ['spade', 'heart', 'diamond', 'club']

/** Small repeatable random generator. */
function random(seed: number) {
  let s = seed + 0x6d2b79f5
  return () => {
    s = Math.imul(s ^ (s >>> 15), s | 1)
    s ^= s + Math.imul(s ^ (s >>> 7), s | 61)
    return ((s ^ (s >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * The same decision with a different picture. All suits are swapped together,
 * which never changes poker maths, and players who folded get other stacks
 * where those cannot matter. The first time (`seen` = 0) nothing changes.
 */
export function varyExercise(e: Exercise, seen: number): Exercise {
  if (seen === 0 || !e.hand) return e
  const rand = random([...e.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, seen * 7919))
  const order = [0, 1, 2, 3]
  for (let i = 3; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] }
  // Never the same suits as the original.
  const map = order.every((v, i) => v === i) ? [1, 2, 3, 0] : order

  const card = (c: string) => c[0] + SUITS[map[SUITS.indexOf(c[1])]]
  const text = (t: string) => t
    .replace(/[♠♥♦♣]/g, (s) => SIGNS[map[SIGNS.indexOf(s)]])
    .replace(/\b(spade|heart|diamond|club)(s?)\b/gi, (_, w: string, s: string) => {
      const to = WORDS[map[WORDS.indexOf(w.toLowerCase())]] + s
      return w[0] === w[0].toUpperCase() ? to[0].toUpperCase() + to.slice(1) : to
    })
  const { hand } = e
  const matters = !!hand.payouts || hand.stage === 'bubble' || hand.stage === 'final table'
  const live = Math.max(...hand.players.filter((p) => !p.folded).map((p) => p.behind + p.bet))
  // A stack larger than everyone still in the hand stays larger, so the effective stacks never change.
  const floor = (b: number) => Math.max(6, Math.min(b, Math.ceil(live)))
  return {
    ...e,
    question: text(e.question),
    explanation: text(e.explanation),
    whatWouldChange: text(e.whatWouldChange),
    assumptions: e.assumptions.map(text),
    reasons: e.reasons.map((r) => ({ ...r, label: text(r.label), note: r.note && text(r.note) })),
    hand: {
      ...hand,
      hero: { ...hand.hero, cards: hand.hero.cards.map(card) },
      board: hand.board.map(card),
      story: hand.story.map(text),
      players: hand.players.map((p) => p.folded && !matters && p.behind > live
        ? { ...p, behind: Math.max(floor(p.behind), Math.round(p.behind * (0.75 + rand() * 0.5))) } : p),
    },
  }
}
