import type { Exercise, Lecture, Unit, Verdict } from '../content/types.ts'

export interface Answer {
  exerciseId: string
  at: number
  option: string
  verdict: Verdict
  /** The reason tapped before the answer, if any, and whether it really applies. */
  reason?: string
  reasonFits?: boolean
  /** Given during the placement test: it does not count towards a set of ten. */
  placement?: true
}
export interface LectureRead { id: string; at: number }

export const SET_LENGTH = 10
export const DAY = 24 * 60 * 60 * 1000

export const isGood = (v: Verdict) => v === 'best' || v === 'acceptable'
/** A right answer for a wrong reason is not learned yet. */
const learned = (a: Answer) => isGood(a.verdict) && a.reasonFits !== false

/** Answers given since the last lecture. After ten, a lecture is due. */
export function currentSet(answers: readonly Answer[], reads: readonly LectureRead[]): Answer[] {
  const last = reads.reduce((t, r) => Math.max(t, r.at), 0)
  return answers.filter((a) => a.at > last && !a.placement)
}

// ---------- Spaced repetition

/** Days before a missed exercise returns; each success moves one step on. */
export const REVIEW_DAYS = [1, 3, 7, 21]

/** When each missed exercise is due again. Exercises that are learned, or never missed, are absent. */
export function reviewSchedule(answers: readonly Answer[]): Map<string, number> {
  const step = new Map<string, number>()
  const due = new Map<string, number>()
  for (const a of answers) {
    const id = a.exerciseId
    const before = step.get(id)
    if (!learned(a)) step.set(id, 0)
    else if (before === undefined) continue
    // Extra practice before the due date does not count as remembering.
    else if (a.at < due.get(id)! - DAY / 2) continue
    else step.set(id, before + 1)
    const now = step.get(id)!
    if (now >= REVIEW_DAYS.length) { step.delete(id); due.delete(id) } else due.set(id, a.at + REVIEW_DAYS[now] * DAY)
  }
  return due
}

/** Reviews open up to half a day early, so "tomorrow" works at any hour. */
export const dueNow = (answers: readonly Answer[], now: number) =>
  [...reviewSchedule(answers)].filter(([, at]) => at - DAY / 2 <= now).sort((a, b) => a[1] - b[1]).map(([id]) => id)

// ---------- Mastery

export const MASTERED = 0.8
export interface Mastery { unit: number; share: number; tried: number; total: number; level: 1 | 2 | 3; done: boolean }

/** Share of a unit's exercises whose latest answer was right for a right reason. */
export function mastery(exercises: readonly Exercise[], answers: readonly Answer[]): Map<number, Mastery> {
  const latest = new Map(answers.map((a) => [a.exerciseId, a]))
  // A good placement answer gives credit for the easiest level.
  const placed = new Set(answers.filter((a) => a.placement && learned(a)).map((a) => exercises.find((e) => e.id === a.exerciseId)?.unit))
  const out = new Map<number, Mastery>()
  for (const unit of new Set(exercises.map((e) => e.unit))) {
    const all = exercises.filter((e) => e.unit === unit)
    const ok = (e: Exercise) => { const a = latest.get(e.id); return a ? learned(a) : e.level === 1 && placed.has(unit) }
    const share = (list: Exercise[]) => (list.length ? list.filter(ok).length / list.length : 1)
    // The next level opens at 80%, or once everything was tried: nobody gets stuck, and misses return as reviews.
    const passed = (l: number) => { const list = all.filter((e) => e.level === l); return share(list) >= MASTERED || list.every((e) => latest.has(e.id)) }
    const level = !passed(1) ? 1 : !passed(2) ? 2 : 3
    out.set(unit, { unit, share: share(all), tried: all.filter((e) => latest.has(e.id)).length, total: all.length, level, done: share(all) >= MASTERED })
  }
  return out
}

export function currentUnit(units: readonly Unit[], exercises: readonly Exercise[], answers: readonly Answer[], focus: number | null): number {
  const m = mastery(exercises, answers)
  const open = units.filter((u) => m.has(u.id))
  if (focus !== null && m.has(focus) && !m.get(focus)!.done) return focus
  const untried = (u: Unit) => m.get(u.id)!.total - m.get(u.id)!.tried
  const next = open.find((u) => !m.get(u.id)!.done && untried(u) > 0)
  // The whole path is done: first show what is left, then go back to the weakest unit.
  return (next ?? [...open].sort((a, b) => untried(b) - untried(a) || m.get(a.id)!.share - m.get(b.id)!.share)[0]).id
}

// ---------- Choosing the next exercise

/** The user's stated weak spots: big blind defense, push/fold, calling all-ins, the bubble. */
export const FIRST_WEAK_UNITS = [3, 4, 5, 10]

type Bucket = 'current' | 'weak' | 'review'
/** Twenty turns: 12 from the current unit (60%), 5 weak topics (25%), 3 reviews (15%). */
export const MIX: Bucket[] = [
  'current', 'weak', 'current', 'current', 'review', 'current', 'weak', 'current', 'current', 'weak',
  'current', 'current', 'review', 'current', 'weak', 'current', 'review', 'current', 'weak', 'current',
]

/** Units ranked by recent errors. The stated weak spots count as a few errors until real answers take over. */
export function weakUnits(exercises: readonly Exercise[], answers: readonly Answer[]): number[] {
  const unitOf = new Map(exercises.map((e) => [e.id, e.unit]))
  const score = new Map<number, number>()
  for (const u of new Set(exercises.map((e) => e.unit))) {
    const recent = answers.filter((a) => unitOf.get(a.exerciseId) === u).slice(-10)
    const missed = recent.filter((a) => !learned(a)).length
    const prior = FIRST_WEAK_UNITS.includes(u) ? 2 : 0
    const s = (missed + prior) / (recent.length + 5)
    if (s > 0.15) score.set(u, s)
  }
  return [...score].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([u]) => u)
}

export interface Choice { exercise: Exercise; bucket: Bucket }

export function nextExercise(
  units: readonly Unit[], exercises: readonly Exercise[], answers: readonly Answer[], focus: number | null, now: number,
): Choice {
  if (!exercises.length) throw new Error('No exercises')
  const byId = new Map(exercises.map((e) => [e.id, e]))
  const turn = answers.filter((a) => !a.placement).length
  const recent = new Set(answers.slice(-8).filter((a) => a.at > now - DAY / 2).map((a) => a.exerciseId))
  const times = new Map<string, number>()
  const last = new Map<string, number>()
  answers.forEach((a, i) => { times.set(a.exerciseId, (times.get(a.exerciseId) ?? 0) + 1); last.set(a.exerciseId, i) })
  const levels = mastery(exercises, answers)
  const waiting = reviewSchedule(answers)

  const fromUnit = (unit: number): Exercise | undefined => {
    const top = levels.get(unit)!.level
    const rank = (e: Exercise) => [times.get(e.id) ?? 0, last.get(e.id) ?? -1, e.level]
    // Missed exercises wait for their review date, so the spacing works.
    return exercises.filter((e) => e.unit === unit && e.level <= top && !recent.has(e.id) && !waiting.has(e.id))
      .sort((a, b) => { const x = rank(a), y = rank(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2] })[0]
  }
  const current = currentUnit(units, exercises, answers, focus)
  const pick: Record<Bucket, () => Exercise | undefined> = {
    current: () => fromUnit(current),
    weak: () => {
      const weak = weakUnits(exercises, answers).filter((u) => u !== current)
      // Take turns among the three weakest topics.
      const some = weak.slice(0, 3)
      for (let i = 0; i < some.length; i++) {
        const e = fromUnit(some[(Math.floor(turn / 4) + i) % some.length])
        if (e) return e
      }
    },
    review: () => dueNow(answers, now).filter((id) => !recent.has(id)).map((id) => byId.get(id)).find(Boolean),
  }
  const wanted = MIX[turn % MIX.length]
  for (const bucket of [wanted, 'current', 'weak', 'review'] as Bucket[]) {
    const exercise = pick[bucket]()
    if (exercise) return { exercise, bucket }
  }
  // Everything is recent or waiting: take whatever was seen longest ago.
  const exercise = [...exercises].sort((a, b) => (last.get(a.id) ?? -1) - (last.get(b.id) ?? -1))[0]
  return { exercise, bucket: 'current' }
}

// ---------- Choosing the lecture

const COST: Record<Verdict, number> = { best: 0, acceptable: 0, inaccuracy: 1, mistake: 2 }

/**
 * The lecture closest to the errors in this set. Without errors, the first one
 * beyond the current unit. None repeats until all have been read.
 */
export function pickLecture(
  lectures: readonly Lecture[], exercises: readonly Exercise[], set: readonly Answer[], reads: readonly LectureRead[], unit: number,
): Lecture {
  if (!lectures.length) throw new Error('No lectures')
  const times = (l: Lecture) => reads.filter((r) => r.id === l.id).length
  const fewest = Math.min(...lectures.map(times))
  const open = lectures.filter((l) => times(l) === fewest).sort((a, b) => a.unit - b.unit)
  const score = (l: Lecture) => set.reduce((sum, a) => {
    const e = exercises.find((x) => x.id === a.exerciseId)
    const cost = COST[a.verdict] || (a.reasonFits === false ? 1 : 0)
    if (!e || !cost) return sum
    return sum + cost * ((e.unit === l.unit ? 3 : 0) + e.concepts.filter((c) => l.concepts.includes(c)).length)
  }, 0)
  const best = open.reduce((x, l) => (score(l) > score(x) ? l : x))
  return score(best) > 0 ? best : open.find((l) => l.unit > unit) ?? open[0]
}
