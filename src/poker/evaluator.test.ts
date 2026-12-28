import { describe, expect, it } from 'vitest'
import { parseCards, rankOf, suitOf } from './cards.ts'
import { CATEGORIES, categoryOf, evaluate, evaluateMasks } from './evaluator.ts'

const score = (t: string) => evaluate(parseCards(t))

/** A deliberately plain five-card scorer, written separately to cross-check the fast one. */
function plainFive(cards: number[]): number[] {
  const count = new Map<number, number>()
  for (const c of cards) count.set(rankOf(c), (count.get(rankOf(c)) ?? 0) + 1)
  const groups = [...count].sort((a, b) => b[1] - a[1] || b[0] - a[0])
  const shape = groups.map((g) => g[1]).join('')
  const ranks = groups.map((g) => g[0])
  const flush = cards.every((c) => suitOf(c) === suitOf(cards[0]))
  let straight = shape === '11111' && ranks[0] - ranks[4] === 4 ? ranks[0] : -1
  if (ranks.join() === '12,3,2,1,0') straight = 3
  if (straight >= 0) return [flush ? 8 : 4, straight]
  const cat = shape === '41' ? 7 : shape === '32' ? 6 : flush ? 5 : shape === '311' ? 3 : shape === '221' ? 2 : shape === '2111' ? 1 : 0
  return [cat, ...ranks]
}
const compare = (a: number[], b: number[]) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0)
    if (d) return Math.sign(d)
  }
  return 0
}
function plainSeven(cards: number[]): number[] {
  let best = [-1]
  for (let i = 0; i < 7; i++) for (let j = i + 1; j < 7; j++) {
    const s = plainFive(cards.filter((_, k) => k !== i && k !== j))
    if (compare(s, best) > 0) best = s
  }
  return best
}

describe('hand evaluator', () => {
  it('orders the nine categories', () => {
    const hands = ['AsKdQh9c7s', 'AsAdKhQc9s', 'AsAdKhKc9s', 'AsAdAhKc9s', '9s8d7h6c5s', 'AsJs9s6s3s', 'AsAdAhKcKs', 'AsAdAhAcKs', '9s8s7s6s5s'].map(score)
    expect(hands.map(categoryOf)).toEqual([...CATEGORIES])
    expect([...hands].sort((a, b) => a - b)).toEqual(hands)
  })
  it('handles the classic traps', () => {
    expect(score('5s4d3h2cAs')).toBeLessThan(score('6s5d4h3c2s')) // the wheel is the lowest straight
    expect(categoryOf(score('QsKdAh2c3s'))).toBe('High card') // no wrap-around
    expect(categoryOf(score('As5s4s3s2s'))).toBe('Straight flush')
    expect(categoryOf(score('AsKsQsJs9s Td 2c'))).toBe('Flush') // straight + flush is not a straight flush
    expect(score('AsAdKhKcQsQdJh')).toBe(score('AhAcKsKdQhQcJs')) // third pair is only a kicker
    expect(categoryOf(score('AsAdAhKcKsKd2c'))).toBe('Full house') // two sets
    expect(score('AsKdQhJcTs 2c 3d')).toBe(score('AsKdQhJcTs 9c 9d')) // plays the board
  })
  it('agrees with a separate plain evaluator on 20,000 random pairs of seven-card hands', () => {
    let seed = 12345
    const rand = () => ((seed = (seed * 48271) % 2147483647) / 2147483647)
    const deal = () => {
      const deck = Array.from({ length: 52 }, (_, i) => i)
      for (let i = 0; i < 7; i++) {
        const j = i + Math.floor(rand() * (52 - i))
        ;[deck[i], deck[j]] = [deck[j], deck[i]]
      }
      return deck.slice(0, 7)
    }
    let differences = 0
    for (let i = 0; i < 20000; i++) {
      const a = deal(), b = deal()
      if (Math.sign(evaluate(a) - evaluate(b)) !== compare(plainSeven(a), plainSeven(b))) differences++
    }
    expect(differences).toBe(0)
  })
  it('counts every five-card hand correctly (2,598,960 hands)', () => {
    const counts = new Array(9).fill(0)
    for (let a = 4; a < 52; a++) for (let b = 3; b < a; b++) for (let c = 2; c < b; c++) for (let d = 1; d < c; d++) for (let e = 0; e < d; e++) {
      const m = [0, 0, 0, 0]
      m[a & 3] |= 1 << (a >> 2); m[b & 3] |= 1 << (b >> 2); m[c & 3] |= 1 << (c >> 2)
      m[d & 3] |= 1 << (d >> 2); m[e & 3] |= 1 << (e >> 2)
      counts[evaluateMasks(m[0], m[1], m[2], m[3]) >> 20]++
    }
    expect(counts).toEqual([1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40])
  })
})
