/**
 * Turns the files in content/ into finished exercises: plays the hand, runs the
 * maths, checks every rule, and fills the {placeholders} in the text.
 * Anything wrong throws, which stops the build.
 */
import { readFileSync, readdirSync } from 'node:fs'
import type {
  Confidence, ContentBundle, Exercise, GlossaryEntry, Lecture, Reason, Stage, Unit, Verdict,
} from '../src/content/types.ts'
import { verdictsFromValues } from '../src/content/verdict.ts'
import { assertDistinct, CLASS_COUNT, COMPATIBLE, classOf, parseCards, type Combo } from '../src/poker/cards.ts'
import { equityHandVsCombos, equityHandVsRange, type EquityResult } from '../src/poker/equity.ts'
import { icm, icmCall } from '../src/poker/icm.ts'
import { SEATS, assertLegal, playHand, type HandEvent, type HandState, type Move } from '../src/poker/hand.ts'
import { loadEquityTable } from '../src/poker/loadEquityTable.ts'
import { callEV, equityNeeded, foldsNeeded, rakeOn, startingPot, type Ante, type Blinds, type Rake } from '../src/poker/potOdds.ts'
import { solvePushFold, type PushFoldSolution } from '../src/poker/pushFold.ts'
import { TOTAL_COMBOS, parseHand, parseRange, rangeShare, rangeToCombos, type Range, type WeightedCombo } from '../src/poker/ranges.ts'

const table = loadEquityTable()

/** A number the text needs beyond the standard ones, always calculated by the tools. */
export type NumberSpec =
  | { fn: 'price'; pot: number; call: number; rake?: Rake }
  | { fn: 'foldsNeeded'; pot: number; risk: number }
  | { fn: 'equity'; hand: string; range: string; board?: string }
  | { fn: 'share'; range: string }
  | { fn: 'pushShare' | 'pushGain' | 'callShare' | 'callGain'; stacks: number[]; ante: Ante; pusher: number; payouts?: number[]; hand?: string; caller?: number }
  | { fn: 'fraction'; part: number; whole: number }
  /** The price when winning also earns a bounty, worth `bounty` BB. */
  | { fn: 'bountyPrice'; pot: number; call: number; bounty: number }
  /** Chance that something with this chance happens `times` times in a row. */
  | { fn: 'inARow'; chance: number; times: number }
  /** Chance that it happens at least once in `times` tries. */
  | { fn: 'atLeastOnce'; chance: number; times: number }
  /** Chance to see at least one of `outs` cards when `seen` cards come from `cards` unknown ones. */
  | { fn: 'hit'; outs: number; cards: number; seen: number }
  /** Share of the prize pool that one player's chips are worth (ICM). */
  | { fn: 'icm'; stacks: number[]; payouts: number[]; player: number }
  | { fn: 'startingPot'; players: number; ante: Ante }
  | { fn: 'callEV'; equity: number; pot: number; call: number; rake?: Rake }
  | { fn: 'product'; of: number[] }

/** How the verdicts and key numbers are obtained. */
export type Check =
  /** Verdicts written by the author; the tools give the price and the equity against a range. */
  | { type: 'standard'; villain: string; range: string; combos?: string[] }
  /** An all-in call that ends the betting, against a stated range; with prize money or a bounty if given. */
  | { type: 'call'; villain: string; range: string; combos?: string[]; payouts?: number[]; bounty?: number }
  /** All-in over one raise. Calculated when the only options are fold and all-in. */
  | { type: 'jam'; villain: string; range: string; callRange: string }
  /** Last to act on the river, checked to. `calls` gives the calling range for each bet, in the order of the options. */
  | { type: 'riverBet'; villain: string; range: string; combos?: string[]; calls: { range: string; combos?: string[] }[] }
  /** First to enter the pot: raise the hands of the opening chart, fold the rest. */
  | { type: 'open' }
  /** First to act: all-in or fold, solved. */
  | { type: 'push'; payouts?: number[] }
  /** Facing a first-in all-in with nobody left to act, solved. */
  | { type: 'callPush'; payouts?: number[] }
  /** Table talk: exactly one option has the calculated value. */
  | { type: 'quiz'; answer: NumberSpec; values: number[]; unit?: 'percent' | 'BB' | 'number' }
  /** Table talk without a calculation. */
  | { type: 'concept' }

export interface ExerciseSource {
  id: string
  unit: number
  level: 1 | 2 | 3
  format: 'tournament' | 'cash'
  hand?: {
    stage: Stage
    blinds: Blinds
    rake?: Rake
    stacks: Record<string, number>
    hero: { position: string; cards: string[] }
    events: HandEvent[]
  }
  question?: string
  check: Check
  numbers?: Record<string, NumberSpec>
  options: ({ move: Move; verdict: Verdict } | { label: string; verdict: Verdict })[]
  reasons: Reason[]
  explanation: string
  whatWouldChange: string
  concepts: string[]
  confidence: Confidence
  assumptions: string[]
}

export type LectureSource = Lecture & { numbers?: Record<string, NumberSpec> }

const solved = new Map<string, PushFoldSolution>()
function solve(stacks: number[], blinds: Blinds, pusher: number, payouts?: number[]) {
  const key = JSON.stringify([stacks, blinds, pusher, payouts])
  let s = solved.get(key)
  if (!s) {
    s = solvePushFold({ stacks, blinds, pusher, payouts, iterations: 400 }, table)
    if (s.exploitability > 0.001) throw new Error('The solver did not settle')
    solved.set(key, s)
  }
  return s
}

const classOfHand = (text: string | string[]) => { const h = parseHand(text); return classOf(h[0], h[1]) }

export function calculate(spec: NumberSpec): number {
  switch (spec.fn) {
    case 'price': return equityNeeded(spec.pot, spec.call, spec.rake)
    case 'foldsNeeded': return foldsNeeded(spec.pot, spec.risk)
    case 'equity': return equityHandVsRange(parseHand(spec.hand), parseRange(spec.range), parseCards(spec.board ?? ''), table).equity
    case 'share': return rangeShare(parseRange(spec.range))
    case 'fraction': return spec.part / spec.whole
    case 'bountyPrice': return spec.call / (spec.pot + spec.call + spec.bounty)
    case 'inARow': return spec.chance ** spec.times
    case 'atLeastOnce': return 1 - (1 - spec.chance) ** spec.times
    case 'hit': {
      let miss = 1
      for (let i = 0; i < spec.seen; i++) miss *= (spec.cards - spec.outs - i) / (spec.cards - i)
      return 1 - miss
    }
    case 'icm': return icm(spec.stacks, spec.payouts)[spec.player] / spec.payouts.reduce((a, b) => a + b, 0)
    case 'startingPot': return startingPot({ sb: 0.5, bb: 1, ante: spec.ante }, spec.players)
    case 'callEV': return callEV(spec.equity, spec.pot, spec.call, spec.rake)
    case 'product': return spec.of.reduce((a, b) => a * b, 1)
    default: {
      const s = solve(spec.stacks, { sb: 0.5, bb: 1, ante: spec.ante }, spec.pusher, spec.payouts)
      if (spec.fn === 'pushShare') return rangeShare(s.push)
      if (spec.fn === 'pushGain') return s.pushGain[classOfHand(spec.hand!)]
      const c = s.callers.find((x) => x.seat === spec.caller)
      if (!c) throw new Error('Unknown caller seat')
      return spec.fn === 'callShare' ? rangeShare(c.call) : c.callGain[classOfHand(spec.hand!)]
    }
  }
}

const NUMBER_FORMAT: Record<string, 'percent' | 'bb'> = {
  moneyNeeded: 'percent', chipsNeeded: 'percent', openShare: 'percent', foldShare: 'percent', calledEquity: 'percent', foldsNeeded: 'percent',
  bountyNeeded: 'percent', bounty: 'bb', checkValue: 'bb', betValue: 'bb', jamGain: 'bb',
  equityNeeded: 'percent', heroEquity: 'percent', villainRange: 'percent', pushShare: 'percent', callShare: 'percent',
  pot: 'bb', toCall: 'bb', callGain: 'bb', pushGain: 'bb', loss: 'bb', effective: 'bb',
}
const plain = (x: number, digits: number) => String(Number(x.toFixed(digits))).replace('-', '−')

export function formatNumber(name: string, value: number): string {
  // Extra numbers say their kind in the name: priceNoAntePct, gainBB, prizeGainPts.
  const kind = NUMBER_FORMAT[name] ?? (name.endsWith('Pct') ? 'percent' : name.endsWith('BB') ? 'bb' : name.endsWith('Pts') ? 'points' : undefined)
  if (!kind) throw new Error(`Cannot format the number "${name}"`)
  if (kind === 'percent') return `${plain(value * 100, 0)}%`
  // "4.75 BB" for chip amounts; gains read better with one decimal.
  if (kind === 'bb') return `${plain(value, /gain|loss|value/i.test(name) ? 1 : 2)} BB`
  return plain(value, 1)
}

function fill(text: string, maths: Record<string, number>): string {
  const bare = /\d+([.,]\d+)?\s?(%|percent)/.exec(text)
  if (bare) throw new Error(`"${bare[0]}" is typed by hand; use a {placeholder} so the tools calculate it`)
  return text.replace(/\{(\w+)\}/g, (_, name: string) => {
    if (!(name in maths)) throw new Error(`Unknown placeholder {${name}}`)
    return formatNumber(name, maths[name])
  })
}

export const wordCount = (text: string) => text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length
function checkWords(what: string, text: string, min: number, max: number) {
  const n = wordCount(text)
  if (n < min || n > max) throw new Error(`${what} has ${n} words; it needs ${min} to ${max}`)
}

const SUIT_SIGN: Record<string, string> = { s: '♠', h: '♥', d: '♦', c: '♣' }
export const pretty = (cards: string[]) => cards.map((c) => c[0].replace('T', '10') + SUIT_SIGN[c[1]]).join(' ')

export function moveLabel(move: Move, toCall: number): string {
  switch (move.type) {
    case 'fold': return 'Fold'
    case 'check': return 'Check'
    case 'call': return `Call ${plain(toCall, 2)} BB`
    case 'allin': return 'All-in'
    case 'bet': return `Bet ${plain(move.to, 2)} BB`
    case 'raise': return `Raise to ${plain(move.to, 2)} BB`
  }
}

/** The action so far, in short sentences. Players who fold one after another share a line. */
function tellStory(src: NonNullable<ExerciseSource['hand']>): string[] {
  const lines: string[] = []
  const hero = src.hero.position
  const names = Object.keys(src.stacks)
  let folders: string[] = []
  const flush = () => {
    if (!folders.length) return
    const list = folders.length > 2 && !folders.includes(hero) ? `${folders.length} players fold`
      : folders.length === 1 ? `${folders[0]} folds` : `${folders.join(' and ')} fold`
    lines.push(list)
    folders = []
  }
  src.events.forEach((e, i) => {
    if ('deal' in e) {
      flush()
      const dealt = src.events.slice(0, i).filter((x) => 'deal' in x).length
      lines.push(`${['Flop', 'Turn', 'River'][dealt]}: ${pretty(e.deal)}`)
      return
    }
    if (e.type === 'fold') { folders.push(e.seat); return }
    flush()
    const you = e.seat === hero
    const who = you ? 'You' : e.seat
    const s = you ? '' : 's'
    const to = 'to' in e ? plain(e.to, 2) : ''
    const before = playHand({ ...src, events: src.events.slice(0, i) })
    const p = before.players.find((x) => x.seat === e.seat)!
    lines.push(
      e.type === 'check' ? `${who} check${s}`
        : e.type === 'call' ? `${who} call${s}`
          : e.type === 'allin' ? `${who} ${you ? 'go' : 'goes'} all-in for ${plain(p.bet + p.behind, 2)} BB`
            : e.type === 'bet' ? `${who} bet${s} ${to} BB`
              : `${who} raise${s} to ${to} BB`)
  })
  flush()
  if (!lines.length) lines.push(`${names[0] === hero ? 'You are first to act' : 'Nobody has acted'}`)
  return lines
}

const OPENING: Record<string, string> = JSON.parse(readFileSync(new URL('../content/opening-ranges.json', import.meta.url), 'utf8'))

/** Every hand of a range, plus specific extra hands, without the known cards. */
function villainCombos(range: string, extra: string[] | undefined, dead: readonly number[]): WeightedCombo[] {
  const list = rangeToCombos(parseRange(range), dead)
  const has = (c: Combo) => list.some(({ combo: d }) => (d[0] === c[0] && d[1] === c[1]) || (d[0] === c[1] && d[1] === c[0]))
  for (const text of extra ?? []) {
    const combo = parseHand(text)
    if (combo.some((c) => dead.includes(c))) throw new Error(`${text} in the range uses a card you can see`)
    if (has(combo)) throw new Error(`${text} is in the range twice`)
    list.push({ combo, weight: 1 })
  }
  return list
}
const weightOf = (list: readonly WeightedCombo[]) => list.reduce((t, c) => t + c.weight, 0)

/** Stacks of everyone after an all-in call that ends the hand, for each result. */
function stacksAfterCall(state: HandState, heroSeat: string, villainSeat: string) {
  const at = (s: string) => state.players.findIndex((p) => p.seat === s)
  const [h, v] = [at(heroSeat), at(villainSeat)]
  const behind = state.players.map((p) => p.behind)
  // Chips the caller cannot match go back to the pusher.
  const refund = Math.max(0, state.currentBet - state.players[h].bet - state.toCall)
  const pot = state.pot + state.toCall - refund
  const end = (share: number) => behind.map((b, i) =>
    i === h ? b - state.toCall + share * pot : i === v ? b + refund + (1 - share) * pot : b)
  return { hero: h, fold: behind.map((b, i) => (i === v ? b + state.pot : b)), win: end(1), tie: end(0.5), lose: end(0) }
}

function checkMaths(src: ExerciseSource, state: HandState | null) {
  const { check, hand } = src
  if (check.type === 'concept') {
    if (hand) throw new Error('A Table talk question has no hand')
    if (src.confidence === 'computed') throw new Error('"computed" needs a calculation')
    return { maths: {} as Record<string, number>, verdicts: null }
  }
  if (check.type === 'quiz') {
    if (hand) throw new Error('A Table talk question has no hand')
    const answer = calculate(check.answer)
    const key = check.unit === 'BB' ? 'answerBB' : check.unit === 'number' ? 'answerPts' : 'answerPct'
    if (check.values.length !== src.options.length) throw new Error('One value per option, please')
    src.options.forEach((o, i) => {
      if ('label' in o && o.label !== formatNumber(key, check.values[i])) throw new Error(`The button "${o.label}" does not show its value`)
    })
    const right = check.values.map((v) => Math.abs(v - answer) < 0.005)
    if (right.filter(Boolean).length !== 1) throw new Error(`Exactly one option must match ${answer}`)
    const verdicts = right.map((r): Verdict => (r ? 'best' : 'mistake'))
    return { maths: { [key]: answer } as Record<string, number>, verdicts }
  }
  if (!hand || !state) throw new Error('This check needs a hand')
  const heroCards = parseHand(hand.hero.cards)
  const maths: Record<string, number> = { pot: state.toWin, toCall: state.toCall }
  if (state.toCall > 0) maths.equityNeeded = equityNeeded(state.toWin, state.toCall, hand.rake)
  const against = (range: string, extra?: string[]): { share: number; result: EquityResult } => {
    if (!state.board.length) {
      if (extra) throw new Error('Specific hands are only possible on a board')
      const r = parseRange(range)
      return { share: rangeShare(r), result: equityHandVsRange(heroCards, r, [], table) }
    }
    const list = villainCombos(range, extra, [...heroCards, ...state.board])
    return { share: weightOf(list) / TOTAL_COMBOS, result: equityHandVsCombos(heroCards, list, state.board) }
  }
  const kinds = src.options.map((o) => ('move' in o ? o.move.type : ''))
  const heroIndex = Object.keys(hand.stacks).indexOf(hand.hero.position)
  const stacks = SEATS[Object.keys(hand.stacks).length].map((s) => hand.stacks[s])

  if (check.type === 'standard' || check.type === 'call') {
    const villain = state.players.find((p) => p.seat === check.villain)
    if (!villain || villain.folded || villain.seat === hand.hero.position) throw new Error('The assumed range belongs to nobody in the hand')
    const { share, result } = against(check.range, check.combos)
    maths.villainRange = share
    maths.heroEquity = result.equity
    if (check.type === 'standard') {
      if (src.confidence === 'computed') throw new Error('"computed" needs verdicts that come from the tools')
      return { maths, verdicts: null }
    }
    if (state.players.filter((p) => !p.folded).length !== 2) throw new Error('This check needs exactly one opponent')
    const hero = state.players.find((p) => p.seat === hand.hero.position)!
    if (state.board.length < 5 && !villain.allIn && state.toCall < hero.behind) throw new Error('More betting is possible after this call')
    let oneBB = 1
    if (check.payouts) {
      // Folding, winning, splitting and losing are each valued in prize money, then shown in BB.
      const s = stacksAfterCall(state, hand.hero.position, check.villain)
      const m = icmCall(s.hero, check.payouts, s)
      const chips = s.fold.reduce((a, b) => a + b, 0)
      oneBB = check.payouts.reduce((a, b) => a + b, 0) / chips
      maths.moneyNeeded = m.equityNeeded
      maths.chipsNeeded = m.chipEquityNeeded
      maths.callGain = (result.win * m.win + result.tie * m.tie + result.lose * m.lose - m.fold) / oneBB
    } else {
      maths.callGain = callEV(maths.heroEquity, state.toWin, state.toCall, hand.rake)
      if (check.bounty) {
        if (hero.behind + hero.bet < villain.bet + villain.behind) throw new Error('You only win a bounty if you cover the player')
        maths.bounty = check.bounty
        maths.bountyNeeded = state.toCall / (state.toWin + state.toCall + check.bounty)
        maths.callGain += result.win * check.bounty
      }
    }
    const values = kinds.map((k) => {
      if (k === 'fold') return 0
      if (k === 'call') return maths.callGain
      throw new Error('Only fold and call can be calculated here')
    })
    maths.loss = Math.max(...values) - Math.min(...values)
    return { maths, verdicts: verdictsFromValues(values) }
  }

  if (check.type === 'open') {
    if (state.players.some((p) => p.bet > hand.blinds.bb)) throw new Error('Somebody has raised already')
    const chart = OPENING[hand.hero.position]
    if (!chart) throw new Error('No opening chart for this seat')
    const range = parseRange(chart)
    maths.openShare = rangeShare(range)
    const inRange = range[classOfHand(hand.hero.cards)] > 0
    const best = src.options.find((o) => o.verdict === 'best')!
    const kind = 'move' in best ? best.move.type : ''
    if (inRange !== (kind === 'raise')) throw new Error(`The chart says ${inRange ? 'raise' : 'fold'}`)
    if (src.confidence === 'computed') throw new Error('Opening charts are standard strategy, not computed')
    return { maths, verdicts: null }
  }

  if (check.type === 'jam') {
    const villain = state.players.find((p) => p.seat === check.villain)
    const hero = state.players.find((p) => p.seat === hand.hero.position)!
    if (!villain || villain.folded || villain.allIn || villain.bet !== state.currentBet) throw new Error('The raiser must be the player with the last bet')
    if (state.board.length) throw new Error('This check is for before the flop')
    const open = parseRange(check.range), call = parseRange(check.callRange)
    if (call.some((f, i) => f > open[i])) throw new Error('The calling range must be part of the raising range')
    const row = classOf(heroCards[0], heroCards[1]) * CLASS_COUNT
    const count = (r: Range) => r.reduce((t, f, i) => t + f * COMPATIBLE[row + i], 0)
    maths.villainRange = rangeShare(open)
    maths.foldShare = 1 - count(call) / count(open)
    maths.calledEquity = equityHandVsRange(heroCards, call, [], table).equity
    const matched = Math.min(hero.bet + hero.behind, villain.bet + villain.behind)
    const risk = matched - hero.bet
    const final = state.pot - hero.bet - villain.bet + 2 * matched
    maths.jamGain = maths.foldShare * state.pot + (1 - maths.foldShare) * (maths.calledEquity * (final - rakeOn(final, hand.rake)) - risk)
    const two = kinds.length === 2 && kinds.includes('fold') && kinds.includes('allin')
    if (!two) {
      if (src.confidence === 'computed') throw new Error('With other options than fold and all-in, the verdicts are not computed')
      return { maths, verdicts: null }
    }
    maths.loss = Math.abs(maths.jamGain)
    return { maths, verdicts: verdictsFromValues(kinds.map((k) => (k === 'fold' ? 0 : maths.jamGain))) }
  }

  if (check.type === 'riverBet') {
    if (state.board.length !== 5 || state.toCall !== 0) throw new Error('This check is for the river after a check')
    const live = state.players.filter((p) => !p.folded)
    const villain = live.find((p) => p.seat === check.villain)
    const hero = live.find((p) => p.seat === hand.hero.position)!
    if (live.length !== 2 || !villain) throw new Error('This check needs exactly one opponent')
    const lastMove = hand.events.at(-1)!
    if ('deal' in lastMove || lastMove.seat !== check.villain) throw new Error('Your opponent must have checked to you')
    const dead = [...heroCards, ...state.board]
    const all = villainCombos(check.range, check.combos, dead)
    maths.villainRange = weightOf(all) / TOTAL_COMBOS
    maths.heroEquity = equityHandVsCombos(heroCards, all, state.board).equity
    maths.checkValue = maths.heroEquity * state.pot
    let bets = 0
    const values = src.options.map((o) => {
      if (!('move' in o)) throw new Error('Options of a hand are moves')
      if (o.move.type === 'check') return maths.checkValue
      const size = Math.min(o.move.type === 'allin' ? hero.behind : o.move.type === 'bet' ? o.move.to : NaN, villain.behind)
      const c = check.calls[bets++]
      if (!c || Number.isNaN(size)) throw new Error('Each bet needs its calling range')
      const callers = villainCombos(c.range, c.combos, dead)
      for (const x of callers) if (!all.some((y) => y.weight >= x.weight && y.combo.every((k) => x.combo.includes(k)))) throw new Error('The calling range must be part of the whole range')
      const called = weightOf(callers) / weightOf(all)
      const eq = equityHandVsCombos(heroCards, callers, state.board).equity
      const value = (1 - called) * state.pot + called * (eq * (state.pot + 2 * size) - size)
      if (bets === 1) { maths.betValue = value; maths.callShare = called; maths.calledEquity = eq }
      return value
    })
    maths.loss = Math.max(...values) - Math.min(...values)
    return { maths, verdicts: verdictsFromValues(values) }
  }

  const payouts = check.payouts
  const chips = stacks.reduce((a, b) => a + b, 0)
  const oneBB = payouts ? payouts.reduce((a, b) => a + b, 0) / chips : 1
  const acted = hand.events.filter((e) => !('deal' in e)) as ({ seat: string } & Move)[]
  if (state.board.length) throw new Error('Push/fold checks are for before the flop')
  let gain: number
  let yes: string
  if (check.type === 'push') {
    if (acted.some((e) => e.type !== 'fold')) throw new Error('Everyone before you must have folded')
    const s = solve(stacks, hand.blinds, heroIndex, payouts)
    gain = s.pushGain[classOfHand(hand.hero.cards)]
    maths.pushShare = rangeShare(s.push)
    maths.callShare = rangeShare(s.callers.at(-1)!.call)
    yes = 'allin'
  } else {
    const pusher = acted.findIndex((e) => e.type === 'allin')
    if (pusher < 0 || acted.some((e, i) => i !== pusher && e.type !== 'fold')) throw new Error('This check needs one all-in and folds')
    const s = solve(stacks, hand.blinds, pusher, payouts)
    const me = s.callers.find((c) => c.seat === heroIndex)!
    gain = me.callGain[classOfHand(hand.hero.cards)]
    maths.pushShare = rangeShare(s.push)
    maths.callShare = rangeShare(me.call)
    maths.heroEquity = equityHandVsRange(heroCards, s.push, [], table).equity
    yes = 'call'
  }
  maths[check.type === 'push' ? 'pushGain' : 'callGain'] = gain / oneBB
  maths.loss = Math.abs(gain / oneBB)
  if (kinds.length !== 2 || !kinds.includes('fold') || !kinds.some((k) => k === yes)) throw new Error(`Options must be fold and ${yes}`)
  return { maths, verdicts: verdictsFromValues(kinds.map((k) => (k === 'fold' ? 0 : gain)), oneBB) }
}

/** For authors: the verdicts the tools give, or null when they are a judgement. */
export function verdictsFor(src: ExerciseSource): Verdict[] | null {
  return checkMaths(src, src.hand ? playHand(src.hand) : null).verdicts
}

export function finishExercise(src: ExerciseSource): Exercise {
  try {
    if (src.options.length < 2 || src.options.length > 4) throw new Error('2 to 4 options are needed')
    if (src.options.some((o) => !o.verdict)) throw new Error('Every option needs a verdict')
    if (src.options.filter((o) => o.verdict === 'best').length !== 1) throw new Error('Exactly one option must be best')
    if (src.confidence === 'debatable' && src.options.filter((o) => o.verdict === 'best' || o.verdict === 'acceptable').length < 2)
      throw new Error('A debatable exercise needs at least two good options')
    if (!src.concepts.length || !src.assumptions.length) throw new Error('Concepts and assumptions are required')
    if (!src.reasons.some((r) => r.fits)) throw new Error('At least one reason must fit')
    if (src.reasons.some((r) => !r.fits && !r.note)) throw new Error('A reason that does not fit needs a note')

    const { hand } = src
    let state: HandState | null = null
    if (hand) {
      state = playHand(hand)
      if (state.toAct !== hand.hero.position) throw new Error(`It is ${state.toAct ?? 'nobody'}'s turn, not yours`)
      assertDistinct([...parseCards(hand.hero.cards), ...state.board])
      for (const o of src.options) {
        if (!('move' in o)) throw new Error('Options of a hand are moves')
        assertLegal(state, o.move)
      }
    }
    const { maths, verdicts } = checkMaths(src, state)
    verdicts?.forEach((v, i) => {
      const o = src.options[i]
      if (o.verdict !== v) throw new Error(`Option ${i + 1} is marked "${o.verdict}" but the maths says "${v}" (loss ${maths.loss?.toFixed(2)} BB)`)
    })
    for (const [name, spec] of Object.entries(src.numbers ?? {})) maths[name] = calculate(spec)

    const options = src.options.map((o) => ({ label: 'move' in o ? moveLabel(o.move, state!.toCall) : o.label, verdict: o.verdict, ...('move' in o && { move: o.move.type }) }))
    if (new Set(options.map((o) => o.label)).size !== options.length) throw new Error('Two options look the same')
    const explanation = fill(src.explanation, maths)
    checkWords('The explanation', explanation, 60, 120)
    const payouts = 'payouts' in src.check ? src.check.payouts : undefined
    return {
      id: src.id, unit: src.unit, level: src.level, format: src.format,
      hand: hand && {
        stage: hand.stage, blinds: hand.blinds, rake: hand.rake,
        hero: { ...hand.hero, stackBB: hand.stacks[hand.hero.position] },
        players: state!.players,
        pot: state!.toWin,
        capped: state!.toWin < state!.pot || undefined,
        board: hand.events.flatMap((e) => ('deal' in e ? e.deal : [])),
        story: tellStory(hand), payouts,
      },
      question: src.question ?? 'What do you do?',
      maths, options,
      reasons: src.reasons.map((r) => ({ ...r, note: r.note && fill(r.note, maths) })),
      explanation,
      whatWouldChange: fill(src.whatWouldChange, maths),
      concepts: src.concepts, confidence: src.confidence,
      assumptions: src.assumptions.map((a) => fill(a, maths)),
    }
  } catch (e) {
    throw new Error(`Exercise ${src.id}: ${(e as Error).message}`)
  }
}

export function finishLecture({ numbers, ...lecture }: LectureSource): Lecture {
  try {
    const maths = Object.fromEntries(Object.entries(numbers ?? {}).map(([k, v]) => [k, calculate(v)]))
    const blocks = lecture.blocks.map((b) => ({ ...b, text: fill(b.text, maths) }))
    checkWords('The lecture', blocks.map((b) => b.text).join(' '), 250, 400)
    for (const type of ['example', 'takeaway'] as const)
      if (blocks.filter((b) => b.type === type).length !== 1) throw new Error(`Exactly one ${type} is needed`)
    if (lecture.check.options.filter((o) => o.correct).length !== 1) throw new Error('The check question needs one correct option')
    if (new Set(lecture.check.options.map((o) => fill(o.label, maths))).size !== lecture.check.options.length) throw new Error('Two options of the check question look the same')
    return {
      ...lecture, blocks,
      check: {
        question: fill(lecture.check.question, maths),
        options: lecture.check.options.map((o) => ({ ...o, label: fill(o.label, maths) })),
        explanation: fill(lecture.check.explanation, maths),
      },
    }
  } catch (e) {
    throw new Error(`Lecture ${lecture.id}: ${(e as Error).message}`)
  }
}

const root = new URL('../content/', import.meta.url)
const readJson = (path: string) => JSON.parse(readFileSync(new URL(path, root), 'utf8'))
const jsonFiles = (dir: string) =>
  (readdirSync(new URL(dir, root), { recursive: true }) as string[]).filter((f) => f.endsWith('.json')).sort().map((f) => `${dir}${f}`)

export const readExercises = (): ExerciseSource[] => jsonFiles('exercises/').map(readJson)

export function buildContent(): ContentBundle {
  const errors: string[] = []
  const attempt = <A, B>(items: A[], f: (a: A) => B) =>
    items.flatMap((x) => { try { return [f(x)] } catch (e) { errors.push((e as Error).message); return [] } })
  const units: Unit[] = readJson('units.json')
  const glossary: GlossaryEntry[] = readJson('glossary.json')
  const exercises = attempt(readExercises(), finishExercise)
  const lectures = attempt<LectureSource, Lecture>(jsonFiles('lectures/').map(readJson), finishLecture)

  const twice = (what: string, ids: string[]) => {
    for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) errors.push(`${what} "${id}" appears twice`)
  }
  twice('Id', [...exercises, ...lectures].map((x) => x.id))
  twice('Glossary word', glossary.flatMap((g) => [g.term, ...(g.aliases ?? [])]).map((t) => t.toLowerCase()))
  for (const x of [...exercises, ...lectures]) if (!units.some((u) => u.id === x.unit)) errors.push(`${x.id}: unknown unit ${x.unit}`)
  for (const g of glossary) {
    const sentences = g.definition.split(/[.!?](?:\s|$)/).filter(Boolean).length
    if (sentences > 2) errors.push(`Glossary "${g.term}": at most two sentences`)
    if (/\d\s?%/.test(g.definition)) errors.push(`Glossary "${g.term}": no hand-typed percentages`)
  }
  const placement: string[] = readJson('placement.json')
  if (placement.length !== 12) errors.push(`The placement test has ${placement.length} questions instead of 12`)
  for (const id of placement) if (!exercises.some((e) => e.id === id)) errors.push(`Placement test: unknown exercise ${id}`)
  if (errors.length) throw new Error(`${errors.length} problem(s) in the content:\n- ${errors.join('\n- ')}`)
  return { units, exercises, lectures, glossary, placement }
}

