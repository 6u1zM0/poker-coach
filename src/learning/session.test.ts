import { describe, expect, it } from 'vitest'
import type { Exercise, Lecture } from '../content/types.ts'
import { currentSet, nextExercise, pickLecture, type Answer } from './session.ts'

const ex = (id: string, unit: number, level = 1) => ({ id, unit, level, concepts: [`c${unit}`] }) as unknown as Exercise
const lec = (id: string, unit: number) => ({ id, unit, concepts: [`c${unit}`] }) as unknown as Lecture
const ans = (exerciseId: string, at: number, more: Partial<Answer> = {}): Answer => ({ exerciseId, at, option: '', verdict: 'best', ...more })
const pool = [ex('a', 2), ex('b', 2), ex('c', 3), ex('d', 3, 2), ex('e', 4)]

describe('choosing exercises', () => {
  it('shows everything once before repeating, and mixes units', () => {
    const answers: Answer[] = []
    for (let t = 1; t <= 5; t++) answers.push(ans(nextExercise(pool, answers).id, t))
    expect(new Set(answers.map((a) => a.exerciseId)).size).toBe(5)
    expect(answers.slice(0, 3).map((a) => a.exerciseId)).toEqual(['a', 'c', 'e'])
    expect(nextExercise(pool, answers).id).not.toBe(answers[4].exerciseId)
  })
})

describe('choosing lectures', () => {
  const lectures = [lec('L3', 3), lec('L4', 4)]
  it('follows the mistakes in the set', () => {
    expect(pickLecture(lectures, pool, [ans('e', 1, { verdict: 'mistake' })], []).id).toBe('L4')
    expect(pickLecture(lectures, pool, [ans('c', 1, { verdict: 'inaccuracy' })], []).id).toBe('L3')
  })
  it('counts a right answer for the wrong reason', () =>
    expect(pickLecture(lectures, pool, [ans('e', 1, { reasonFits: false })], []).id).toBe('L4'))
  it('never repeats before all are read', () =>
    expect(pickLecture(lectures, pool, [ans('e', 1, { verdict: 'mistake' })], [{ id: 'L4', at: 1 }]).id).toBe('L3'))
  it('starts a new set after each lecture', () =>
    expect(currentSet([ans('a', 1), ans('b', 5)], [{ id: 'L3', at: 3 }]).map((a) => a.exerciseId)).toEqual(['b']))
})
