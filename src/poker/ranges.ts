import {
  CLASS_COMBOS, CLASS_COUNT, CLASS_NAMES, COMPATIBLE, RANKS,
  classIndex, formatCard, parseCards, type Card, type Combo,
} from './cards.ts'
import { tableEquity, type EquityTable } from './equityTable.ts'

/** How often each of the 169 starting hands is in the range, 0 to 1. */
export type Range = Float64Array
export const TOTAL_COMBOS = 1326

export const emptyRange = (): Range => new Float64Array(CLASS_COUNT)
export const fullRange = (): Range => new Float64Array(CLASS_COUNT).fill(1)

function expand(token: string): number[] {
  const single = /^([2-9TJQKA])([2-9TJQKA])([so]?)(\+?)$/
  const [from, to, extra] = token.split('-')
  const m = single.exec(from)
  if (!m || extra !== undefined) throw new Error(`Cannot read range part "${token}"`)
  const [, hiText, loText, kind, plus] = m
  const hi = RANKS.indexOf(hiText)
  const lo = RANKS.indexOf(loText)
  if (hi < lo) throw new Error(`Write the higher card first in "${token}"`)
  if (hi === lo && kind) throw new Error(`A pair cannot be suited or offsuit: "${token}"`)
  const kinds = hi === lo ? [''] : kind ? [kind] : ['s', 'o']
  const hands = (pairs: [number, number][]) =>
    pairs.flatMap(([h, l]) => kinds.map((k) => classIndex(RANKS[h] + RANKS[l] + k)))

  if (to !== undefined) {
    const n = single.exec(to)
    if (!n || plus || n[4] || n[3] !== kind) throw new Error(`Cannot read range part "${token}"`)
    const hi2 = RANKS.indexOf(n[1])
    const lo2 = RANKS.indexOf(n[2])
    const pairs = hi === lo
    if (pairs !== (hi2 === lo2) || (!pairs && hi !== hi2)) throw new Error(`Cannot read range part "${token}"`)
    const out: [number, number][] = []
    for (let r = Math.min(lo, lo2); r <= Math.max(lo, lo2); r++) out.push([pairs ? r : hi, r])
    return hands(out)
  }
  if (!plus) return hands([[hi, lo]])
  const out: [number, number][] = []
  if (hi === lo) for (let r = hi; r <= 12; r++) out.push([r, r])
  else for (let r = lo; r < hi; r++) out.push([hi, r])
  return hands(out)
}

/** Reads standard notation: "22+, A2s+, KTo+, A5s-A2s, 76s, QJ". Add ":0.5" for a hand played half the time. */
export function parseRange(text: string): Range {
  const range = emptyRange()
  for (const part of text.split(',').map((t) => t.trim()).filter(Boolean)) {
    const [token, freq = '1'] = part.split(':')
    const f = Number(freq)
    if (!(f >= 0 && f <= 1)) throw new Error(`Frequency must be between 0 and 1 in "${part}"`)
    for (const c of expand(token)) range[c] = f
  }
  return range
}

export const rangeCombos = (range: Range) => range.reduce((s, f, c) => s + f * CLASS_COMBOS[c].length, 0)
/** Share of all 1,326 starting hands, 0 to 1. */
export const rangeShare = (range: Range) => rangeCombos(range) / TOTAL_COMBOS

/**
 * The strongest `share` of hands, ranked by all-in equity against a random
 * hand. It is a neutral yardstick, not how people really choose hands, so
 * exercises that use it must say so.
 */
export function topRange(share: number, table: EquityTable): Range {
  if (!(share >= 0 && share <= 1)) throw new Error('share must be between 0 and 1')
  const strength = CLASS_NAMES.map((_, i) => {
    let sum = 0
    let n = 0
    for (let j = 0; j < CLASS_COUNT; j++) {
      const w = COMPATIBLE[i * CLASS_COUNT + j]
      sum += w * tableEquity(table, i, j)
      n += w
    }
    return sum / n
  })
  const order = strength.map((_, i) => i).sort((a, b) => strength[b] - strength[a])
  const range = emptyRange()
  let left = share * TOTAL_COMBOS
  for (const c of order) {
    const take = Math.min(1, left / CLASS_COMBOS[c].length)
    if (take <= 0) break
    range[c] = take
    left -= take * CLASS_COMBOS[c].length
  }
  return range
}

/** Lists the hands in a range, strongest grid order first; partial hands carry their frequency. */
export const describeRange = (range: Range, threshold = 0.005) =>
  CLASS_NAMES.flatMap((n, i) =>
    range[i] < threshold ? [] : range[i] > 1 - threshold ? [n] : [`${n}:${range[i].toFixed(2)}`],
  ).join(', ')

export interface WeightedCombo { combo: Combo; weight: number }

/** Every specific hand in the range that does not use a dead card. */
export function rangeToCombos(range: Range, dead: readonly Card[] = []): WeightedCombo[] {
  const out: WeightedCombo[] = []
  range.forEach((weight, c) => {
    if (weight <= 0) return
    for (const combo of CLASS_COMBOS[c])
      if (!dead.includes(combo[0]) && !dead.includes(combo[1])) out.push({ combo, weight })
  })
  return out
}

export function parseHand(text: string | readonly string[]): Combo {
  const cards = parseCards(text)
  if (cards.length !== 2) throw new Error(`A hand has two cards: ${cards.map(formatCard).join('')}`)
  return [cards[0], cards[1]]
}
