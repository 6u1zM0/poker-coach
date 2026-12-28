import { describe, expect, it } from 'vitest'
import { betEV, callEV, equityNeeded, foldsNeeded, startingPot } from './potOdds.ts'

describe('pot odds', () => {
  it('matches the K9s example: button makes it 2 BB, big blind ante', () => {
    const pot = startingPot({ sb: 0.5, bb: 1, ante: { type: 'bigBlind', amount: 1 } }, 8) + 2
    expect(pot).toBe(4.5)
    expect(equityNeeded(pot, 1)).toBeCloseTo(1 / 5.5, 12)
  })
  it('counts antes paid by every player', () => {
    expect(startingPot({ sb: 0.5, bb: 1, ante: { type: 'perPlayer', amount: 0.125 } }, 8)).toBe(2.5)
    expect(startingPot({ sb: 0.5, bb: 1, ante: { type: 'none' } }, 8)).toBe(1.5)
  })
  it('a pot-sized bet needs 33%, a half-pot bet 25%', () => {
    expect(equityNeeded(2, 1)).toBeCloseTo(1 / 3, 12)
    expect(equityNeeded(1.5, 0.5)).toBeCloseTo(0.25, 12)
  })
  it('cash-game rake makes calls more expensive, up to its cap', () => {
    expect(equityNeeded(20, 10, { percent: 0.05, cap: 3 })).toBeCloseTo(10 / 28.5, 12)
    expect(equityNeeded(200, 100, { percent: 0.05, cap: 3 })).toBeCloseTo(100 / 297, 12)
  })
  it('calling with exactly the needed equity gains nothing', () => {
    const rake = { percent: 0.05, cap: 3 }
    expect(callEV(equityNeeded(17, 6, rake), 17, 6, rake)).toBeCloseTo(0, 12)
  })
  it('a pot-sized bluff must work half the time', () => {
    expect(foldsNeeded(1, 1)).toBe(0.5)
    expect(betEV(1, 1, 0.5, 0)).toBe(0)
  })
  it('rejects impossible amounts', () => {
    expect(() => equityNeeded(4, 0)).toThrow()
    expect(() => equityNeeded(NaN, 1)).toThrow()
  })
})
