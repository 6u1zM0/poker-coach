import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import type { ContentBundle, Exercise, Lecture, Unit } from '../content/types.ts'
import { findLeaks } from './leaks.ts'
import { streak, totalXp } from './progress.ts'
import { DAY, MIX, currentSet, currentUnit, dueNow, mastery, nextExercise, pickLecture, reviewSchedule, weakUnits, type Answer } from './session.ts'
import { varyExercise } from './variant.ts'

const T0 = Date.UTC(2026, 5, 1, 12)
const units: Unit[] = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, title: '', summary: '' }))
const ex = (id: string, unit: number, level = 1) => ({ id, unit, level, concepts: [`c${unit}`], options: [] }) as unknown as Exercise
const pool = units.flatMap((u) => Array.from({ length: 12 }, (_, i) => ex(`${u.id}-${i}`, u.id, 1 + (i % 3))))
const ans = (exerciseId: string, at = T0, more: Partial<Answer> = {}): Answer => ({ exerciseId, at, option: '', verdict: 'best', ...more })
const miss = (id: string, at = T0) => ans(id, at, { verdict: 'mistake' })

describe('spaced repetition', () => {
  it('brings a missed exercise back after 1, 3, 7 and 21 days, then lets it go', () => {
    const log = [miss('1-0')]
    let t = T0
    for (const days of [1, 3, 7, 21]) {
      expect(dueNow(log, t + (days - 0.6) * DAY)).toEqual([])
      t += days * DAY
      expect(dueNow(log, t)).toEqual(['1-0'])
      log.push(ans('1-0', t))
    }
    expect(reviewSchedule(log).size).toBe(0)
  })
  it('starts again after a new miss, and ignores answers given too early', () => {
    expect(reviewSchedule([miss('1-0'), ans('1-0', T0 + DAY), miss('1-0', T0 + 4 * DAY)]).get('1-0')).toBe(T0 + 5 * DAY)
    expect(reviewSchedule([miss('1-0'), ans('1-0', T0 + 1000)]).get('1-0')).toBe(T0 + DAY)
  })
  it('also reviews a right answer with a wrong reason', () => expect(reviewSchedule([ans('1-0', T0, { reasonFits: false })]).size).toBe(1))
})

describe('adaptive selection', () => {
  it('plans 60% current unit, 25% weak topics, 15% review', () => {
    const n = (b: string) => MIX.filter((x) => x === b).length / MIX.length
    expect([n('current'), n('weak'), n('review')]).toEqual([0.6, 0.25, 0.15])
  })
  it('follows that mix in practice, and never repeats within eight exercises of one sitting', () => {
    const log: Answer[] = [miss('2-0', T0 - 5 * DAY), miss('2-3', T0 - 5 * DAY), miss('6-0', T0 - 5 * DAY)]
    const buckets: string[] = []
    for (let i = 0; i < 20; i++) {
      const { exercise, bucket } = nextExercise(units, pool, log, null, T0 + i)
      expect(log.filter((a) => a.at >= T0).slice(-8).map((a) => a.exerciseId)).not.toContain(exercise.id)
      buckets.push(bucket)
      log.push(ans(exercise.id, T0 + i))
    }
    expect(buckets.filter((b) => b === 'review').length).toBe(3)
    expect(buckets.filter((b) => b === 'weak').length).toBeGreaterThanOrEqual(5)
    expect(buckets.filter((b) => b === 'current').length).toBeGreaterThanOrEqual(10)
  })
  it('gives extra weight to the stated weak spots at first, then to real errors', () => {
    expect(weakUnits(pool, [])).toEqual([3, 4, 5, 10])
    const log = [0, 1, 2, 3].map((i) => miss(`8-${i}`))
    expect(weakUnits(pool, log)[0]).toBe(8)
  })
  it('moves to the next unit at 80%, and respects a chosen unit', () => {
    const log = pool.filter((e) => e.unit === 1).slice(0, 10).map((e) => ans(e.id))
    expect(currentUnit(units, pool, log, null)).toBe(2)
    expect(currentUnit(units, pool, log, 7)).toBe(7)
  })
  it('starts each unit with level 1, and credits a good placement answer', () => {
    expect(nextExercise(units, pool, [], null, T0).exercise.level).toBe(1)
    expect(mastery(pool, []).get(1)!.level).toBe(1)
    expect(mastery(pool, [ans('1-1', T0, { placement: true })]).get(1)!.level).toBe(2)
  })
})

describe('lectures', () => {
  const lec = (id: string, unit: number) => ({ id, unit, concepts: [`c${unit}`] }) as unknown as Lecture
  const all = [lec('L3', 3), lec('L4', 4), lec('L5', 5)]
  it('follows the mistakes in the set', () => expect(pickLecture(all, pool, [miss('4-0')], [], 1).id).toBe('L4'))
  it('counts a right answer for the wrong reason', () => expect(pickLecture(all, pool, [ans('5-0', T0, { reasonFits: false })], [], 1).id).toBe('L5'))
  it('without mistakes, teaches something just above the current unit', () => expect(pickLecture(all, pool, [ans('3-0')], [], 3).id).toBe('L4'))
  it('never repeats before all are read', () => {
    const reads: { id: string; at: number }[] = []
    for (let i = 0; i < 3; i++) reads.push({ id: pickLecture(all, pool, [miss('4-0')], reads, 1).id, at: i })
    expect(new Set(reads.map((r) => r.id)).size).toBe(3)
  })
  it('starts a new set after each lecture and leaves out placement answers', () =>
    expect(currentSet([ans('a', 1), ans('b', 5), ans('c', 6, { placement: true })], [{ id: 'L3', at: 3 }]).map((a) => a.exerciseId)).toEqual(['b']))
})

describe('streak and XP', () => {
  const days = (...ago: number[]) => ago.map((d) => new Date(2026, 5, 20 - d, 20).getTime())
  const now = new Date(2026, 5, 20, 21).getTime()
  it('counts days in a row, and does not punish an unfinished today', () => {
    expect(streak(days(0, 1, 2), now)).toEqual({ days: 3, today: true })
    expect(streak(days(1, 2), now)).toEqual({ days: 2, today: false })
    expect(streak([], now).days).toBe(0)
  })
  it('forgives one missed day a week, not two', () => {
    expect(streak(days(0, 1, 3, 4), now).days).toBe(4)
    expect(streak(days(0, 1, 4, 5), now).days).toBe(2)
    expect(streak(days(0, 2, 4, 5), now).days).toBe(2)
    expect(streak(days(0, 1, 3, 4, 5, 6, 7, 8, 10, 11), now).days).toBe(10)
  })
  it('gives XP for every answer, mistakes included', () => expect(totalXp([ans('a'), miss('b')], [{ id: 'L', at: 1 }])).toBe(27))
})

const spot = (id: string, over: object, options: [string, string, string][]) => ({
  id, unit: 3, level: 1, concepts: [], explanation: 'nine hearts', whatWouldChange: '7♦', question: '', assumptions: [], reasons: [],
  options: options.map(([label, verdict, move]) => ({ label, verdict, move })),
  hand: {
    hero: { position: 'BB', cards: ['Kd', '9d'], stackBB: 25 }, board: [], story: [], ...over,
    players: [{ seat: 'CO', behind: 30, bet: 0, folded: true, allIn: false }, { seat: 'BTN', behind: 38, bet: 2, folded: false, allIn: false }, { seat: 'BB', behind: 23, bet: 1, folded: false, allIn: false }],
  },
}) as unknown as Exercise

describe('leaks', () => {
  const list = ['a', 'b', 'c'].map((id) => spot(id, {}, [['Fold', 'mistake', 'fold'], ['Call', 'best', 'call']]))
  const fold = (id: string) => ans(id, T0, { option: 'Fold', verdict: 'mistake' })
  it('says it in plain words, with the seat', () => {
    const [leak] = findLeaks(list, [fold('a'), fold('b'), ans('c', T0, { option: 'Call' })])
    expect(leak).toMatchObject({ text: 'You fold the big blind too often against button raises', missed: 2, chances: 3 })
  })
  it('stays silent after a single miss', () => expect(findLeaks(list, [fold('a')])).toEqual([]))
  it('notices improvement', () => {
    const good = ['a', 'b', 'c'].map((id) => ans(id, T0, { option: 'Call' }))
    expect(findLeaks(list, [fold('a'), fold('b'), ...good])[0].improving).toBe(true)
  })
})

describe('variants', () => {
  const e = spot('x', { board: ['Kh', '7d', '2c'], story: ['Flop: K♥ 7♦ 2♣'] }, [])
  it('shows the original first, then other suits', () => {
    expect(varyExercise(e, 0)).toBe(e)
    for (let n = 1; n < 30; n++) {
      const v = varyExercise(e, n).hand!
      expect(v.hero.cards[0][1]).toBe(v.hero.cards[1][1]) // still suited
      expect(v.hero.cards[0][1]).toBe(v.board[1][1]) // still the suit of the seven
      expect(new Set([...v.hero.cards, ...v.board]).size).toBe(5)
      expect([...v.hero.cards, ...v.board]).not.toEqual([...e.hand!.hero.cards, ...e.hand!.board])
    }
  })
  it('keeps the text and the cards in step', () => {
    const v = varyExercise(e, 3)
    const heart = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' }[v.hand!.board[0][1]]
    expect(v.explanation).toBe(`nine ${heart}`)
    expect('♠♥♦♣'['shdc'.indexOf(v.hand!.board[1][1])]).toBe(v.whatWouldChange[1])
  })
  it('leaves players in the hand alone, and all stacks when prize money counts', () => {
    expect(varyExercise(e, 2).hand!.players.slice(1)).toEqual(e.hand!.players.slice(1))
    const money = spot('y', { payouts: [50, 30] }, [])
    expect(varyExercise(money, 2).hand!.players).toEqual(money.hand!.players)
  })
})

describe('with the real content', () => {
  const read = (f: string) => JSON.parse(readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8'))
  const c = read('src/generated/content.json') as ContentBundle
  it('runs for months: every exercise appears, and no lecture repeats before all are read', () => {
    const answers: Answer[] = []
    const reads: { id: string; at: number }[] = []
    let now = T0
    for (let set = 0; set < 60; set++) {
      for (let i = 0; i < 10; i++) {
        now += 60000
        const { exercise } = nextExercise(c.units, c.exercises, answers, null, now)
        const right = (set * 10 + i) % 4 > 0
        const o = exercise.options.find((x) => (x.verdict === 'best') === right)!
        answers.push({ exerciseId: exercise.id, at: now, option: o.label, verdict: o.verdict })
      }
      const unit = currentUnit(c.units, c.exercises, answers, null)
      reads.push({ id: pickLecture(c.lectures, c.exercises, answers.slice(-10), reads, unit).id, at: ++now })
      now += DAY
      findLeaks(c.exercises, answers)
    }
    expect(new Set(answers.map((a) => a.exerciseId)).size).toBe(c.exercises.length)
    expect(new Set(reads.slice(0, 20).map((r) => r.id)).size).toBe(20)
  })
  it('every variant keeps its cards different and its text complete', () => {
    for (const e of c.exercises) for (let n = 1; n < 6; n++) {
      const v = varyExercise(e, n)
      if (!v.hand) { expect(v).toBe(e); continue }
      const cards = [...v.hand.hero.cards, ...v.hand.board]
      expect(new Set(cards).size).toBe(cards.length)
      expect(v.explanation.length).toBeGreaterThan(200)
      for (const [i, p] of v.hand.players.entries()) if (!p.folded) expect(p).toEqual(e.hand!.players[i])
    }
  })
})
