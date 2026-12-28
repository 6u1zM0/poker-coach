import { describe, expect, it } from 'vitest'
import { verdictsFromValues } from '../src/content/verdict.ts'
import { buildContent, finishExercise, readExercises, type ExerciseSource } from './content.ts'

const all = readExercises()
const copy = (id: string): any => structuredClone(all.find((e) => e.id === id)!)
const broken = (id: string, change: (e: any) => void) => () => {
  const e = copy(id)
  change(e)
  return finishExercise(e as ExerciseSource)
}

describe('content', () => {
  it('every shipped exercise and lecture is valid', () => {
    const c = buildContent()
    expect(c.exercises.length).toBe(all.length)
    for (const text of c.exercises.flatMap((e) => [e.explanation, e.whatWouldChange, ...e.assumptions])) expect(text).not.toMatch(/[{}]|NaN|undefined/)
  }, 60000)
})

describe('the validator stops the build on', () => {
  const K9 = 'bb-defense-001'
  it('a duplicate card', () => {
    expect(broken(K9, (e) => { e.hand.hero.cards = ['Kd', 'Kd'] })).toThrow(/Duplicate/)
    expect(broken('pot-odds-002', (e) => { e.hand.hero.cards = ['Kh', '8h'] })).toThrow(/Duplicate/)
  })
  it('an illegal button', () => expect(broken(K9, (e) => { e.options[1].move = { type: 'check' } })).toThrow(/cannot check/))
  it('an illegal raise size', () => expect(broken(K9, (e) => { e.hand.events[5].to = 1.5 })).toThrow(/at least 2/))
  it('the wrong player to act', () => expect(broken(K9, (e) => { e.hand.events.pop() })).toThrow(/not yours/))
  it('a missing verdict', () => expect(broken(K9, (e) => { delete e.options[0].verdict })).toThrow(/verdict/))
  it('two best answers', () => expect(broken(K9, (e) => { e.options[0].verdict = 'best' })).toThrow(/Exactly one/))
  it('a verdict the maths contradicts', () =>
    expect(broken('pot-odds-002', (e) => { e.options[0].verdict = 'mistake'; e.options[1].verdict = 'best' })).toThrow(/maths says/))
  it('a close decision marked as a mistake', () =>
    expect(broken('push-fold-006', (e) => { e.options[0].verdict = 'mistake' })).toThrow(/acceptable/))
  it('a wrong quiz answer', () => expect(broken('pot-odds-001', (e) => { e.check.answer.call = 9 })).toThrow())
  it('a percentage typed by hand', () => expect(broken(K9, (e) => { e.explanation += ' You need 25% here.' })).toThrow(/typed by hand/))
  it('an explanation that is too short', () => expect(broken(K9, (e) => { e.explanation = 'Call.' })).toThrow(/words/))
  it('"computed" without a calculation behind it', () => expect(broken(K9, (e) => { e.confidence = 'computed' })).toThrow(/computed/))
})

describe('verdicts from calculated values', () => {
  it('never calls a close decision a mistake', () => {
    expect(verdictsFromValues([0, 0.08])).toEqual(['acceptable', 'best'])
    expect(verdictsFromValues([0, 0.3])).toEqual(['inaccuracy', 'best'])
    expect(verdictsFromValues([0, 0.8])).toEqual(['mistake', 'best'])
    expect(verdictsFromValues([0, 0.8], 4)).toEqual(['inaccuracy', 'best'])
  })
})
