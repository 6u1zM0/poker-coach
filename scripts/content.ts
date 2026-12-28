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
import { assertDistinct, classOf, parseCards } from '../src/poker/cards.ts'
import { equityHandVsRange } from '../src/poker/equity.ts'
import { SEATS, assertLegal, playHand, type HandEvent, type HandState, type Move } from '../src/poker/hand.ts'
import { loadEquityTable } from '../src/poker/loadEquityTable.ts'
import { callEV, equityNeeded, foldsNeeded, type Ante, type Blinds, type Rake } from '../src/poker/potOdds.ts'
import { solvePushFold, type PushFoldSolution } from '../src/poker/pushFold.ts'
import { parseHand, parseRange, rangeShare } from '../src/poker/ranges.ts'

const table = loadEquityTable()

/** A number the text needs beyond the standard ones, always calculated by the tools. */
export type NumberSpec =
  | { fn: 'price'; pot: number; call: number; rake?: Rake }
  | { fn: 'foldsNeeded'; pot: number; risk: number }
  | { fn: 'equity'; hand: string; range: string; board?: string }
  | { fn: 'share'; range: string }
  | { fn: 'pushShare' | 'pushGain' | 'callShare' | 'callGain'; stacks: number[]; ante: Ante; pusher: number; payouts?: number[]; hand?: string; caller?: number }
  | { fn: 'fraction'; part: number; whole: number }

/** How the verdicts and key numbers are obtained. */
export type Check =
  /** Verdicts written by the author; the tools give the price and the equity against a range. */
  | { type: 'standard'; villain: string; range: string }
  /** An all-in call that ends the betting, against a stated range. */
  | { type: 'call'; villain: string; range: string }
  /** First to act: all-in or fold, solved. */
  | { type: 'push'; payouts?: number[] }
  /** Facing a first-in all-in with nobody left to act, solved. */
  | { type: 'callPush'; payouts?: number[] }
  /** Table talk: exactly one option has the calculated value. */
  | { type: 'quiz'; answer: NumberSpec; values: number[] }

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
  if (kind === 'bb') return `${plain(value, /gain|loss/i.test(name) ? 1 : 2)} BB`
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

function checkMaths(src: ExerciseSource, state: HandState | null) {
  const { check, hand } = src
  if (check.type === 'quiz') {
    if (hand) throw new Error('A Table talk question has no hand')
    const answer = calculate(check.answer)
    if (check.values.length !== src.options.length) throw new Error('One value per option, please')
    src.options.forEach((o, i) => {
      if ('label' in o && o.label !== formatNumber('answerPct', check.values[i])) throw new Error(`The button "${o.label}" does not show its value`)
    })
    const right = check.values.map((v) => Math.abs(v - answer) < 0.005)
    if (right.filter(Boolean).length !== 1) throw new Error(`Exactly one option must match ${answer}`)
    const verdicts = right.map((r): Verdict => (r ? 'best' : 'mistake'))
    return { maths: { answerPct: answer } as Record<string, number>, verdicts }
  }
  if (!hand || !state) throw new Error('This check needs a hand')
  const heroCards = parseHand(hand.hero.cards)
  const maths: Record<string, number> = { pot: state.pot, toCall: state.toCall }
  if (state.toCall > 0) maths.equityNeeded = equityNeeded(state.pot, state.toCall, hand.rake)
  const kinds = src.options.map((o) => ('move' in o ? o.move.type : ''))
  const heroIndex = Object.keys(hand.stacks).indexOf(hand.hero.position)
  const stacks = SEATS[Object.keys(hand.stacks).length].map((s) => hand.stacks[s])

  if (check.type === 'standard' || check.type === 'call') {
    const villain = state.players.find((p) => p.seat === check.villain)
    if (!villain || villain.folded || villain.seat === hand.hero.position) throw new Error('The assumed range belongs to nobody in the hand')
    const range = parseRange(check.range)
    maths.villainRange = rangeShare(range)
    maths.heroEquity = equityHandVsRange(heroCards, range, state.board, table).equity
    if (check.type === 'standard') {
      if (src.confidence === 'computed') throw new Error('"computed" needs verdicts that come from the tools')
      return { maths, verdicts: null }
    }
    if (state.players.filter((p) => !p.folded).length !== 2) throw new Error('This check needs exactly one opponent')
    const hero = state.players.find((p) => p.seat === hand.hero.position)!
    if (!villain.allIn && state.toCall < hero.behind) throw new Error('More betting is possible after this call')
    maths.callGain = callEV(maths.heroEquity, state.pot, state.toCall, hand.rake)
    const values = kinds.map((k) => {
      if (k === 'fold') return 0
      if (k === 'call') return maths.callGain
      throw new Error('Only fold and call can be calculated here')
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
        pot: state!.pot,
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

