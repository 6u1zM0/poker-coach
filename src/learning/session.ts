import type { Exercise, Lecture, Verdict } from '../content/types.ts'

export interface Answer {
  exerciseId: string
  at: number
  option: string
  verdict: Verdict
  /** The reason tapped before the answer, if any, and whether it really applies. */
  reason?: string
  reasonFits?: boolean
}
export interface LectureRead { id: string; at: number }

export const SET_LENGTH = 10

/** Answers given since the last lecture. After ten, a lecture is due. */
export function currentSet(answers: readonly Answer[], reads: readonly LectureRead[]): Answer[] {
  const last = reads.reduce((t, r) => Math.max(t, r.at), 0)
  return answers.filter((a) => a.at > last)
}

/** Least practised first, then easier levels, then a unit you have not just seen. */
export function nextExercise(exercises: readonly Exercise[], answers: readonly Answer[]): Exercise {
  if (!exercises.length) throw new Error('No exercises')
  const seen = new Map<string, number>()
  for (const a of answers) seen.set(a.exerciseId, (seen.get(a.exerciseId) ?? 0) + 1)
  const unitOf = new Map(exercises.map((e) => [e.id, e.unit]))
  const recentUnits = answers.slice(-2).map((a) => unitOf.get(a.exerciseId))
  const lastSeen = (e: Exercise) => answers.findLastIndex((a) => a.exerciseId === e.id)
  const key = (e: Exercise) => [seen.get(e.id) ?? 0, e.level, recentUnits.lastIndexOf(e.unit), lastSeen(e)]
  return [...exercises].sort((a, b) => {
    const x = key(a), y = key(b)
    const i = x.findIndex((v, k) => v !== y[k])
    return i < 0 ? 0 : x[i] - y[i]
  })[0]
}

const COST: Record<Verdict, number> = { best: 0, acceptable: 0, inaccuracy: 1, mistake: 2 }

/** The unread lecture closest to the errors in this set; none repeats until all have been read. */
export function pickLecture(
  lectures: readonly Lecture[], exercises: readonly Exercise[], set: readonly Answer[], reads: readonly LectureRead[],
): Lecture {
  if (!lectures.length) throw new Error('No lectures')
  const times = (l: Lecture) => reads.filter((r) => r.id === l.id).length
  const fewest = Math.min(...lectures.map(times))
  const score = (l: Lecture) => set.reduce((sum, a) => {
    const e = exercises.find((x) => x.id === a.exerciseId)
    const cost = COST[a.verdict] || (a.reasonFits === false ? 1 : 0)
    if (!e || !cost) return sum
    return sum + cost * ((e.unit === l.unit ? 3 : 0) + e.concepts.filter((c) => l.concepts.includes(c)).length)
  }, 0)
  return lectures.filter((l) => times(l) === fewest).reduce((best, l) => (score(l) > score(best) ? l : best))
}
