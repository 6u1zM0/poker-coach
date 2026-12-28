import { describe, expect, it } from 'vitest'
import { assertLegal, playHand, type HandEvent } from './hand.ts'

const blinds = { sb: 0.5, bb: 1, ante: { type: 'bigBlind', amount: 1 } } as const
const stacks = { CO: 30, BTN: 40, SB: 20, BB: 25 }
const play = (events: HandEvent[], s: Record<string, number> = stacks) => playHand({ stacks: s, blinds, events })
const open: HandEvent[] = [{ seat: 'CO', type: 'fold' }, { seat: 'BTN', type: 'raise', to: 2 }, { seat: 'SB', type: 'fold' }]

describe('hand engine', () => {
  it('tracks pot, price and stacks', () => {
    const s = play(open)
    expect(s).toMatchObject({ pot: 4.5, toCall: 1, toAct: 'BB', minRaiseTo: 3 })
    expect(s.players.map((p) => p.behind)).toEqual([30, 38, 19.5, 23])
  })
  it('carries the pot to the flop and starts with the first player left of the button', () => {
    const s = play([...open, { seat: 'BB', type: 'call' }, { deal: ['Kh', '7d', '2c'] }])
    expect(s).toMatchObject({ pot: 5.5, toCall: 0, toAct: 'BB', currentBet: 0 })
  })
  it('caps a call at the caller’s stack', () => {
    const s = play([{ seat: 'CO', type: 'fold' }, { seat: 'BTN', type: 'allin' }, { seat: 'SB', type: 'fold' }])
    expect(s.toCall).toBe(23)
  })
  it('gives the big blind an option after a limp', () => {
    const s = play([{ seat: 'CO', type: 'fold' }, { seat: 'BTN', type: 'fold' }, { seat: 'SB', type: 'call' }])
    expect(s).toMatchObject({ toAct: 'BB', toCall: 0, pot: 3 })
    expect(() => assertLegal(s, { type: 'check' })).not.toThrow()
    expect(() => assertLegal(s, { type: 'fold' })).toThrow(/check/)
  })
  it('refuses anything illegal', () => {
    const s = play(open)
    expect(() => assertLegal(s, { type: 'check' })).toThrow()
    expect(() => assertLegal(s, { type: 'raise', to: 2.5 })).toThrow(/at least 3/)
    expect(() => assertLegal(s, { type: 'raise', to: 60 })).toThrow(/does not have/)
    expect(() => play([{ seat: 'SB', type: 'fold' }])).toThrow(/out of turn/)
    expect(() => play([...open, { deal: ['Kh', '7d', '2c'] }])).toThrow(/still has to act/)
    expect(() => play([], { CO: 1, BB: 2, SB: 1, XX: 1 })).toThrow(/Unknown table/)
  })
})

describe('an all-in larger than your stack', () => {
  it('counts only the chips you can win', () => {
    const s = playHand({
      stacks: { CO: 20, BTN: 20, SB: 30, BB: 14 }, blinds: { sb: 0.5, bb: 1, ante: { type: 'bigBlind', amount: 1 } },
      events: [{ seat: 'CO', type: 'fold' }, { seat: 'BTN', type: 'fold' }, { seat: 'SB', type: 'allin' }],
    })
    // 13 BB from each player and the 1 BB ante: you pay 12 BB to win 15 BB.
    expect(s.toCall).toBe(12)
    expect(s.toWin).toBe(15)
    expect(s.pot).toBe(32)
  })
})
