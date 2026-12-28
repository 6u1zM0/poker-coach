import { CLASS_COUNT, COMPATIBLE, assertDistinct, classOf, type Card, type Combo } from './cards.ts'
import type { EquityTable } from './equityTable.ts'
import { evaluateMasks } from './evaluator.ts'
import { rangeToCombos, type Range, type WeightedCombo } from './ranges.ts'

export interface EquityResult {
  win: number
  tie: number
  lose: number
  /** Share of the pot: win + half of the ties. */
  equity: number
}

const result = (win: number, tie: number, total: number): EquityResult => ({
  win: win / total,
  tie: tie / total,
  lose: (total - win - tie) / total,
  equity: (win + tie / 2) / total,
})

function checkBoard(board: readonly Card[]) {
  if (![0, 3, 4, 5].includes(board.length)) throw new Error('A board has 0, 3, 4 or 5 cards')
}

/** Plays every possible run-out. Exact: nothing is sampled. */
function countHandVsHand(hero: Combo, villain: Combo, board: readonly Card[], dead: readonly Card[]) {
  const known = [...hero, ...villain, ...board, ...dead]
  assertDistinct(known)
  const deck: Card[] = []
  for (let c = 0; c < 52; c++) if (!known.includes(c)) deck.push(c)

  const m = [0, 0, 0, 0]
  for (const c of board) m[c & 3] |= 1 << (c >> 2)
  const h = [0, 0, 0, 0]
  for (const c of hero) h[c & 3] |= 1 << (c >> 2)
  const v = [0, 0, 0, 0]
  for (const c of villain) v[c & 3] |= 1 << (c >> 2)

  let win = 0, tie = 0, total = 0
  const visit = (from: number, left: number) => {
    if (left === 0) {
      const a = evaluateMasks(m[0] | h[0], m[1] | h[1], m[2] | h[2], m[3] | h[3])
      const b = evaluateMasks(m[0] | v[0], m[1] | v[1], m[2] | v[2], m[3] | v[3])
      if (a > b) win++
      else if (a === b) tie++
      total++
      return
    }
    for (let i = from; i <= deck.length - left; i++) {
      const c = deck[i]
      m[c & 3] ^= 1 << (c >> 2)
      visit(i + 1, left - 1)
      m[c & 3] ^= 1 << (c >> 2)
    }
  }
  visit(0, 5 - board.length)
  return { win, tie, total }
}

export function equityHandVsHand(
  hero: Combo, villain: Combo, board: readonly Card[] = [], dead: readonly Card[] = [],
): EquityResult {
  checkBoard(board)
  const r = countHandVsHand(hero, villain, board, dead)
  return result(r.win, r.tie, r.total)
}

/**
 * Exact equity of a hand against a range. Before the flop it reads the exact
 * table, which is valid because a range treats all four suits alike.
 */
export function equityHandVsRange(
  hero: Combo, range: Range, board: readonly Card[], table: EquityTable,
): EquityResult {
  checkBoard(board)
  assertDistinct([...hero, ...board])
  let win = 0, tie = 0, total = 0
  if (board.length === 0) {
    const row = classOf(hero[0], hero[1]) * CLASS_COUNT
    range.forEach((f, j) => {
      const w = f * COMPATIBLE[row + j]
      win += w * table.win[row + j]
      tie += w * table.tie[row + j]
      total += w
    })
  } else {
    return equityHandVsCombos(hero, rangeToCombos(range, [...hero, ...board]), board)
  }
  if (total === 0) throw new Error('The range has no possible hand here')
  return result(win, tie, total)
}

/** Exact equity against a list of specific hands, on a board. */
export function equityHandVsCombos(hero: Combo, combos: readonly WeightedCombo[], board: readonly Card[]): EquityResult {
  let win = 0, tie = 0, total = 0
  for (const { combo, weight } of combos) {
    const r = countHandVsHand(hero, combo, board, [])
    win += (weight * r.win) / r.total
    tie += (weight * r.tie) / r.total
    total += weight
  }
  if (total === 0) throw new Error('The range has no possible hand here')
  return result(win, tie, total)
}
