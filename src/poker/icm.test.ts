import { describe, expect, it } from 'vitest'
import { icm, icmCall } from './icm.ts'

/** Slow but obvious version: walk through every finishing order. */
function byPermutation(stacks: number[], payouts: number[]) {
  const out = stacks.map(() => 0)
  const walk = (left: number[], p: number, place: number) => {
    const total = left.reduce((s, i) => s + stacks[i], 0)
    for (const i of left) {
      const q = (p * stacks[i]) / total
      out[i] += q * (payouts[place] ?? 0)
      if (left.length > 1) walk(left.filter((x) => x !== i), q, place + 1)
    }
  }
  walk(stacks.map((_, i) => i), 1, 0)
  return out
}
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)

describe('ICM (Malmuth-Harville)', () => {
  it('matches a three-player result worked out by hand', () => {
    // Player A: 1st 50%; 2nd 0.3*(50/70) + 0.2*(50/80) = 33.93%; 3rd 16.07%.
    const second = 0.3 * (50 / 70) + 0.2 * (50 / 80)
    const expected = 50 * 0.5 + 30 * second + 20 * (0.5 - second)
    expect(icm([50, 30, 20], [50, 30, 20])[0]).toBeCloseTo(expected, 12)
    expect(expected).toBeCloseTo(38.39, 2)
  })
  it('matches a separate walk through every finishing order', () => {
    const stacks = [42, 31, 25, 12, 9, 7, 3]
    const pay = [40, 25, 17, 11, 7]
    icm(stacks, pay).forEach((v, i) => expect(v).toBeCloseTo(byPermutation(stacks, pay)[i], 10))
  })
  it('equals chips when the winner takes all, and splits evenly with equal stacks', () => {
    expect(icm([60, 30, 10], [100])).toEqual([60, 30, 10].map((x) => expect.closeTo(x, 10)))
    icm([5, 5, 5, 5], [50, 30, 20]).forEach((v) => expect(v).toBeCloseTo(25, 10))
  })
  it('always hands out the whole prize pool', () => {
    expect(sum(icm([42, 31, 25, 12, 9, 7, 3], [40, 25, 17, 11, 7]))).toBeCloseTo(100, 10)
    expect(sum(icm([60, 40, 0], [50, 30, 20]))).toBeCloseTo(100, 10)
  })
  it('pays a busted player the next place down', () => {
    expect(icm([60, 40, 0], [50, 30, 20])[2]).toBe(20)
    expect(icm([60, 40, 0], [65, 35])[2]).toBe(0)
  })
  it('demands more equity on the bubble than chips alone', () => {
    const r = icmCall(0, [50, 30, 20], {
      fold: [10, 10, 10, 10], win: [20, 0, 10, 10], tie: [10, 10, 10, 10], lose: [0, 20, 10, 10],
    })
    expect(r.chipEquityNeeded).toBeCloseTo(0.5, 12)
    // Fold 25, lose 0, win = ICM of [20,10,10] = 38.333: 25 / 38.333 = 65.2%.
    expect(r.win).toBeCloseTo(38.3333, 3)
    expect(r.equityNeeded).toBeCloseTo(25 / 38.33333, 4)
  })
  it('rejects bad input', () => expect(() => icm([10, -1], [1])).toThrow())
})
