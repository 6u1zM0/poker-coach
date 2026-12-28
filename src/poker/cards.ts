/** A card is an integer 0..51: rank * 4 + suit, with rank 0 = deuce and 12 = ace. */
export type Card = number
export type Combo = readonly [Card, Card]

export const RANKS = '23456789TJQKA'
export const SUITS = 'cdhs'

export const rankOf = (c: Card) => c >> 2
export const suitOf = (c: Card) => c & 3

export function parseCard(text: string): Card {
  const r = RANKS.indexOf(text[0])
  const s = SUITS.indexOf(text[1])
  if (text.length !== 2 || r < 0 || s < 0) throw new Error(`Invalid card "${text}"`)
  return r * 4 + s
}

/** Parses "KdQh", "Kd Qh" or ["Kd", "Qh"], and rejects duplicate cards. */
export function parseCards(text: string | readonly string[]): Card[] {
  const compact = typeof text === 'string' ? text.replace(/[\s,]/g, '') : text.join('')
  const cards = (compact.match(/..?/g) ?? []).map(parseCard)
  assertDistinct(cards)
  return cards
}

export const formatCard = (c: Card) => RANKS[rankOf(c)] + SUITS[suitOf(c)]

export function assertDistinct(cards: readonly Card[]): void {
  if (new Set(cards).size !== cards.length) {
    throw new Error(`Duplicate card in ${cards.map(formatCard).join(' ')}`)
  }
}

/**
 * The 169 starting-hand classes on the usual grid (row, column 0 = ace):
 * diagonal = pairs, above it = suited, below it = offsuit.
 */
export const CLASS_COUNT = 169

export function classOf(a: Card, b: Card): number {
  const hi = 12 - Math.max(rankOf(a), rankOf(b))
  const lo = 12 - Math.min(rankOf(a), rankOf(b))
  return suitOf(a) === suitOf(b) ? hi * 13 + lo : lo * 13 + hi
}

export function className(cls: number): string {
  const row = Math.floor(cls / 13)
  const col = cls % 13
  const hi = RANKS[12 - Math.min(row, col)]
  const lo = RANKS[12 - Math.max(row, col)]
  return row === col ? hi + lo : hi + lo + (row < col ? 's' : 'o')
}

export const CLASS_NAMES: readonly string[] = Array.from({ length: CLASS_COUNT }, (_, i) => className(i))

export function classIndex(name: string): number {
  const i = CLASS_NAMES.indexOf(name)
  if (i < 0) throw new Error(`Unknown starting hand "${name}"`)
  return i
}

export const CLASS_COMBOS: readonly (readonly Combo[])[] = (() => {
  const out: Combo[][] = Array.from({ length: CLASS_COUNT }, () => [])
  for (let a = 1; a < 52; a++) for (let b = 0; b < a; b++) out[classOf(a, b)].push([a, b])
  return out
})()

/** COMPATIBLE[i * 169 + j]: ordered pairs of non-overlapping combos from classes i and j. */
export const COMPATIBLE: Float64Array = (() => {
  const out = new Float64Array(CLASS_COUNT * CLASS_COUNT)
  for (let i = 0; i < CLASS_COUNT; i++)
    for (let j = 0; j < CLASS_COUNT; j++)
      for (const [a, b] of CLASS_COMBOS[i])
        for (const [c, d] of CLASS_COMBOS[j])
          if (a !== c && a !== d && b !== c && b !== d) out[i * CLASS_COUNT + j]++
  return out
})()
