import { CLASS_COMBOS, CLASS_COUNT, COMPATIBLE } from './cards.ts'
import type { EquityTable } from './equityTable.ts'
import { icm } from './icm.ts'
import type { Blinds } from './potOdds.ts'
import { TOTAL_COMBOS, type Range } from './ranges.ts'

/**
 * Finds balanced all-in-or-fold ranges once everyone before the pusher has folded.
 *
 * With only the big blind left to act (small blind pushes) card removal is exact.
 * With several players left, two simplifications apply, and exercises must list
 * them: at most one player calls, and the callers' cards do not affect each other.
 */
export interface PushFoldSpot {
  /** Stacks before blinds and antes, in the order players act: ..., button, small blind, big blind. */
  stacks: number[]
  blinds: Blinds
  /** Index in `stacks` of the player who may push. */
  pusher: number
  /** Leave out to value chips; give prizes to value money (ICM). */
  payouts?: number[]
  iterations?: number
}

export interface PushFoldSolution {
  /** How often each starting hand pushes. */
  push: Range
  /** Average result of pushing minus folding, per starting hand (BB, or prize units). */
  pushGain: Float64Array
  callers: { seat: number; call: Range; callGain: Float64Array }[]
  /**
   * The most any one player could gain, on average, by changing strategy
   * alone. Zero is a perfect balance.
   */
  exploitability: number
  unit: 'BB' | 'prize'
}

/** Opponent hands still possible once you know your own two cards: C(50, 2). */
const LIVE_COMBOS = 1225

interface Outcome { win: number[]; tie: number[]; lose: number[] }

/** Chips each seat has posted: antes are dead money, blinds count towards the all-in. */
function post(spot: PushFoldSpot) {
  const { stacks, blinds, pusher } = spot
  const n = stacks.length
  if (n < 2) throw new Error('At least two players are needed')
  if (!Number.isInteger(pusher) || pusher < 0 || pusher > n - 2) throw new Error('The pusher must act before the big blind')
  const ante = stacks.map((_, i) =>
    blinds.ante.type === 'perPlayer' ? blinds.ante.amount
      : blinds.ante.type === 'bigBlind' && i === n - 1 ? blinds.ante.amount : 0)
  const blind = stacks.map((_, i) => (i === n - 1 ? blinds.bb : i === n - 2 ? blinds.sb : 0))
  stacks.forEach((s, i) => {
    if (!(s > ante[i] + blind[i])) throw new Error(`Player ${i} cannot cover the blind and ante`)
  })
  const behind = stacks.map((s, i) => s - ante[i] - blind[i])
  return { live: stacks.map((s, i) => s - ante[i]), blind, behind, dead: ante.reduce((a, b) => a + b, 0) }
}

/** Everyone's stack after the pusher takes the blinds, folds to the big blind, or is called by one player. */
export function pushFoldOutcomes(spot: PushFoldSpot) {
  const { live, blind, behind, dead } = post(spot)
  const pot = dead + blind.reduce((a, b) => a + b, 0)
  const p = spot.pusher
  const bb = spot.stacks.length - 1
  const give = (seat: number) => behind.map((s, i) => (i === seat ? s + pot : s))
  const called = (j: number): Outcome => {
    const matched = Math.min(live[p], live[j])
    // Dead money plus blinds of the players not in the hand.
    const extra = pot - blind[p] - blind[j]
    const after = (shareP: number) =>
      behind.map((s, i) =>
        i === p ? live[p] - matched + shareP * (2 * matched + extra)
          : i === j ? live[j] - matched + (1 - shareP) * (2 * matched + extra) : s)
    return { win: after(1), tie: after(0.5), lose: after(0) }
  }
  return { steal: give(p), fold: give(bb), called }
}

/** Regret-matching-plus: learns each hand's push/call frequency from accumulated regret. */
class Learner {
  private readonly yes = new Float64Array(CLASS_COUNT)
  private readonly no = new Float64Array(CLASS_COUNT)
  private readonly sum = new Float64Array(CLASS_COUNT)
  private weight = 0
  readonly now = new Float64Array(CLASS_COUNT).fill(0.5)

  update(gain: Float64Array, t: number) {
    for (let h = 0; h < CLASS_COUNT; h++) {
      const f = this.now[h]
      this.yes[h] = Math.max(0, this.yes[h] + (1 - f) * gain[h])
      this.no[h] = Math.max(0, this.no[h] - f * gain[h])
      const total = this.yes[h] + this.no[h]
      this.now[h] = total > 0 ? this.yes[h] / total : 0.5
      this.sum[h] += t * this.now[h]
    }
    this.weight += t
  }

  average = (): Range => this.sum.map((s) => s / this.weight)
}

export function solvePushFold(spot: PushFoldSpot, table: EquityTable): PushFoldSolution {
  const { payouts, pusher, iterations = 2000 } = spot
  const value = (stacks: number[]) => (payouts ? icm(stacks, payouts) : stacks)
  const outcomes = pushFoldOutcomes(spot)
  const steal = value(outcomes.steal)
  const foldValue = value(outcomes.fold)[pusher]
  const seats = spot.stacks.map((_, i) => i).slice(pusher + 1)
  const results = seats.map((j) => {
    const o = outcomes.called(j)
    return { win: value(o.win), tie: value(o.tie), lose: value(o.lose) }
  })

  const C = CLASS_COUNT
  /** Average value to `who` when pusher hand h is called by hand c of caller k. */
  const showdown = (k: number, who: number, cell: number) => {
    const r = results[k]
    const w = table.win[cell], t = table.tie[cell]
    return w * r.win[who] + t * r.tie[who] + (1 - w - t) * r.lose[who]
  }
  // chance[h * 169 + c]: probability that an opponent holds hand c when you hold hand h.
  const chance = COMPATIBLE.map((n, cell) => n / (CLASS_COMBOS[Math.floor(cell / C)].length * LIVE_COMBOS))
  const matrix = (cellValue: (cell: number) => number) => Float64Array.from({ length: C * C }, (_, cell) => cellValue(cell))
  const pushShow = seats.map((_, k) => matrix((cell) => chance[cell] * showdown(k, pusher, cell)))
  const callShow = seats.map((j, k) => matrix((cell) => showdown(k, j, cell)))
  // ICM only: what seat k's folded stack is worth when a later seat i calls.
  const watchShow = seats.map((seat, k) => seats.map((_, i) =>
    payouts && i > k ? matrix((cell) => chance[cell] * showdown(i, seat, cell)) : undefined))

  /** Sum over an opponent's hands of frequency * matrix, for pusher hand h. */
  const dot = (freq: Range, m: Float64Array, h: number) => {
    let sum = 0
    for (let c = 0, cell = h * C; c < C; c++, cell++) sum += freq[c] * m[cell]
    return sum
  }
  /** Chance that a caller calls, for each pusher hand. */
  const callChance = (call: Range) => Float64Array.from({ length: C }, (_, h) => dot(call, chance, h))

  function pushGains(calls: Range[]): Float64Array {
    const chances = calls.map(callChance)
    return Float64Array.from({ length: C }, (_, h) => {
      let nobodyYet = 1
      let ev = 0
      for (let k = 0; k < seats.length; k++) {
        ev += nobodyYet * dot(calls[k], pushShow[k], h)
        nobodyYet *= 1 - chances[k][h]
      }
      return ev + nobodyYet * steal[pusher] - foldValue
    })
  }

  /** Call minus fold for caller k, plain and weighted by how often the decision really comes up. */
  function callGains(k: number, push: Range, calls: Range[], chances: Float64Array[]) {
    const seat = seats[k]
    // For each pusher hand: chance that k gets to decide, and what folding is then worth.
    const arrive = new Float64Array(C)
    const passive = new Float64Array(C)
    for (let h = 0; h < C; h++) {
      if (push[h] === 0) continue
      arrive[h] = push[h]
      for (let i = 0; i < k; i++) arrive[h] *= 1 - chances[i][h]
      let left = 1
      for (let i = k + 1; i < seats.length; i++) {
        const watch = watchShow[k][i]
        passive[h] += left * (watch ? dot(calls[i], watch, h) : chances[i][h] * steal[seat])
        left *= 1 - chances[i][h]
      }
      passive[h] += left * steal[seat]
    }
    const gain = new Float64Array(C)
    const weighted = new Float64Array(C)
    for (let c = 0; c < C; c++) {
      let reach = 0
      let sum = 0
      for (let h = 0; h < C; h++) {
        const w = arrive[h] * chance[c * C + h]
        reach += w
        sum += w * (callShow[k][h * C + c] - passive[h])
      }
      gain[c] = reach > 0 ? sum / reach : 0
      weighted[c] = sum
    }
    return { gain, weighted }
  }

  const pushLearner = new Learner()
  const callLearners = seats.map(() => new Learner())
  for (let t = 1; t <= iterations; t++) {
    const now = callLearners.map((l) => l.now)
    pushLearner.update(pushGains(now), t)
    const chances = now.map(callChance)
    for (let k = 0; k < seats.length; k++) {
      callLearners[k].update(callGains(k, pushLearner.now, now, chances).weighted, t)
      chances[k] = callChance(now[k])
    }
  }

  const push = pushLearner.average()
  const calls = callLearners.map((l) => l.average())
  /** Average improvement from always choosing the better action. */
  const improvement = (gain: Float64Array, strategy: Range) =>
    gain.reduce((s, g, h) => s + (CLASS_COMBOS[h].length / TOTAL_COMBOS) * (Math.max(g, 0) - strategy[h] * g), 0)

  const pushGain = pushGains(calls)
  let exploitability = improvement(pushGain, push)
  const callers = seats.map((seat, k) => {
    const { gain, weighted } = callGains(k, push, calls, calls.map(callChance))
    exploitability = Math.max(exploitability, improvement(weighted, calls[k]))
    return { seat, call: calls[k], callGain: gain }
  })
  return { push, pushGain, callers, exploitability, unit: payouts ? 'prize' : 'BB' }
}
