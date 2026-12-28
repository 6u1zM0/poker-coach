import { type Card } from './cards.ts'

/**
 * Hand evaluator for 5, 6 or 7 cards. A higher score wins; equal scores tie.
 * Score = category * 2^20 + tie-break ranks, four bits each.
 */
export const CATEGORIES = [
  'High card', 'One pair', 'Two pair', 'Three of a kind', 'Straight',
  'Flush', 'Full house', 'Four of a kind', 'Straight flush',
] as const

const SHIFT = 20
const BITS = new Uint8Array(8192)
/** Rank of the top card of the best straight in a rank mask, or 0 (the lowest possible is 3, a five). */
const STRAIGHT = new Uint8Array(8192)
/** The best five ranks of a mask, packed four bits each. */
const TOP5 = new Uint32Array(8192)

for (let m = 0; m < 8192; m++) {
  let packed = 0
  let n = 0
  for (let r = 12; r >= 0; r--) {
    if (!(m & (1 << r))) continue
    BITS[m]++
    if (n < 5) {
      packed |= r << (16 - 4 * n)
      n++
    }
  }
  TOP5[m] = packed
  if ((m & 0x100f) === 0x100f) STRAIGHT[m] = 3
  for (let r = 4; r <= 12; r++) if (((m >> (r - 4)) & 31) === 31) STRAIGHT[m] = r
}

const top = (mask: number) => 31 - Math.clz32(mask)

/** Evaluates from one 13-bit rank mask per suit. */
export function evaluateMasks(a: number, b: number, c: number, d: number): number {
  const any = a | b | c | d
  const flush = BITS[a] > 4 ? a : BITS[b] > 4 ? b : BITS[c] > 4 ? c : BITS[d] > 4 ? d : 0
  if (flush && STRAIGHT[flush]) return (8 << SHIFT) | STRAIGHT[flush]

  const quads = a & b & c & d
  if (quads) {
    const q = top(quads)
    return (7 << SHIFT) | (q << 4) | top(any & ~(1 << q))
  }
  const atLeast2 = (a & b) | (c & d) | ((a | b) & (c | d))
  const trips = (a & b & (c | d)) | (c & d & (a | b))
  if (trips) {
    const t = top(trips)
    const pairs = atLeast2 & ~(1 << t)
    if (pairs) return (6 << SHIFT) | (t << 4) | top(pairs)
  }
  if (flush) return (5 << SHIFT) | TOP5[flush]
  if (STRAIGHT[any]) return (4 << SHIFT) | STRAIGHT[any]
  if (trips) {
    const t = top(trips)
    return (3 << SHIFT) | (t << 8) | (TOP5[any & ~(1 << t)] >> 12)
  }
  if (atLeast2) {
    const p = top(atLeast2)
    const rest = atLeast2 & ~(1 << p)
    if (rest) {
      const q = top(rest)
      return (2 << SHIFT) | (p << 8) | (q << 4) | top(any & ~(1 << p) & ~(1 << q))
    }
    return (1 << SHIFT) | (p << 12) | (TOP5[any & ~(1 << p)] >> 8)
  }
  return TOP5[any]
}

export function evaluate(cards: readonly Card[]): number {
  if (cards.length < 5 || cards.length > 7) throw new Error('evaluate needs 5 to 7 cards')
  const m = [0, 0, 0, 0]
  for (const c of cards) m[c & 3] |= 1 << (c >> 2)
  return evaluateMasks(m[0], m[1], m[2], m[3])
}

export const categoryOf = (score: number) => CATEGORIES[score >> SHIFT]
