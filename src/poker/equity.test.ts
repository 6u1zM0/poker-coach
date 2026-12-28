import { describe, expect, it } from 'vitest'
import { CLASS_COUNT, COMPATIBLE, classIndex, parseCards } from './cards.ts'
import { equityHandVsHand, equityHandVsRange } from './equity.ts'
import { tableEquity } from './equityTable.ts'
import { loadEquityTable } from './loadEquityTable.ts'
import { describeRange, fullRange, parseHand, parseRange, rangeCombos, rangeShare, topRange } from './ranges.ts'

const table = loadEquityTable()
const hvh = (a: string, b: string, board = '') => equityHandVsHand(parseHand(a), parseHand(b), parseCards(board)).equity
const cls = (a: string, b: string) => tableEquity(table, classIndex(a), classIndex(b))

describe('equity: well-known results', () => {
  it('AA vs KK is about 82%', () => {
    expect(cls('AA', 'KK')).toBeCloseTo(0.82, 2)
    expect(hvh('AsAh', 'KdKc')).toBeCloseTo(0.82, 1)
  })
  it('AKs vs QQ is about 46%', () => expect(cls('AKs', 'QQ')).toBeCloseTo(0.46, 2))
  it('AA vs a random hand is about 85%', () =>
    expect(equityHandVsRange(parseHand('AsAh'), fullRange(), [], table).equity).toBeCloseTo(0.852, 2))
})

describe('equity: exactness', () => {
  it('the table agrees with playing out each matchup separately', () => {
    // Hand-vs-hand averaged over every suit arrangement must equal the table cell.
    for (const [hero, villain] of [['AKs', 'QQ'], ['AKo', 'AQs'], ['76s', '76o']]) {
      const range = parseRange(villain)
      const first = hero.endsWith('s') ? `${hero[0]}s${hero[1]}s` : `${hero[0]}s${hero[1]}h`
      const h = parseHand(first)
      let sum = 0, n = 0
      for (let a = 1; a < 52; a++) for (let b = 0; b < a; b++) {
        if (h.includes(a) || h.includes(b)) continue
        const one = [a, b] as const
        if (range[classIndex(villain)] && isClass(a, b, villain)) { sum += equityHandVsHand(h, one).equity; n++ }
      }
      expect(sum / n).toBeCloseTo(cls(hero, villain), 10)
    }
  }, 60000)
  it('every matchup adds up to 100% and mirrors itself', () => {
    let worst = 0
    for (let i = 0; i < CLASS_COUNT; i++) for (let j = 0; j < CLASS_COUNT; j++) {
      const a = i * CLASS_COUNT + j, b = j * CLASS_COUNT + i
      worst = Math.max(worst, Math.abs(table.win[a] + table.win[b] + table.tie[a] - 1))
    }
    expect(worst).toBeLessThan(1e-12)
  })
  it('counts available hands correctly', () => {
    const row = (n: string) => Array.from({ length: 169 }, (_, j) => COMPATIBLE[classIndex(n) * 169 + j]).reduce((a, b) => a + b)
    expect(row('AA')).toBe(6 * 1225)
    expect(row('72o')).toBe(12 * 1225)
  })
  it('works on flops, turns and rivers', () => {
    // Nine hearts are left, but 2h and 3h pair the board and give the set a full house: 7 of 44 cards win.
    expect(hvh('AhKh', 'QsQd', 'Qh7h2c3s')).toBeCloseTo(7 / 44, 10)
    expect(hvh('AhQd', 'AsQc', 'Kd9s5c3h2d')).toBe(0.5)
    expect(hvh('AhKh', 'QsQd', 'Qh7h2c3sTh')).toBe(1)
  })
  it('hand vs range on a board equals the average over its hands', () => {
    const board = parseCards('Kh7d2c')
    const r = equityHandVsRange(parseHand('KsQs'), parseRange('AA'), board, table)
    const each = ['AsAh', 'AsAd', 'AsAc', 'AhAd', 'AhAc', 'AdAc'].map((v) => hvh('KsQs', v, 'Kh7d2c'))
    expect(r.equity).toBeCloseTo(each.reduce((a, b) => a + b) / 6, 12)
  })
  it('refuses duplicate cards', () => {
    expect(() => hvh('AsAh', 'AsKd')).toThrow(/Duplicate/)
    expect(() => hvh('AsAh', 'KsKd', 'Ks2d3c')).toThrow(/Duplicate/)
  })
})

function isClass(a: number, b: number, name: string) {
  const hi = '23456789TJQKA'[Math.max(a, b) >> 2], lo = '23456789TJQKA'[Math.min(a, b) >> 2]
  return name.length === 2 ? hi + lo === name : hi + lo + ((a & 3) === (b & 3) ? 's' : 'o') === name
}

describe('ranges', () => {
  it('reads standard notation', () => {
    expect(describeRange(parseRange('QQ+, AKs, A5s-A4s'))).toBe('AA, AKs, A5s, A4s, KK, QQ')
    expect(rangeCombos(parseRange('22+'))).toBe(78)
    expect(rangeCombos(parseRange('AK'))).toBe(16)
    expect(rangeCombos(parseRange('KTs+'))).toBe(12)
    expect(rangeCombos(parseRange('AKs:0.5'))).toBe(2)
    expect(rangeCombos(fullRange())).toBe(1326)
  })
  it('rejects unclear input', () => {
    for (const bad of ['KAs', 'AAs', 'A5s-K2s', '99-', 'XYs', 'AKs:2']) expect(() => parseRange(bad), bad).toThrow()
  })
  it('builds a top-X% range of the requested size', () => {
    expect(rangeShare(topRange(0.45, table))).toBeCloseTo(0.45, 12)
    expect(topRange(0.01, table)[classIndex('AA')]).toBe(1)
  })
})
