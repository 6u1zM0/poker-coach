import { describe, expect, it } from 'vitest'
import { CLASS_COMBOS, CLASS_COUNT, COMPATIBLE, classIndex } from './cards.ts'
import { icm } from './icm.ts'
import { loadEquityTable } from './loadEquityTable.ts'
import { pushFoldOutcomes, solvePushFold, type PushFoldSpot } from './pushFold.ts'
import { rangeShare } from './ranges.ts'

const table = loadEquityTable()
const noAnte = { sb: 0.5, bb: 1, ante: { type: 'none' } } as const
const bbAnte = { sb: 0.5, bb: 1, ante: { type: 'bigBlind', amount: 1 } } as const
const hu = (stack: number, extra: Partial<PushFoldSpot> = {}): PushFoldSpot =>
  ({ stacks: [stack, stack], blinds: noAnte, pusher: 0, ...extra })
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)

describe('push/fold solver: small blind against big blind', () => {
  it.each([3, 6, 10, 15])('nobody can gain by deviating at %i BB', (s) => {
    expect(solvePushFold(hu(s), table).exploitability).toBeLessThan(0.0005)
  })
  it('a separately written calculation agrees with the reported gains', () => {
    const r = solvePushFold(hu(10), table)
    const call = r.callers[0].call
    for (const name of ['AA', 'K2o', 'T8s', '72o', '54s']) {
      const h = classIndex(name)
      // Average over the big blind's 1,225 possible hands. Fold leaves 9.5; a steal leaves 11.
      let ev = 0
      for (let c = 0; c < CLASS_COUNT; c++) {
        const cell = h * CLASS_COUNT + c
        const p = COMPATIBLE[cell] / CLASS_COMBOS[h].length / 1225
        const eq = table.win[cell] + table.tie[cell] / 2
        ev += p * (call[c] * 20 * eq + (1 - call[c]) * 11)
      }
      expect(r.pushGain[h], name).toBeCloseTo(ev - 9.5, 9)
    }
  })
  it('pushes and calls sensibly', () => {
    const at = (s: number) => solvePushFold(hu(s), table)
    const five = at(5), ten = at(10), fifteen = at(15)
    expect(rangeShare(five.push)).toBeGreaterThan(rangeShare(ten.push))
    expect(rangeShare(ten.push)).toBeGreaterThan(rangeShare(fifteen.push))
    expect(rangeShare(ten.push)).toBeGreaterThan(rangeShare(ten.callers[0].call))
    expect(ten.push[classIndex('AA')]).toBeCloseTo(1, 3)
    expect(ten.push[classIndex('72o')]).toBeCloseTo(0, 2)
  })
  it('antes make both players looser', () => {
    const a = solvePushFold(hu(10), table), b = solvePushFold(hu(10, { blinds: bbAnte }), table)
    expect(rangeShare(b.push)).toBeGreaterThan(rangeShare(a.push))
    expect(rangeShare(b.callers[0].call)).toBeGreaterThan(rangeShare(a.callers[0].call))
  })
})

describe('push/fold solver: prize money (ICM)', () => {
  it('gives the same ranges as chips when only first place is paid', () => {
    const spot: PushFoldSpot = { stacks: [12, 8, 10], blinds: bbAnte, pusher: 1 }
    const chips = solvePushFold(spot, table)
    const money = solvePushFold({ ...spot, payouts: [100] }, table)
    // Prize = chips * 100 / 30 here, so gains must scale by exactly that.
    money.pushGain.forEach((g, h) => expect(g * 0.3).toBeCloseTo(chips.pushGain[h], 2))
    expect(rangeShare(money.push)).toBeCloseTo(rangeShare(chips.push), 2)
  })
  it('on the bubble the big blind calls much tighter', () => {
    const spot: PushFoldSpot = { stacks: [10, 10, 10, 10], blinds: bbAnte, pusher: 2 }
    const chips = solvePushFold(spot, table)
    const money = solvePushFold({ ...spot, payouts: [50, 30, 20] }, table)
    expect(money.exploitability).toBeLessThan(0.005) // of a 100-unit prize pool
    expect(rangeShare(money.callers[0].call)).toBeLessThan(rangeShare(chips.callers[0].call) * 0.6)
  })
})

describe('push/fold solver: three players with prize money', () => {
  it('a separately written calculation agrees for both callers', () => {
    const spot: PushFoldSpot = { stacks: [9, 14, 11, 20], blinds: bbAnte, pusher: 1, payouts: [50, 30, 20], iterations: 500 }
    const r = solvePushFold(spot, table)
    const o = pushFoldOutcomes(spot)
    const pay = (s: number[]) => icm(s, [50, 30, 20])
    const [sb, bb] = [2, 3].map((j) => { const c = o.called(j); return { w: pay(c.win), t: pay(c.tie), l: pay(c.lose) } })
    const steal = pay(o.steal)
    // Pusher hand h is called by hand x: value to player `who`.
    const show = (v: typeof sb, who: number, h: number, x: number) => {
      const w = table.win[h * CLASS_COUNT + x], l = table.win[x * CLASS_COUNT + h]
      return w * v.w[who] + (1 - w - l) * v.t[who] + l * v.l[who]
    }
    const holds = (mine: number, theirs: number) => COMPATIBLE[mine * CLASS_COUNT + theirs] / CLASS_COMBOS[mine].length / 1225
    const [sbCall, bbCall] = r.callers.map((c) => c.call)
    for (const name of ['AJo', '77', 'KTs', '94o']) {
      const me = classIndex(name)
      let reachS = 0, gainS = 0, reachB = 0, gainB = 0
      for (let h = 0; h < CLASS_COUNT; h++) {
        const faces = holds(me, h) * r.push[h]
        // Small blind: folding means the big blind may still call.
        let folding = 0, sbCalls = 0
        for (let x = 0; x < CLASS_COUNT; x++) {
          folding += holds(h, x) * (bbCall[x] * show(bb, 2, h, x) + (1 - bbCall[x]) * steal[2])
          sbCalls += holds(h, x) * sbCall[x]
        }
        reachS += faces
        gainS += faces * (show(sb, 2, h, me) - folding)
        reachB += faces * (1 - sbCalls)
        gainB += faces * (1 - sbCalls) * (show(bb, 3, h, me) - steal[3])
      }
      expect(r.callers[0].callGain[me], `SB ${name}`).toBeCloseTo(gainS / reachS, 9)
      expect(r.callers[1].callGain[me], `BB ${name}`).toBeCloseTo(gainB / reachB, 9)
    }
  })
})

describe('push/fold solver: earlier positions', () => {
  const spot = (pusher: number): PushFoldSpot => ({ stacks: Array(8).fill(10), blinds: bbAnte, pusher })
  it('is balanced from the button and from first position', () => {
    for (const p of [5, 0]) expect(solvePushFold({ ...spot(p), iterations: 800 }, table).exploitability).toBeLessThan(0.002)
  })
  it('pushes tighter from earlier seats', () => {
    const share = [0, 3, 5, 6].map((p) => rangeShare(solvePushFold({ ...spot(p), iterations: 500 }, table).push))
    expect([...share].sort((a, b) => a - b)).toEqual(share)
  })
})

describe('push/fold outcomes', () => {
  it('never creates or loses chips, whatever the stacks', () => {
    const s: PushFoldSpot = { stacks: [12, 7, 25, 4, 9], blinds: { sb: 0.5, bb: 1, ante: { type: 'perPlayer', amount: 0.125 } }, pusher: 1 }
    const o = pushFoldOutcomes(s)
    const all = [o.steal, o.fold, ...[2, 3, 4].flatMap((j) => { const c = o.called(j); return [c.win, c.tie, c.lose] })]
    for (const stacks of all) {
      expect(sum(stacks)).toBeCloseTo(57, 10)
      expect(Math.min(...stacks)).toBeGreaterThanOrEqual(0)
    }
    expect(o.called(2).lose[1]).toBe(0) // covered: busts
    expect(o.called(3).lose[1]).toBeCloseTo(7 - 0.125 - (4 - 0.125), 10) // covers: keeps the rest
    expect(sum(icm(o.steal, [50, 30, 20]))).toBeCloseTo(100, 10)
  })
  it('refuses impossible spots', () => {
    expect(() => solvePushFold(hu(1), table)).toThrow()
    expect(() => solvePushFold(hu(10, { pusher: 1 }), table)).toThrow()
  })
})
