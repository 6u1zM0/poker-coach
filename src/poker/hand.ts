import { assertDistinct, parseCards, type Card } from './cards.ts'
import { anteTotal, type Blinds } from './potOdds.ts'

/** Seat names in the order they act before the flop, for 3 to 9 players. */
export const SEATS: Record<number, readonly string[]> = {
  3: ['BTN', 'SB', 'BB'],
  4: ['CO', 'BTN', 'SB', 'BB'],
  5: ['HJ', 'CO', 'BTN', 'SB', 'BB'],
  6: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
  7: ['UTG', 'MP', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
  8: ['UTG', 'UTG+1', 'MP', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
  9: ['UTG', 'UTG+1', 'UTG+2', 'MP', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
}

export type Move =
  | { type: 'fold' | 'check' | 'call' | 'allin' }
  /** `to` is the player's total bet on this street, in BB. */
  | { type: 'raise' | 'bet'; to: number }

export type HandEvent = ({ seat: string } & Move) | { deal: string[] }

export interface Player {
  seat: string
  /** Chips not yet in the middle. */
  behind: number
  /** Chips bet on the current street. */
  bet: number
  folded: boolean
  allIn: boolean
}

export interface HandState {
  players: Player[]
  board: Card[]
  /** Everything in the middle, including current bets. */
  pot: number
  /** The part of the pot the next player can win: bets larger than their stack do not count in full. */
  toWin: number
  toAct: string | null
  /** What the next player must add to call, capped by their stack. */
  toCall: number
  /** Smallest legal total for a bet or raise. */
  minRaiseTo: number
  currentBet: number
}

const EPS = 1e-9

export interface HandSetup {
  /** Stacks before blinds and antes, keyed by seat name. */
  stacks: Record<string, number>
  blinds: Blinds
  events: readonly HandEvent[]
}

/** Plays the events one by one, and throws at the first thing that breaks the rules. */
export function playHand({ stacks, blinds, events }: HandSetup): HandState {
  const names = SEATS[Object.keys(stacks).length]
  if (!names || names.some((s) => !(s in stacks))) throw new Error(`Unknown table: ${Object.keys(stacks).join(', ')}`)
  const n = names.length
  const { ante, sb, bb } = blinds
  const start = names.reduce((t, s) => t + stacks[s], 0)

  const players: Player[] = names.map((seat) => {
    const bet = seat === 'BB' ? bb : seat === 'SB' ? sb : 0
    const paid = ante.type === 'perPlayer' ? ante.amount : ante.type === 'bigBlind' && seat === 'BB' ? ante.amount : 0
    if (!(stacks[seat] > bet + paid)) throw new Error(`${seat} cannot cover the blind and ante`)
    return { seat, bet, behind: stacks[seat] - bet - paid, folded: false, allIn: false }
  })
  let collected = anteTotal(ante, n)
  let board: Card[] = []
  let currentBet = bb
  let lastRaise = bb
  // Players who still have to act before the street can end, in order.
  let queue = [...names]

  const find = (seat: string) => players.find((p) => p.seat === seat)!
  const active = (from: number) =>
    Array.from({ length: n }, (_, i) => players[(from + i) % n]).filter((p) => !p.folded && !p.allIn).map((p) => p.seat)

  for (const e of events) {
    if ('deal' in e) {
      if (queue.length) throw new Error(`Cards dealt while ${queue[0]} still has to act`)
      if (players.filter((p) => !p.folded).length < 2) throw new Error('Cards dealt after the hand ended')
      const cards = parseCards(e.deal)
      if (cards.length !== (board.length === 0 ? 3 : 1) || board.length >= 5) throw new Error('Wrong number of board cards')
      board = [...board, ...cards]
      assertDistinct(board)
      for (const p of players) { collected += p.bet; p.bet = 0 }
      currentBet = 0
      lastRaise = bb
      queue = active(n - 2) // small blind first
      continue
    }
    if (queue[0] !== e.seat) throw new Error(`${e.seat} acts out of turn (expected ${queue[0] ?? 'nobody'})`)
    const p = find(e.seat)
    applyMove(p, e, { currentBet, minRaiseTo: currentBet + lastRaise })
    queue.shift()
    if (p.bet > currentBet + EPS) {
      if (p.bet - currentBet >= lastRaise - EPS) lastRaise = p.bet - currentBet
      currentBet = p.bet
      queue = active((names.indexOf(p.seat) + 1) % n).filter((s) => s !== p.seat)
    }
    if (players.filter((q) => !q.folded).length === 1) queue = []
  }

  const pot = collected + players.reduce((t, p) => t + p.bet, 0)
  const total = pot + players.reduce((t, p) => t + p.behind, 0)
  if (Math.abs(total - start) > 1e-6) throw new Error('Chips do not add up')
  const next = queue.length ? find(queue[0]) : null
  const toCall = next ? Math.min(currentBet - next.bet, next.behind) : 0
  // Only a player whose whole stack is needed to call meets a bet that is too large to match.
  const cap = next && next.bet + next.behind < currentBet ? next.bet + next.behind : Infinity
  const toWin = pot - players.reduce((t, p) => t + Math.max(0, p.bet - cap), 0)
  return {
    players, board, pot, toWin, currentBet,
    toAct: next?.seat ?? null,
    toCall,
    minRaiseTo: currentBet + lastRaise,
  }
}

function applyMove(p: Player, m: Move, s: { currentBet: number; minRaiseTo: number }) {
  const max = p.bet + p.behind
  const owes = s.currentBet - p.bet
  const put = (to: number) => {
    p.behind = Math.max(0, max - to)
    p.bet = to
    if (p.behind < EPS) { p.behind = 0; p.allIn = true }
  }
  switch (m.type) {
    case 'fold':
      if (owes <= EPS) throw new Error(`${p.seat} can check instead of folding`)
      p.folded = true
      return
    case 'check':
      if (owes > EPS) throw new Error(`${p.seat} cannot check facing a bet`)
      return
    case 'call':
      if (owes <= EPS) throw new Error(`${p.seat} has nothing to call`)
      put(Math.min(max, s.currentBet))
      return
    case 'allin':
      put(max)
      return
    case 'bet':
    case 'raise':
      if ((m.type === 'bet') !== (s.currentBet <= EPS)) throw new Error(`${p.seat}: wrong word, bet or raise`)
      if (m.to > max + EPS) throw new Error(`${p.seat} does not have ${m.to} BB`)
      if (m.to < s.minRaiseTo - EPS) throw new Error(`${p.seat} must make it at least ${s.minRaiseTo} BB`)
      if (max - m.to < EPS) throw new Error(`${p.seat}: a bet of the whole stack must be written "allin"`)
      put(m.to)
  }
}

/** Throws unless the player whose turn it is could make this move now. */
export function assertLegal(state: HandState, move: Move): void {
  const p = state.players.find((q) => q.seat === state.toAct)
  if (!p) throw new Error('Nobody can act')
  applyMove({ ...p }, move, state)
}
