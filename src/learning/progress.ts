import type { Verdict } from '../content/types.ts'
import type { Answer, LectureRead } from './session.ts'

const XP: Record<Verdict, number> = { best: 10, acceptable: 8, inaccuracy: 4, mistake: 2 }

/** Mistakes earn a little too: they are how you learn. */
export const xpFor = (a: Answer) => XP[a.verdict] + (a.reasonFits ? 2 : 0)
export const totalXp = (answers: readonly Answer[], reads: readonly LectureRead[]) =>
  answers.reduce((t, a) => t + xpFor(a), 0) + reads.length * 15

/** Local calendar day as a running number, safe across clock changes. */
export const dayNumber = (at: number) => {
  const d = new Date(at)
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000)
}

/**
 * Days practised in a row. One missed day in any seven is forgiven (it does not
 * add to the count), and today only counts once you have practised.
 */
export function streak(times: readonly number[], now: number): { days: number; today: boolean } {
  const active = new Set(times.map(dayNumber))
  const today = dayNumber(now)
  let days = active.has(today) ? 1 : 0
  let lastMiss = Infinity
  let pending = false
  for (let d = today - 1; ; d--) {
    if (active.has(d)) { days++; pending = false; continue }
    if (pending || lastMiss - d < 7) break
    lastMiss = d
    pending = true
  }
  return { days, today: active.has(today) }
}
