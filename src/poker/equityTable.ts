import { CLASS_COUNT, COMPATIBLE } from './cards.ts'

/** Number of five-card boards left once two hands are known: C(48, 5). */
export const BOARDS_PER_MATCHUP = 1712304

/**
 * Exact pre-flop all-in results for every starting hand against every other,
 * averaged over all possible suits. Built by scripts/build-equity-table.ts,
 * which enumerates every board (no sampling).
 */
export interface EquityTable {
  /** Probability that the row hand wins outright, at [row * 169 + column]. */
  win: Float64Array
  tie: Float64Array
}

/** File layout: 169*169 winning counts, then 169*169 tie counts, little-endian float64. */
export function decodeEquityTable(buffer: ArrayBuffer): EquityTable {
  const size = CLASS_COUNT * CLASS_COUNT
  if (buffer.byteLength !== size * 16) throw new Error('Equity table has the wrong size')
  const counts = new Float64Array(buffer)
  const win = new Float64Array(size)
  const tie = new Float64Array(size)
  for (let k = 0; k < size; k++) {
    const total = COMPATIBLE[k] * BOARDS_PER_MATCHUP
    win[k] = counts[k] / total
    tie[k] = counts[size + k] / total
  }
  return { win, tie }
}

export const tableEquity = (t: EquityTable, hero: number, villain: number) =>
  t.win[hero * CLASS_COUNT + villain] + t.tie[hero * CLASS_COUNT + villain] / 2
